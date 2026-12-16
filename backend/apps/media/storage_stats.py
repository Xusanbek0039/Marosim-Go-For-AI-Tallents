"""Super Admin storage dashboard (Roadmap Phase D): ``/api/v1/admin/storage/stats/`` and ``…/uploads/``.

Only database numbers — Google Drive itself is never queried here, so the page is fast and works
even while Drive is disconnected. Bytes are the sizes recorded when each upload completed.

* ``stats``   — totals by state, the 14-day upload trend, the biggest studios and the video
  watermark queue.
* ``uploads`` — the upload queue: open, failed and expired sessions (metadata only, never the
  resumable session URL, which stays encrypted in the row).
"""

import datetime

import django_filters
from django.db.models import Count, Q, Sum, Value
from django.db.models.functions import Coalesce, TruncDate
from django.utils import timezone
from drf_spectacular.utils import extend_schema, extend_schema_field, extend_schema_view
from rest_framework import mixins, serializers, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.access import AccessNote
from apps.accounts.permissions import IsSuperAdmin

from .models import CeremonyMedia, MediaKind, MediaStatus, WatermarkStatus

TREND_DAYS = 14
TOP_STUDIOS = 10
QUEUE_STATUSES = (MediaStatus.UPLOADING, MediaStatus.FAILED, MediaStatus.EXPIRED)
SCOPE = "Faqat SUPER_ADMIN. Faqat metama'lumot: fayl, sessiya havolasi va tokenlar qaytmaydi."
UUID_RE = "[0-9a-fA-F-]{36}"


# ----------------------------------------------------------------- serializers
class _TotalsSerializer(serializers.Serializer):
    ready_files = serializers.IntegerField()
    ready_bytes = serializers.IntegerField()
    photos = serializers.IntegerField()
    videos = serializers.IntegerField()
    uploading = serializers.IntegerField()
    failed = serializers.IntegerField()
    expired = serializers.IntegerField()
    deleted = serializers.IntegerField()


class _DaySerializer(serializers.Serializer):
    date = serializers.DateField()
    files = serializers.IntegerField()
    bytes = serializers.IntegerField()


class _StudioUsageSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()
    files = serializers.IntegerField()
    bytes = serializers.IntegerField()


class _WatermarkSerializer(serializers.Serializer):
    pending = serializers.IntegerField()
    processing = serializers.IntegerField()
    failed = serializers.IntegerField()


class StorageStatsSerializer(serializers.Serializer):
    totals = _TotalsSerializer()
    failed_last_7_days = serializers.IntegerField()
    trend = _DaySerializer(many=True)
    top_studios = _StudioUsageSerializer(many=True)
    watermark = _WatermarkSerializer()


class _RefSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    name = serializers.CharField()


