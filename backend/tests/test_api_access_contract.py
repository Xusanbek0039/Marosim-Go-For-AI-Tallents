"""Role-based API contract: the published role metadata must match what the backend enforces.

1. Runtime matrix — every operation in the live OpenAPI schema is called as every caller
   (anonymous, USER, STUDIO, ADMIN without/with the required codes, SUPER_ADMIN) and the
   decision of DRF's permission layer is compared with ``x-allowed-roles``. New endpoints are
   picked up automatically.
2. Snapshot — the live metadata must equal ``contracts/api_access_contract.json``.
3. Documentation — every operation is documented and none needs manual access review.
4. Ownership — every declared ``ownership_scope`` is backed by a test listed in ``OWNERSHIP_TESTS``.
5. Resolver unit tests and "a new endpoint lands in the catalog with the right role".
"""

import re
import uuid

import pytest
from django.urls import path
from drf_spectacular.generators import SchemaGenerator
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import permissions as drf
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.test import APIClient
from rest_framework.views import APIView

from apps.accounts.access import PUBLIC, REVIEW_REQUIRED, ROLE_ORDER, AccessNote, resolve
from apps.accounts.models import Role
from apps.accounts.permissions import HasAdminPermission, IsSuperAdmin
from apps.monitoring import catalog, contract
from apps.storage import services as storage_services

from .conftest import bearer_client

ENDPOINTS = catalog.build()
CALLERS = (
    "ANONYMOUS",
    "USER",
    "STUDIO",
    "VENUE_OWNER",
    "SERVICE_PROVIDER",
    "ADMIN_NO_PERMS",
    "ADMIN_WITH_PERMS",
    "SUPER_ADMIN",
)


def expected_allowed(endpoint: dict, caller: str) -> bool:
    roles = endpoint["allowed_roles"]
    if PUBLIC in roles:
        return True
    if caller == "ANONYMOUS":
        return False
    if caller.startswith("ADMIN"):
        if "ADMIN" not in roles:
            return False
        return caller == "ADMIN_WITH_PERMS" or not endpoint["role_requirements"].get("ADMIN")
    return caller in roles


def concrete_url(template: str) -> str:
    return re.sub(r"\{[^}]+\}", lambda _: str(uuid.uuid4()), template)


class _NoNetworkGateway:
    def __getattr__(self, name):
        raise AssertionError(f"contract test must not call Google ({name})")


@pytest.fixture
def spy_permissions(monkeypatch):
    seen = {"checked": False, "denied": False}
    check, deny = APIView.check_permissions, APIView.permission_denied

    def check_permissions(self, request):
        seen["checked"] = True
        return check(self, request)

    def permission_denied(self, request, message=None, code=None):
        seen["denied"] = True
        return deny(self, request, message, code)

    monkeypatch.setattr(APIView, "check_permissions", check_permissions)
    monkeypatch.setattr(APIView, "permission_denied", permission_denied)
    return seen


@pytest.fixture
def no_google():
    storage_services.set_gateway(_NoNetworkGateway())
    yield
    storage_services.set_gateway(None)


def caller_client(caller: str, endpoint: dict, make_user) -> APIClient:
    if caller == "ANONYMOUS":
        client = APIClient()
    elif caller == "ADMIN_NO_PERMS":
        client = bearer_client(make_user(Role.ADMIN, admin_permissions=[]))
    elif caller == "ADMIN_WITH_PERMS":
        codes = endpoint["role_requirements"].get("ADMIN", [])
        client = bearer_client(make_user(Role.ADMIN, admin_permissions=list(codes)))
    else:
        client = bearer_client(make_user(Role(caller)))
    client.raise_request_exception = False  # this test is about the permission layer only
    return client


# ------------------------------------------------------------ 1. runtime
@pytest.mark.django_db
@pytest.mark.parametrize("caller", CALLERS)
@pytest.mark.parametrize("endpoint", ENDPOINTS, ids=lambda e: f"{e['method']} {e['path']}")
def test_permission_layer_matches_documented_roles(endpoint, caller, make_user, spy_permissions, no_google):
    client = caller_client(caller, endpoint, make_user)
    response = client.generic(
        endpoint["method"], concrete_url(endpoint["path"]), data="{}", content_type="application/json"
    )
    allowed = expected_allowed(endpoint, caller)

    assert spy_permissions["checked"], f"permission layer never ran (status {response.status_code})"
    if allowed:
        assert not spy_permissions["denied"], (
            f"{caller} is documented as allowed but was denied ({response.status_code}) — "
            f"documented roles: {endpoint['allowed_roles']}"
        )
    else:
        assert spy_permissions["denied"], (
            f"{caller} is documented as denied but passed the permission layer ({response.status_code})"
        )
        assert response.status_code in (401, 403)


# ----------------------------------------------------------- 2. snapshot
def test_live_api_matches_reviewed_contract():
    changes = contract.diff(contract.load(), contract.current())
    assert not any(changes.values()), (
        "API access contract changed. Review the change, run `python manage.py api_contract --write`, "
        f"and add an API changelog entry.\n{changes}"
    )


# ------------------------------------------------- 3. metadata hygiene
@pytest.mark.parametrize("endpoint", ENDPOINTS, ids=lambda e: f"{e['method']} {e['path']}")
def test_operation_metadata_is_consistent(endpoint):
    roles = endpoint["allowed_roles"]
    assert endpoint["access_status"] != REVIEW_REQUIRED, endpoint["review_reasons"]
    assert roles, "no role can call this operation"
    assert set(roles) <= set(ROLE_ORDER)
    assert list(roles) == [r for r in ROLE_ORDER if r in roles]
    if PUBLIC in roles:
        assert roles == [PUBLIC] and endpoint["auth_type"] == "NONE" and not endpoint["auth_required"]
    else:
        assert endpoint["auth_type"] == "JWT" and endpoint["auth_required"]
    assert set(endpoint["role_requirements"]) <= set(roles)
    assert endpoint["roles"] == roles  # legacy x-access agrees with the new extensions
    assert endpoint["api_version"] == "v1"


