"""Super Admin / Admin panel management of event services: ``/api/v1/admin/services/…``.

SUPER_ADMIN may do everything; an ADMIN only what a Super Admin granted (``services.*`` codes,
re-read on every request, so a revoked permission stops working immediately). Packages, cars,
gallery and bookings use the same rules as the provider cabinet (``ProviderResourcesMixin``).
"""

import django_filters
from django.db import transaction
from django.db.models import Prefetch, Q
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import viewsets
from rest_framework.exceptions import PermissionDenied

from apps.accounts.access import AccessNote
from apps.accounts.permissions import HasAdminPermission
from apps.audit.services import AuditAction, record

from . import services
from .models import ProviderMembership, PublicationStatus, Region, ServiceCategory, ServiceProvider
from .serializers import AdminProviderSerializer
from .views import UUID_RE, ProviderResourcesMixin

ALL_PROVIDERS = "Barcha o'chirilmagan xizmatlar (get_queryset); xizmat hisoblari bu API'ga kira olmaydi."
PUBLISH = "services.publish"
SCHEDULE = "services.schedule"
UPDATE = "services.update"


class ProviderFilter(django_filters.FilterSet):
    is_active = django_filters.BooleanFilter()
    category = django_filters.ChoiceFilter(choices=ServiceCategory.choices, method="filter_category")
    publication_status = django_filters.ChoiceFilter(choices=PublicationStatus.choices)
    region = django_filters.ChoiceFilter(choices=Region.choices)

    class Meta:
        model = ServiceProvider
        fields = ["is_active", "category", "publication_status", "region"]

    def filter_category(self, queryset, name, value):
        return queryset.filter(Q(category=value) | Q(extra_category=value))


@extend_schema(tags=["admin-services"])
@extend_schema_view(
    list=extend_schema(summary="Xizmatlar ro'yxati (panel)"),
    create=extend_schema(summary="Xizmat qo'shish (egasi bilan)"),
    retrieve=extend_schema(summary="Xizmat ma'lumotlari (panel)"),
    partial_update=extend_schema(summary="Xizmatni tahrirlash / bloklash / holat"),
    destroy=extend_schema(summary="Xizmatni o'chirish (soft delete)"),
)
class AdminProviderViewSet(ProviderResourcesMixin, viewsets.ModelViewSet):
    serializer_class = AdminProviderSerializer
    queryset = ServiceProvider.objects.none()
    permission_classes = [HasAdminPermission]
    permission_module = "services"
    action_permissions = {
        "packages": "services.view",
        "cars": "services.view",
        "images": "services.view",
        "add_package": UPDATE,
        "update_package": UPDATE,
        "delete_package": UPDATE,
        "add_car": UPDATE,
        "update_car": UPDATE,
        "delete_car": UPDATE,
        "add_image": UPDATE,
        "delete_image": UPDATE,
        # schedule: services.view sees every provider's calendar, changes need services.schedule
        "calendar": "services.view",
        "bookings": "services.view",
        "create_booking": SCHEDULE,
        "update_booking": SCHEDULE,
        "confirm_booking": SCHEDULE,
        "reject_booking": SCHEDULE,
        "cancel_booking": SCHEDULE,
    }
    lookup_value_regex = UUID_RE
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    filterset_class = ProviderFilter
    search_fields = ["name", "address", "district", "phone_number"]
    ordering_fields = ["name", "created_at", "base_price"]
    ordering = ["-created_at"]
    access_notes = {
        "*": AccessNote(ownership=ALL_PROVIDERS),
        "partial_update": AccessNote(conditions=("publication_status o'zgarishi uchun qo'shimcha `services.publish`",)),
        "add_image": AccessNote(
            conditions=(f"Ko'pi bilan {services.MAX_GALLERY_IMAGES} ta rasm, har biri 5 MB gacha",)
        ),
        "add_car": AccessNote(conditions=("Faqat KORTEJ turidagi xizmat.",)),
    }

    def get_queryset(self):
        return (
            ServiceProvider.objects.filter(deleted_at__isnull=True)
            .prefetch_related(
                "images",
                "packages",
                "cars",
                Prefetch(
                    "memberships", queryset=ProviderMembership.objects.select_related("user").order_by("created_at")
                ),
            )
            .order_by("-created_at")
        )

    def require(self, request, provider, capability):
        """Panel rights come from ``action_permissions`` (checked before the action runs)."""

    def _ensure_publish(self, data) -> None:
        if "publication_status" in data and not self.request.user.has_admin_permission(PUBLISH):
            raise PermissionDenied("Ommaga chiqarish holatini o'zgartirish uchun `services.publish` ruxsati kerak.")

    @transaction.atomic
    def perform_create(self, serializer):
        self._ensure_publish(serializer.validated_data)
        data = dict(serializer.validated_data)
        owner = data.pop("owner_id")
        status_value = data.pop("publication_status", None)
        is_active = data.pop("is_active", True)
        provider = services.create_provider(self.request, owner, **data)
        changed = {}
        if status_value and status_value != provider.publication_status:
            changed["publication_status"] = status_value
        if not is_active:
            changed["is_active"] = False
        if changed:
            ServiceProvider.objects.filter(pk=provider.pk).update(**changed)
            provider.refresh_from_db()
        serializer.instance = provider

    def perform_update(self, serializer):
        self._ensure_publish(serializer.validated_data)
        serializer.validated_data.pop("owner_id", None)  # ownership changes go through members (cabinet)
        services.update_provider(self.request, serializer)

    @transaction.atomic
    def perform_destroy(self, instance):
        instance.soft_delete()
        record(self.request, AuditAction.DELETE, instance)
