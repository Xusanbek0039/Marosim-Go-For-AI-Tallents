from urllib.parse import urlparse

from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.core.uploads import process_image

from . import services
from .models import COUPLE_EVENTS, InvitationCard, InvitationRsvp

COVER_MAX_SIDE = 1600


class DesignSerializer(serializers.Serializer):
    code = serializers.CharField()
    name = serializers.CharField()
    description = serializers.CharField()
    colors = serializers.ListField(child=serializers.CharField())


class RsvpSummarySerializer(serializers.Serializer):
    yes = serializers.IntegerField()
    no = serializers.IntegerField()
    maybe = serializers.IntegerField()
    guests = serializers.IntegerField(help_text="Qatnashadigan mehmonlar soni (YES javoblari bo'yicha)")


class CardSerializer(serializers.ModelSerializer):
    """Owner view of a card. ``cover_image`` is written multipart; ``remove_cover`` clears it."""

    cover_image = serializers.ImageField(required=False, allow_null=True, write_only=True)
    cover_url = serializers.SerializerMethodField()
    remove_cover = serializers.BooleanField(required=False, write_only=True)
    display_names = serializers.CharField(read_only=True)
    design_name = serializers.CharField(source="get_design_display", read_only=True)
    event_type_label = serializers.CharField(source="get_event_type_display", read_only=True)
    public_url = serializers.SerializerMethodField()
    preview_url = serializers.SerializerMethodField()
    rsvp_summary = serializers.SerializerMethodField()

    class Meta:
        model = InvitationCard
        fields = [
            "id",
            "design",
            "design_name",
            "event_type",
            "event_type_label",
            "groom_name",
            "bride_name",
            "celebrant_name",
            "display_names",
            "event_date",
            "event_time",
            "venue_name",
            "venue_address",
            "map_url",
            "message",
            "hosts",
            "cover_image",
            "cover_url",
            "remove_cover",
            "show_countdown",
            "rsvp_enabled",
            "status",
            "slug",
            "public_url",
            "preview_url",
            "view_count",
            "rsvp_summary",
            "published_at",
            "created_at",
            "updated_at",
        ]
        read_only_fields = ["status", "slug", "view_count", "published_at", "created_at", "updated_at"]

    @extend_schema_field(serializers.CharField(allow_null=True))
    def get_cover_url(self, obj):
        if not obj.cover_image:
            return None
        return services.absolute_url(self.context.get("request"), obj.cover_image.url)

    def get_public_url(self, obj) -> str:
        return services.absolute_url(self.context.get("request"), services.public_path(obj))

    def get_preview_url(self, obj) -> str:
        path = f"{services.public_path(obj)}?k={obj.preview_token}"
        return services.absolute_url(self.context.get("request"), path)

    @extend_schema_field(RsvpSummarySerializer)
    def get_rsvp_summary(self, obj):
        return services.rsvp_summary(obj)

    def validate_cover_image(self, value):
        return process_image(value, max_side=COVER_MAX_SIDE) if value else value

    def validate_map_url(self, value):
        if value and urlparse(value).scheme != "https":
            raise serializers.ValidationError("Xarita havolasi https:// bilan boshlanishi kerak.")
        return value

    def validate(self, attrs):
        merged = {
            field: attrs.get(field, getattr(self.instance, field, ""))
            for field in ("event_type", "groom_name", "bride_name", "celebrant_name")
        }
        for field in ("groom_name", "bride_name", "celebrant_name"):
            merged[field] = (merged[field] or "").strip()
        if merged["event_type"] in COUPLE_EVENTS:
            missing = {
                f: "Bu marosim turi uchun kuyov va kelin ismi kerak."
                for f in ("groom_name", "bride_name")
                if not merged[f]
            }
        else:
            missing = {"celebrant_name": "Marosim egasining ismini kiriting."} if not merged["celebrant_name"] else {}
        if missing:
            raise serializers.ValidationError(missing)
        return attrs

    def update(self, instance, validated_data):
        remove = validated_data.pop("remove_cover", False)
        new_cover = validated_data.get("cover_image")
        if (remove or new_cover) and instance.cover_image:
            instance.cover_image.delete(save=False)
            if remove and not new_cover:
                validated_data["cover_image"] = None
        return super().update(instance, validated_data)


class RsvpSerializer(serializers.ModelSerializer):
    attendance_label = serializers.CharField(source="get_attendance_display", read_only=True)

    class Meta:
        model = InvitationRsvp
        fields = [
            "id",
            "guest_name",
            "phone_number",
            "attendance",
            "attendance_label",
            "guests_count",
            "note",
            "created_at",
        ]
        read_only_fields = fields


class RsvpCreateSerializer(serializers.ModelSerializer):
    # Honeypot: real guests never see this field (hidden in the page); bots fill every input.
    website = serializers.CharField(required=False, allow_blank=True, write_only=True)

    class Meta:
        model = InvitationRsvp
        fields = ["guest_name", "phone_number", "attendance", "guests_count", "note", "website"]

    def validate_guest_name(self, value):
        value = value.strip()
        if len(value) < 2:
            raise serializers.ValidationError("Ismingizni kiriting.")
        return value

    def validate_phone_number(self, value):
        value = value.strip()
        digits = "".join(c for c in value if c.isdigit())
        if value and not 7 <= len(digits) <= 15:
            raise serializers.ValidationError("Telefon raqami noto'g'ri.")
        return value

    def validate(self, attrs):
        if attrs.pop("website", ""):
            raise serializers.ValidationError("Javob qabul qilinmadi.")
        return attrs


class RsvpReceivedSerializer(serializers.Serializer):
    ok = serializers.BooleanField()
    message = serializers.CharField()
