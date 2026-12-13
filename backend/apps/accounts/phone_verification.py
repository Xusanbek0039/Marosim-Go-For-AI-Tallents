"""Phone ownership verification (SMS OTP).

Self-registered USER accounts start with ``User.is_phone_verified = False``; authorized panel admins
may manually confirm a number using the audited verify-phone action.

Wired flow (service providers sign up from the mobile app with one SMS code):

1. ``POST /api/v1/auth/phone/otp/``  {phone_number, purpose}
   * throttled per IP (``otp`` scope) and per number (``OTP_RESEND_SECONDS`` between codes,
     ``OTP_MAX_PER_HOUR`` codes an hour), guarded by ``bot_protection.verify``;
   * stores only ``HMAC(code)`` + attempt counter + expiry (``OTP_TTL_SECONDS``) — never the plain code.
2. The purpose's own endpoint takes the code (``REGISTER_PROVIDER`` →
   ``POST /api/v1/auth/service-provider/register/``): ``check_code`` compares in constant time and
   counts wrong attempts (``OTP_MAX_ATTEMPTS``, then the code is burned); ``consume`` marks it used
   inside the transaction that creates the account, so one code makes one account.

Still to come when needed: ``change`` (new number) and ``reset_password`` purposes; pruning of
unverified accounts so a squatted number is released.

The SMS gateway is injected through ``settings.SMS_PROVIDER`` (see ``apps.accounts.sms``).
"""

import datetime
import hashlib
import hmac
import secrets
from typing import Protocol

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import Throttled, ValidationError

from . import sms
from .models import OtpPurpose, PhoneOtp

CODE_LENGTH = 6
WRONG_CODE = "Kod noto'g'ri."
NO_CODE = "Kod eskirgan yoki topilmadi — yangi kod so'rang."
BURNED = "Juda ko'p noto'g'ri urinish — yangi kod so'rang."


class SmsProvider(Protocol):
    def send(self, phone_number: str, text: str) -> None:  # pragma: no cover - contract only
        ...


def mark_verified(user) -> None:
    user.is_phone_verified = True
    user.phone_verified_at = timezone.now()
    user.save(update_fields=["is_phone_verified", "phone_verified_at", "updated_at"])


def _ttl() -> int:
    return getattr(settings, "OTP_TTL_SECONDS", 300)


def _hash(phone_number: str, purpose: str, code: str) -> str:
    message = f"{purpose}:{phone_number}:{code}".encode()
    return hmac.new(settings.SECRET_KEY.encode(), message, hashlib.sha256).hexdigest()


def send_code(phone_number: str, purpose: str) -> PhoneOtp:
    """Create a fresh code (older open codes of the number are closed) and text it."""
    if purpose not in OtpPurpose.values:
        raise ValidationError({"purpose": ["Noma'lum maqsad."]})
    now = timezone.now()
    recent = PhoneOtp.objects.filter(phone_number=phone_number, purpose=purpose)
    last = recent.first()
    resend = getattr(settings, "OTP_RESEND_SECONDS", 60)
    if last is not None and (now - last.created_at).total_seconds() < resend:
        wait = resend - int((now - last.created_at).total_seconds())
        raise Throttled(wait=wait, detail=f"Yangi kodni {wait} soniyadan keyin so'rash mumkin.")
    hour_ago = now - datetime.timedelta(hours=1)
    if recent.filter(created_at__gte=hour_ago).count() >= getattr(settings, "OTP_MAX_PER_HOUR", 5):
        raise Throttled(detail="Bu raqamga juda ko'p kod yuborildi. Bir soatdan keyin urinib ko'ring.")

    code = f"{secrets.randbelow(10**CODE_LENGTH):0{CODE_LENGTH}d}"
    with transaction.atomic():  # a failed SMS leaves no code behind and keeps the previous one open
        recent.filter(used_at__isnull=True).update(used_at=now)
        challenge = PhoneOtp.objects.create(
            phone_number=phone_number,
            purpose=purpose,
            code_hash=_hash(phone_number, purpose, code),
            expires_at=now + datetime.timedelta(seconds=_ttl()),
        )
        sms.send(phone_number, f"MarosimGo tasdiqlash kodi: {code}. Kodni hech kimga bermang.")
    return challenge


def check_code(phone_number: str, purpose: str, code: str) -> PhoneOtp:
    """The open, unexpired challenge ``code`` matches. A wrong code is counted (committed at once)."""
    challenge = PhoneOtp.objects.filter(
        phone_number=phone_number, purpose=purpose, used_at__isnull=True, expires_at__gt=timezone.now()
    ).first()
    if challenge is None:
        raise ValidationError({"code": [NO_CODE]})
    if not hmac.compare_digest(challenge.code_hash, _hash(phone_number, purpose, str(code).strip())):
        challenge.attempts += 1
        fields = ["attempts", "updated_at"]
        if challenge.attempts >= getattr(settings, "OTP_MAX_ATTEMPTS", 5):
            challenge.used_at = timezone.now()
            fields.append("used_at")
        challenge.save(update_fields=fields)
        raise ValidationError({"code": [BURNED if challenge.used_at else WRONG_CODE]})
    return challenge


def consume(challenge: PhoneOtp) -> None:
    """Mark the code used; a concurrent request that already used it loses."""
    if not PhoneOtp.objects.filter(pk=challenge.pk, used_at__isnull=True).update(used_at=timezone.now()):
        raise ValidationError({"code": [NO_CODE]})
