"""Give the demo and test accounts (and nobody else) one known password, for trying the apps out.

The password comes only from the environment, like ``reset_superuser_password``; the entrypoint runs this
on start while DEMO_PASSWORD is set:

    DEMO_PASSWORD=... python manage.py reset_demo_passwords

Only the fixed phone numbers of the demo catalog and the four TEST service accounts are touched, and only
while the account still has the role it was created with — admins and people who signed up are never
changed. An account that already has the password is skipped, so a restart signs nobody out.
Remove the variable after signing in, and close these accounts before the public launch.
"""

import os

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import Role, User
from apps.accounts.tokens import revoke_all_sessions
from apps.event_services import catalog_data
from apps.venues.management.commands.seed_catalog import (
    STUDIOS,
    USERS,
    VENUES,
    customer_phone,
    studio_owner_phone,
    venue_owner_phone,
)

TEST_PROVIDERS = [f"+99899000010{n}" for n in range(1, 5)]


def demo_accounts() -> dict[str, str]:
    """Phone → the role the demo account was created with.

    ``catalog_data.PARTNER`` is left out: only the local ``seed_services`` creates it, so in production that
    number could belong to a real person.
    """
    accounts = {venue_owner_phone(i): Role.VENUE_OWNER for i in range(1, len(VENUES) + 1)}
    accounts |= {studio_owner_phone(i): Role.STUDIO for i in range(1, len(STUDIOS) + 1)}
    accounts |= {customer_phone(i): Role.USER for i in range(1, len(USERS) + 1)}
    providers = [owner[0] for owner in catalog_data.OWNERS.values()] + TEST_PROVIDERS
    return accounts | dict.fromkeys(providers, Role.SERVICE_PROVIDER)


class Command(BaseCommand):
    help = "Demo va test hisoblar parolini DEMO_PASSWORD qiymatiga o'zgartiradi (boshqa hisoblarga tegmaydi)."

    def handle(self, *args, **options):
        password = os.environ.get("DEMO_PASSWORD", "").strip()
        if len(password) < 8:
            raise CommandError("DEMO_PASSWORD kerak (kamida 8 belgi).")
        changed = same = skipped = 0
        for phone, role in demo_accounts().items():
            with transaction.atomic():
                user = User.objects.alive().select_for_update().filter(phone_number=phone, role=role).first()
                if user is None:
                    skipped += 1
                    self.stdout.write(f"demo hisob topilmadi yoki roli boshqa: {phone}")
                elif user.check_password(password):
                    same += 1
                else:
                    user.set_password(password)
                    user.save(update_fields=["password"])
                    revoke_all_sessions(user)
                    changed += 1
        self.stdout.write(f"demo parollar: {changed} yangilandi, {same} avvaldan shunday, {skipped} o'tkazib yuborildi")