class UploadQueueSerializer(serializers.ModelSerializer):
    ceremony = serializers.SerializerMethodField()
    studio = serializers.SerializerMethodField()
    uploaded_by = serializers.SerializerMethodField()

    class Meta:
        model = CeremonyMedia
        fields = [
            "id",
            "kind",
            "status",
            "original_name",
            "mime_type",
            "size_bytes",
            "ceremony",
            "studio",
            "uploaded_by",
            "error_code",
            "session_expires_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = fields

    @extend_schema_field(_RefSerializer)
    def get_ceremony(self, media) -> dict:
        return {"id": media.ceremony_id, "name": media.ceremony.title}

    @extend_schema_field(_RefSerializer)
    def get_studio(self, media) -> dict:
        studio = media.ceremony.studio
        return {"id": studio.pk, "name": studio.name}

    def get_uploaded_by(self, media) -> str | None:
        user = media.uploaded_by
        return (user.full_name or None) if user else None


# ----------------------------------------------------------------------- logic
def storage_stats(now: datetime.datetime | None = None) -> dict:
    now = now or timezone.now()
    rows = CeremonyMedia.objects.all()
    ready = Q(status=MediaStatus.READY)
    totals = rows.aggregate(
        ready_files=Count("pk", filter=ready),
        ready_bytes=Coalesce(Sum("size_bytes", filter=ready), Value(0)),
        photos=Count("pk", filter=ready & Q(kind=MediaKind.PHOTO)),
        videos=Count("pk", filter=ready & Q(kind=MediaKind.VIDEO)),
        uploading=Count("pk", filter=Q(status=MediaStatus.UPLOADING)),
        failed=Count("pk", filter=Q(status=MediaStatus.FAILED)),
        expired=Count("pk", filter=Q(status=MediaStatus.EXPIRED)),
        deleted=Count("pk", filter=Q(status=MediaStatus.DELETED)),
    )
    week_ago = now - datetime.timedelta(days=7)
    failed_recent = rows.filter(status__in=[MediaStatus.FAILED, MediaStatus.EXPIRED], updated_at__gte=week_ago).count()

    start = timezone.localdate(now) - datetime.timedelta(days=TREND_DAYS - 1)
    by_day = {
        row["day"]: row
        for row in rows.filter(ready, completed_at__date__gte=start)
        .annotate(day=TruncDate("completed_at"))
        .values("day")
        .annotate(files=Count("pk"), bytes=Coalesce(Sum("size_bytes"), Value(0)))
        .order_by("day")
    }
    trend = []
    for i in range(TREND_DAYS):
        day = start + datetime.timedelta(days=i)
        row = by_day.get(day)
        trend.append({"date": day, "files": row["files"] if row else 0, "bytes": row["bytes"] if row else 0})

    top = (
        rows.filter(ready)
        .values("ceremony__studio_id", "ceremony__studio__name")
        .annotate(files=Count("pk"), bytes=Sum("size_bytes"))
        .order_by("-bytes")[:TOP_STUDIOS]
    )
    top_studios = [
        {"id": r["ceremony__studio_id"], "name": r["ceremony__studio__name"], "files": r["files"], "bytes": r["bytes"]}
        for r in top
    ]
    watermark = rows.exclude(status=MediaStatus.DELETED).aggregate(
        pending=Count("pk", filter=Q(wm_status=WatermarkStatus.PENDING)),
        processing=Count("pk", filter=Q(wm_status=WatermarkStatus.PROCESSING)),
        failed=Count("pk", filter=Q(wm_status=WatermarkStatus.FAILED)),
    )
    return {
        "totals": totals,
        "failed_last_7_days": failed_recent,
        "trend": trend,
        "top_studios": top_studios,
        "watermark": watermark,
    }


# ----------------------------------------------------------------------- views
class StorageStatsView(APIView):
    permission_classes = [IsSuperAdmin]
    access_notes = {"*": AccessNote(ownership="Butun platforma.", conditions=(SCOPE,))}

    @extend_schema(summary="Saqlash statistikasi (Drive dashboard)", tags=["storage"], responses=StorageStatsSerializer)
    def get(self, request):
        return Response(StorageStatsSerializer(storage_stats()).data)


class UploadQueueFilter(django_filters.FilterSet):
    status = django_filters.ChoiceFilter(choices=[(s.value, s.label) for s in QUEUE_STATUSES])
    kind = django_filters.ChoiceFilter(choices=MediaKind.choices)
    studio = django_filters.UUIDFilter(field_name="ceremony__studio_id")

    class Meta:
        model = CeremonyMedia
        fields = ["status", "kind", "studio"]


@extend_schema_view(list=extend_schema(summary="Yuklash navbati (ochiq, xato va muddati o'tgan)", tags=["storage"]))
class UploadQueueViewSet(mixins.ListModelMixin, viewsets.GenericViewSet):
    serializer_class = UploadQueueSerializer
    queryset = CeremonyMedia.objects.none()
    permission_classes = [IsSuperAdmin]
    filterset_class = UploadQueueFilter
    search_fields = ["original_name", "ceremony__title", "ceremony__studio__name"]
    ordering_fields = ["created_at", "size_bytes", "updated_at"]
    ordering = ["-created_at"]
    access_notes = {"*": AccessNote(ownership="Butun platforma.", conditions=(SCOPE,))}

    def get_queryset(self):
        return CeremonyMedia.objects.filter(status__in=QUEUE_STATUSES).select_related(
            "ceremony", "ceremony__studio", "uploaded_by"
        )
