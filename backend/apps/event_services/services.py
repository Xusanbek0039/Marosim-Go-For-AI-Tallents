"""Provider access rules and write paths in one place (views stay thin, tests target these).

Scope: a provider-side account sees only providers it has an *active* membership in; anything else
is a 404 (``providers_for``), so a foreign provider's existence is never confirmed. Actions inside a
provider are decided by the membership's capabilities (``models.CAPABILITIES``). A provider blocked
by an admin (``is_active=False``) stays readable for its members but cannot be changed by them.
"""

import secrets

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import PermissionDenied, ValidationError

from apps.accounts.models import Role
from apps.audit.services import AuditAction, diff, record, snapshot
from apps.core.uploads import process_image

from .models import (
    Capability,
    JoinRequestStatus,
    KortejCar,
    MembershipRole,
    ProviderImage,
    ProviderJoinRequest,
    ProviderMembership,
    ServiceCategory,
    ServicePackage,
    ServiceProvider,
)

PROVIDER_AUDITED_FIELDS = [
    "name",
    "category",
    "extra_category",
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
]
PACKAGE_AUDITED_FIELDS = ["provider", "name", "price", "price_unit", "min_hours", "is_active", "position", "category"]
CAR_AUDITED_FIELDS = [
    "provider",
    "owner",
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
    "is_active",
]
MEMBERSHIP_AUDITED_FIELDS = ["provider", "user", "role", "is_active"]


def _alive(user) -> bool:
    return bool(user and user.is_authenticated and user.is_active and not user.is_deleted)


# ------------------------------------------------------------------- scoping
def active_memberships(user):
    """Memberships that grant provider-side access right now (blocked providers included, read-only)."""
    if not _alive(user) or user.role != Role.SERVICE_PROVIDER:
        return ProviderMembership.objects.none()
    return ProviderMembership.objects.filter(
        user=user, is_active=True, provider__deleted_at__isnull=True
    ).select_related("provider")


def providers_for(user):
    """Providers a provider-side account may see (others: none)."""
    ids = active_memberships(user).values("provider_id")
    return ServiceProvider.objects.filter(pk__in=ids, deleted_at__isnull=True)


def membership_of(user, provider: ServiceProvider) -> ProviderMembership | None:
    return active_memberships(user).filter(provider=provider).first()


def capabilities_of(membership: ProviderMembership | None, provider: ServiceProvider) -> frozenset[str]:
    if membership is None:
        return frozenset()
    if not provider.is_active:  # blocked by an admin: members may only look
        return membership.capabilities & {Capability.VIEW}
    return membership.capabilities


def capabilities_for(user, provider: ServiceProvider) -> frozenset[str]:
    return capabilities_of(membership_of(user, provider), provider)


def ensure_capability(user, provider: ServiceProvider, capability: str) -> None:
    if capability in capabilities_for(user, provider):
        return
    if not provider.is_active and membership_of(user, provider) is not None:
        raise PermissionDenied("Xizmat administrator tomonidan bloklangan — o'zgartirish mumkin emas.")
    raise PermissionDenied("Bu xizmatdagi rolingiz bu amalga ruxsat bermaydi.")


def can_manage_car(user, provider: ServiceProvider, car: KortejCar | None = None) -> bool:
    """Every kortej group member adds and edits *their own* car; the leader (MANAGE_PACKAGES) — every car.

    ``car=None`` asks whether ``user`` may add a car. A provider blocked by an admin leaves members only VIEW.
    """
    caps = capabilities_for(user, provider)
    if Capability.MANAGE_PACKAGES in caps:
        return True
    if not provider.is_active or Capability.VIEW not in caps:
        return False
    return car is None or (car.owner_id is not None and car.owner_id == user.pk)


def ensure_car_access(user, provider: ServiceProvider, car: KortejCar | None = None) -> None:
    if can_manage_car(user, provider, car):
        return
    if car is not None and Capability.VIEW in capabilities_for(user, provider) and provider.is_active:
        raise PermissionDenied("Faqat o'zingiz qo'shgan mashinani o'zgartira olasiz.")
    ensure_capability(user, provider, Capability.MANAGE_PACKAGES)