@pytest.mark.parametrize("endpoint", ENDPOINTS, ids=lambda e: f"{e['method']} {e['path']}")
def test_operation_is_documented(endpoint):
    assert endpoint["documentation_status"] == "DOCUMENTED", endpoint["documentation_missing"]


def test_schema_exposes_role_extensions():
    op = catalog.get_schema()["paths"]["/api/v1/users/{id}/pinfl/"]["get"]
    assert op["x-allowed-roles"] == ["ADMIN", "SUPER_ADMIN"]
    assert op["x-required-permissions"] == ["users.view_pinfl"]
    assert op["x-auth-type"] == "JWT"
    assert op["x-ownership-scope"].startswith("Faqat USER, STUDIO, VENUE_OWNER va SERVICE_PROVIDER")
    assert op["x-access-status"] == "DERIVED"
    assert any("PINFL_REVEAL" in c for c in op["x-access-conditions"])
    me = catalog.get_schema()["paths"]["/api/v1/auth/me/"]["get"]
    assert me["x-allowed-roles"] == ["USER", "STUDIO", "VENUE_OWNER", "SERVICE_PROVIDER", "ADMIN", "SUPER_ADMIN"]
    assert "403" not in me["responses"]  # any signed-in role passes


# ----------------------------------------------------------- 4. ownership
#: operation_id -> name of the test in this module that proves the declared data scope.
OWNERSHIP_TESTS = {
    **dict.fromkeys(
        [
            "users_list",
            "users_create",
            "users_retrieve",
            "users_partial_update",
            "users_destroy",
            "users_pinfl_retrieve",
            "users_verify_phone_create",
        ],
        "test_users_scope_is_client_accounts_only",
    ),
    **dict.fromkeys(
        [
            "admins_list",
            "admins_create",
            "admins_retrieve",
            "admins_partial_update",
            "admins_destroy",
            "admins_pinfl_retrieve",
            "admins_verify_phone_create",
        ],
        "test_admins_scope_is_admin_accounts_only",
    ),
    **dict.fromkeys(
        ["studios_list", "studios_create", "studios_retrieve", "studios_partial_update", "studios_destroy"],
        "test_studios_scope_excludes_deleted",
    ),
    **dict.fromkeys(["auth_me_retrieve", "auth_me_partial_update"], "test_me_is_own_account_only"),
    # ceremonies — tests live in tests/test_ceremonies.py (aliased below so they are not collected twice)
    **dict.fromkeys(
        [
            "ceremonies_list",
            "ceremonies_create",
            "ceremonies_retrieve",
            "ceremonies_partial_update",
            "ceremonies_participants_list",
            "ceremonies_participants_create",
            "ceremonies_participants_destroy",
            "studios_me_ceremonies_list",
        ],
        "ownership_ceremony_scope_is_own_studio",
    ),
    "studios_me_list": "ownership_studio_me_is_own_memberships",
    **dict.fromkeys(["me_ceremonies_list", "me_ceremonies_retrieve"], "ownership_user_ceremony_scope"),
    **dict.fromkeys(
        ["me_invitations_list", "me_invitations_accept_create", "me_invitations_decline_create"],
        "ownership_invitation_scope_is_own_phone",
    ),
    # ceremony ownership (Phase C) — tests live in tests/test_ceremony_invitations.py
    **dict.fromkeys(["ceremonies_owners_list", "ceremonies_owners_invite_create"], "ownership_studio_owner_scope"),
    **dict.fromkeys(
        [
            "me_ceremonies_members_retrieve",
            "me_ceremonies_invitations_list",
            "me_ceremonies_invitations_create",
            "me_ceremonies_owner_requests_list",
        ],
        "ownership_owner_actions_need_ownership",
    ),
    **dict.fromkeys(
        ["me_ceremonies_invitations_revoke_create", "me_ceremonies_invitations_resend_create"],
        "ownership_nested_ids_scoped_to_ceremony",
    ),
    "me_ceremonies_viewers_revoke_create": "ownership_owner_revokes_only_own_grants",
    **dict.fromkeys(
        ["me_ceremonies_owner_requests_approve_create", "me_ceremonies_owner_requests_reject_create"],
        "ownership_owner_request_votes",
    ),
    "me_ceremonies_leave_create": "ownership_leave_is_own_access",
    "me_invitations_retrieve": "ownership_invitation_detail_is_recipient_only",
    # media (Phase D) — tests live in tests/test_media_upload.py
    **dict.fromkeys(
        [
            "ceremonies_media_list",
            "ceremonies_media_uploads_create",
            "ceremonies_media_uploads_retrieve",
            "ceremonies_media_uploads_complete_create",
            "ceremonies_media_uploads_cancel_create",
        ],
        "ownership_media_scope_is_own_studio",
    ),
    # media deletion — tests live in tests/test_media_deletion.py
    **dict.fromkeys(
        [
            "ceremonies_media_uploads_destroy",
            "ceremonies_media_delete_request_create",
            "ceremonies_media_delete_request_cancel_create",
        ],
        "ownership_media_deletion_is_own_studio",
    ),
    **dict.fromkeys(
        [
            "admin_media_deletion_requests_list",
            "admin_media_deletion_requests_summary_retrieve",
            "admin_media_deletion_requests_retrieve",
            "admin_media_deletion_requests_approve_create",
            "admin_media_deletion_requests_reject_create",
        ],
        "ownership_admin_deletion_requests",
    ),
    # help tickets — tests live in tests/test_support.py
    **dict.fromkeys(
        [
            "support_tickets_list",
            "support_tickets_create",
            "support_tickets_summary_retrieve",
            "support_tickets_retrieve",
            "support_tickets_close_create",
            "support_tickets_messages_create",
        ],
        "ownership_support_own_tickets",
    ),
    **dict.fromkeys(
        [
            "admin_support_tickets_list",
            "admin_support_tickets_summary_retrieve",
            "admin_support_tickets_retrieve",
            "admin_support_tickets_close_create",
            "admin_support_tickets_messages_create",
        ],
        "ownership_support_staff_queue",
    ),
    **dict.fromkeys(
        [
            "admin_support_applications_list",
            "admin_support_applications_summary_retrieve",
            "admin_support_applications_retrieve",
            "admin_support_applications_partial_update",
        ],
        "ownership_partner_applications",
    ),
    # couple / guest media (Phase E) — tests live in tests/test_media_sharing.py
    **dict.fromkeys(
        [
            "me_ceremonies_media_list",
            "me_ceremonies_media_thumbnail_retrieve",
            "me_ceremonies_media_stream_retrieve",
            "me_ceremonies_media_download_retrieve",
        ],
        "ownership_member_media_scope",
    ),
    # venue panel + gallery — tests live in tests/test_admin_venues.py
    **dict.fromkeys(
        [
            "admin_venues_list",
            "admin_venues_create",
            "admin_venues_retrieve",
            "admin_venues_partial_update",
            "admin_venues_destroy",
            "admin_venues_halls_create",
            "admin_venues_halls_partial_update",
            "admin_venues_images_create",
            "admin_venues_images_destroy",
        ],
        "ownership_admin_venues_all",
    ),
    **dict.fromkeys(
        ["venue_owner_venues_images_list", "venue_owner_venues_images_create", "venue_owner_venues_images_destroy"],
        "ownership_venue_gallery_by_membership",
    ),
    # venues — tests live in tests/test_venues.py
    **dict.fromkeys(
        [
            "venue_owner_venues_list",
            "venue_owner_venues_retrieve",
            "venue_owner_venues_partial_update",
            "venue_owner_venues_halls_list",
            "venue_owner_venues_halls_create",
            "venue_owner_venues_halls_partial_update",
            "venue_owner_venues_members_list",
            "venue_owner_venues_members_create",
            "venue_owner_venues_members_partial_update",
        ],
        "ownership_venue_scope_is_own_membership",
    ),
    # hall sessions + bookings — tests live in tests/test_venue_bookings.py
    **dict.fromkeys(
        [
            "me_venue_bookings_list",
            "me_venue_bookings_retrieve",
            "me_venue_bookings_cancel_create",
            "venue_owner_venues_bookings_list",
            "venue_owner_venues_bookings_create",
            "venue_owner_venues_bookings_partial_update",
            "venue_owner_venues_bookings_confirm_create",
            "venue_owner_venues_bookings_reject_create",
            "venue_owner_venues_bookings_cancel_create",
            "venue_owner_venues_calendar_retrieve",
            "venue_owner_venues_halls_sessions_list",
            "venue_owner_venues_halls_sessions_create",
            "venue_owner_venues_halls_sessions_partial_update",
        ],
        "ownership_hall_booking_scope",
    ),
    # reviews, studio catalog / portfolio, panel schedules — tests live in tests/test_reviews_and_catalog.py
    **dict.fromkeys(
        [
            f"{prefix}_{op}"
            for prefix in ("venues", "public_studios")
            for op in ("like_create", "like_destroy", "reviews_mine_update", "reviews_mine_destroy")
        ],
        "ownership_review_scope_is_own",
    ),
    **dict.fromkeys(
        ["admin_reviews_list", "admin_reviews_retrieve", "admin_reviews_partial_update", "admin_reviews_destroy"],
        "ownership_admin_reviews_all",
    ),
    **dict.fromkeys(
        ["studios_me_images_list", "studios_me_images_create", "studios_me_images_destroy"],
        "ownership_studio_portfolio_is_own",
    ),
    # reels, reactions, comments, chat, studio calendar — tests/test_studio_portfolio_engagement.py
    **dict.fromkeys(["studios_me_reels_create", "studios_me_images_partial_update"], "ownership_studio_reels_are_own"),
    **dict.fromkeys(
        [
            "public_studios_portfolio_reaction_update",
            "public_studios_portfolio_reaction_destroy",
            "public_studios_portfolio_comments_destroy",
            "studios_me_images_comments_list",
            "studios_me_images_comments_destroy",
        ],
        "ownership_portfolio_engagement_is_own",
    ),
    **dict.fromkeys(
        [
            "me_studio_chats_list",
            "me_studio_chats_retrieve",
            "me_studio_chats_create",
            "studios_me_chats_list",
            "studios_me_chats_retrieve",
            "studios_me_chats_create",
        ],
        "ownership_studio_chat_is_private",
    ),
    **dict.fromkeys(
        ["studios_me_schedule_retrieve", "studios_me_schedule_partial_update", "studios_me_schedule_days_update"],
        "ownership_studio_schedule_is_own",
    ),
    # folders, per-account capabilities, studio space — tests/test_account_folders_features.py
    "me_ceremonies_folder_partial_update": "ownership_folders_are_personal",
    **dict.fromkeys(["users_folders_list", "users_folders_partial_update"], "ownership_admin_user_folders"),
    **dict.fromkeys(["users_features_list", "users_features_partial_update"], "ownership_account_features"),
    "studios_me_storage_retrieve": "ownership_studio_storage_is_own",
    **dict.fromkeys(
        ["studios_calendar_list", "studios_images_create", "studios_images_destroy"],
        "ownership_panel_studio_calendar_portfolio",
    ),
    **dict.fromkeys(
        [
            "admin_venues_calendar_retrieve",
            "admin_venues_bookings_list",
            "admin_venues_bookings_create",
            "admin_venues_bookings_partial_update",
            "admin_venues_bookings_confirm_create",
            "admin_venues_bookings_reject_create",
            "admin_venues_bookings_cancel_create",
            "admin_venues_halls_sessions_list",
            "admin_venues_halls_sessions_create",
            "admin_venues_halls_sessions_partial_update",
        ],
        "ownership_panel_venue_schedule",
    ),
    # event services (kortej, dekoratsiya) — tests live in tests/test_event_services.py
    **{
        f"service_provider_providers_{op}": "ownership_provider_scope_is_own_membership"
        for op in (
            "list",
            "retrieve",
            "partial_update",
            "packages_list",
            "packages_create",
            "packages_partial_update",
            "packages_destroy",
            "cars_list",
            "cars_create",
            "cars_partial_update",
            "cars_destroy",
            "images_list",
            "images_create",
            "images_destroy",
            "members_list",
            "members_create",
            "members_partial_update",
            "calendar_retrieve",
            "bookings_list",
            "bookings_create",
            "bookings_partial_update",
            "bookings_confirm_create",
            "bookings_reject_create",
            "bookings_cancel_create",
            "join_requests_list",
            "join_requests_approve_create",
            "join_requests_reject_create",
            "join_code_create",
            "transfer_ownership_create",
            "leave_create",
        )
    },
    **dict.fromkeys(
        [
            "service_provider_join_requests_list",
            "service_provider_join_requests_cancel_create",
        ],
        "ownership_team_join_requests",
    ),
    **dict.fromkeys(
        [
            "service_provider_notifications_list",
            "service_provider_notifications_read_create",
            "service_provider_notifications_read_all_create",
        ],
        "ownership_service_team_notifications",
    ),
    **{
        f"admin_services_{op}": "ownership_admin_services_all"
        for op in (
            "list",
            "create",
            "retrieve",
            "partial_update",
            "destroy",
            "packages_list",
            "packages_create",
            "packages_partial_update",
            "packages_destroy",
            "cars_list",
            "cars_create",
            "cars_partial_update",
            "cars_destroy",
            "images_list",
            "images_create",
            "images_destroy",
        )
    },
    **{
        f"admin_services_{op}": "ownership_panel_service_schedule"
        for op in (
            "calendar_retrieve",
            "bookings_list",
            "bookings_create",
            "bookings_partial_update",
            "bookings_confirm_create",
            "bookings_reject_create",
            "bookings_cancel_create",
        )
    },
    **dict.fromkeys(
        ["me_service_bookings_list", "me_service_bookings_retrieve", "me_service_bookings_cancel_create"],
        "ownership_service_booking_scope",
    ),
    # subscriptions — tests live in tests/test_subscriptions.py
    "me_subscriptions_targets_list": "ownership_subscription_targets",
    "me_subscriptions_billing_list": "ownership_business_billing_is_own",
    **dict.fromkeys(
        [
            "admin_backup_list",
            "admin_backup_retrieve",
            "admin_backup_summary_retrieve",
            "admin_backup_sync_create",
            "admin_backup_backup_create",
            "admin_backup_release_create",
            "admin_backup_extend_premium_create",
            "admin_backup_ceremonies_media_list",
            "admin_backup_ceremonies_media_destroy",
            "admin_backup_ceremonies_media_download_retrieve",
            "admin_backup_ceremonies_media_stream_retrieve",
            "admin_backup_ceremonies_media_thumbnail_retrieve",
        ],
        "ownership_backup_admin_rights",
    ),
    **dict.fromkeys(
        [
            "me_backup_retrieve",
            "me_notifications_list",
            "me_notifications_read_all_create",
            "me_notifications_read_create",
        ],
        "ownership_backup_own_state",
    ),
    **dict.fromkeys(
        [
            "admin_finance_list",
            "admin_finance_create",
            "admin_finance_rate_partial_update",
            "admin_finance_report_retrieve",
            "admin_finance_destroy",
        ],
        "ownership_finance_rights_from_codes",
    ),
    **dict.fromkeys(["me_subscriptions_list", "me_subscriptions_cancel_create"], "ownership_my_subscriptions"),
    **dict.fromkeys(
        [
            "admin_subscriptions_list",
            "admin_subscriptions_create",
            "admin_subscriptions_summary_retrieve",
            "admin_subscriptions_retrieve",
            "admin_subscriptions_approve_create",
            "admin_subscriptions_cancel_create",
            "admin_subscriptions_reject_create",
        ],
        "ownership_admin_subscriptions",
    ),
    # virtual try-on — tests live in tests/test_virtual_tryon.py
    "virtual_tryon_sessions_finish_create": "ownership_tryon_sessions_are_own",
    **dict.fromkeys(
        ["virtual_tryon_favorites_list", "virtual_tryon_favorites_create", "virtual_tryon_favorites_destroy"],
        "ownership_tryon_favorites_are_own",
    ),
    # AI try-on (Decart) — tests live in tests/test_ai_tryon.py
    "virtual_tryon_ai_status_retrieve": "ownership_ai_status_is_own_budget",
    **dict.fromkeys(
        [
            "virtual_tryon_ai_sessions_create",
            "virtual_tryon_ai_sessions_retrieve",
            "virtual_tryon_ai_sessions_finish_create",
        ],
        "ownership_ai_sessions_are_own",
    ),
    "virtual_tryon_ai_sessions_token_create": "ownership_ai_tokens_only_for_own_active_session",
    **dict.fromkeys(
        [
            "virtual_tryon_looks_list",
            "virtual_tryon_looks_create",
            "virtual_tryon_looks_destroy",
            "virtual_tryon_looks_image_retrieve",
        ],
        "ownership_saved_looks_are_private",
    ),
    **dict.fromkeys(
        [
            "virtual_tryon_looks_download_retrieve",
            "virtual_tryon_looks_video_retrieve",
            "virtual_tryon_orders_list",
            "virtual_tryon_orders_create",
            "virtual_tryon_orders_retrieve",
        ],
        "ownership_look_files_and_orders_are_own",
    ),
    # digital invitation cards — tests live in tests/test_invitation_cards.py
    **dict.fromkeys(
        [
            "me_invitation_cards_list",
            "me_invitation_cards_retrieve",
            "me_invitation_cards_partial_update",
            "me_invitation_cards_destroy",
            "me_invitation_cards_publish_create",
            "me_invitation_cards_unpublish_create",
            "me_invitation_cards_rsvps_list",
        ],
        "ownership_invitation_cards_are_own",
    ),
    # AI event planner — tests live in tests/test_event_planner.py
    **dict.fromkeys(
        [
            "ai_planner_conversations_list",
            "ai_planner_conversations_create",
            "ai_planner_conversations_retrieve",
            "ai_planner_conversations_partial_update",
            "ai_planner_conversations_destroy",
            "ai_planner_conversations_archive_create",
            "ai_planner_conversations_unarchive_create",
            "ai_planner_conversations_confirm_plan_create",
            "ai_planner_conversations_messages_list",
            "ai_planner_conversations_messages_create",
            "ai_planner_messages_feedback_create",
            "ai_planner_messages_report_create",
            "ai_planner_plans_list",
            "ai_planner_plans_create",
            "ai_planner_plans_retrieve",
            "ai_planner_plans_partial_update",
            "ai_planner_plans_destroy",
            "ai_planner_plans_archive_create",
            "ai_planner_plans_unarchive_create",
            "ai_planner_plans_duplicate_create",
            "ai_planner_plans_recommendations_retrieve",
            "ai_planner_plans_summary_retrieve",
            "ai_planner_plans_items_list",
            "ai_planner_plans_items_create",
            "ai_planner_plans_items_retrieve",
            "ai_planner_plans_items_partial_update",
            "ai_planner_plans_items_destroy",
        ],
        "ownership_planner_data_is_own",
    ),
    **dict.fromkeys(
        [
            "ai_planner_status_retrieve",
            "ai_planner_usage_retrieve",
            "ai_planner_export_retrieve",
            "ai_planner_delete_data_create",
        ],
        "ownership_planner_own_account_data",
    ),
    **dict.fromkeys(
        [
            "admin_ai_planner_conversations_list",
            "admin_ai_planner_conversations_retrieve",
            "admin_ai_planner_reports_list",
            "admin_ai_planner_reports_retrieve",
            "admin_ai_planner_reports_partial_update",
        ],
        "ownership_planner_admin_masked_and_audited",
    ),
    # V5.0-D/E pricing + publication — tests/test_venue_pricing.py
    **dict.fromkeys(
        [
            "venue_owner_venues_pricing_rules_list",
            "venue_owner_venues_pricing_rules_create",
            "venue_owner_venues_pricing_rules_partial_update",
            "venue_owner_venues_pricing_rules_destroy",
            "venue_owner_venues_quote_retrieve",
            "venue_owner_venues_publication_requests_list",
            "venue_owner_venues_publication_request_create",
            "venue_owner_venues_publication_withdraw_create",
            "admin_venues_publication_requests_list",
        ],
        "ownership_venue_pricing_publication_by_membership",
    ),
    # service reviews — tests/test_reviews_and_catalog.py
    **dict.fromkeys(
        [
            "services_like_create",
            "services_like_destroy",
            "services_reviews_mine_update",
            "services_reviews_mine_destroy",
        ],
        "ownership_review_scope_is_own",
    ),
    # V4.1-F monitoring + storage dashboard — tests/test_admin_ceremonies.py
    **dict.fromkeys(["admin_ceremonies_list", "admin_ceremonies_retrieve"], "ownership_admin_ceremonies_super_only"),
    **dict.fromkeys(
        ["admin_storage_stats_retrieve", "admin_storage_uploads_list"], "ownership_storage_dashboard_super_only"
    ),
}

