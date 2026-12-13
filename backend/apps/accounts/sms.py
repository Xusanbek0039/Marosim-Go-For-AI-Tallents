"""Outgoing SMS. The provider is ``settings.SMS_PROVIDER`` (dotted path to a class with ``send``).

No real gateway (Eskiz, Playmobile…) is wired yet. Without one:

* ``DEBUG`` — ``ConsoleSmsProvider`` writes the message to the server log (local development);
* production — sending fails with 503, so a code is never "sent" into the void.
"""

import logging
from functools import cache

from django.conf import settings
from django.utils.module_loading import import_string
from rest_framework.exceptions import APIException

logger = logging.getLogger(__name__)


class SmsUnavailable(APIException):
    status_code = 503
    default_detail = "SMS xizmati hozircha sozlanmagan. Keyinroq urinib ko'ring."
    default_code = "sms_unavailable"


class ConsoleSmsProvider:
    """Development only: the message goes to the log instead of a phone."""

    def send(self, phone_number: str, text: str) -> None:
        logger.warning("SMS (console) to %s: %s", phone_number, text)


class LocmemSmsProvider:
    """Tests: keeps sent messages in memory (``LocmemSmsProvider.outbox``)."""

    outbox: list[tuple[str, str]] = []

    def send(self, phone_number: str, text: str) -> None:
        self.outbox.append((phone_number, text))


@cache
def _provider():
    path = getattr(settings, "SMS_PROVIDER", "")
    if path:
        return import_string(path)()
    return ConsoleSmsProvider() if settings.DEBUG else None


def send(phone_number: str, text: str) -> None:
    provider = _provider()
    if provider is None:
        raise SmsUnavailable()
    provider.send(phone_number, text)


def reset_cache() -> None:
    """For tests that swap ``SMS_PROVIDER``."""
    _provider.cache_clear()