# -------------------------------------------------------------- write paths
@transaction.atomic
def create_provider(request, owner, **data) -> ServiceProvider:
    """Create a PRIVATE provider with ``owner`` as its OWNER member."""
    if not _alive(owner) or owner.role != Role.SERVICE_PROVIDER:
        raise ValidationError({"owner": ["Egasi faol SERVICE_PROVIDER rolidagi foydalanuvchi bo'lishi kerak."]})
    data.pop("publication_status", None)  # only the publication workflow changes it
    data.pop("is_active", None)  # only admins block / unblock
    provider = ServiceProvider.objects.create(**data)
    assign_join_code(provider)
    ProviderMembership.objects.create(provider=provider, user=owner, role=MembershipRole.OWNER)
    record(request, AuditAction.CREATE, provider, changes=snapshot(provider, PROVIDER_AUDITED_FIELDS))
    return provider


@transaction.atomic
def update_provider(request, serializer) -> ServiceProvider:
    before = snapshot(serializer.instance, PROVIDER_AUDITED_FIELDS)
    was_active = serializer.instance.is_active
    provider = serializer.save()
    changes = diff(before, snapshot(provider, PROVIDER_AUDITED_FIELDS))
    if was_active != provider.is_active:
        record(request, AuditAction.ACTIVATE if provider.is_active else AuditAction.DEACTIVATE, provider)
        changes.pop("is_active", None)
    if changes:
        record(request, AuditAction.UPDATE, provider, changes=changes)
    return provider


def _lock(provider: ServiceProvider) -> ServiceProvider:
    """Serialize changes of one provider (``SELECT … FOR UPDATE`` on PostgreSQL)."""
    return ServiceProvider.objects.select_for_update().get(pk=provider.pk)


def _active_owner_count(provider: ServiceProvider, exclude_pk=None) -> int:
    qs = ProviderMembership.objects.filter(provider=provider, role=MembershipRole.OWNER, is_active=True)
    if exclude_pk is not None:
        qs = qs.exclude(pk=exclude_pk)
    return qs.count()


@transaction.atomic
def add_member(request, provider: ServiceProvider, user, role: str) -> ProviderMembership:
    """Add (or re-activate) a member. Only active SERVICE_PROVIDER accounts can work for a provider."""
    if role not in MembershipRole.values:
        raise ValidationError({"role": ["Noma'lum a'zolik roli."]})
    if not _alive(user) or user.role != Role.SERVICE_PROVIDER:
        raise ValidationError({"user": ["Foydalanuvchi faol SERVICE_PROVIDER rolidagi hisob bo'lishi kerak."]})
    _lock(provider)
    membership, created = ProviderMembership.objects.get_or_create(
        provider=provider, user=user, defaults={"role": role, "is_active": True}
    )
    if created:
        record(request, AuditAction.CREATE, membership, changes=snapshot(membership, MEMBERSHIP_AUDITED_FIELDS))
        return membership
    return update_member(request, membership, role=role, is_active=True)


@transaction.atomic
def update_member(
    request, membership: ProviderMembership, *, role: str | None = None, is_active: bool | None = None
) -> ProviderMembership:
    """Change a member's role / activity; a provider never loses its last active OWNER."""
    _lock(membership.provider)
    membership.refresh_from_db()
    before = snapshot(membership, MEMBERSHIP_AUDITED_FIELDS)
    new_role = role if role is not None else membership.role
    new_active = is_active if is_active is not None else membership.is_active
    if new_role not in MembershipRole.values:
        raise ValidationError({"role": ["Noma'lum a'zolik roli."]})
    stops_being_owner = membership.role == MembershipRole.OWNER and membership.is_active
    stops_being_owner = stops_being_owner and (new_role != MembershipRole.OWNER or not new_active)
    if stops_being_owner and _active_owner_count(membership.provider, exclude_pk=membership.pk) == 0:
        raise ValidationError({"role": ["Xizmatda kamida bitta faol OWNER qolishi kerak."]})
    membership.role, membership.is_active = new_role, new_active
    membership.save(update_fields=["role", "is_active", "updated_at"])
    changes = diff(before, snapshot(membership, MEMBERSHIP_AUDITED_FIELDS))
    if changes:
        record(request, AuditAction.UPDATE, membership, changes=changes)
    return membership


MEMBER_NOT_FOUND = "Bu raqamga ega faol xizmat (SERVICE_PROVIDER) hisobi topilmadi."