from . import test_ceremonies as _ceremony_tests  # noqa: E402

ownership_ceremony_scope_is_own_studio = _ceremony_tests.test_ceremony_scope_is_own_studio
ownership_studio_me_is_own_memberships = _ceremony_tests.test_studio_me_lists_own_memberships_only
ownership_user_ceremony_scope = _ceremony_tests.test_user_ceremony_scope_is_own_participation
ownership_invitation_scope_is_own_phone = _ceremony_tests.test_invitation_scope_is_own_phone

from . import test_ceremony_invitations as _ownership_tests  # noqa: E402

ownership_studio_owner_scope = _ownership_tests.test_cross_ceremony_and_cross_studio_denied
ownership_owner_actions_need_ownership = _ownership_tests.test_viewer_cannot_invite_promote_or_manage
ownership_nested_ids_scoped_to_ceremony = _ownership_tests.test_other_ceremony_ids_do_not_leak_through_nested_routes
ownership_owner_revokes_only_own_grants = _ownership_tests.test_owner_cannot_revoke_unrelated_access
ownership_owner_request_votes = _ownership_tests.test_multiple_owners_need_existing_owner_approval
ownership_leave_is_own_access = _ownership_tests.test_leaving_owner_takes_their_pending_invitations_and_votes_along
ownership_invitation_detail_is_recipient_only = _ownership_tests.test_wrong_user_cannot_see_or_accept_invitation

