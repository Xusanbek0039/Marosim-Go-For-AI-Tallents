from drf_spectacular.utils import OpenApiExample, extend_schema_field, extend_schema_serializer
from rest_framework import serializers

from apps.accounts.models import Role, User
from apps.accounts.serializers import PhoneNumberField
from apps.reviews.models import TargetKind
from apps.reviews.serializers import StatsSerializer
from apps.reviews.services import empty_stats, stats_map
from apps.subscriptions.badges import PaidBadgeSerializer

from . import services
from .models import (
    DECOR_CATEGORIES,
    BookingStatus,
    CarFeature,
    KortejCar,
    MembershipRole,
    ProviderImage,
    ProviderJoinRequest,
    ProviderMembership,
    PublicationStatus,
    ServiceBooking,
    ServiceCategory,
    ServiceEventType,
    ServicePackage,
    ServiceProvider,
)

MAX_PRICE = 10**11
MAX_INCLUDES = 20


class ProviderImageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProviderImage
        fields = ["id", "image", "position", "created_at"]
        read_only_fields = fields


class ProviderImageUploadSerializer(serializers.Serializer):
    image = serializers.ImageField(help_text="JPG / PNG / WEBP, 5 MB gacha. WEBP'ga qayta kodlanadi, EXIF o'chiriladi.")


def _clean_text(value: str) -> str:
    return " ".join(value.split())