def add_member_by_phone(request, provider: ServiceProvider, phone_number: str, role: str) -> ProviderMembership:
    """Add a SERVICE_PROVIDER account found by its login phone. One generic error for every miss."""
    from apps.accounts.models import User

    user = User.objects.alive().filter(phone_number=phone_number, role=Role.SERVICE_PROVIDER, is_active=True).first()
    if user is None:
        raise ValidationError({"phone_number": [MEMBER_NOT_FOUND]})
    if ProviderMembership.objects.filter(provider=provider, user=user, is_active=True).exists():
        raise ValidationError({"phone_number": ["Bu hisob allaqachon a'zo — rolini PATCH orqali o'zgartiring."]})
    return add_member(request, provider, user, role)


# ------------------------------------------------------- packages and cars
def _save_audited(request, serializer, fields, **save_kwargs):
    """Create or update one row through ``serializer`` and write the audit entry."""
    with transaction.atomic():
        if serializer.instance is None:
            row = serializer.save(**save_kwargs)
            record(request, AuditAction.CREATE, row, changes=snapshot(row, fields))
            return row
        before = snapshot(serializer.instance, fields)
        row = serializer.save(**save_kwargs)
        changes = diff(before, snapshot(row, fields))
        if changes:
            record(request, AuditAction.UPDATE, row, changes=changes)
        return row


def save_package(request, serializer, provider: ServiceProvider) -> ServicePackage:
    category = serializer.validated_data.get("category", "")
    if category and category not in provider.categories:
        raise ValidationError({"category": ["Paket turi xizmatning o'z turlaridan biri bo'lishi kerak."]})
    kwargs = {"provider": provider} if serializer.instance is None else {}
    return _save_audited(request, serializer, PACKAGE_AUDITED_FIELDS, **kwargs)


def save_car(request, serializer, provider: ServiceProvider) -> KortejCar:
    if provider.category != ServiceCategory.KORTEJ:
        raise ValidationError({"category": ["Mashinalar faqat kortej xizmatlariga qo'shiladi."]})
    kwargs = {}
    if serializer.instance is None:
        kwargs["provider"] = provider
        user = getattr(request, "user", None)
        if user is not None and user.is_authenticated and membership_of(user, provider) is not None:
            kwargs["owner"] = user  # a member adds their own car; panel admins add an unowned one
    return _save_audited(request, serializer, CAR_AUDITED_FIELDS, **kwargs)


@transaction.atomic
def delete_package(request, package: ServicePackage) -> None:
    package.soft_delete()
    record(request, AuditAction.DELETE, package)


@transaction.atomic
def delete_car(request, car: KortejCar) -> None:
    car.soft_delete()
    record(request, AuditAction.DELETE, car)


# ------------------------------------------------------------------ gallery
#: Same limits as the venue gallery: up to 20 images, 5 MB each (IMAGE_UPLOAD["MAX_BYTES"]).
MAX_GALLERY_IMAGES = 20
GALLERY_MAX_SIDE = 1920


def processed_image(upload, field: str = "image", max_side: int = GALLERY_MAX_SIDE):
    """``process_image`` with its error re-keyed to ``field``."""
    try:
        return process_image(upload, max_side=max_side)
    except ValidationError as exc:
        detail = exc.detail if isinstance(exc.detail, list) else [exc.detail]
        raise ValidationError({field: detail}) from None


@transaction.atomic
def add_gallery_image(request, provider: ServiceProvider, upload) -> ProviderImage:
    """Re-encode (WEBP, no EXIF) and append one image; the provider row is locked while counting."""
    provider = _lock(provider)
    count = provider.images.count()
    if count >= MAX_GALLERY_IMAGES:
        raise ValidationError({"image": [f"Ko'pi bilan {MAX_GALLERY_IMAGES} ta rasm yuklash mumkin."]})
    content = processed_image(upload)
    last = provider.images.order_by("-position").values_list("position", flat=True).first()
    image = ProviderImage.objects.create(provider=provider, image=content, position=(last or 0) + 1 if count else 0)
    record(request, AuditAction.CREATE, image, changes={"provider": str(provider.pk), "position": image.position})
    return image


@transaction.atomic
def delete_gallery_image(request, image: ProviderImage) -> None:
    image_id, provider_id, file = image.pk, image.provider_id, image.image
    image.delete()
    record(
        request,
        AuditAction.DELETE,
        image,
        changes={"provider": str(provider_id)},
        target_label=f"ProviderImage {image_id}",
    )
    transaction.on_commit(lambda: file.delete(save=False))


