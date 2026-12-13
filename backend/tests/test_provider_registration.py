"""Service providers sign up from the mobile app with one SMS code (kortej / decor)."""

import re

import pytest
from django.test import override_settings

from apps.accounts.models import PhoneOtp, Role, User
from apps.accounts.sms import LocmemSmsProvider
from apps.event_services.models import MembershipRole, PublicationStatus, ServiceProvider

OTP = "/api/v1/auth/phone/otp/"
REGISTER = "/api/v1/auth/service-provider/register/"
PHONE = "+998935551122"


@pytest.fixture(autouse=True)
def outbox(settings):
    # The SMS step is switched off until a gateway is wired; these tests cover it switched on.
    settings.PROVIDER_SIGNUP_SMS_REQUIRED = True
    LocmemSmsProvider.outbox.clear()
    yield LocmemSmsProvider.outbox
    LocmemSmsProvider.outbox.clear()


def last_code(outbox) -> str:
    return re.search(r"\b(\d{6})\b", outbox[-1][1]).group(1)


def body(code: str, **extra) -> dict:
    return {
        "phone_number": PHONE,
        "code": code,
        "password": "Kortej-Parol-2026!",
        "password_confirm": "Kortej-Parol-2026!",
        "first_name": "Aziz",
        "business_name": "Oq limuzin",
        "category": "KORTEJ",
        "region": "TASHKENT_CITY",
        **extra,
    }


@pytest.mark.django_db
def test_one_sms_code_creates_the_account_and_the_business(anon, outbox):
    sent = anon.post(OTP, {"phone_number": "935551122", "purpose": "REGISTER_PROVIDER"})
    assert sent.status_code == 202, sent.data
    assert outbox[-1][0] == PHONE
    code = last_code(outbox)
    assert code not in PhoneOtp.objects.get(phone_number=PHONE).code_hash  # only the HMAC is stored

    res = anon.post(REGISTER, body(code), HTTP_X_CLIENT="mobile")
    assert res.status_code == 201, res.data
    assert res.data["access"] and res.data["refresh"]
    assert res.data["provider"]["categories"] == ["KORTEJ"]
    assert res.data["provider"]["publication_status"] == PublicationStatus.PRIVATE

    user = User.objects.get(phone_number=PHONE)
    assert user.role == Role.SERVICE_PROVIDER and user.is_phone_verified
    provider = ServiceProvider.objects.get(pk=res.data["provider"]["id"])
    assert provider.memberships.get().user == user
    assert provider.memberships.get().role == MembershipRole.OWNER

    # the code works once; the number is now taken
    again = anon.post(REGISTER, body(code, business_name="Ikkinchi"))
    assert again.status_code == 400
    assert anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"}).status_code == 400


@pytest.mark.django_db
def test_decorator_can_register_both_decor_kinds(anon, outbox):
    anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"})
    bad = anon.post(REGISTER, body(last_code(outbox), category="KORTEJ", extra_category="HOME_DECOR"))
    assert bad.status_code == 400
    res = anon.post(REGISTER, body(last_code(outbox), category="HOME_DECOR", extra_category="BIRTHDAY_DECOR"))
    assert res.status_code == 201, res.data
    assert res.data["provider"]["categories"] == ["HOME_DECOR", "BIRTHDAY_DECOR"]
    assert "access" not in res.data  # web clients get no tokens in the body


@pytest.mark.django_db
def test_wrong_codes_are_counted_and_burn_the_code(anon, outbox):
    anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"})
    code = last_code(outbox)
    wrong = "000000" if code != "000000" else "111111"
    for _ in range(4):
        assert anon.post(REGISTER, body(wrong)).data["error"]["details"]["code"] == ["Kod noto'g'ri."]
    assert "urinish" in anon.post(REGISTER, body(wrong)).data["error"]["details"]["code"][0]
    # burned: even the right code no longer works
    assert anon.post(REGISTER, body(code)).status_code == 400
    assert not User.objects.filter(phone_number=PHONE).exists()


@pytest.mark.django_db
def test_codes_are_rate_limited_per_number(anon, outbox):
    assert anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"}).status_code == 202
    assert anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"}).status_code == 429
    with override_settings(OTP_RESEND_SECONDS=0, OTP_MAX_PER_HOUR=2):
        assert anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"}).status_code == 202
        assert anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"}).status_code == 429
    assert len(outbox) == 2
    # only the newest code is valid
    first_code = re.search(r"\b(\d{6})\b", outbox[0][1]).group(1)
    if first_code != last_code(outbox):
        assert anon.post(REGISTER, body(first_code)).status_code == 400


@pytest.mark.django_db
def test_no_sms_gateway_in_production_answers_503(anon, outbox):
    from apps.accounts import sms

    with override_settings(SMS_PROVIDER="", DEBUG=False):
        sms.reset_cache()
        try:
            res = anon.post(OTP, {"phone_number": PHONE, "purpose": "REGISTER_PROVIDER"})
        finally:
            sms.reset_cache()
    assert res.status_code == 503
    assert outbox == []
    assert not PhoneOtp.objects.exists()


@pytest.mark.django_db
def test_without_sms_the_account_opens_with_or_without_a_business(anon, outbox, settings):
    settings.PROVIDER_SIGNUP_SMS_REQUIRED = False  # the current default
    partner = anon.post(REGISTER, {k: v for k, v in body("").items() if k not in ("code", "business_name")})
    assert partner.status_code == 201, partner.data
    assert partner.data["provider"] is None  # joins a team later with its 6-digit ID
    user = User.objects.get(phone_number=PHONE)
    assert user.role == Role.SERVICE_PROVIDER and not user.is_phone_verified
    assert not ServiceProvider.objects.exists()
    assert outbox == []

    leader = anon.post(REGISTER, {**body("123456"), "phone_number": "+998935551133"})
    assert leader.status_code == 201, leader.data
    provider = ServiceProvider.objects.get(pk=leader.data["provider"]["id"])
    assert len(provider.join_code) == 6 and 100000 <= int(provider.join_code) <= 999999
    # a business needs its direction and region
    incomplete = anon.post(REGISTER, {**body("123456"), "phone_number": "+998935551144", "category": "", "region": ""})
    assert incomplete.status_code == 400
