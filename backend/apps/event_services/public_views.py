"""Public service catalog (``/api/v1/services/…``) and a couple's own orders (``/api/v1/me/service-bookings/``).

Public endpoints show only approved + active + paid providers (``booking.public_providers``) and only
how much of a day is still free — never who booked it, customer contacts or internal notes.
"""

from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

from apps.accounts.access import AccessNote
from apps.ceremonies.permissions import IsClientUser
from apps.reviews.models import TargetKind
from apps.reviews.services import stats_map

from . import booking as booking_rules
from .models import Region, ServiceBooking, ServiceCategory, ServiceProvider
from .serializers import (
    MyServiceBookingCreateSerializer,
    MyServiceBookingSerializer,
    ProviderAvailabilitySerializer,
    PublicProviderDetailSerializer,
    PublicProviderSerializer,
    QuoteRequestSerializer,
    QuoteSerializer,
)
from .views import UUID_RE

PUBLIC_ONLY = (
    "Faqat admin tasdiqlagan (APPROVED), faol va to'lovi o'z vaqtida xizmatlar; mijozlar haqida ma'lumot yo'q."
)


@extend_schema(tags=["services"])
class PublicProviderViewSet(viewsets.GenericViewSet):
    permission_classes = [AllowAny]
    queryset = ServiceProvider.objects.none()
    lookup_value_regex = UUID_RE
    pagination_class = None
    filter_backends = []
    access_notes = {"*": AccessNote(conditions=(PUBLIC_ONLY,))}

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return ServiceProvider.objects.none()
        return booking_rules.public_providers().prefetch_related("images")

    @extend_schema(
        summary="Xizmatlar katalogi (kortej, uy dekoratsiyasi, tug'ilgan kun)",
        parameters=[
            OpenApiParameter("category", str, enum=ServiceCategory.values),
            OpenApiParameter("region", str, enum=Region.values),
            OpenApiParameter("q", str, description="Nomi / manzili / tumani"),
            OpenApiParameter("date", OpenApiTypes.DATE, description="Faqat shu kunda bo'sh xizmatlar"),
        ],
        responses=PublicProviderSerializer(many=True),
    )
    def list(self, request):
        params = request.query_params
        providers = self.get_queryset()
        if params.get("category") in ServiceCategory.values:
            kind = params["category"]
            providers = providers.filter(Q(category=kind) | Q(extra_category=kind))
        if params.get("region") in Region.values:
            providers = providers.filter(region=params["region"])
        q = params.get("q", "").strip()
        if q:
            providers = providers.filter(Q(name__icontains=q) | Q(address__icontains=q) | Q(district__icontains=q))
        providers = list(providers.order_by("base_price", "name")[:200])
        if params.get("date"):
            date = booking_rules.parse_date(params["date"])
            if date < booking_rules.today():
                return Response([])
            free = booking_rules.free_on(providers, date)
            providers = [p for p in providers if p.pk in free]
        stats = stats_map(TargetKind.SERVICE, [p.pk for p in providers])
        context = {"request": request, "stats": stats}
        return Response(PublicProviderSerializer(providers, many=True, context=context).data)

    @extend_schema(
        summary="Xizmat (ommaviy ma'lumot, paketlar va mashinalar)",
        parameters=[
            OpenApiParameter(
                "category",
                str,
                enum=ServiceCategory.values,
                description="Faqat shu tur uchun paketlar (umumiy paketlar ham qoladi).",
            )
        ],
        responses=PublicProviderDetailSerializer,
    )
    def retrieve(self, request, pk=None):
        provider = self.get_object()
        packages = booking_rules.public_packages(provider)
        if request.query_params.get("category") in ServiceCategory.values:
            packages = packages.filter(category__in=["", request.query_params["category"]])
        data = {
            "provider": provider,
            "packages": packages,
            "cars": booking_rules.public_cars(provider),
        }
        return Response(PublicProviderDetailSerializer(data, context={"request": request}).data)

    @extend_schema(
        summary="Xizmatning bo'sh kunlari (kalendar)",
        parameters=[
            OpenApiParameter("from", OpenApiTypes.DATE, required=True),
            OpenApiParameter("to", OpenApiTypes.DATE, required=True, description="Ko'pi bilan 62 kun."),
        ],
        responses=ProviderAvailabilitySerializer,
    )
    @action(detail=True, methods=["get"])
    def availability(self, request, pk=None):
        provider = self.get_object()
        start, end = booking_rules.parse_range(request.query_params)
        days = booking_rules.availability(provider, start, end)
        return Response(ProviderAvailabilitySerializer({"date_from": start, "date_to": end, "days": days}).data)

    @extend_schema(
        summary="Narxni hisoblash (paket / mashinalar / soat)",
        request=QuoteRequestSerializer,
        responses=QuoteSerializer,
    )
    @action(detail=True, methods=["post"])
    def quote(self, request, pk=None):
        provider = self.get_object()
        body = QuoteRequestSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = body.validated_data
        package, cars = booking_rules.resolve_items(provider, data.get("package"), data.get("cars"), public=True)
        cars = booking_rules.priced_cars(provider, cars, data)
        hours = booking_rules.effective_hours(package, cars, data.get("hours"))
        price = booking_rules.quote(package, cars, hours)
        return Response(QuoteSerializer({"hours": hours, "price": price, "currency": provider.currency}).data)


OWN = "Faqat so'rovchining o'z buyurtmalari; boshqasiniki 404."


@extend_schema(tags=["me"])
@extend_schema_view(
    list=extend_schema(summary="Mening xizmat buyurtmalarim"),
    retrieve=extend_schema(summary="Buyurtma tafsiloti"),
    create=extend_schema(
        summary="Xizmatga buyurtma so'rovi yuborish",
        request=MyServiceBookingCreateSerializer,
        responses={201: MyServiceBookingSerializer},
    ),
)
class MyServiceBookingViewSet(
    mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet
):
    serializer_class = MyServiceBookingSerializer
    permission_classes = [IsClientUser]
    queryset = ServiceBooking.objects.none()
    lookup_value_regex = UUID_RE
    pagination_class = None
    filter_backends = []
    access_notes = {
        "*": AccessNote(ownership=OWN),
        "create": AccessNote(
            ownership="",
            conditions=(
                "Faqat ommaga chiqqan xizmat, bugundan boshlab 2 yilgacha.",
                "Kun to'lgan / yopiq yoki mashina band bo'lsa 409; bir vaqtda ko'pi bilan 10 ta ochiq so'rov.",
                "So'rov kunni band qilmaydi — xizmat tasdiqlaganda band bo'ladi.",
            ),
        ),
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return ServiceBooking.objects.none()
        return booking_rules.my_bookings(self.request.user).order_by("-date", "-created_at")

    def create(self, request, *args, **kwargs):
        body = MyServiceBookingCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        data = dict(body.validated_data)
        provider = get_object_or_404(ServiceProvider, pk=data.pop("provider"), deleted_at__isnull=True)
        booking = booking_rules.request_booking(request, request.user, provider, data.pop("date"), **data)
        booking = booking_rules.my_bookings(request.user).get(pk=booking.pk)
        return Response(MyServiceBookingSerializer(booking).data, status=status.HTTP_201_CREATED)

    @extend_schema(summary="Buyurtma / so'rovni bekor qilish", request=None, responses=MyServiceBookingSerializer)
    @action(detail=True, methods=["post"])
    def cancel(self, request, pk=None):
        booking = self.get_object()
        booking_rules.cancel(request, booking, by_requester=True)
        return Response(MyServiceBookingSerializer(booking_rules.my_bookings(request.user).get(pk=booking.pk)).data)
