"""Role gate for provider-side endpoints.

Only decides *who may call* an endpoint (SERVICE_PROVIDER accounts). *Which providers* they see and
*what* they may do there is decided per request by ``services`` (active membership + capabilities)
and documented in each view's ``access_notes``.
"""

from rest_framework.permissions import BasePermission

from apps.accounts.features import ensure_feature
from apps.accounts.models import Role


class IsServiceProviderAccount(BasePermission):
    message = "Bu amal faqat xizmat ko'rsatuvchi hisoblari uchun."

    def has_permission(self, request, view):
        user = request.user
        return bool(
            user
            and user.is_authenticated
            and user.is_active
            and not user.is_deleted
            and user.role == Role.SERVICE_PROVIDER
        ) and ensure_feature(request, view)

    def access_grant(self, view):
        from apps.accounts.access import Grant

        return Grant(frozenset({Role.SERVICE_PROVIDER.value}))
