"""The public invitation page ``/t/<slug>/`` — server-rendered HTML (link previews in Telegram work).

A published card is open to anyone with the link. A draft opens only with ``?k=<preview_token>``
(the owner's preview link) and is never counted as a view. The page sends its own strict CSP:
no third-party scripts, styles, fonts or connections.
"""

from urllib.parse import quote

from django.http import HttpResponseNotFound
from django.shortcuts import render
from django.template.loader import render_to_string
from django.utils.crypto import constant_time_compare
from django.views.decorators.clickjacking import xframe_options_sameorigin
from django.views.decorators.http import require_safe

from . import services
from .models import COUPLE_EVENTS, InvitationCard

MONTHS = [
    "yanvar", "fevral", "mart", "aprel", "may", "iyun",
    "iyul", "avgust", "sentabr", "oktabr", "noyabr", "dekabr",
]  # fmt: skip
WEEKDAYS = ["dushanba", "seshanba", "chorshanba", "payshanba", "juma", "shanba", "yakshanba"]
EYEBROW = {
    "WEDDING": "Nikoh to'yiga taklifnoma",
    "ENGAGEMENT": "Fotiha to'yiga taklifnoma",
    "SUNNAT": "Sunnat to'yiga taklifnoma",
    "BESHIK": "Beshik to'yiga taklifnoma",
    "BIRTHDAY": "Tug'ilgan kunga taklifnoma",
    "ANNIVERSARY": "Yubileyga taklifnoma",
    "OTHER": "Tantanaga taklifnoma",
}
THEME_COLOR = {
    "uzbek": "#6e2c32",
    "luxury_gold": "#1c1710",
    "royal": "#110e14",
    "floral": "#8a4450",
    "islamic": "#1f4a4a",
    "minimal": "#ffffff",
}

CSP = "; ".join(
    [
        "default-src 'none'",
        "img-src 'self' data:",
        "style-src 'unsafe-inline'",
        "script-src 'unsafe-inline'",
        "connect-src 'self'",
        "form-action 'self'",
        "base-uri 'none'",
        "frame-ancestors 'self'",
    ]
)


def default_message(card: InvitationCard) -> str:
    names = card.display_names
    if card.event_type in COUPLE_EVENTS:
        what = "nikoh to'yi" if card.event_type == "WEDDING" else "fotiha to'yi"
        return (
            f"Hayotimizning eng quvonchli kunida sizni yonimizda ko'rishni istaymiz. "
            f"{names}ning {what} munosabati bilan o'tkaziladigan tantanamizga lutfan taklif etamiz."
        )
    return (
        f"{names} sharafiga o'tkaziladigan tantanamizga sizni lutfan taklif etamiz. "
        "Tashrifingiz biz uchun katta quvonch."
    )


def _not_found(request):
    html = render_to_string("invitation_cards/not_found.html", request=request)
    response = HttpResponseNotFound(html)
    response["Content-Security-Policy"] = CSP
    response["X-Robots-Tag"] = "noindex"
    return response


@require_safe
@xframe_options_sameorigin  # the cabinet shows the owner's preview in an iframe (same origin)
def card_page(request, slug: str):
    card = InvitationCard.objects.filter(slug=slug).first()
    if card is None:
        return _not_found(request)
    token = request.GET.get("k", "")
    preview = bool(token) and constant_time_compare(token, card.preview_token)
    if not card.is_published and not preview:
        return _not_found(request)
    if card.is_published and not preview:
        services.count_view(card)

    date = card.event_date
    date_pretty = f"{date.day}-{MONTHS[date.month - 1]}, {date.year}"
    time_pretty = card.event_time.strftime("%H:%M") if card.event_time else ""
    share_url = services.absolute_url(request, services.public_path(card))
    cover_url = card.cover_image.url if card.cover_image else ""
    map_href = card.map_url
    if not map_href and (card.venue_name or card.venue_address):
        map_href = "https://maps.google.com/?q=" + quote(f"{card.venue_name} {card.venue_address}".strip())
    title = f"{card.display_names} — taklifnoma"
    summary = f"{EYEBROW.get(card.event_type, EYEBROW['OTHER'])}: {date_pretty}"
    if card.venue_name:
        summary += f", {card.venue_name}"
    share_text = f"{card.display_names}: {EYEBROW.get(card.event_type, EYEBROW['OTHER']).lower()}"

    context = {
        "card": card,
        "preview": preview,
        "title": title,
        "summary": summary,
        "eyebrow": EYEBROW.get(card.event_type, EYEBROW["OTHER"]),
        "message": card.message.strip() or default_message(card),
        "date_pretty": date_pretty,
        "weekday": WEEKDAYS[date.weekday()],
        "time_pretty": time_pretty,
        "countdown_iso": f"{date.isoformat()}T{time_pretty or '00:00'}:00+05:00",
        "cover_url": cover_url,
        "og_image": services.absolute_url(request, cover_url) if cover_url else "",
        "map_href": map_href,
        "share_url": share_url,
        "share_text": share_text,
        "theme_color": THEME_COLOR.get(card.design, "#ffffff"),
        "guest_range": range(1, 11),
        "page_data": {
            "preview": preview,
            "title": title,
            "shareUrl": share_url,
            "shareText": share_text,
            "rsvpUrl": f"/api/v1/public/invitation-cards/{card.slug}/rsvp/",
        },
    }
    response = render(request, "invitation_cards/card.html", context)
    response["Content-Security-Policy"] = CSP
    response["X-Robots-Tag"] = "noindex"
    response["Referrer-Policy"] = "no-referrer"
    response["Cache-Control"] = "no-store" if preview else "no-cache"
    return response
