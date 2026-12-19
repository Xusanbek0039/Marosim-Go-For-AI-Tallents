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

* FIXED — the price is for the whole hall; a rule's ``amount`` replaces it. Guests don't move it.
* PER_GUEST — ``rental_fee + per_guest × billable_guests``: a rule's ``amount`` replaces the
  per-guest price, and ``billable_guests = max(guests, hall.min_guests)``. Without a guest count
  the quote is for ``min_guests`` (the smallest party the hall takes).

The result carries a snapshot of what was applied; a booking stores it next to ``quoted_price``,
so later rule changes never move the price of an existing booking (``requote_for_guests`` re-totals
a stored per-guest quote when only the guest count changes).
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
    #: PER_GUEST: the per-guest price after the rules (before the discount); ``None`` for FIXED.
    price_per_guest: Decimal | None = None
    #: PER_GUEST: the guests charged for; ``None`` for FIXED.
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


def list_price(hall: VenueHall, guests: int | None = None) -> Decimal:
    """Undated price of a hall (no rules): FIXED = its price; PER_GUEST = the total for ``guests``
    (never fewer than ``min_guests``; without a count = the minimum party's total)."""
    if hall.is_per_guest:
        return _money(hall.rental_fee + hall.price_per_guest * billable_guests(hall.min_guests, guests))
    return hall.effective_base_price


def quote(
    hall: VenueHall,
    session: HallSession | None,
    date: datetime.date,
    rules: list | None = None,
    guests: int | None = None,
) -> Quote:
    """Price of ``session`` of ``hall`` on ``date``; ``session=None`` = the hall's price for the day.

    ``rules`` = the venue's active rules if the caller already loaded them (``active_rules``).
    ``guests`` matters only for PER_GUEST halls.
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
    billable = billable_guests(hall.min_guests, guests) if per_guest else None
    if per_guest:
        price = hall.rental_fee + unit * billable
        base = hall.rental_fee + base_unit * billable
    else:
        price, base = unit, base_unit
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
    if per_guest:
        snapshot.update(
            {
                "guests": guests,
                "min_guests": hall.min_guests,
                "billable_guests": billable,
                "price_per_guest": str(_money(unit)),
                "base_price_per_guest": str(_money(base_unit)),
                "rental_fee": str(_money(hall.rental_fee)),
            }
        )
    return Quote(
        price=price,
        base_price=_money(base),
        snapshot=snapshot,
        pricing_mode=hall.pricing_mode,
        price_per_guest=_money(unit) if per_guest else None,
        billable_guests=billable,
    )


def requote_for_guests(snapshot: dict, guests: int | None) -> tuple[Decimal, dict] | None:
    """Re-total a stored PER_GUEST quote for a new guest count, with the prices it was made with.

    Returns ``(price, snapshot)``, or ``None`` when the snapshot is not a per-guest quote (a FIXED
    price doesn't depend on guests). Rules changed since the booking never leak in.
    """
    if snapshot.get("pricing_mode") != HallPricingMode.PER_GUEST:
        return None
    billable = billable_guests(int(snapshot.get("min_guests") or 0), guests)
    unit = Decimal(snapshot["price_per_guest"])
    base_unit = Decimal(snapshot.get("base_price_per_guest") or snapshot["price_per_guest"])
    rental = Decimal(snapshot["rental_fee"])
    price = rental + unit * billable
    for entry in snapshot.get("rules", []):
        if entry.get("type") == T.DISCOUNT:
            price = _discounted(price, entry["discount_kind"], Decimal(entry["amount"]))
    price = _money(price)
    new = {
        **snapshot,
        "guests": guests,
        "billable_guests": billable,
        "base_price": str(_money(rental + base_unit * billable)),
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
