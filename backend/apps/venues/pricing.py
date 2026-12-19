"""Dynamic hall prices (Phase D, docs/VENUE_AVAILABILITY.md "Dinamik narx").

Only the server computes a price. For one (hall, session, date, guests):

1. Among the active rules that match, the most specific *type* sets the price:
   ``SPECIAL_DATE > HOLIDAY > SEASONAL > WEEKEND / WEEKDAY``. Nothing matches → the hall's own
   price (FIXED: ``hall.base_price`` → ``venue.base_price``; PER_GUEST: ``hall.price_per_guest``).
2. Inside one type: a session rule beats a hall rule beats a venue-wide rule, then the higher
   ``priority``, then the newer rule, then the id (so the answer never depends on query order).
3. A ``DISCOUNT`` is applied last to the total (only the best-ranked one, percent or sum); the
   price never drops below 0.

Two hall modes (``VenueHall.pricing_mode``):

* FIXED — a package price for ``hall.package_guests`` people (``price_guests``, else ``capacity``); a
  rule's ``amount`` replaces the package price. A party of N pays it pro rata:
  ``package × max(N, min_guests) / package_guests`` — "400 kishiga 13 mln" → 32 500 so'm / kishi →
  300 kishi = 9 750 000. Without a guest count the quote is the package itself.
* PER_GUEST — ``rental_fee + per_guest × billable_guests``: a rule's ``amount`` replaces the
  per-guest price, and ``billable_guests = max(guests, hall.min_guests)``. Without a guest count
  the quote is for ``min_guests`` (the smallest party the hall takes).

The result carries a snapshot of what was applied; a booking stores it next to ``quoted_price``,
so later rule changes never move the price of an existing booking (``requote_for_guests`` re-totals
a stored quote when only the guest count changes).
"""

import datetime
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from .models import DiscountKind, HallPricingMode, HallSession, PricingRuleType, VenueHall, VenuePricingRule

T = PricingRuleType
#: Higher wins. DISCOUNT is not ranked here: it never sets the price.
TYPE_RANK = {T.SPECIAL_DATE: 4, T.HOLIDAY: 3, T.SEASONAL: 2, T.WEEKEND: 1, T.WEEKDAY: 1}
#: Types whose dates are required (SPECIAL_DATE may leave ``end_date`` empty = one day).
DATED_TYPES = (T.SPECIAL_DATE, T.HOLIDAY, T.SEASONAL)
WEEKDAY_TYPES = (T.WEEKEND, T.WEEKDAY)
CENT = Decimal("0.01")


@dataclass
class Quote:
    price: Decimal
    #: The same quote without any rule (the "was" price next to a changed one).
    base_price: Decimal
    snapshot: dict = field(default_factory=dict)
    pricing_mode: str = HallPricingMode.FIXED
    #: The per-guest price after the rules (before the discount); FIXED: package ÷ package guests.
    price_per_guest: Decimal | None = None
    #: The guests charged for.
    billable_guests: int | None = None


def active_rules(venue_ids) -> dict:
    """``{venue_id: [rule, …]}`` of active rules — one query for any number of venues."""
    by_venue: dict = {}
    for rule in VenuePricingRule.objects.filter(venue_id__in=list(venue_ids), is_active=True):
        by_venue.setdefault(rule.venue_id, []).append(rule)
    return by_venue


def matches(rule: VenuePricingRule, hall: VenueHall, session: HallSession | None, date: datetime.date) -> bool:
    if rule.hall_id and rule.hall_id != hall.pk:
        return False
    if rule.session_id and (session is None or rule.session_id != session.pk):
        return False
    if rule.start_date and date < rule.start_date:
        return False
    end = rule.end_date or (rule.start_date if rule.rule_type == T.SPECIAL_DATE else None)
    if end and date > end:
        return False
    return not (rule.weekdays and date.weekday() not in rule.weekdays)


def _rank(rule: VenuePricingRule) -> tuple:
    specificity = 2 if rule.session_id else 1 if rule.hall_id else 0
    return (TYPE_RANK.get(rule.rule_type, 0), specificity, rule.priority, rule.created_at, str(rule.pk))


def _money(value: Decimal) -> Decimal:
    return value.quantize(CENT, rounding=ROUND_HALF_UP)


def _entry(rule: VenuePricingRule) -> dict:
    entry = {"id": str(rule.pk), "name": rule.name, "type": rule.rule_type, "amount": str(rule.amount)}
    if rule.discount_kind:
        entry["discount_kind"] = rule.discount_kind
    return entry


def _discounted(total: Decimal, kind: str, amount: Decimal) -> Decimal:
    cut = total * amount / Decimal(100) if kind == DiscountKind.PERCENT else amount
    return max(Decimal(0), total - cut)


def billable_guests(min_guests: int, guests: int | None) -> int:
    """Guests charged for: never fewer than the hall's minimum."""
    return max(guests or 0, min_guests)


def fixed_billable(hall_min: int, package_guests: int, guests: int | None) -> int:
    """FIXED: guests charged for — the package's own count when none is given, never under the minimum."""
    return max(guests or package_guests, hall_min)


def pro_rata(package: Decimal, billable: int, package_guests: int) -> Decimal:
    """FIXED: ``package`` (for ``package_guests`` people) scaled to ``billable`` people (not rounded)."""
    return package * billable / package_guests


