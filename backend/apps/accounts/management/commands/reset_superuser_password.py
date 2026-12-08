"""Set a new password for the super admin whose phone is DJANGO_SUPERUSER_PHONE_NUMBER.

The new password comes only from the environment, never from the command line, so it does not
end up in shell history or process lists:

    DJANGO_SUPERUSER_PHONE_NUMBER=+998901234567 DJANGO_SUPERUSER_RESET_PASSWORD=... \
        python manage.py reset_superuser_password

The entrypoint runs it on start while DJANGO_SUPERUSER_RESET_PASSWORD is set. Every session of
the account is revoked. Remove the variable once you have signed in: while it stays set, each
restart sets the same password again (harmless, but it also signs the admin out).
"""

import os

from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts import phone as phone_utils
from apps.accounts.models import Role, User
from apps.accounts.tokens import revoke_all_sessions


class Command(BaseCommand):
    help = "Super admin parolini DJANGO_SUPERUSER_RESET_PASSWORD qiymatiga o'zgartiradi."

    def handle(self, *args, **options):
        phone = os.environ.get("DJANGO_SUPERUSER_PHONE_NUMBER", "").strip()
        password = os.environ.get("DJANGO_SUPERUSER_RESET_PASSWORD", "")
        if not phone or not password:
            raise CommandError("DJANGO_SUPERUSER_PHONE_NUMBER va DJANGO_SUPERUSER_RESET_PASSWORD kerak.")
        try:
            normalized = phone_utils.normalize(phone)
        except ValidationError as exc:
            raise CommandError(exc.messages[0]) from None

        user = User.objects.alive().filter(phone_number=normalized, role=Role.SUPER_ADMIN).first()
        if user is None:
            count = User.objects.alive().filter(role=Role.SUPER_ADMIN).count()
            raise CommandError(f"Bu raqamli super admin topilmadi (bazada {count} ta super admin bor).")
        try:
            validate_password(password, user)
        except ValidationError as exc:
            raise CommandError("Parol talablarga javob bermaydi: " + " ".join(exc.messages)) from None

        with transaction.atomic():
            user.set_password(password)
            user.is_active = True
            user.save(update_fields=["password", "is_active", "updated_at"])
            revoke_all_sessions(user)
        done = "Super admin paroli yangilandi. DJANGO_SUPERUSER_RESET_PASSWORD ni o'chiring."
        self.stdout.write(self.style.SUCCESS(done))
