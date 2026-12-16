from django.conf import settings
from django.urls import include, path, re_path
from django.views.generic import RedirectView
from django.views.static import serve
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.core.thumbnails import media_thumbnail
from apps.invitation_cards.page import card_page
from config.panel import serve_panel

urlpatterns = [
    path("api/v1/", include("config.api_v1")),
    path("api/v1/schema/", SpectacularAPIView.as_view(), name="schema"),
    path("api/v1/docs/", SpectacularSwaggerView.as_view(url_name="schema"), name="swagger-ui"),
    path("docs/", RedirectView.as_view(pattern_name="swagger-ui", permanent=False)),
    # Public invitation card page (apps.invitation_cards) — on every host, before the panel catch-all.
    path("t/<slug:slug>/", card_page, name="invitation-card-page"),
]

if settings.SERVE_MEDIA:
    urlpatterns += [
        # Resized catalog images for the mobile app (apps.core.thumbnails) — before the plain file route.
        re_path(r"^media/_w(?P<width>\d+)/(?P<path>.+)$", media_thumbnail, name="media-thumbnail"),
        re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT}),
    ]

if settings.SERVE_PANEL:
    # Last: everything that is not the API / media / static is the Super Admin panel (static export).
    urlpatterns += [re_path(r"^(?!api/|media/|static/)(?P<path>.*)$", serve_panel, name="panel")]