from . import test_media_upload as _media_tests  # noqa: E402

ownership_media_scope_is_own_studio = _media_tests.test_upload_scope_and_roles

from . import test_media_deletion as _deletion_tests  # noqa: E402
from . import test_partner_applications as _application_tests  # noqa: E402
from . import test_support as _support_tests  # noqa: E402

ownership_support_own_tickets = _support_tests.test_authors_see_only_their_own_tickets_and_can_close_and_reopen
ownership_support_staff_queue = _support_tests.test_admin_tickets_go_to_super_admin_only
ownership_partner_applications = _application_tests.test_staff_with_support_view_review_applications

ownership_media_deletion_is_own_studio = (
    _deletion_tests.test_studio_dismisses_unfinished_upload_and_session_is_cancelled
)
ownership_admin_deletion_requests = _deletion_tests.test_request_is_listed_for_admins_and_approval_trashes_drive_files

from . import test_media_sharing as _sharing_tests  # noqa: E402

ownership_member_media_scope = _sharing_tests.test_strangers_studio_and_other_ceremonies_get_404

from . import test_venues as _venue_tests  # noqa: E402

ownership_venue_scope_is_own_membership = _venue_tests.test_venue_scope_is_own_membership

from . import test_admin_venues as _admin_venue_tests  # noqa: E402

