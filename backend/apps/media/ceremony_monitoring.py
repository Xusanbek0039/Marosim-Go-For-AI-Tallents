"""``/api/v1/admin/ceremonies/`` — Super Admin monitoring of every ceremony (V4.1 Phase F).

Read-only. The list shows each ceremony with its studio and live counters (owners, open invitations,
viewers, media). The detail adds owners, invitations, viewers, a media summary and the audit history.

Personal data stays minimal: phone numbers are masked, invitation recipients are shown only by the
hint stored at invite time (never the encrypted PINFL / phone), and no media is served here.
Lives in ``apps.media`` because it reads media rows (media → ceremonies, never the other way round).
"""

import django_filters
from django.db.models import Count, IntegerField, OuterRef, Q, Subquery, Sum, Value
from django.db.models.functions import Coalesce
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, serializers, viewsets
from rest_framework.response import Response

from apps.accounts import phone as phone_utils
from apps.accounts.access import AccessNote
from apps.accounts.permissions import IsSuperAdmin
from apps.audit.models import AuditLog
from apps.ceremonies.models import (
    Ceremony,
    CeremonyInvitation,
    CeremonyOwnership,
    CeremonyStatus,
    CeremonyViewerAccess,
    EventType,
    InvitationStatus,
    OwnershipStatus,
    ViewerStatus,
)

from .models import CeremonyMedia, MediaKind, MediaStatus

UUID_RE = "[0-9a-fA-F-]{36}"
SCOPE = "Faqat SUPER_ADMIN. Telefon raqamlar yashirilgan, JSHSHIR va media fayllar qaytmaydi."
HISTORY_LIMIT = 50


def _count(model, **filters):
    """Correlated ``COUNT(*)`` per ceremony — no join fan-out between the counted tables."""
    rows = (
        model.objects.filter(ceremony=OuterRef("pk"), **filters)
        .order_by()
        .values("ceremony")
        .annotate(n=Count("pk"))
        .values("n")
    )
    return Coalesce(Subquery(rows, output_field=IntegerField()), Value(0))


def _media_bytes():
    rows = (
        CeremonyMedia.objects.filter(ceremony=OuterRef("pk"), status=MediaStatus.READY)
        .order_by()
        .values("ceremony")
        .annotate(total=Sum("size_bytes"))
        .values("total")
    )
    return Coalesce(Subquery(rows), Value(0))


def monitored_ceremonies():
    return Ceremony.objects.select_related("studio").annotate(
        owners_count=_count(CeremonyOwnership, status=OwnershipStatus.ACCEPTED),
        pending_invitations=_count(CeremonyInvitation, status=InvitationStatus.PENDING),
        viewers_count=_count(CeremonyViewerAccess, status=ViewerStatus.ACCEPTED),
        media_count=_count(CeremonyMedia, status=MediaStatus.READY),
        media_bytes=_media_bytes(),
    )


# ----------------------------------------------------------------- serializers
class _StudioSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class _MaskedPersonSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    full_name = serializers.CharField()
    phone_masked = serializers.CharField(allow_null=True)


def _person(user) -> dict | None:
    if user is None:
        return None
    return {"id": user.pk, "full_name": user.full_name, "phone_masked": phone_utils.mask(user.phone_number)}


