"""Self sign-up of a service provider from the mobile app (kortej / decor).

User decisions 2026-12-13: one app for kortej and decor; the phone is confirmed with one SMS code
(``POST /api/v1/auth/phone/otp/`` purpose ``REGISTER_PROVIDER``). Until an SMS gateway is wired the
code is switched off (``settings.PROVIDER_SIGNUP_SMS_REQUIRED = False``): the account is created
without it and its phone stays unverified. Turning the setting on needs no other change.

The sign-up creates a SERVICE_PROVIDER account and, when ``business_name`` is sent, their business
(``ServiceProvider``, they are its OWNER) — PRIVATE until an admin approves it for the catalog.
Without a business the account is a kortej partner-to-be: it joins a team from the profile with the
team's 6-digit ID (``/api/v1/service-provider/join-requests/``), the team's OWNER approves.
The app opens the sections of ``provider.categories``.
"""

from decimal import Decimal

from django.conf import settings
from django.db import IntegrityError, transaction
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts import bot_protection, phone_verification
from apps.accounts.access import AccessNote
from apps.accounts.auth_views import X_CLIENT, PublicAuthView, is_mobile
from apps.accounts.features import ensure_feature
from apps.accounts.models import OtpPurpose, Role, User
from apps.accounts.serializers import (
    DUPLICATE_PHONE,
    MeSerializer,
    PhoneNumberField,
    TokenPairSerializer,
    ensure_phone_free,
    run_password_validators,
)
from apps.accounts.tokens import issue_tokens
from apps.audit.services import AuditAction, record

from . import services
from .models import DECOR_CATEGORIES, Region, ServiceCategory, ServiceProvider


class ProviderRegisterSerializer(serializers.Serializer):
    phone_number = PhoneNumberField()
    code = serializers.RegexField(
        r"^\d{6}$",
        required=False,
        help_text="SMS orqali kelgan 6 xonali kod (PROVIDER_SIGNUP_SMS_REQUIRED yoqilganda majburiy).",
    )
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    first_name = serializers.CharField(max_length=100)
    last_name = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    business_name = serializers.CharField(
        max_length=150,
        required=False,
        allow_blank=True,
        default="",
        help_text="Biznes nomi. Bo'sh — faqat hisob (keyin guruhga ID orqali qo'shiladi).",
    )
    category = serializers.ChoiceField(
        choices=ServiceCategory.choices, required=False, help_text="Asosiy yo'nalish (biznes ochilsa majburiy)."
    )
    extra_category = serializers.ChoiceField(
        choices=ServiceCategory.choices,
        required=False,
        allow_blank=True,
        default="",
        help_text="Dekorator ikkinchi turni ham qilsa (HOME_DECOR + BIRTHDAY_DECOR).",
    )
    region = serializers.ChoiceField(choices=Region.choices, required=False, help_text="Biznes ochilsa majburiy.")
    district = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")

    def validate_phone_number(self, value):
        return ensure_phone_free(value)

    def validate_business_name(self, value):
        return " ".join(value.split())

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": ["Parollar mos kelmadi."]})
        run_password_validators(attrs["password"], User(phone_number=attrs["phone_number"]))
        if settings.PROVIDER_SIGNUP_SMS_REQUIRED and not attrs.get("code"):
            raise serializers.ValidationError({"code": ["SMS kodni kiriting."]})
        if attrs["business_name"]:
            missing = {f: ["Biznes ochish uchun majburiy."] for f in ("category", "region") if not attrs.get(f)}
            if missing:
                raise serializers.ValidationError(missing)
        extra = attrs.get("extra_category") or ""
        if extra and (
            attrs.get("category") not in DECOR_CATEGORIES or extra not in DECOR_CATEGORIES or extra == attrs["category"]
        ):
            raise serializers.ValidationError(
                {"extra_category": ["Faqat uy dekoratsiyasi va tug'ilgan kun dekoratsiyasi birlashadi."]}
            )
        attrs["extra_category"] = extra
        return attrs