ownership_admin_venues_all = _admin_venue_tests.test_admin_venue_rights_come_only_from_granted_codes
ownership_venue_gallery_by_membership = _admin_venue_tests.test_gallery_rights_follow_membership

from . import test_venue_bookings as _booking_tests  # noqa: E402

ownership_hall_booking_scope = _booking_tests.test_booking_scope_is_own

from . import test_reviews_and_catalog as _review_tests  # noqa: E402

ownership_review_scope_is_own = _review_tests.test_review_scope_is_own
ownership_admin_reviews_all = _review_tests.test_admin_review_moderation_needs_codes
ownership_studio_portfolio_is_own = _review_tests.test_studio_portfolio_is_own_studio
ownership_panel_studio_calendar_portfolio = _review_tests.test_panel_studio_calendar_and_portfolio
ownership_panel_venue_schedule = _review_tests.test_panel_controls_every_venue_schedule

from . import test_studio_portfolio_engagement as _engagement_tests  # noqa: E402

ownership_studio_reels_are_own = _engagement_tests.test_uploader_cannot_add_reels_or_edit_captions
ownership_portfolio_engagement_is_own = _engagement_tests.test_reactions_and_comments
ownership_studio_chat_is_private = _engagement_tests.test_chat_needs_galichka_and_is_private
ownership_studio_schedule_is_own = _engagement_tests.test_studio_marks_busy_and_off_days

