"""Fill the catalog with demo kortej teams and decorators (photos, cars, packages), in any environment.

    python manage.py load_services [--password <password for the owner accounts>]

Idempotent: a business that already exists (by name) is kept. Owner accounts get ``--password``; without it
they get an unusable password (the businesses are listed, nobody can sign in as them). No public phone number is
set, so the apps show no call button for these demo businesses.
"""

from django.core.management.base import BaseCommand
from django.db import transaction

from apps.accounts.models import Role, User
from apps.event_services import catalog_data, services


def demo_user(phone, first, last, role, password):
    user = User.objects.filter(phone_number=phone).first()
    if user:
        return user
    user = User.objects.create_user(
        phone_number=phone, password=password or None, first_name=first, last_name=last, role=role
    )
    if not password:
        user.set_unusable_password()
        user.save(update_fields=["password"])
    return user


class Command(BaseCommand):
    help = "Create approved demo kortej teams and decorators with photos (idempotent)."

    def add_arguments(self, parser):
        parser.add_argument("--password", default="", help="Password for the owner accounts (default: none)")

    @transaction.atomic
    def handle(self, *args, password, **options):
        made = []
        for spec in catalog_data.PROVIDERS:
            if catalog_data.existing(spec):
                continue
            owner = demo_user(*catalog_data.OWNERS[spec["key"]], Role.SERVICE_PROVIDER, password)
            if services.in_a_team(owner):
                continue  # the demo number already runs a team of its own
            made.append(catalog_data.build_provider(spec, owner))
        self.stdout.write(self.style.SUCCESS(f"load_services: {len(made)} ta xizmat qo'shildi"))
        for p in made:
            self.stdout.write(f"  {p.name:<22} {p.get_category_display()}")