class RegisteredProviderSerializer(serializers.ModelSerializer):
    categories = serializers.ListField(child=serializers.ChoiceField(choices=ServiceCategory.choices))

    class Meta:
        model = ServiceProvider
        fields = ["id", "name", "category", "extra_category", "categories", "publication_status"]
        read_only_fields = fields


class ProviderRegisteredSerializer(TokenPairSerializer):
    provider = RegisteredProviderSerializer(allow_null=True, help_text="Biznes ochilmagan bo'lsa null.")


class ProviderRegisterView(PublicAuthView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"
    access_notes = {
        "*": AccessNote(
            conditions=(
                "PROVIDER_SIGNUP_SMS_REQUIRED yoqilganda: avval `POST /api/v1/auth/phone/otp/` bilan kod olinadi",
                "Yaratilgan hisob roli har doim SERVICE_PROVIDER",
                "business_name yuborilsa biznes PRIVATE holatda yaratiladi — katalogga admin tasdiqlagach chiqadi",
                "Tokenlar faqat `X-Client: mobile` uchun qaytariladi",
                "Bot himoyasi yoqilgan bo'lsa bot-token sarlavhasi talab qilinadi",
            )
        )
    }

    @extend_schema(
        tags=["auth"],
        summary="Xizmat ko'rsatuvchi ro'yxatdan o'tishi (SMS kod bilan)",
        description=(
            "Kortej / uy dekoratsiyasi / tug'ilgan kun dekoratsiyasi ilovasi uchun. SERVICE_PROVIDER hisobi "
            "va (`business_name` yuborilsa) uning biznesi yaratiladi; biznes admin tasdiqlaguncha katalogda "
            "ko'rinmaydi. Biznessiz hisob keyin guruhga 6 xonali ID orqali qo'shiladi. SMS kod hozircha "
            "o'chirilgan (`PROVIDER_SIGNUP_SMS_REQUIRED`)."
        ),
        parameters=[X_CLIENT],
        request=ProviderRegisterSerializer,
        responses={201: ProviderRegisteredSerializer},
    )
    def post(self, request):
        ensure_feature(request, self)
        bot_protection.verify(request)
        serializer = ProviderRegisterSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        sms_required = settings.PROVIDER_SIGNUP_SMS_REQUIRED
        challenge = None
        if sms_required:  # outside the transaction: a wrong code's attempt counter must stay counted
            challenge = phone_verification.check_code(data["phone_number"], OtpPurpose.REGISTER_PROVIDER, data["code"])
        provider = None
        try:
            with transaction.atomic():
                if challenge is not None:
                    phone_verification.consume(challenge)
                user = User.objects.create_user(
                    phone_number=data["phone_number"],
                    password=data["password"],
                    role=Role.SERVICE_PROVIDER,
                    first_name=data["first_name"].strip(),
                    last_name=data["last_name"].strip(),
                )
                if challenge is not None:
                    phone_verification.mark_verified(user)
                record(request, AuditAction.REGISTER, user, actor=user)
                if data["business_name"]:
                    request.user = user  # the provider's audit entry is the new owner's
                    provider = services.create_provider(
                        request,
                        user,
                        name=data["business_name"],
                        category=data["category"],
                        extra_category=data["extra_category"],
                        region=data["region"],
                        district=data["district"].strip(),
                        phone_number=data["phone_number"],
                        base_price=Decimal("0"),
                    )
        except IntegrityError:  # lost a race against a concurrent sign-up with the same number
            raise serializers.ValidationError({"phone_number": [DUPLICATE_PHONE]}) from None
        payload = {
            "user": MeSerializer(user, context={"request": request}).data,
            "provider": RegisteredProviderSerializer(provider).data if provider else None,
        }
        if is_mobile(request):
            payload.update(issue_tokens(user))
        return Response(payload, status=status.HTTP_201_CREATED)