from . import test_account_folders_features as _folder_tests  # noqa: E402

ownership_folders_are_personal = _folder_tests.test_user_folders_are_personal
ownership_admin_user_folders = _folder_tests.test_admin_manages_user_folders
ownership_account_features = _folder_tests.test_capabilities_per_account
ownership_studio_storage_is_own = _folder_tests.test_portfolio_quota

from . import test_event_services as _service_tests  # noqa: E402

ownership_provider_scope_is_own_membership = _service_tests.test_provider_scope_is_own_membership
ownership_admin_services_all = _service_tests.test_admin_provider_rights_come_only_from_granted_codes
ownership_panel_service_schedule = _service_tests.test_panel_controls_every_provider_schedule
ownership_service_booking_scope = _service_tests.test_booking_scope_is_own
ownership_service_team_notifications = _service_tests.test_every_team_member_is_notified_of_orders
ownership_team_join_requests = _service_tests.test_partner_joins_a_kortej_by_its_id_and_the_leader_decides

from . import test_subscriptions as _subscription_tests  # noqa: E402

ownership_my_subscriptions = _subscription_tests.test_my_subscriptions_scope_is_own
ownership_admin_subscriptions = _subscription_tests.test_admin_rights_come_only_from_granted_codes

from . import test_paid_badges_policy as _badge_tests  # noqa: E402

ownership_subscription_targets = _badge_tests.test_business_purchase_ownership_and_plan_scope

from . import test_premium_finance as _premium_tests  # noqa: E402

ownership_business_billing_is_own = (
    _premium_tests.test_unpaid_studio_leaves_the_catalog_after_grace_and_returns_when_paid
)
from . import test_backup as _backup_tests  # noqa: E402

ownership_backup_admin_rights = _backup_tests.test_admin_sees_states_moves_users_and_views_backed_up_media
ownership_backup_own_state = _backup_tests.test_free_period_starts_from_the_first_video_and_ends_in_backup
ownership_finance_rights_from_codes = _premium_tests.test_finance_report_counts_income_ai_costs_and_manual_expenses

from . import test_virtual_tryon as _tryon_tests  # noqa: E402

ownership_tryon_sessions_are_own = _tryon_tests.test_sessions_are_own_and_only_for_wearable_garments
ownership_tryon_favorites_are_own = _tryon_tests.test_favorites_are_personal

from . import test_ai_tryon as _ai_tryon_tests  # noqa: E402

ownership_ai_status_is_own_budget = _ai_tryon_tests.test_one_active_session_per_user
ownership_ai_sessions_are_own = _ai_tryon_tests.test_one_active_session_per_user
ownership_ai_tokens_only_for_own_active_session = _ai_tryon_tests.test_token_only_for_own_active_unexpired_session
ownership_saved_looks_are_private = _ai_tryon_tests.test_saved_looks_are_private_files
ownership_look_files_and_orders_are_own = _ai_tryon_tests.test_look_files_and_garment_orders_are_own

from . import test_event_planner as _planner_tests  # noqa: E402
from . import test_invitation_cards as _card_tests  # noqa: E402

