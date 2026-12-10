"""Invitation card API.

* ``/me/invitation-cards/`` — the USER's own cards (others' are 404), publish / unpublish, RSVP answers.
* ``/public/invitation-cards/<slug>/rsvp/`` — a guest answers a published card (no account, IP throttle).

The card page itself (``/t/<slug>/``) is HTML, rendered by ``page.py``.
"""

from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import mixins, status, viewsets
from rest_framework.decorators import action
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from apps.accounts.access import AccessNote
from apps.ceremonies.permissions import IsClientUser

from . import services
from .designs import DESIGNS
from .models import MAX_CARDS_PER_USER, MAX_RSVPS_PER_CARD, InvitationCard
from .serializers import (
    CardSerializer,
    DesignSerializer,
    RsvpCreateSerializer,
    RsvpReceivedSerializer,
    RsvpSerializer,
)

UUID_RE = "[0-9a-fA-F-]{36}"
OWN = "Faqat o'zi yaratgan taklifnomalar; boshqasiniki 404."
TAG = ["invitation-cards"]


@extend_schema_view(
    list=extend_schema(summary="Mening taklifnomalarim", tags=TAG),
    retrieve=extend_schema(summary="Taklifnoma tafsiloti", tags=TAG),
    create=extend_schema(summary="Yangi taklifnoma (qoralama)", tags=TAG),
    partial_update=extend_schema(summary="Taklifnomani tahrirlash", tags=TAG),
    destroy=extend_schema(summary="Taklifnomani o'chirish (javoblari bilan)", tags=TAG),
)
class MyInvitationCardViewSet(
    mixins.ListModelMixin,
    mixins.RetrieveModelMixin,
    mixins.CreateModelMixin,
    mixins.UpdateModelMixin,
    mixins.DestroyModelMixin,
    viewsets.GenericViewSet,
):
    serializer_class = CardSerializer
    permission_classes = [IsClientUser]
    queryset = InvitationCard.objects.none()
    lookup_value_regex = UUID_RE
    pagination_class = None
    filter_backends = []
    parser_classes = [JSONParser, MultiPartParser, FormParser]
    http_method_names = ["get", "post", "patch", "delete", "head", "options"]
    access_notes = {
        "*": AccessNote(ownership=OWN),
        "create": AccessNote(
            ownership="", conditions=(f"Bir hisobga ko'pi bilan {MAX_CARDS_PER_USER} ta taklifnoma.",)
        ),
        "designs": AccessNote(ownership=""),
    }

    def get_queryset(self):
        if getattr(self, "swagger_fake_view", False):
            return InvitationCard.objects.none()
        return InvitationCard.objects.filter(owner=self.request.user).order_by("-created_at")

    def perform_create(self, serializer):
        data = dict(serializer.validated_data)
        data.pop("remove_cover", None)
        serializer.instance = services.create_card(self.request, self.request.user, data)

    def perform_destroy(self, instance):
        services.delete_card(self.request, instance)

    @extend_schema(summary="Taklifnoma dizaynlari", tags=TAG, responses=DesignSerializer(many=True))
    @action(detail=False, methods=["get"])
    def designs(self, request):
        return Response(DesignSerializer(DESIGNS, many=True).data)

    @extend_schema(
        summary="E'lon qilish: havola mehmonlar uchun ochiladi", tags=TAG, request=None, responses=CardSerializer
    )
    @action(detail=True, methods=["post"])
    def publish(self, request, pk=None):
        card = services.set_published(request, self.get_object(), True)
        return Response(self.get_serializer(card).data)

    @extend_schema(summary="E'londan olish (qoralamaga qaytarish)", tags=TAG, request=None, responses=CardSerializer)
    @action(detail=True, methods=["post"])
    def unpublish(self, request, pk=None):
        card = services.set_published(request, self.get_object(), False)
        return Response(self.get_serializer(card).data)

    @extend_schema(summary="Mehmonlarning javoblari (RSVP)", tags=TAG, responses=RsvpSerializer(many=True))
    @action(detail=True, methods=["get"])
    def rsvps(self, request, pk=None):
        card = self.get_object()
        return Response(RsvpSerializer(card.rsvps.all(), many=True).data)


class PublicRsvpView(APIView):
    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "invitation_rsvp"
    access_notes = {
        "*": AccessNote(
            ownership="",
            conditions=(
                "Faqat e'lon qilingan va javob yoqilgan taklifnoma.",
                f"Bitta taklifnomaga ko'pi bilan {MAX_RSVPS_PER_CARD} ta javob; IP bo'yicha cheklov.",
            ),
        )
    }

    @extend_schema(
        summary="Mehmon javobi (RSVP) — hisobsiz",
        tags=TAG,
        request=RsvpCreateSerializer,
        responses={201: RsvpReceivedSerializer},
    )
    def post(self, request, slug):
        card = services.public_card(slug)
        body = RsvpCreateSerializer(data=request.data)
        body.is_valid(raise_exception=True)
        services.add_rsvp(card, dict(body.validated_data))
        return Response(
            {"ok": True, "message": "Rahmat! Javobingiz mezbonlarga yetkazildi."}, status=status.HTTP_201_CREATED
        )
