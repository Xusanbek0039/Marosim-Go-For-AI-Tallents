"""Self sign-up of a service provider from the mobile app: one SMS code, then account + business.

User decision 2026-12-13: one app for kortej and decor. On sign-up the person picks the direction
(KORTEJ / HOME_DECOR / BIRTHDAY_DECOR, a decorator may take both decor kinds), confirms the phone
with one SMS code (``POST /api/v1/auth/phone/otp/`` purpose ``REGISTER_PROVIDER``) and gets at once

* a SERVICE_PROVIDER account with a verified phone, and
* their business (``ServiceProvider``) as its OWNER — PRIVATE until an admin approves it for the
  catalog (the existing publication workflow), so nobody reaches couples without that review.

The app then opens the sections of ``provider.categories``.
"""

from decimal import Decimal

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
    code = serializers.RegexField(r"^\d{6}$", help_text="SMS orqali kelgan 6 xonali kod.")
    password = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    password_confirm = serializers.CharField(write_only=True, trim_whitespace=False, max_length=128)
    first_name = serializers.CharField(max_length=100)
    last_name = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")
    business_name = serializers.CharField(max_length=150, help_text="Biznes nomi (katalogda ko'rinadi).")
    category = serializers.ChoiceField(choices=ServiceCategory.choices, help_text="Asosiy yo'nalish.")
    extra_category = serializers.ChoiceField(
        choices=ServiceCategory.choices,
        required=False,
        allow_blank=True,
        default="",
        help_text="Dekorator ikkinchi turni ham qilsa (HOME_DECOR + BIRTHDAY_DECOR).",
    )
    region = serializers.ChoiceField(choices=Region.choices)
    district = serializers.CharField(max_length=100, required=False, allow_blank=True, default="")

    def validate_phone_number(self, value):
        return ensure_phone_free(value)

    def validate_business_name(self, value):
        value = " ".join(value.split())
        if not value:
            raise serializers.ValidationError("Biznes nomi kiritilishi shart.")
        return value

    def validate(self, attrs):
        if attrs["password"] != attrs["password_confirm"]:
            raise serializers.ValidationError({"password_confirm": ["Parollar mos kelmadi."]})
        run_password_validators(attrs["password"], User(phone_number=attrs["phone_number"]))
        extra = attrs.get("extra_category") or ""
        if extra and (
            attrs["category"] not in DECOR_CATEGORIES or extra not in DECOR_CATEGORIES or extra == attrs["category"]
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
    provider = RegisteredProviderSerializer()


class ProviderRegisterView(PublicAuthView):
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "register"
    access_notes = {
        "*": AccessNote(
            conditions=(
                "Avval `POST /api/v1/auth/phone/otp/` (purpose=REGISTER_PROVIDER) bilan kod olinadi",
                "Yaratilgan hisob roli har doim SERVICE_PROVIDER, telefon tasdiqlangan",
                "Biznes PRIVATE holatda yaratiladi — katalogga admin tasdiqlagach chiqadi",
                "Tokenlar faqat `X-Client: mobile` uchun qaytariladi",
                "Bot himoyasi yoqilgan bo'lsa bot-token sarlavhasi talab qilinadi",
            )
        )
    }

    @extend_schema(
        tags=["auth"],
        summary="Xizmat ko'rsatuvchi ro'yxatdan o'tishi (SMS kod bilan)",
        description=(
            "Kortej / uy dekoratsiyasi / tug'ilgan kun dekoratsiyasi ilovasi uchun. Bitta SMS kod bilan "
            "SERVICE_PROVIDER hisobi va uning biznesi (yo'nalishi bilan) yaratiladi. Biznes admin "
            "tasdiqlaguncha katalogda ko'rinmaydi. Ilova bo'limlarni `provider.categories` bo'yicha ochadi."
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
        # Outside the transaction: a wrong code's attempt counter must stay counted.
        challenge = phone_verification.check_code(data["phone_number"], OtpPurpose.REGISTER_PROVIDER, data["code"])
        try:
            with transaction.atomic():
                phone_verification.consume(challenge)
                user = User.objects.create_user(
                    phone_number=data["phone_number"],
                    password=data["password"],
                    role=Role.SERVICE_PROVIDER,
                    first_name=data["first_name"].strip(),
                    last_name=data["last_name"].strip(),
                )
                phone_verification.mark_verified(user)
                record(request, AuditAction.REGISTER, user, actor=user)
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
            "provider": RegisteredProviderSerializer(provider).data,
        }
        if is_mobile(request):
            payload.update(issue_tokens(user))
        return Response(payload, status=status.HTTP_201_CREATED)
