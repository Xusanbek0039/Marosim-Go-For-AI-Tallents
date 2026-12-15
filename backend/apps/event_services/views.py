"""Provider-side endpoints (``/api/v1/service-provider/providers/вЂ¦``) вЂ” cabinet and mobile REST API.

Row scope lives in ``services.providers_for`` and is applied in ``get_queryset``: a provider without
an active membership of the caller is a 404, never a 403. Writes additionally need the matching
membership capability (``services.ensure_capability``).

``ProviderResourcesMixin`` holds the packages / cars / gallery / calendar / bookings actions shared
with the admin panel (``admin_views``); each side decides access in ``require``.
"""

from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from apps.accounts.access import AccessNote
from apps.audit.services import AuditAction, record
from apps.backup.models import Notification
from apps.backup.views import NotificationSerializer

from . import booking as booking_rules
from . import services
from .models import (
    OPEN_STATUSES,
    BookingStatus,
    Capability,
    JoinRequestStatus,
    KortejCar,
    ProviderImage,
    ProviderJoinRequest,
    ProviderMembership,
    ServicePackage,
    ServiceProvider,
)
from .permissions import IsServiceProviderAccount
from .serializers import (
    JoinCodeSerializer,
    JoinRequestApproveSerializer,
    JoinRequestCreateSerializer,
    KortejCarSerializer,
    MyJoinRequestSerializer,
    OwnerProviderSerializer,
    ProviderBookingCreateSerializer,
    ProviderBookingSerializer,
    ProviderBookingUpdateSerializer,
    ProviderCalendarSerializer,
    ProviderImageSerializer,
    ProviderImageUploadSerializer,
    ProviderJoinRequestSerializer,
    ProviderMemberCreateSerializer,
    ProviderMemberSerializer,
    ProviderMemberUpdateSerializer,
    ServiceBookingDecisionSerializer,
    ServicePackageSerializer,
    TransferOwnershipSerializer,
)

PROVIDER_SCOPE = "Faqat so'rovchi faol a'zo (ProviderMembership) bo'lgan, o'chirilmagan xizmatlar; boshqalari 404."
BLOCKED = "Admin bloklagan xizmat (is_active=false) a'zolar uchun faqat o'qiladi."
UUID_RE = "[0-9a-fA-F-]{36}"


def _needs(capability: str) -> str:
    return f"A'zolik roli `{capability}` imkoniyatiga ega bo'lishi shart (OWNER / MANAGER / VIEWER)."


def booking_capability(entry_status: str) -> str:
    return Capability.MANAGE_SCHEDULE if entry_status == BookingStatus.BLOCKED else Capability.MANAGE_BOOKINGS