ownership_planner_data_is_own = _planner_tests.test_planner_data_is_isolated_per_user
ownership_planner_own_account_data = _planner_tests.test_feedback_report_export_and_delete
ownership_planner_admin_masked_and_audited = _planner_tests.test_admin_rights_come_only_from_ai_codes
ownership_invitation_cards_are_own = _card_tests.test_cards_are_private_per_owner

from . import test_admin_ceremonies as _monitoring_tests  # noqa: E402
from . import test_venue_pricing as _pricing_tests  # noqa: E402

ownership_venue_pricing_publication_by_membership = (
    _pricing_tests.test_pricing_and_publication_routes_are_scoped_to_membership
)
ownership_admin_ceremonies_super_only = _monitoring_tests.test_only_super_admin
ownership_storage_dashboard_super_only = _monitoring_tests.test_storage_dashboard_is_super_admin_only


@pytest.mark.parametrize(
    "endpoint", [e for e in ENDPOINTS if e["ownership_scope"]], ids=lambda e: f"{e['method']} {e['path']}"
)
def test_every_ownership_scope_has_a_test(endpoint):
    name = OWNERSHIP_TESTS.get(endpoint["id"])
    assert name, f"{endpoint['id']} declares ownership_scope but no test is registered in OWNERSHIP_TESTS"
    assert callable(globals().get(name)), f"{name} does not exist"


@pytest.mark.django_db
def test_users_scope_is_client_accounts_only(super_admin, admin_user, plain_user, studio_user, client_for):
    client = client_for(super_admin)
    listed = {row["id"] for row in client.get("/api/v1/users/?page_size=100").data["results"]}
    assert {str(plain_user.pk), str(studio_user.pk)} <= listed
    assert not listed & {str(admin_user.pk), str(super_admin.pk)}
    for staff in (admin_user, super_admin):
        url = f"/api/v1/users/{staff.pk}/"
        assert client.get(url).status_code == 404
        assert client.patch(url, {"address": "x"}, format="json").status_code == 404
        assert client.delete(url).status_code == 404
        assert client.get(f"{url}pinfl/").status_code == 404
        assert client.post(f"{url}verify-phone/").status_code == 404
    res = client.post("/api/v1/users/", {"role": "ADMIN", "phone_number": "+998977777777"}, format="json")
    assert res.status_code == 400 and "role" in res.data["error"]["details"]


@pytest.mark.django_db
def test_admins_scope_is_admin_accounts_only(super_admin, admin_user, plain_user, client_for):
    client = client_for(super_admin)
    listed = {row["id"] for row in client.get("/api/v1/admins/?page_size=100").data["results"]}
    assert listed == {str(admin_user.pk)}
    for other in (plain_user, super_admin):
        url = f"/api/v1/admins/{other.pk}/"
        assert client.get(url).status_code == 404
        assert client.patch(url, {"address": "x"}, format="json").status_code == 404
        assert client.delete(url).status_code == 404
        assert client.get(f"{url}pinfl/").status_code == 404
        assert client.post(f"{url}verify-phone/").status_code == 404
    res = client.post(
        "/api/v1/admins/",
        {
            "role": "SUPER_ADMIN",
            "phone_number": "+998977777778",
            "first_name": "A",
            "last_name": "B",
            "password": "Xavfsiz-Parol-2026",
            "password_confirm": "Xavfsiz-Parol-2026",
        },
        format="json",
    )
    if res.status_code == 201:
        assert res.data["role"] == "ADMIN"
    else:
        assert res.status_code == 400


@pytest.mark.django_db
def test_studios_scope_excludes_deleted(super_admin, studio_user, make_studio, client_for):
    client = client_for(super_admin)
    live, gone = make_studio(studio_user, name="Live"), make_studio(studio_user, name="Gone")
    gone.soft_delete()
    listed = {row["id"] for row in client.get("/api/v1/studios/?page_size=100").data["results"]}
    assert str(live.pk) in listed and str(gone.pk) not in listed
    url = f"/api/v1/studios/{gone.pk}/"
    assert client.get(url).status_code == 404
    assert client.patch(url, {"address": "x"}, format="json").status_code == 404
    assert client.delete(url).status_code == 404
    res = client.post("/api/v1/studios/", {"name": "N", "address": "A", "responsible_user": str(uuid.uuid4())})
    assert res.status_code == 400  # cannot attach a studio to an arbitrary / unknown account


@pytest.mark.django_db
def test_me_is_own_account_only(plain_user, studio_user, client_for):
    client = client_for(plain_user)
    assert client.get("/api/v1/auth/me/").data["id"] == str(plain_user.pk)
    res = client.patch(
        "/api/v1/auth/me/", {"address": "Yangi", "id": str(studio_user.pk), "role": "ADMIN"}, format="json"
    )
    assert res.status_code == 200 and res.data["id"] == str(plain_user.pk)
    plain_user.refresh_from_db()
    studio_user.refresh_from_db()
    assert plain_user.address == "Yangi" and plain_user.role == Role.USER
    assert studio_user.address != "Yangi"


# ------------------------------------------------- 5. resolver behaviour
def _view(*perms, authentication=None, notes=None, **attrs):
    cls = type("ProbeView", (APIView,), {"permission_classes": list(perms), "access_notes": notes, **attrs})
    if authentication is not None:
        cls.authentication_classes = authentication
    return cls()


class SecretHeader(drf.BasePermission):
    def has_permission(self, request, view):
        return request.headers.get("X-Secret") == "1"


class OwnObject(drf.IsAuthenticated):
    def has_object_permission(self, request, view, obj):
        return obj.owner == request.user