class AdminCeremonySerializer(serializers.ModelSerializer):
    studio = _StudioSerializer(read_only=True)
    owners_count = serializers.IntegerField(read_only=True)
    pending_invitations = serializers.IntegerField(read_only=True)
    viewers_count = serializers.IntegerField(read_only=True)
    media_count = serializers.IntegerField(read_only=True)
    media_bytes = serializers.IntegerField(read_only=True)

    class Meta:
        model = Ceremony
        fields = [
            "id",
            "title",
            "event_type",
            "event_date",
            "status",
            "studio",
            "owners_count",
            "pending_invitations",
            "viewers_count",
            "media_count",
            "media_bytes",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields


class _OwnerSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    user = _MaskedPersonSerializer()
    owner_type = serializers.CharField()
    status = serializers.CharField()
    accepted_at = serializers.DateTimeField(allow_null=True)
    revoked_at = serializers.DateTimeField(allow_null=True)


class _InvitationSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    identifier_type = serializers.CharField()
    recipient_hint = serializers.CharField(help_text="Taklif paytida saqlangan yashirilgan ko'rinish.")
    requested_role = serializers.CharField()
    owner_type = serializers.CharField()
    inviter_kind = serializers.CharField()
    status = serializers.CharField()
    expires_at = serializers.DateTimeField()
    send_count = serializers.IntegerField()
    created_at = serializers.DateTimeField()


class _ViewerSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    user = _MaskedPersonSerializer()
    status = serializers.CharField()
    accepted_at = serializers.DateTimeField()
    expires_at = serializers.DateTimeField(allow_null=True)


class _MediaSummarySerializer(serializers.Serializer):
    photos = serializers.IntegerField()
    videos = serializers.IntegerField()
    ready_bytes = serializers.IntegerField()
    uploading = serializers.IntegerField()
    failed = serializers.IntegerField()
    deleted = serializers.IntegerField()


class _HistorySerializer(serializers.Serializer):
    id = serializers.UUIDField()
    action = serializers.CharField()
    actor_label = serializers.CharField()
    target_type = serializers.CharField()
    target_label = serializers.CharField()
    created_at = serializers.DateTimeField()


class AdminCeremonyDetailSerializer(AdminCeremonySerializer):
    description = serializers.CharField(read_only=True)
    owners = _OwnerSerializer(many=True, read_only=True)
    invitations = _InvitationSerializer(many=True, read_only=True)
    viewers = _ViewerSerializer(many=True, read_only=True)
    media = _MediaSummarySerializer(read_only=True)
    history = _HistorySerializer(many=True, read_only=True)

    class Meta(AdminCeremonySerializer.Meta):
        fields = [
            *AdminCeremonySerializer.Meta.fields,
            "description",
            "owners",
            "invitations",
            "viewers",
            "media",
            "history",
        ]
        read_only_fields = fields


# ----------------------------------------------------------------------- views
class AdminCeremonyFilter(django_filters.FilterSet):
    status = django_filters.ChoiceFilter(choices=CeremonyStatus.choices)
    event_type = django_filters.ChoiceFilter(choices=EventType.choices)
    studio = django_filters.UUIDFilter(field_name="studio_id")
    date_from = django_filters.DateFilter(field_name="event_date", lookup_expr="gte")
    date_to = django_filters.DateFilter(field_name="event_date", lookup_expr="lte")

    class Meta:
        model = Ceremony
        fields = ["status", "event_type", "studio", "date_from", "date_to"]


def _media_summary(ceremony) -> dict:
    agg = CeremonyMedia.objects.filter(ceremony=ceremony).aggregate(
        photos=Count("pk", filter=Q(status=MediaStatus.READY, kind=MediaKind.PHOTO)),
        videos=Count("pk", filter=Q(status=MediaStatus.READY, kind=MediaKind.VIDEO)),
        ready_bytes=Coalesce(Sum("size_bytes", filter=Q(status=MediaStatus.READY)), Value(0)),
        uploading=Count("pk", filter=Q(status=MediaStatus.UPLOADING)),
        failed=Count("pk", filter=Q(status__in=[MediaStatus.FAILED, MediaStatus.EXPIRED])),
        deleted=Count("pk", filter=Q(status=MediaStatus.DELETED)),
    )
    return agg


def _history(ceremony) -> list:
    """Audit rows of the ceremony itself and of its owners, invitations, viewers and media."""
    ids = {str(ceremony.pk)}
    for model in (CeremonyOwnership, CeremonyInvitation, CeremonyViewerAccess, CeremonyMedia):
        ids.update(str(pk) for pk in model.objects.filter(ceremony=ceremony).values_list("pk", flat=True))
    return list(AuditLog.objects.filter(target_id__in=ids).order_by("-created_at")[:HISTORY_LIMIT])


@extend_schema_view(
    list=extend_schema(summary="Barcha marosimlar monitoringi", tags=["admin-ceremonies"]),
    retrieve=extend_schema(
        summary="Marosim: egalar, takliflar, ko'ruvchilar, media, tarix",
        tags=["admin-ceremonies"],
        responses=AdminCeremonyDetailSerializer,
    ),
)
class AdminCeremonyViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    serializer_class = AdminCeremonySerializer
    queryset = Ceremony.objects.none()
    permission_classes = [IsSuperAdmin]
    lookup_value_regex = UUID_RE
    filterset_class = AdminCeremonyFilter
    search_fields = ["title", "studio__name"]
    ordering_fields = ["event_date", "created_at", "title"]
    ordering = ["-event_date", "-created_at"]
    access_notes = {"*": AccessNote(ownership="Barcha marosimlar.", conditions=(SCOPE,))}

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return Ceremony.objects.none()
        return monitored_ceremonies()

    def retrieve(self, request, *args, **kwargs):
        ceremony = self.get_object()
        owners = CeremonyOwnership.objects.filter(ceremony=ceremony).select_related("user").order_by("created_at")
        viewers = CeremonyViewerAccess.objects.filter(ceremony=ceremony).select_related("user").order_by("-accepted_at")
        invitations = CeremonyInvitation.objects.filter(ceremony=ceremony).order_by("-created_at")[:100]
        data = {
            **AdminCeremonySerializer(ceremony).data,
            "description": ceremony.description,
            "owners": [
                {
                    "id": o.pk,
                    "user": _person(o.user),
                    "owner_type": o.owner_type,
                    "status": o.status,
                    "accepted_at": o.accepted_at,
                    "revoked_at": o.revoked_at,
                }
                for o in owners
            ],
            "invitations": list(invitations),
            "viewers": [
                {
                    "id": v.pk,
                    "user": _person(v.user),
                    "status": v.status,
                    "accepted_at": v.accepted_at,
                    "expires_at": v.expires_at,
                }
                for v in viewers
            ],
            "media": _media_summary(ceremony),
            "history": _history(ceremony),
        }
        return Response(AdminCeremonyDetailSerializer(data).data)