# --------------------------------------------------- team ID (join code) and join requests
#: 900 000 codes (100000–999999): no leading zero, so the ID reads and types the same everywhere.
JOIN_CODE_MIN, JOIN_CODE_MAX = 100_000, 999_999
JOIN_CODE_TRIES = 20
#: One account may have this many open requests at a time (and is throttled per hour on top).
MAX_PENDING_JOIN_REQUESTS = 3
JOIN_CODE_NOT_FOUND = "Bu ID bo'yicha faol guruh topilmadi."
ALREADY_IN_TEAM = "Siz allaqachon guruhdasiz. Boshqa guruhga qo'shilish uchun avval hozirgisidan chiqing."


def in_a_team(user, *, exclude_provider=None) -> bool:
    """One team at a time: an active membership of a live provider blocks joining another."""
    rows = ProviderMembership.objects.filter(
        user=user, is_active=True, provider__deleted_at__isnull=True, provider__is_active=True
    )
    if exclude_provider is not None:
        rows = rows.exclude(provider=exclude_provider)
    return rows.exists()


def _random_join_code() -> str:
    return str(JOIN_CODE_MIN + secrets.randbelow(JOIN_CODE_MAX - JOIN_CODE_MIN + 1))


def assign_join_code(provider: ServiceProvider) -> str:
    """Give ``provider`` a fresh unique 6-digit code. A clash (already taken / concurrent) retries."""
    for _ in range(JOIN_CODE_TRIES):
        code = _random_join_code()
        if code == provider.join_code or ServiceProvider.objects.filter(join_code=code).exists():
            continue
        try:
            with transaction.atomic():  # savepoint: a lost race on the unique index just retries
                ServiceProvider.objects.filter(pk=provider.pk).update(join_code=code)
        except IntegrityError:
            continue
        provider.join_code = code
        return code
    raise RuntimeError("Bo'sh guruh ID topilmadi.")  # practically unreachable (see JOIN_CODE_* above)


@transaction.atomic
def regenerate_join_code(request, provider: ServiceProvider) -> str:
    provider = _lock(provider)
    old = provider.join_code
    code = assign_join_code(provider)
    record(request, AuditAction.UPDATE, provider, changes={"join_code": ["***", "***"], "regenerated": bool(old)})
    return code


def _pending(qs):
    return qs.filter(status=JoinRequestStatus.PENDING)


@transaction.atomic
def create_join_request(request, user, code: str) -> ProviderJoinRequest:
    """``user`` asks to join the team with ``code``. Unknown / deleted / blocked teams: one generic error."""
    from . import notifications

    provider = ServiceProvider.objects.filter(join_code=code, deleted_at__isnull=True, is_active=True).first()
    if provider is None:
        raise ValidationError({"code": [JOIN_CODE_NOT_FOUND]})
    provider = _lock(provider)
    if ProviderMembership.objects.filter(provider=provider, user=user, is_active=True).exists():
        raise ValidationError({"code": ["Siz bu guruhga allaqachon a'zosiz."]})
    if in_a_team(user):
        raise ValidationError({"code": [ALREADY_IN_TEAM]})
    mine = ProviderJoinRequest.objects.filter(user=user)
    if _pending(mine).filter(provider=provider).exists():
        raise ValidationError({"code": ["Bu guruhga so'rovingiz allaqachon yuborilgan."]})
    if _pending(mine).count() >= MAX_PENDING_JOIN_REQUESTS:
        raise ValidationError({"code": [f"Bir vaqtda ko'pi bilan {MAX_PENDING_JOIN_REQUESTS} ta ochiq so'rov."]})
    join = ProviderJoinRequest.objects.create(provider=provider, user=user)
    record(request, AuditAction.CREATE, join, changes={"provider": str(provider.pk)})
    notifications.join_requested(join)
    return join


def _lock_request(join: ProviderJoinRequest) -> ProviderJoinRequest:
    join = ProviderJoinRequest.objects.select_for_update().select_related("provider", "user").get(pk=join.pk)
    if join.status != JoinRequestStatus.PENDING:
        raise ValidationError({"status": ["Bu so'rov allaqachon ko'rib chiqilgan."]})
    return join