def test_resolver_combinations():
    assert resolve(_view(drf.AllowAny, authentication=[]), "GET").allowed_roles == (PUBLIC,)
    assert resolve(_view(drf.AllowAny), "GET").auth_type == "NONE"
    assert resolve(_view(drf.IsAuthenticated), "GET").allowed_roles == ROLE_ORDER[1:]
    assert resolve(_view(drf.IsAuthenticated, IsSuperAdmin), "GET").allowed_roles == ("SUPER_ADMIN",)
    assert resolve(_view(drf.IsAuthenticated & IsSuperAdmin), "GET").allowed_roles == ("SUPER_ADMIN",)
    assert resolve(_view(drf.AllowAny | IsSuperAdmin), "GET").allowed_roles == (PUBLIC,)

    admin = resolve(_view(HasAdminPermission, required_permission="users.view"), "GET")
    assert admin.allowed_roles == ("ADMIN", "SUPER_ADMIN")
    assert admin.role_requirements == {"ADMIN": frozenset({"users.view"})}
    assert admin.required_permissions == ("users.view",)
    assert resolve(_view(HasAdminPermission), "GET").allowed_roles == ("SUPER_ADMIN",)  # no code: SA only

    either = resolve(_view(IsSuperAdmin | HasAdminPermission, required_permission="users.view"), "GET")
    assert either.allowed_roles == ("ADMIN", "SUPER_ADMIN")
    assert either.role_requirements == {"ADMIN": frozenset({"users.view"})}


def test_resolver_never_guesses():
    unknown = resolve(_view(SecretHeader), "GET")
    assert unknown.status == REVIEW_REQUIRED and unknown.allowed_roles == () and unknown.auth_type == "UNKNOWN"
    assert "SecretHeader" in unknown.review_reasons[0]

    # Allowing anyone but running no authentication cannot be "authenticated"; requiring auth without
    # any authenticator is unreachable — both are flagged rather than published as something else.
    unreachable = resolve(_view(drf.IsAuthenticated, authentication=[]), "GET")
    assert unreachable.status == REVIEW_REQUIRED and unreachable.allowed_roles == ()

    object_level = resolve(_view(OwnObject), "GET")
    assert object_level.status == REVIEW_REQUIRED
    documented = resolve(_view(OwnObject, notes={"*": AccessNote(ownership="Faqat egasi")}), "GET")
    assert documented.status == "DERIVED" and documented.ownership_scope == "Faqat egasi"


def test_access_notes_per_action_and_method():
    notes = {
        "*": AccessNote(ownership="Hammasi", conditions=("umumiy",)),
        "patch": AccessNote(conditions=("faqat patch",)),
        "permissions": AccessNote(ownership=""),
    }
    view = _view(drf.IsAuthenticated, notes=notes)
    assert resolve(view, "GET").ownership_scope == "Hammasi"
    assert resolve(view, "PATCH").conditions == ("umumiy", "faqat patch")
    view.action = "permissions"
    assert resolve(view, "GET").ownership_scope == ""


# --------------------------------- 6. new endpoints land in the catalog
Probe = inline_serializer("ContractProbe", fields={"ok": serializers.BooleanField()})


class NewSuperAdminView(APIView):
    permission_classes = [IsSuperAdmin]

    @extend_schema(summary="Yangi endpoint", responses=Probe)
    def get(self, request):
        return Response({"ok": True})


class UndocumentedView(APIView):
    def get(self, request):
        return Response({})


class UnknownPermissionView(APIView):
    permission_classes = [SecretHeader]

    @extend_schema(summary="Noma'lum ruxsat", responses=Probe)
    def get(self, request):
        return Response({"ok": True})


def test_new_endpoint_is_catalogued_with_its_role():
    patterns = [
        path("api/v1/probe/new/", NewSuperAdminView.as_view()),
        path("api/v1/probe/undocumented/", UndocumentedView.as_view()),
        path("api/v1/probe/unknown/", UnknownPermissionView.as_view()),
    ]
    schema = SchemaGenerator(patterns=patterns).get_schema(request=None, public=True)
    by_path = {e["path"]: e for e in catalog.build(schema)}

    new = by_path["/api/v1/probe/new/"]
    assert new["allowed_roles"] == ["SUPER_ADMIN"] and new["documentation_status"] == "DOCUMENTED"
    assert new["access_status"] == "DERIVED"

    undocumented = by_path["/api/v1/probe/undocumented/"]
    assert undocumented["documentation_status"] == "MISSING"
    assert undocumented["allowed_roles"] == [
        "USER",
        "STUDIO",
        "VENUE_OWNER",
        "SERVICE_PROVIDER",
        "ADMIN",
        "SUPER_ADMIN",
    ]  # DRF default

    unknown = by_path["/api/v1/probe/unknown/"]
    assert unknown["access_status"] == REVIEW_REQUIRED and unknown["allowed_roles"] == []

    live = contract.current(schema)
    assert contract.status_of(live["GET /api/v1/probe/new/"], contract.load(), "GET /api/v1/probe/new/") == (
        contract.NOT_IN_CONTRACT
    )
    assert contract.diff(contract.load(), live)["added"]  # → the snapshot test would fail in CI


@pytest.mark.django_db
def test_catalog_api_reports_contract_status(super_admin, client_for):
    data = client_for(super_admin).get("/api/v1/monitoring/endpoints/").data
    assert {e["contract_status"] for e in data["results"]} == {contract.MATCHES}
    me = next(e for e in data["results"] if e["path"] == "/api/v1/auth/me/" and e["method"] == "GET")
    assert me["allowed_roles"] == ["USER", "STUDIO", "VENUE_OWNER", "SERVICE_PROVIDER", "ADMIN", "SUPER_ADMIN"]
    assert me["ownership_scope"] and me["documentation_status"] == "DOCUMENTED"
    # "documented" and "matches contract" are not "healthy": traffic status is reported separately.
    assert me["status"] in {"idle", "healthy", "degraded", "failing"}
