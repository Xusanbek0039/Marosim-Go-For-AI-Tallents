import io

import pytest
from django.core.management import CommandError, call_command

from apps.accounts.models import Role

NEW = "Yangi-Super-Parol-2026!"


def run(monkeypatch, phone, password):
    monkeypatch.setenv("DJANGO_SUPERUSER_PHONE_NUMBER", phone)
    monkeypatch.setenv("DJANGO_SUPERUSER_RESET_PASSWORD", password)
    call_command("reset_superuser_password", stdout=io.StringIO())


def test_resets_only_the_named_super_admin(monkeypatch, super_admin, make_user):
    other = make_user(Role.SUPER_ADMIN)
    run(monkeypatch, super_admin.phone_number, NEW)
    super_admin.refresh_from_db()
    other.refresh_from_db()
    assert super_admin.check_password(NEW)
    assert not other.check_password(NEW)


def test_refuses_non_super_admin_and_weak_password(monkeypatch, make_user, super_admin):
    plain = make_user(Role.USER)
    with pytest.raises(CommandError):
        run(monkeypatch, plain.phone_number, NEW)
    assert not plain.check_password(NEW)
    with pytest.raises(CommandError):
        run(monkeypatch, super_admin.phone_number, "123")
    super_admin.refresh_from_db()
    assert not super_admin.check_password("123")
