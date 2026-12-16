"""Customer reviews (baho + izoh) and likes of venues, studios and event service providers.

Dependency direction: reviews → accounts / core; venues, studios and providers are referenced by
string so they may import ``reviews.services`` for their public cards without a cycle.

A row targets exactly one business: ``venue``, ``studio`` *or* ``provider`` (DB check constraint). One review and
one like per account per business. Hidden reviews (panel moderation) are kept for the audit trail
but never shown publicly and never counted in the rating.
"""

from django.conf import settings
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from apps.core.models import BaseModel

ONE_TARGET = (
    (Q(venue__isnull=False) & Q(studio__isnull=True) & Q(provider__isnull=True))
    | (Q(venue__isnull=True) & Q(studio__isnull=False) & Q(provider__isnull=True))
    | (Q(venue__isnull=True) & Q(studio__isnull=True) & Q(provider__isnull=False))
)


class TargetKind(models.TextChoices):
    VENUE = "venue", "To'yxona"
    STUDIO = "studio", "Studiya"
    SERVICE = "service", "Xizmat (kortej / dekor)"


class Review(BaseModel):
    venue = models.ForeignKey("venues.Venue", on_delete=models.CASCADE, null=True, blank=True, related_name="reviews")
    studio = models.ForeignKey(
        "studios.Studio", on_delete=models.CASCADE, null=True, blank=True, related_name="reviews"
    )
    provider = models.ForeignKey(
        "event_services.ServiceProvider", on_delete=models.CASCADE, null=True, blank=True, related_name="reviews"
    )
    author = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="reviews")
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    text = models.TextField(max_length=1000, blank=True)
    #: Set by a (super) admin. Hidden reviews are invisible to the public and excluded from ratings.
    is_hidden = models.BooleanField(default=False)
    moderated_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+"
    )
    moderated_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["venue", "is_hidden"]),
            models.Index(fields=["studio", "is_hidden"]),
            models.Index(fields=["provider", "is_hidden"]),
        ]
        constraints = [
            models.CheckConstraint(condition=ONE_TARGET, name="reviews_review_one_target"),
            models.CheckConstraint(condition=Q(rating__gte=1, rating__lte=5), name="reviews_review_rating_range"),
            models.UniqueConstraint(
                fields=["venue", "author"], condition=Q(venue__isnull=False), name="reviews_review_one_per_venue"
            ),
            models.UniqueConstraint(
                fields=["studio", "author"], condition=Q(studio__isnull=False), name="reviews_review_one_per_studio"
            ),
            models.UniqueConstraint(
                fields=["provider", "author"],
                condition=Q(provider__isnull=False),
                name="reviews_review_one_per_provider",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.venue_id or self.studio_id or self.provider_id} · {self.rating}★"

    @property
    def kind(self) -> str:
        if self.venue_id:
            return TargetKind.VENUE
        return TargetKind.STUDIO if self.studio_id else TargetKind.SERVICE

    @property
    def target(self):
        return self.venue or self.studio or self.provider


class Like(BaseModel):
    venue = models.ForeignKey("venues.Venue", on_delete=models.CASCADE, null=True, blank=True, related_name="likes")
    studio = models.ForeignKey("studios.Studio", on_delete=models.CASCADE, null=True, blank=True, related_name="likes")
    provider = models.ForeignKey(
        "event_services.ServiceProvider", on_delete=models.CASCADE, null=True, blank=True, related_name="likes"
    )
    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="likes")

    class Meta:
        constraints = [
            models.CheckConstraint(condition=ONE_TARGET, name="reviews_like_one_target"),
            models.UniqueConstraint(
                fields=["venue", "user"], condition=Q(venue__isnull=False), name="reviews_like_one_per_venue"
            ),
            models.UniqueConstraint(
                fields=["studio", "user"], condition=Q(studio__isnull=False), name="reviews_like_one_per_studio"
            ),
            models.UniqueConstraint(
                fields=["provider", "user"], condition=Q(provider__isnull=False), name="reviews_like_one_per_provider"
            ),
        ]

    def __str__(self) -> str:
        return f"♥ {self.venue_id or self.studio_id or self.provider_id}"