@transaction.atomic
def cancel_join_request(request, join: ProviderJoinRequest) -> ProviderJoinRequest:
    join = _lock_request(join)
    join.status, join.decided_at = JoinRequestStatus.CANCELLED, timezone.now()
    join.save(update_fields=["status", "decided_at", "updated_at"])
    record(request, AuditAction.UPDATE, join, changes={"status": ["PENDING", "CANCELLED"]})
    return join


@transaction.atomic
def decide_join_request(request, join: ProviderJoinRequest, *, approve: bool, role: str = "") -> ProviderJoinRequest:
    """An OWNER approves (the account becomes a member with ``role``) or rejects a request."""
    from . import notifications

    _lock(join.provider)
    join = _lock_request(join)
    if approve:
        role = role or MembershipRole.VIEWER
        if role not in MembershipRole.values:
            raise ValidationError({"role": ["Noma'lum a'zolik roli."]})
        if role == MembershipRole.OWNER:
            raise ValidationError({"role": ["Boshqaruvni o'tkazish uchun alohida amal bor (transfer-ownership)."]})
        if in_a_team(join.user, exclude_provider=join.provider):
            raise ValidationError({"user": ["Bu foydalanuvchi boshqa guruhga qo'shilib bo'lgan. So'rovni rad eting."]})
        add_member(request, join.provider, join.user, role)  # refuses deleted / non-provider accounts
        join.role = role
        # One team at a time: the user's other open requests are withdrawn.
        _pending(ProviderJoinRequest.objects.filter(user=join.user).exclude(pk=join.pk)).update(
            status=JoinRequestStatus.CANCELLED, decided_at=timezone.now(), updated_at=timezone.now()
        )
    join.status = JoinRequestStatus.APPROVED if approve else JoinRequestStatus.REJECTED
    join.decided_by, join.decided_at = request.user, timezone.now()
    join.save(update_fields=["status", "role", "decided_by", "decided_at", "updated_at"])
    record(request, AuditAction.UPDATE, join, changes={"status": ["PENDING", join.status]})
    notifications.join_decided(join)
    return join


# ------------------------------------------------------------ leadership
@transaction.atomic
def transfer_ownership(request, provider: ServiceProvider, target: ProviderMembership, new_role: str) -> None:
    """The caller (an active OWNER) hands the team to ``target`` and becomes ``new_role`` (MANAGER/VIEWER)."""
    from . import notifications

    provider = _lock(provider)
    mine = (
        ProviderMembership.objects.select_for_update()
        .filter(provider=provider, user=request.user, is_active=True, role=MembershipRole.OWNER)
        .first()
    )
    if mine is None:
        raise PermissionDenied("Boshqaruvni faqat guruh egasi (OWNER) o'tkaza oladi.")
    target = ProviderMembership.objects.select_for_update().select_related("user").get(pk=target.pk)
    if target.provider_id != provider.pk or not target.is_active:
        raise ValidationError({"membership_id": ["Boshqaruv faqat guruhning faol a'zosiga o'tkaziladi."]})
    if target.pk == mine.pk:
        raise ValidationError({"membership_id": ["Boshqaruv allaqachon sizda."]})
    if not _alive(target.user) or target.user.role != Role.SERVICE_PROVIDER:
        raise ValidationError({"membership_id": ["Bu a'zoning hisobi faol emas."]})
    if new_role not in (MembershipRole.MANAGER, MembershipRole.VIEWER):
        raise ValidationError({"my_new_role": ["Faqat MANAGER yoki VIEWER."]})
    # New OWNER first, so the provider never has zero active owners (update_member checks it).
    update_member(request, target, role=MembershipRole.OWNER)
    update_member(request, mine, role=new_role)
    notifications.ownership_transferred(provider, target.user)


@transaction.atomic
def leave_provider(request, provider: ServiceProvider) -> None:
    """A member leaves the team. The last OWNER must hand the team over first."""
    membership = ProviderMembership.objects.filter(provider=provider, user=request.user, is_active=True).first()
    if membership is None:
        raise ValidationError({"detail": ["Siz bu guruh a'zosi emassiz."]})
    if membership.role == MembershipRole.OWNER and _active_owner_count(provider, exclude_pk=membership.pk) == 0:
        raise ValidationError({"detail": ["Avval boshqaruvni boshqa a'zoga o'tkazing."]})
    update_member(request, membership, is_active=False)