def list_price(hall: VenueHall, guests: int | None = None) -> Decimal:
    """Undated price of a hall (no rules) for ``guests`` (never fewer than ``min_guests``).

    PER_GUEST without a count = the minimum party's total; FIXED without a count = the package price.
    """
    if hall.is_per_guest:
        return _money(hall.rental_fee + hall.price_per_guest * billable_guests(hall.min_guests, guests))
    ref = hall.package_guests
    return _money(pro_rata(hall.effective_base_price, fixed_billable(hall.min_guests, ref, guests), ref))


def quote(
    hall: VenueHall,
    session: HallSession | None,
    date: datetime.date,
    rules: list | None = None,
    guests: int | None = None,
) -> Quote:
    """Price of ``session`` of ``hall`` on ``date``; ``session=None`` = the hall's price for the day.

    ``rules`` = the venue's active rules if the caller already loaded them (``active_rules``).
    ``guests`` = the party size; it moves the price in both modes (FIXED pro rata to the package).
    """
    if rules is None:
        rules = active_rules([hall.venue_id]).get(hall.venue_id, [])
    per_guest = hall.is_per_guest
    matching = [r for r in rules if matches(r, hall, session, date)]
    setters = [r for r in matching if r.rule_type != T.DISCOUNT]
    discounts = [r for r in matching if r.rule_type == T.DISCOUNT]
    applied = []
    base_unit = hall.price_per_guest if per_guest else hall.effective_base_price
    unit = base_unit
    if setters:
        winner = max(setters, key=_rank)
        unit = winner.amount
        applied.append(_entry(winner))
    ref = hall.package_guests
    if per_guest:
        billable = billable_guests(hall.min_guests, guests)
        price = hall.rental_fee + unit * billable
        base = hall.rental_fee + base_unit * billable
        per_head = unit
    else:
        billable = fixed_billable(hall.min_guests, ref, guests)
        price, base = pro_rata(unit, billable, ref), pro_rata(base_unit, billable, ref)
        per_head = unit / ref
    if discounts:
        discount = max(discounts, key=_rank)
        price = _discounted(price, discount.discount_kind, discount.amount)
        applied.append(_entry(discount))
    price = _money(price)
    snapshot = {
        "date": date.isoformat(),
        "hall": str(hall.pk),
        "session": str(session.pk) if session else None,
        "pricing_mode": hall.pricing_mode,
        "base_price": str(_money(base)),
        "price": str(price),
        "rules": applied,
    }
    snapshot.update(
        {
            "guests": guests,
            "min_guests": hall.min_guests,
            "billable_guests": billable,
            "price_per_guest": str(_money(per_head)),
        }
    )
    if per_guest:
        snapshot.update({"base_price_per_guest": str(_money(base_unit)), "rental_fee": str(_money(hall.rental_fee))})
    else:
        snapshot.update(
            {"price_guests": ref, "package_price": str(_money(unit)), "base_package_price": str(_money(base_unit))}
        )
    return Quote(
        price=price,
        base_price=_money(base),
        snapshot=snapshot,
        pricing_mode=hall.pricing_mode,
        price_per_guest=_money(per_head),
        billable_guests=billable,
    )


def requote_for_guests(snapshot: dict, guests: int | None) -> tuple[Decimal, dict] | None:
    """Re-total a stored quote for a new guest count, with the prices it was made with.

    Returns ``(price, snapshot)``, or ``None`` when the snapshot carries no guest pricing (a FIXED quote
    made before pro-rata pricing). Rules changed since the booking never leak in.
    """
    hall_min = int(snapshot.get("min_guests") or 0)
    if snapshot.get("pricing_mode") == HallPricingMode.PER_GUEST:
        billable = billable_guests(hall_min, guests)
        unit = Decimal(snapshot["price_per_guest"])
        base_unit = Decimal(snapshot.get("base_price_per_guest") or snapshot["price_per_guest"])
        rental = Decimal(snapshot["rental_fee"])
        price, base = rental + unit * billable, rental + base_unit * billable
    elif snapshot.get("package_price") and snapshot.get("price_guests"):
        ref = int(snapshot["price_guests"])
        billable = fixed_billable(hall_min, ref, guests)
        price = pro_rata(Decimal(snapshot["package_price"]), billable, ref)
        base = pro_rata(Decimal(snapshot.get("base_package_price") or snapshot["package_price"]), billable, ref)
    else:
        return None
    for entry in snapshot.get("rules", []):
        if entry.get("type") == T.DISCOUNT:
            price = _discounted(price, entry["discount_kind"], Decimal(entry["amount"]))
    price = _money(price)
    new = {
        **snapshot,
        "guests": guests,
        "billable_guests": billable,
        "base_price": str(_money(base)),
        "price": str(price),
    }
    return price, new


def payload(q: Quote) -> dict:
    """``QuoteSerializer`` input."""
    return {
        **q.snapshot,
        "base_price": q.base_price,
        "price": q.price,
        "pricing_mode": q.pricing_mode,
        "price_per_guest": q.price_per_guest,
        "billable_guests": q.billable_guests,
        "currency": "UZS",
    }