# ---------------------------------------------------------- packages / cars
class ServicePackageSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False, allow_null=True)
    includes = serializers.ListField(
        child=serializers.CharField(max_length=120), max_length=MAX_INCLUDES, required=False
    )

    class Meta:
        model = ServicePackage
        fields = [
            "id",
            "name",
            "description",
            "price",
            "price_unit",
            "min_hours",
            "includes",
            "image",
            "is_active",
            "position",
            "category",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {
            "description": {"required": False, "allow_blank": True},
            "category": {
                "required": False,
                "help_text": "Paket qaysi tur uchun (xizmatning turlaridan biri); bo'sh — barcha turlar uchun.",
            },
            "price": {"min_value": 0, "max_value": MAX_PRICE},
            "min_hours": {"min_value": 1, "max_value": 24},
            "position": {"max_value": 1000},
        }

    def validate_name(self, value: str) -> str:
        value = _clean_text(value)
        if not value:
            raise serializers.ValidationError("Paket nomi kiritilishi shart.")
        return value

    def validate_includes(self, value: list) -> list:
        return [line for line in (_clean_text(v) for v in value) if line]

    def validate_image(self, value):
        return services.processed_image(value, max_side=1280) if value else value


class CarFeaturesField(serializers.ListField):
    """``CarFeature`` codes; duplicates are dropped, order kept."""

    def __init__(self, **kwargs):
        kwargs.setdefault("child", serializers.ChoiceField(choices=CarFeature.choices))
        kwargs.setdefault("max_length", len(CarFeature.values))
        kwargs.setdefault("required", False)
        kwargs.setdefault("help_text", "Mashina imkoniyatlari: " + ", ".join(CarFeature.values))
        super().__init__(**kwargs)

    def to_internal_value(self, data):
        return list(dict.fromkeys(super().to_internal_value(data)))


class KortejCarSerializer(serializers.ModelSerializer):
    image = serializers.ImageField(required=False, allow_null=True)
    features = CarFeaturesField()
    owner_name = serializers.SerializerMethodField(help_text="Mashina egasi (guruh a'zosi)")
    can_edit = serializers.SerializerMethodField(help_text="Joriy foydalanuvchi bu mashinani tahrirlay oladimi")

    class Meta:
        model = KortejCar
        fields = [
            "id",
            "owner_name",
            "can_edit",
            "brand",
            "model",
            "color",
            "year",
            "seats",
            "hourly_price",
            "min_hours",
            "with_driver",
            "decoration_included",
            "features",
            "image",
            "is_active",
            "position",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["id", "created_at", "updated_at"]
        extra_kwargs = {
            "color": {"required": False, "allow_blank": True},
            "year": {"min_value": 1950, "max_value": 2100},
            "seats": {"min_value": 1, "max_value": 60},
            "hourly_price": {"min_value": 0, "max_value": MAX_PRICE},
            "min_hours": {"min_value": 1, "max_value": 24},
            "position": {"max_value": 1000},
        }

    def get_owner_name(self, car) -> str:
        return car.owner.full_name if car.owner_id and car.owner else ""

    def get_can_edit(self, car) -> bool:
        request = self.context.get("request")
        user = getattr(request, "user", None)
        return bool(user and user.is_authenticated and services.can_manage_car(user, car.provider, car))

    def validate_brand(self, value: str) -> str:
        value = _clean_text(value)
        if not value:
            raise serializers.ValidationError("Markasi kiritilishi shart.")
        return value

    def validate_model(self, value: str) -> str:
        value = _clean_text(value)
        if not value:
            raise serializers.ValidationError("Modeli kiritilishi shart.")
        return value

    def validate_image(self, value):
        return services.processed_image(value, max_side=1280) if value else value


# ----------------------------------------------------------------- provider
@extend_schema_serializer(
    examples=[
        OpenApiExample(
            "Kortej xizmatini yaratish",
            value={
                "name": "Oq limuzin kortej",
                "category": "KORTEJ",
                "region": "TASHKENT_CITY",
                "district": "Yunusobod",
                "phone_number": "+998901234567",
                "base_price": "600000.00",
                "daily_capacity": 2,
            },
            request_only=True,
        )
    ]
)
class OwnerProviderSerializer(PaidBadgeSerializer, serializers.ModelSerializer):
    """A provider as seen by its own members. ``is_active`` / ``publication_status`` are read-only here."""

    phone_number = PhoneNumberField(required=False, allow_blank=True)
    cover_image = serializers.ImageField(required=False, allow_null=True)
    images = ProviderImageSerializer(many=True, read_only=True)
    package_count = serializers.SerializerMethodField()
    car_count = serializers.SerializerMethodField()
    membership_role = serializers.SerializerMethodField()
    membership_capabilities = serializers.SerializerMethodField()
    categories = serializers.ListField(
        child=serializers.ChoiceField(choices=ServiceCategory.choices),
        read_only=True,
        help_text="Xizmatning barcha turlari: category + extra_category.",
    )

    class Meta:
        model = ServiceProvider
        fields = [
            "is_verified",
            "id",
            "name",
            "category",
            "extra_category",
            "categories",
            "join_code",
            "description",
            "address",
            "region",
            "district",
            "phone_number",
            "cover_image",
            "base_price",
            "currency",
            "daily_capacity",
            "is_active",
            "publication_status",
            "images",
            "package_count",
            "car_count",
            "membership_role",
            "membership_capabilities",
            "created_at",
            "updated_at",
        ]
        read_only_fields = [
            "id",
            "join_code",
            "currency",
            "is_active",
            "publication_status",
            "created_at",
            "updated_at",
        ]
        extra_kwargs = {
            "description": {"required": False, "allow_blank": True},
            "address": {"required": False, "allow_blank": True},
            "extra_category": {
                "required": False,
                "help_text": (
                    "Dekorator ikkinchi turni ham taklif qilsa: HOME_DECOR + BIRTHDAY_DECOR. "
                    "Kortej bilan birlashmaydi; bo'sh — faqat bitta tur."
                ),
            },
            "base_price": {"min_value": 0, "max_value": MAX_PRICE},
            "daily_capacity": {"min_value": 1, "max_value": 50},
        }

    # ------------------------------------------------------------ read side
    def _membership(self, provider):
        cache = self.context.get("_memberships")
        if cache is None:
            user = self.context["request"].user
            cache = self.context["_memberships"] = {m.provider_id: m for m in services.active_memberships(user)}
        return cache.get(provider.pk)

    def get_package_count(self, provider) -> int:
        return sum(1 for p in provider.packages.all() if p.deleted_at is None)

    def get_car_count(self, provider) -> int:
        return sum(1 for c in provider.cars.all() if c.deleted_at is None)

    @extend_schema_field(serializers.ChoiceField(choices=MembershipRole.choices, allow_null=True))
    def get_membership_role(self, provider):
        membership = self._membership(provider)
        return membership.role if membership else None

    @extend_schema_field(serializers.ListField(child=serializers.CharField()))
    def get_membership_capabilities(self, provider):
        return sorted(services.capabilities_of(self._membership(provider), provider))

    # ----------------------------------------------------------- write side
    def validate_name(self, value: str) -> str:
        value = _clean_text(value)
        if not value:
            raise serializers.ValidationError("Nomi kiritilishi shart.")
        return value

    def validate_district(self, value: str) -> str:
        return _clean_text(value)

    def validate_address(self, value: str) -> str:
        return value.strip()

    def validate_description(self, value: str) -> str:
        return value.strip()

    def validate_cover_image(self, value):
        return services.processed_image(value, field="cover_image") if value else value

    def validate_category(self, value):
        if self.instance is not None and value != self.instance.category:
            has_cars = self.instance.cars.filter(deleted_at__isnull=True).exists()
            if self.instance.category == ServiceCategory.KORTEJ and has_cars:
                raise serializers.ValidationError("Mashinalari bor kortej xizmatining turini o'zgartirib bo'lmaydi.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        instance = self.instance
        category = attrs.get("category", instance.category if instance else None)
        extra = attrs.get("extra_category", instance.extra_category if instance else "")
        if "category" in attrs and category not in DECOR_CATEGORIES and "extra_category" not in attrs:
            extra = attrs["extra_category"] = ""  # leaving decor drops the second decor kind
        if extra:
            if category not in DECOR_CATEGORIES or extra not in DECOR_CATEGORIES:
                raise serializers.ValidationError(
                    {"extra_category": ["Faqat uy dekoratsiyasi va tug'ilgan kun dekoratsiyasi birlashadi."]}
                )
            if extra == category:
                raise serializers.ValidationError({"extra_category": ["Asosiy turdan farqli bo'lishi kerak."]})
        if instance is not None:
            offered = {category, extra} - {""}
            orphan = (
                instance.packages.filter(deleted_at__isnull=True)
                .exclude(category="")
                .exclude(category__in=offered)
                .exists()
            )
            if orphan:
                raise serializers.ValidationError(
                    {"extra_category": ["Bu turga bog'langan paketlar bor — avval paketlarni o'zgartiring."]}
                )
        return attrs


# ------------------------------------------------------------- members
class ProviderMemberUserSerializer(serializers.Serializer):
    """A colleague as other provider members see them: no JSHSHIR, email or address."""

    id = serializers.UUIDField(read_only=True)
    full_name = serializers.CharField(read_only=True)
    phone_number = serializers.CharField(read_only=True)


class ProviderMemberSerializer(serializers.ModelSerializer):
    user = ProviderMemberUserSerializer(read_only=True)

    class Meta:
        model = ProviderMembership
        fields = ["id", "user", "role", "is_active", "created_at", "updated_at"]
        read_only_fields = fields


class ProviderMemberCreateSerializer(serializers.Serializer):
    phone_number = PhoneNumberField(help_text="Faol SERVICE_PROVIDER hisobining login telefon raqami.")
    role = serializers.ChoiceField(choices=MembershipRole.choices)


class ProviderMemberUpdateSerializer(serializers.Serializer):
    role = serializers.ChoiceField(choices=MembershipRole.choices, required=False)
    is_active = serializers.BooleanField(required=False)


# ---------------------------------------------------- join requests / leadership
class JoinRequestCreateSerializer(serializers.Serializer):
    code = serializers.RegexField(r"^\d{6}$", help_text="Guruhning 6 xonali ID raqami.")


class _JoinProviderSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    category = serializers.ChoiceField(choices=ServiceCategory.choices)


class MyJoinRequestSerializer(serializers.ModelSerializer):
    """A request as its author sees it."""

    provider = _JoinProviderSerializer(read_only=True)

    class Meta:
        model = ProviderJoinRequest
        fields = ["id", "provider", "status", "role", "decided_at", "created_at"]
        read_only_fields = fields


class ProviderJoinRequestSerializer(serializers.ModelSerializer):
    """A request as the team's OWNER sees it."""

    user = ProviderMemberUserSerializer(read_only=True)

    class Meta:
        model = ProviderJoinRequest
        fields = ["id", "user", "status", "role", "decided_at", "created_at"]
        read_only_fields = fields


#: Roles a member may hold besides OWNER (one named enum in the OpenAPI schema: ``ServiceMemberRoleEnum``).
NON_OWNER_ROLES = [(r, label) for r, label in MembershipRole.choices if r != MembershipRole.OWNER]


class JoinRequestApproveSerializer(serializers.Serializer):
    role = serializers.ChoiceField(
        choices=NON_OWNER_ROLES,
        required=False,
        default=MembershipRole.VIEWER,
        help_text="Qo'shilgan a'zoning roli (standart: VIEWER).",
    )


class JoinCodeSerializer(serializers.Serializer):
    join_code = serializers.CharField()


class TransferOwnershipSerializer(serializers.Serializer):
    membership_id = serializers.UUIDField(help_text="Boshqaruv o'tkaziladigan faol a'zoning membership id'si.")
    my_new_role = serializers.ChoiceField(
        choices=NON_OWNER_ROLES,
        required=False,
        default=MembershipRole.MANAGER,
        help_text="O'tkazgandan keyin sizning rolingiz.",
    )


# ------------------------------------------------------------- admin panel
class ProviderOwnerBriefSerializer(serializers.Serializer):
    membership_id = serializers.UUIDField(source="id")
    user_id = serializers.UUIDField(source="user.id")
    full_name = serializers.CharField(source="user.full_name")
    phone_number = serializers.CharField(source="user.phone_number")
    role = serializers.ChoiceField(choices=MembershipRole.choices)
    is_active = serializers.BooleanField()


class AdminProviderSerializer(OwnerProviderSerializer):
    """A provider in the Super Admin / Admin panel: everything, incl. block and publication status.

    Changing ``publication_status`` additionally needs ``services.publish`` (checked in the view).
    """

    owner_id = serializers.PrimaryKeyRelatedField(
        queryset=User.objects.filter(role=Role.SERVICE_PROVIDER, is_active=True, deleted_at__isnull=True),
        write_only=True,
        required=False,
        help_text="Yaratishda majburiy: xizmat egasi (faol SERVICE_PROVIDER hisobi).",
    )
    members = serializers.SerializerMethodField()

    class Meta(OwnerProviderSerializer.Meta):
        fields = [
            f for f in OwnerProviderSerializer.Meta.fields if f not in ("membership_role", "membership_capabilities")
        ] + ["owner_id", "members"]
        read_only_fields = ["id", "currency", "created_at", "updated_at"]

    @extend_schema_field(ProviderOwnerBriefSerializer(many=True))
    def get_members(self, provider):
        return ProviderOwnerBriefSerializer(list(provider.memberships.all()), many=True).data

    def validate_publication_status(self, value):
        if value not in PublicationStatus.values:
            raise serializers.ValidationError("Noma'lum holat.")
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if self.instance is None and "owner_id" not in attrs:
            raise serializers.ValidationError({"owner_id": ["Xizmat egasini tanlang."]})
        return attrs


# ------------------------------------------------------------ bookings
class _ServicePackageBriefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    price_unit = serializers.CharField()


class _KortejCarBriefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    brand = serializers.CharField()
    model = serializers.CharField()
    color = serializers.CharField()
    features = serializers.ListField(child=serializers.ChoiceField(choices=CarFeature.choices))


class _ServiceRequesterSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone_number = serializers.CharField()


class ProviderBookingSerializer(serializers.ModelSerializer):
    """An order as the provider sees it: incl. the couple's contact and the internal note."""

    package = _ServicePackageBriefSerializer(read_only=True, allow_null=True)
    cars = _KortejCarBriefSerializer(many=True, read_only=True)
    requester = _ServiceRequesterSerializer(read_only=True, allow_null=True)

    class Meta:
        model = ServiceBooking
        fields = [
            "id",
            "package",
            "cars",
            "cars_needed",
            "required_features",
            "date",
            "start_time",
            "hours",
            "status",
            "source",
            "event_type",
            "requester",
            "contact_name",
            "contact_phone",
            "address",
            "note",
            "provider_note",
            "quoted_price",
            "currency",
            "decided_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class ProviderBookingCreateSerializer(serializers.Serializer):
    date = serializers.DateField()
    status = serializers.ChoiceField(
        choices=[BookingStatus.CONFIRMED, BookingStatus.BLOCKED],
        default=BookingStatus.CONFIRMED,
        help_text="CONFIRMED — xizmatning o'z mijozi; BLOCKED — kun yopiq (dam olish, band…).",
    )
    package = serializers.UUIDField(required=False, allow_null=True)
    cars = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=30)
    cars_needed = serializers.IntegerField(min_value=1, max_value=60, required=False, allow_null=True)
    required_features = CarFeaturesField()
    start_time = serializers.TimeField(required=False, allow_null=True)
    hours = serializers.IntegerField(min_value=1, max_value=24, required=False, allow_null=True)
    event_type = serializers.ChoiceField(choices=ServiceEventType.choices, required=False)
    contact_name = serializers.CharField(max_length=150, required=False, allow_blank=True)
    contact_phone = PhoneNumberField(required=False, allow_blank=True)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    provider_note = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class ProviderBookingUpdateSerializer(serializers.ModelSerializer):
    contact_phone = PhoneNumberField(required=False, allow_blank=True)

    class Meta:
        model = ServiceBooking
        fields = ["event_type", "start_time", "contact_name", "contact_phone", "address", "provider_note"]


class ServiceBookingDecisionSerializer(serializers.Serializer):
    provider_note = serializers.CharField(max_length=1000, required=False, allow_blank=True)


class ProviderCalendarSerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    daily_capacity = serializers.IntegerField()
    bookings = ProviderBookingSerializer(many=True)


# -------------------------------------------------------------- public
class PublicProviderSerializer(PaidBadgeSerializer, serializers.ModelSerializer):
    """What anyone may see about an approved provider — the business, never its customers."""

    images = ProviderImageSerializer(many=True, read_only=True)
    categories = serializers.ListField(child=serializers.ChoiceField(choices=ServiceCategory.choices), read_only=True)
    stats = serializers.SerializerMethodField()

    class Meta:
        model = ServiceProvider
        fields = [
            "stats",
            "is_verified",
            "id",
            "name",
            "category",
            "extra_category",
            "categories",
            "description",
            "address",
            "region",
            "district",
            "phone_number",
            "cover_image",
            "base_price",
            "currency",
            "images",
        ]
        read_only_fields = fields

    @extend_schema_field(StatsSerializer)
    def get_stats(self, provider) -> dict:
        """Rating / likes; the list view passes a precomputed ``stats`` map in the context (no N+1)."""
        stats = self.context.get("stats")
        if stats is None:
            stats = stats_map(TargetKind.SERVICE, [provider.pk])
        return stats.get(provider.pk, empty_stats())


class PublicPackageSerializer(serializers.ModelSerializer):
    class Meta:
        model = ServicePackage
        fields = ["id", "name", "description", "price", "price_unit", "min_hours", "includes", "image", "category"]
        read_only_fields = fields


class PublicCarSerializer(serializers.ModelSerializer):
    features = serializers.ListField(child=serializers.ChoiceField(choices=CarFeature.choices), read_only=True)

    class Meta:
        model = KortejCar
        fields = [
            "id",
            "brand",
            "model",
            "color",
            "year",
            "seats",
            "hourly_price",
            "min_hours",
            "with_driver",
            "decoration_included",
            "features",
            "image",
        ]
        read_only_fields = fields


class PublicProviderDetailSerializer(serializers.Serializer):
    provider = PublicProviderSerializer()
    packages = PublicPackageSerializer(many=True)
    cars = PublicCarSerializer(many=True)


class ProviderAvailabilitySerializer(serializers.Serializer):
    date_from = serializers.DateField()
    date_to = serializers.DateField()
    days = serializers.DictField(
        child=serializers.DictField(),
        help_text=(
            "{YYYY-MM-DD: {remaining: bo'sh buyurtma o'rni, busy_cars: [band mashina id'lari]}} — "
            "yopiq, to'lgan yoki o'tgan kunlar ro'yxatda yo'q."
        ),
    )


class QuoteRequestSerializer(serializers.Serializer):
    package = serializers.UUIDField(required=False, allow_null=True)
    cars = serializers.ListField(child=serializers.UUIDField(), required=False, max_length=30)
    cars_needed = serializers.IntegerField(min_value=1, max_value=60, required=False, allow_null=True)
    required_features = CarFeaturesField()
    hours = serializers.IntegerField(min_value=1, max_value=24, required=False, allow_null=True)


class QuoteSerializer(serializers.Serializer):
    hours = serializers.IntegerField(allow_null=True)
    price = serializers.DecimalField(max_digits=14, decimal_places=2)
    currency = serializers.CharField()


# ----------------------------------------------------- my (couple) bookings
class _ServiceProviderBriefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    category = serializers.CharField()
    address = serializers.CharField()
    phone_number = serializers.CharField()


class MyServiceBookingSerializer(serializers.ModelSerializer):
    provider = _ServiceProviderBriefSerializer(read_only=True)
    package = _ServicePackageBriefSerializer(read_only=True, allow_null=True)
    cars = _KortejCarBriefSerializer(many=True, read_only=True)

    class Meta:
        model = ServiceBooking
        fields = [
            "id",
            "provider",
            "package",
            "cars",
            "cars_needed",
            "required_features",
            "date",
            "start_time",
            "hours",
            "status",
            "event_type",
            "contact_phone",
            "address",
            "note",
            "quoted_price",
            "currency",
            "decided_at",
            "created_at",
        ]
        read_only_fields = fields


class MyServiceBookingCreateSerializer(serializers.Serializer):
    provider = serializers.UUIDField()
    date = serializers.DateField()
    package = serializers.UUIDField(required=False, allow_null=True)
    cars = serializers.ListField(
        child=serializers.UUIDField(), required=False, max_length=30, help_text="Faqat kortej: mashina id'lari."
    )
    cars_needed = serializers.IntegerField(
        min_value=1,
        max_value=60,
        required=False,
        allow_null=True,
        help_text="Faqat kortej: nechta mashina kerak (qaysilari chiqishini guruh hal qiladi).",
    )
    required_features = CarFeaturesField(help_text="Faqat kortej: kerakli imkoniyatlar (SIREN, BEACON…).")
    start_time = serializers.TimeField(required=False, allow_null=True)
    hours = serializers.IntegerField(
        min_value=1, max_value=24, required=False, allow_null=True, help_text="Soatbay paket / mashinalar uchun."
    )
    event_type = serializers.ChoiceField(choices=ServiceEventType.choices, required=False)
    contact_phone = PhoneNumberField(required=False, allow_blank=True)
    address = serializers.CharField(max_length=255, required=False, allow_blank=True)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True)
