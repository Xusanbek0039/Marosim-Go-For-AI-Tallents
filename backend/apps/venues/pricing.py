"""Dynamic hall prices (Phase D, docs/VENUE_AVAILABILITY.md "Dinamik narx").

Only the server computes a price. For one (hall, session, date):

1. Among the active rules that match, the most specific *type* sets the price:
   ``SPECIAL_DATE > HOLIDAY > SEASONAL > WEEKEND / WEEKDAY``. Nothing matches → ``hall.base_price``
   → ``venue.base_price``.
2. Inside one type: a session rule beats a hall rule beats a venue-wide rule, then the higher
   ``priority``, then the newer rule, then the id (so the answer never depends on query order).
3. A ``DISCOUNT`` is applied last (only the best-ranked one, percent or sum); the price never
   drops below 0.

The result carries a snapshot of what was applied; a booking stores it next to ``quoted_price``,
so later rule changes never move the price of an existing booking.
"""

import datetime
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal

from .models import DiscountKind, HallSession, PricingRuleType, VenueHall, VenuePricingRule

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
    base_price: Decimal
    snapshot: dict = field(default_factory=dict)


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


def quote(
    hall: VenueHall, session: HallSession | None, date: datetime.date, rules: list | None = None
) -> Quote:
    """Price of ``session`` of ``hall`` on ``date``; ``session=None`` = the hall's price for the day.

    ``rules`` = the venue's active rules if the caller already loaded them (``active_rules``).
    """
    if rules is None:
        rules = active_rules([hall.venue_id]).get(hall.venue_id, [])
    base = hall.effective_base_price
    matching = [r for r in rules if matches(r, hall, session, date)]
    setters = [r for r in matching if r.rule_type != T.DISCOUNT]
    discounts = [r for r in matching if r.rule_type == T.DISCOUNT]
    applied = []
    price = base
    if setters:
        winner = max(setters, key=_rank)
        price = winner.amount
        applied.append(_entry(winner))
    if discounts:
        discount = max(discounts, key=_rank)
        if discount.discount_kind == DiscountKind.PERCENT:
            cut = price * discount.amount / Decimal(100)
        else:
            cut = discount.amount
        price = max(Decimal(0), price - cut)
        applied.append(_entry(discount))
    price = _money(price)
    snapshot = {
        "date": date.isoformat(),
        "hall": str(hall.pk),
        "session": str(session.pk) if session else None,
        "base_price": str(_money(base)),
        "price": str(price),
        "rules": applied,
    }
    return Quote(price=price, base_price=_money(base), snapshot=snapshot)


def payload(q: Quote) -> dict:
    """``QuoteSerializer`` input."""
    return {**q.snapshot, "base_price": q.base_price, "price": q.price, "currency": "UZS"}