class ProviderResourcesMixin:
    """Packages, cars, gallery, calendar and bookings of one provider (``self.get_object()``)."""

    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def require(self, request, provider: ServiceProvider, capability: str) -> None:  # pragma: no cover
        raise NotImplementedError

    def require_car(self, request, provider: ServiceProvider, car=None) -> None:
        """Adding / changing a car. Default: the MANAGE_PACKAGES capability (panel: its own rights)."""
        self.require(request, provider, Capability.MANAGE_PACKAGES)

    # ----------------------------------------------------------- packages
    @extend_schema(summary="Xizmat paketlari", responses=ServicePackageSerializer(many=True))
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def packages(self, request, pk=None):
        provider = self.get_object()
        rows = provider.packages.filter(deleted_at__isnull=True)
        return Response(ServicePackageSerializer(rows, many=True, context={"request": request}).data)

    @extend_schema(
        summary="Paket qo'shish", request=ServicePackageSerializer, responses={201: ServicePackageSerializer}
    )
    @packages.mapping.post
    def add_package(self, request, pk=None):
        provider = self.get_object()
        self.require(request, provider, Capability.MANAGE_PACKAGES)
        serializer = ServicePackageSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        package = services.save_package(request, serializer, provider)
        data = ServicePackageSerializer(package, context={"request": request}).data
        return Response(data, status=status.HTTP_201_CREATED)

    def _package(self, provider, package_id):
        return get_object_or_404(ServicePackage, pk=package_id, provider=provider, deleted_at__isnull=True)

    @extend_schema(summary="Paketni tahrirlash", request=ServicePackageSerializer, responses=ServicePackageSerializer)
    @action(
        detail=True,
        methods=["patch"],
        url_path=rf"packages/(?P<package_id>{UUID_RE})",
        url_name="package",
        filter_backends=[],
    )
    def update_package(self, request, pk=None, package_id=None):
        provider = self.get_object()
        package = self._package(provider, package_id)
        self.require(request, provider, Capability.MANAGE_PACKAGES)
        serializer = ServicePackageSerializer(package, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        package = services.save_package(request, serializer, provider)
        return Response(ServicePackageSerializer(package, context={"request": request}).data)

    @extend_schema(summary="Paketni o'chirish", responses={204: None})
    @update_package.mapping.delete
    def delete_package(self, request, pk=None, package_id=None):
        provider = self.get_object()
        package = self._package(provider, package_id)
        self.require(request, provider, Capability.MANAGE_PACKAGES)
        services.delete_package(request, package)
        return Response(status=status.HTTP_204_NO_CONTENT)

    # --------------------------------------------------------------- cars
    @extend_schema(summary="Kortej mashinalari", responses=KortejCarSerializer(many=True))
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def cars(self, request, pk=None):
        provider = self.get_object()
        rows = provider.cars.filter(deleted_at__isnull=True).select_related("owner", "provider")
        return Response(KortejCarSerializer(rows, many=True, context={"request": request}).data)

    @extend_schema(summary="Mashina qo'shish", request=KortejCarSerializer, responses={201: KortejCarSerializer})
    @cars.mapping.post
    def add_car(self, request, pk=None):
        provider = self.get_object()
        self.require_car(request, provider)
        serializer = KortejCarSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        car = services.save_car(request, serializer, provider)
        return Response(KortejCarSerializer(car, context={"request": request}).data, status=status.HTTP_201_CREATED)

    def _car(self, provider, car_id):
        return get_object_or_404(KortejCar, pk=car_id, provider=provider, deleted_at__isnull=True)

    @extend_schema(summary="Mashinani tahrirlash", request=KortejCarSerializer, responses=KortejCarSerializer)
    @action(
        detail=True,
        methods=["patch"],
        url_path=rf"cars/(?P<car_id>{UUID_RE})",
        url_name="car",
        filter_backends=[],
    )
    def update_car(self, request, pk=None, car_id=None):
        provider = self.get_object()
        car = self._car(provider, car_id)
        self.require_car(request, provider, car)
        serializer = KortejCarSerializer(car, data=request.data, partial=True, context={"request": request})
        serializer.is_valid(raise_exception=True)
        car = services.save_car(request, serializer, provider)
        return Response(KortejCarSerializer(car, context={"request": request}).data)

    @extend_schema(summary="Mashinani o'chirish", responses={204: None})
    @update_car.mapping.delete
    def delete_car(self, request, pk=None, car_id=None):
        provider = self.get_object()
        car = self._car(provider, car_id)
        self.require_car(request, provider, car)
        services.delete_car(request, car)
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ------------------------------------------------------------ gallery
    @extend_schema(summary="Galereya rasmlari", responses=ProviderImageSerializer(many=True))
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def images(self, request, pk=None):
        provider = self.get_object()
        return Response(ProviderImageSerializer(provider.images.all(), many=True, context={"request": request}).data)

    @extend_schema(
        summary="Galereyaga rasm qo'shish",
        request={"multipart/form-data": ProviderImageUploadSerializer},
        responses={201: ProviderImageSerializer},
    )
    @images.mapping.post
    def add_image(self, request, pk=None):
        provider = self.get_object()
        self.require(request, provider, Capability.EDIT_PROFILE)
        upload = ProviderImageUploadSerializer(data=request.data)
        upload.is_valid(raise_exception=True)
        image = services.add_gallery_image(request, provider, upload.validated_data["image"])
        data = ProviderImageSerializer(image, context={"request": request}).data
        return Response(data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Galereyadan rasmni o'chirish", responses={204: None})
    @action(
        detail=True,
        methods=["delete"],
        url_path=rf"images/(?P<image_id>{UUID_RE})",
        url_name="image",
        filter_backends=[],
    )
    def delete_image(self, request, pk=None, image_id=None):
        provider = self.get_object()
        self.require(request, provider, Capability.EDIT_PROFILE)
        services.delete_gallery_image(request, get_object_or_404(ProviderImage, pk=image_id, provider=provider))
        return Response(status=status.HTTP_204_NO_CONTENT)

    # ----------------------------------------------------------- calendar
    @extend_schema(
        summary="Kalendar: shu oraliqdagi barcha ochiq yozuvlar",
        parameters=[
            OpenApiParameter("from", OpenApiTypes.DATE, required=True),
            OpenApiParameter("to", OpenApiTypes.DATE, required=True, description="Ko'pi bilan 62 kun."),
        ],
        responses=ProviderCalendarSerializer,
    )
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def calendar(self, request, pk=None):
        provider = self.get_object()
        start, end = booking_rules.parse_range(request.query_params)
        rows = booking_rules.provider_bookings(provider).filter(
            date__gte=start, date__lte=end, status__in=OPEN_STATUSES
        )
        data = {"date_from": start, "date_to": end, "daily_capacity": provider.daily_capacity, "bookings": rows}
        return Response(ProviderCalendarSerializer(data).data)

    # ----------------------------------------------------------- bookings
    def _booking(self, provider, booking_id):
        return get_object_or_404(booking_rules.provider_bookings(provider), pk=booking_id)

    @extend_schema(
        summary="Buyurtmalar va so'rovlar",
        parameters=[
            OpenApiParameter("status", str, description="REQUESTED / CONFIRMED / BLOCKED / REJECTED / CANCELLED"),
            OpenApiParameter("from", OpenApiTypes.DATE),
            OpenApiParameter("to", OpenApiTypes.DATE),
        ],
        responses=ProviderBookingSerializer(many=True),
    )
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def bookings(self, request, pk=None):
        rows = booking_rules.provider_bookings(self.get_object())
        params = request.query_params
        if params.get("status") in BookingStatus.values:
            rows = rows.filter(status=params["status"])
        if params.get("from"):
            rows = rows.filter(date__gte=booking_rules.parse_date(params["from"], "from"))
        if params.get("to"):
            rows = rows.filter(date__lte=booking_rules.parse_date(params["to"], "to"))
        rows = rows.order_by("date", "start_time", "created_at")[:500]
        return Response(ProviderBookingSerializer(rows, many=True).data)

    @extend_schema(
        summary="Kalendarga yozuv qo'shish (o'z mijozi yoki yopiq kun)",
        request=ProviderBookingCreateSerializer,
        responses={201: ProviderBookingSerializer},
    )
    @bookings.mapping.post
    def create_booking(self, request, pk=None):
        provider = self.get_object()
        serializer = ProviderBookingCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = dict(serializer.validated_data)
        self.require(request, provider, booking_capability(data["status"]))
        booking = booking_rules.provider_create_entry(request, provider, data.pop("date"), **data)
        return Response(ProviderBookingSerializer(self._booking(provider, booking.pk)).data, status=201)

    @extend_schema(
        summary="Yozuv tafsilotlarini tahrirlash",
        request=ProviderBookingUpdateSerializer,
        responses=ProviderBookingSerializer,
    )
    @action(
        detail=True,
        methods=["patch"],
        url_path=rf"bookings/(?P<booking_id>{UUID_RE})",
        url_name="booking",
        filter_backends=[],
    )
    def update_booking(self, request, pk=None, booking_id=None):
        provider = self.get_object()
        booking = self._booking(provider, booking_id)
        self.require(request, provider, booking_capability(booking.status))
        serializer = ProviderBookingUpdateSerializer(booking, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            booking = serializer.save()
            record(request, AuditAction.UPDATE, booking, changes={"fields": sorted(serializer.validated_data)})
        return Response(ProviderBookingSerializer(self._booking(provider, booking.pk)).data)

    def _decide(self, request, booking_id, fn, capability=None):
        provider = self.get_object()
        booking = self._booking(provider, booking_id)
        self.require(request, provider, capability or booking_capability(booking.status))
        body = ServiceBookingDecisionSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        booking = fn(booking, body.validated_data.get("provider_note", ""))
        return Response(ProviderBookingSerializer(self._booking(provider, booking.pk)).data)

    @extend_schema(
        summary="So'rovni tasdiqlash", request=ServiceBookingDecisionSerializer, responses=ProviderBookingSerializer
    )
    @action(
        detail=True,
        methods=["post"],
        url_path=rf"bookings/(?P<booking_id>{UUID_RE})/confirm",
        url_name="confirm-booking",
        filter_backends=[],
    )
    def confirm_booking(self, request, pk=None, booking_id=None):
        return self._decide(
            request, booking_id, lambda b, _n: booking_rules.confirm(request, b), Capability.MANAGE_BOOKINGS
        )

    @extend_schema(
        summary="So'rovni rad etish", request=ServiceBookingDecisionSerializer, responses=ProviderBookingSerializer
    )
    @action(
        detail=True,
        methods=["post"],
        url_path=rf"bookings/(?P<booking_id>{UUID_RE})/reject",
        url_name="reject-booking",
        filter_backends=[],
    )
    def reject_booking(self, request, pk=None, booking_id=None):
        return self._decide(
            request, booking_id, lambda b, note: booking_rules.reject(request, b, note), Capability.MANAGE_BOOKINGS
        )

    @extend_schema(
        summary="Yozuvni bekor qilish (kun bo'shaydi)",
        request=ServiceBookingDecisionSerializer,
        responses=ProviderBookingSerializer,
    )
    @action(
        detail=True,
        methods=["post"],
        url_path=rf"bookings/(?P<booking_id>{UUID_RE})/cancel",
        url_name="cancel-booking",
        filter_backends=[],
    )
    def cancel_booking(self, request, pk=None, booking_id=None):
        return self._decide(request, booking_id, lambda b, _n: booking_rules.cancel(request, b, by_requester=False))


@extend_schema(tags=["service-provider"])
@extend_schema_view(
    list=extend_schema(summary="Mening xizmatlarim"),
    create=extend_schema(summary="Xizmat yaratish (PRIVATE holatda)"),
    retrieve=extend_schema(summary="Xizmat ma'lumotlari (egasi uchun)"),
    partial_update=extend_schema(summary="Xizmatni tahrirlash"),
)
class ProviderOwnerViewSet(
    ProviderResourcesMixin,
    mixins.ListModelMixin,
    mixins.CreateModelMixin,
    mixins.RetrieveModelMixin,
    mixins.UpdateModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = OwnerProviderSerializer
    queryset = ServiceProvider.objects.none()  # typing only; real rows come from get_queryset
    permission_classes = [IsServiceProviderAccount]
    lookup_value_regex = UUID_RE
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    search_fields = ["name", "address", "district"]
    ordering_fields = ["name", "created_at", "base_price"]
    ordering = ["-created_at"]
    access_notes = {
        "*": AccessNote(ownership=PROVIDER_SCOPE),
        "create": AccessNote(
            ownership="",
            conditions=("Yaratuvchi OWNER a'zo bo'ladi.", "publication_status=PRIVATE, is_active вЂ” faqat admin."),
        ),
        "partial_update": AccessNote(conditions=(_needs(Capability.EDIT_PROFILE), BLOCKED)),
        "add_package": AccessNote(conditions=(_needs(Capability.MANAGE_PACKAGES), BLOCKED)),
        "update_package": AccessNote(conditions=(_needs(Capability.MANAGE_PACKAGES), BLOCKED)),
        "delete_package": AccessNote(conditions=(_needs(Capability.MANAGE_PACKAGES), BLOCKED)),
        "add_car": AccessNote(
            conditions=("Guruhning istalgan a'zosi (o'z mashinasi)", BLOCKED, "Faqat KORTEJ turidagi xizmat.")
        ),
        "update_car": AccessNote(
            conditions=(f"O'z mashinasi yoki {_needs(Capability.MANAGE_PACKAGES)}", BLOCKED)
        ),
        "delete_car": AccessNote(
            conditions=(f"O'z mashinasi yoki {_needs(Capability.MANAGE_PACKAGES)}", BLOCKED)
        ),
        "add_image": AccessNote(
            conditions=(
                _needs(Capability.EDIT_PROFILE),
                BLOCKED,
                f"Ko'pi bilan {services.MAX_GALLERY_IMAGES} ta rasm, har biri 5 MB gacha (JPG/PNG/WEBP)",
            )
        ),
        "delete_image": AccessNote(conditions=(_needs(Capability.EDIT_PROFILE), BLOCKED)),
        "calendar": AccessNote(conditions=("Har qanday faol a'zo (VIEW).", "Oraliq ko'pi bilan 62 kun.")),
        "create_booking": AccessNote(
            conditions=(
                "CONFIRMED: " + _needs(Capability.MANAGE_BOOKINGS),
                "BLOCKED: " + _needs(Capability.MANAGE_SCHEDULE),
                BLOCKED,
                "Kun to'lgan / yopiq yoki mashina band bo'lsa вЂ” 409.",
            )
        ),
        "update_booking": AccessNote(conditions=("BLOCKED: MANAGE_SCHEDULE, boshqalar: MANAGE_BOOKINGS", BLOCKED)),
        "confirm_booking": AccessNote(
            conditions=(
                _needs(Capability.MANAGE_BOOKINGS),
                BLOCKED,
                "Kun to'lsa yoki mashina band bo'lsa shu kundagi qolgan so'rovlar avtomatik rad etiladi.",
            )
        ),
        "reject_booking": AccessNote(conditions=(_needs(Capability.MANAGE_BOOKINGS), BLOCKED)),
        "cancel_booking": AccessNote(conditions=("BLOCKED: MANAGE_SCHEDULE, boshqalar: MANAGE_BOOKINGS", BLOCKED)),
        "members": AccessNote(
            conditions=("Har qanday faol a'zo ko'radi; MANAGE_MEMBERS bo'lmasa — faqat faol a'zolar.",)
        ),
        "add_member": AccessNote(
            conditions=(
                _needs(Capability.MANAGE_MEMBERS),
                BLOCKED,
                "Faqat faol SERVICE_PROVIDER hisobi (telefon bo'yicha); topilmasa вЂ” bitta umumiy xato.",
                "Throttle: provider_member_add",
            )
        ),
        "update_member": AccessNote(
            conditions=(_needs(Capability.MANAGE_MEMBERS), BLOCKED, "Oxirgi faol OWNER olib tashlanmaydi.")
        ),
        "join_requests": AccessNote(conditions=(_needs(Capability.MANAGE_MEMBERS),)),
        "approve_join_request": AccessNote(
            conditions=(_needs(Capability.MANAGE_MEMBERS), BLOCKED, "Rol OWNER bo'lishi mumkin emas.")
        ),
        "reject_join_request": AccessNote(conditions=(_needs(Capability.MANAGE_MEMBERS), BLOCKED)),
        "regenerate_join_code": AccessNote(
            conditions=(_needs(Capability.MANAGE_MEMBERS), BLOCKED, "Eski ID darhol ishlamay qoladi.")
        ),
        "transfer_ownership": AccessNote(
            conditions=(
                "Faqat faol OWNER; qabul qiluvchi вЂ” guruhning faol a'zosi",
                BLOCKED,
                "Chaqiruvchi MANAGER yoki VIEWER bo'lib qoladi; guruh hech qachon egasiz qolmaydi.",
            )
        ),
        "leave": AccessNote(conditions=("Har qanday faol a'zo; oxirgi OWNER avval boshqaruvni o'tkazadi.",)),
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return ServiceProvider.objects.none()
        return services.providers_for(self.request.user).prefetch_related("images", "packages", "cars")

    def get_throttles(self):
        if self.action == "add_member":
            self.throttle_scope = "provider_member_add"
            return [*super().get_throttles(), ScopedRateThrottle()]
        return super().get_throttles()

    def require(self, request, provider, capability):
        services.ensure_capability(request.user, provider, capability)

    def require_car(self, request, provider, car=None):
        services.ensure_car_access(request.user, provider, car)

    def perform_create(self, serializer):
        serializer.instance = services.create_provider(self.request, self.request.user, **serializer.validated_data)

    def perform_update(self, serializer):
        services.ensure_capability(self.request.user, serializer.instance, Capability.EDIT_PROFILE)
        services.update_provider(self.request, serializer)

    # ----------------------------------------------------------- members
    @extend_schema(summary="Xizmat a'zolari", responses=ProviderMemberSerializer(many=True))
    @action(detail=True, methods=["get"], pagination_class=None, filter_backends=[])
    def members(self, request, pk=None):
        provider = self.get_object()
        # Every member sees their teammates; only MANAGE_MEMBERS sees removed ones (and may edit — see below).
        services.ensure_capability(request.user, provider, Capability.VIEW)
        rows = ProviderMembership.objects.filter(provider=provider).select_related("user")
        if Capability.MANAGE_MEMBERS not in services.capabilities_for(request.user, provider):
            rows = rows.filter(is_active=True)
        return Response(ProviderMemberSerializer(rows, many=True).data)

    @extend_schema(
        summary="A'zo qo'shish (telefon raqam bo'yicha)",
        request=ProviderMemberCreateSerializer,
        responses={201: ProviderMemberSerializer},
    )
    @members.mapping.post
    def add_member(self, request, pk=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        serializer = ProviderMemberCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = services.add_member_by_phone(
            request, provider, serializer.validated_data["phone_number"], serializer.validated_data["role"]
        )
        return Response(ProviderMemberSerializer(membership).data, status=status.HTTP_201_CREATED)

    @extend_schema(
        summary="A'zoning rolini / faolligini o'zgartirish",
        request=ProviderMemberUpdateSerializer,
        responses=ProviderMemberSerializer,
    )
    @action(
        detail=True,
        methods=["patch"],
        url_path=rf"members/(?P<membership_id>{UUID_RE})",
        url_name="member",
        filter_backends=[],
    )
    def update_member(self, request, pk=None, membership_id=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        membership = get_object_or_404(ProviderMembership, pk=membership_id, provider=provider)
        serializer = ProviderMemberUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        membership = services.update_member(request, membership, **serializer.validated_data)
        return Response(ProviderMemberSerializer(membership).data)

    # ----------------------------------------------------- join requests (owner side)
    def _join_request(self, provider, request_id):
        return get_object_or_404(ProviderJoinRequest, pk=request_id, provider=provider)

    @extend_schema(
        summary="Guruhga qo'shilish so'rovlari",
        parameters=[OpenApiParameter("status", str, enum=JoinRequestStatus.values, description="Standart: PENDING")],
        responses=ProviderJoinRequestSerializer(many=True),
    )
    @action(detail=True, methods=["get"], url_path="join-requests", pagination_class=None, filter_backends=[])
    def join_requests(self, request, pk=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        wanted = request.query_params.get("status", JoinRequestStatus.PENDING)
        if wanted not in JoinRequestStatus.values:
            wanted = JoinRequestStatus.PENDING
        rows = provider.join_requests.filter(status=wanted).select_related("user")[:200]
        return Response(ProviderJoinRequestSerializer(rows, many=True).data)

    @extend_schema(
        summary="So'rovni qabul qilish (a'zo qilish)",
        request=JoinRequestApproveSerializer,
        responses=ProviderJoinRequestSerializer,
    )
    @action(
        detail=True,
        methods=["post"],
        url_path=rf"join-requests/(?P<request_id>{UUID_RE})/approve",
        url_name="join-request-approve",
        filter_backends=[],
    )
    def approve_join_request(self, request, pk=None, request_id=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        body = JoinRequestApproveSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        join = self._join_request(provider, request_id)
        join = services.decide_join_request(request, join, approve=True, role=body.validated_data["role"])
        return Response(ProviderJoinRequestSerializer(join).data)

    @extend_schema(summary="So'rovni rad etish", request=None, responses=ProviderJoinRequestSerializer)
    @action(
        detail=True,
        methods=["post"],
        url_path=rf"join-requests/(?P<request_id>{UUID_RE})/reject",
        url_name="join-request-reject",
        filter_backends=[],
    )
    def reject_join_request(self, request, pk=None, request_id=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        join = services.decide_join_request(request, self._join_request(provider, request_id), approve=False)
        return Response(ProviderJoinRequestSerializer(join).data)

    @extend_schema(summary="Guruh ID raqamini yangilash", request=None, responses=JoinCodeSerializer)
    @action(detail=True, methods=["post"], url_path="join-code", filter_backends=[])
    def regenerate_join_code(self, request, pk=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        return Response({"join_code": services.regenerate_join_code(request, provider)})

    @extend_schema(
        summary="Boshqaruvni boshqa a'zoga o'tkazish",
        request=TransferOwnershipSerializer,
        responses=ProviderMemberSerializer(many=True),
    )
    @action(detail=True, methods=["post"], url_path="transfer-ownership", filter_backends=[])
    def transfer_ownership(self, request, pk=None):
        provider = self.get_object()
        services.ensure_capability(request.user, provider, Capability.MANAGE_MEMBERS)
        body = TransferOwnershipSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        target = get_object_or_404(ProviderMembership, pk=body.validated_data["membership_id"], provider=provider)
        services.transfer_ownership(request, provider, target, body.validated_data["my_new_role"])
        rows = ProviderMembership.objects.filter(provider=provider).select_related("user")
        return Response(ProviderMemberSerializer(rows, many=True).data)

    @extend_schema(summary="Guruhdan chiqish", request=None, responses={204: None})
    @action(detail=True, methods=["post"], filter_backends=[])
    def leave(self, request, pk=None):
        services.leave_provider(request, self.get_object())
        return Response(status=status.HTTP_204_NO_CONTENT)


# ------------------------------------------------- join requests (requester side)
@extend_schema(tags=["service-provider"])
@extend_schema_view(
    list=extend_schema(summary="Mening guruhga qo'shilish so'rovlarim"),
    create=extend_schema(
        summary="Guruhga qo'shilish so'rovi (6 xonali ID bilan)",
        request=JoinRequestCreateSerializer,
        responses={201: MyJoinRequestSerializer},
    ),
)
class MyJoinRequestViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    serializer_class = MyJoinRequestSerializer
    permission_classes = [IsServiceProviderAccount]
    pagination_class = None
    filter_backends = []
    queryset = ProviderJoinRequest.objects.none()
    lookup_value_regex = UUID_RE
    throttle_scope = "provider_join_request"
    access_notes = {
        "*": AccessNote(ownership="Faqat o'z so'rovlari; boshqasiniki 404."),
        "create": AccessNote(
            ownership="",
            conditions=(
                "Noma'lum / o'chirilgan / bloklangan guruh ID вЂ” bitta umumiy xato",
                f"Bir vaqtda ko'pi bilan {services.MAX_PENDING_JOIN_REQUESTS} ta ochiq so'rov",
                "Throttle: provider_join_request",
            ),
        ),
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return ProviderJoinRequest.objects.none()
        return ProviderJoinRequest.objects.filter(user=self.request.user).select_related("provider")[:100]

    def get_throttles(self):
        if self.action == "create":
            return [*super().get_throttles(), ScopedRateThrottle()]
        return super().get_throttles()

    def create(self, request, *args, **kwargs):
        body = JoinRequestCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        join = services.create_join_request(request, request.user, body.validated_data["code"])
        return Response(MyJoinRequestSerializer(join).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="So'rovni bekor qilish", request=None, responses=MyJoinRequestSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        join = get_object_or_404(ProviderJoinRequest, pk=pk, user=request.user)
        return Response(MyJoinRequestSerializer(services.cancel_join_request(request, join)).data)


# ------------------------------------------------------------- notifications
@extend_schema_view(list=extend_schema(summary="Bildirishnomalarim (xizmat jamoasi)", tags=["service-provider"]))
class ProviderNotificationViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    """New orders and cancellations of every provider the caller is a member of (``notifications``)."""

    serializer_class = NotificationSerializer
    permission_classes = [IsServiceProviderAccount]
    pagination_class = None
    filter_backends = []
    queryset = Notification.objects.none()
    lookup_value_regex = UUID_RE
    access_notes = {"*": AccessNote(ownership="Faqat o'z bildirishnomalari; boshqasiniki 404.")}

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Notification.objects.none()
        return Notification.objects.filter(user=self.request.user)[:50]

    @extend_schema(
        summary="O'qildi deb belgilash", tags=["service-provider"], request=None, responses=NotificationSerializer
    )
    @action(detail=True, methods=["post"])
    def read(self, request, pk=None):
        row = get_object_or_404(Notification, pk=pk, user=request.user)
        if row.read_at is None:
            row.read_at = timezone.now()
            row.save(update_fields=["read_at", "updated_at"])
        return Response(NotificationSerializer(row).data)

    @extend_schema(
        summary="Hammasini o'qildi deb belgilash", tags=["service-provider"], request=None, responses={204: None}
    )
    @action(detail=False, methods=["post"], url_path="read-all")
    def read_all(self, request):
        Notification.objects.filter(user=request.user, read_at__isnull=True).update(read_at=timezone.now())
        return Response(status=status.HTTP_204_NO_CONTENT)
