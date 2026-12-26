import io

import pytest
from django.core.management import CommandError, call_command

from apps.accounts.management.commands.reset_demo_passwords import demo_accounts
from apps.accounts.models import Role

from .conftest import PASSWORD

DEMO = "sinov-parol-1"


def run():
    out = io.StringIO()
    call_command("reset_demo_passwords", stdout=out)
    return out.getvalue()


def test_list_is_the_34_demo_accounts_and_has_no_staff():
    accounts = demo_accounts()
    assert len(accounts) == 34
    assert not {Role.ADMIN, Role.SUPER_ADMIN} & set(accounts.values())


def test_changes_only_demo_accounts(monkeypatch, make_user, super_admin):
    monkeypatch.setenv("DEMO_PASSWORD", DEMO)
    demo = [make_user(role, phone_number=phone) for phone, role in list(demo_accounts().items())[::9]]
    others = [super_admin, *(make_user(r) for r in (Role.ADMIN, Role.USER, Role.STUDIO, Role.VENUE_OWNER))]
    versions = [u.auth_version for u in demo]
    assert f"{len(demo)} yangilandi" in run()
    for user, version in zip(demo, versions, strict=True):
        user.refresh_from_db()
        assert user.check_password(DEMO) and user.auth_version == version + 1  # old sessions are signed out
    for user in others:
        user.refresh_from_db()
        assert user.check_password(PASSWORD)

    assert "0 yangilandi" in run()  # a restart signs nobody out
    demo[0].refresh_from_db()
    assert demo[0].auth_version == versions[0] + 1


def test_a_demo_number_with_another_role_is_left_alone(monkeypatch, make_user):
    monkeypatch.setenv("DEMO_PASSWORD", DEMO)
    admin = make_user(Role.ADMIN, phone_number=next(iter(demo_accounts())))
    run()
    admin.refresh_from_db()
    assert admin.check_password(PASSWORD)


def test_real_catalog_accounts_match(monkeypatch, db):
    """The catalog commands create the accounts with exactly these phones and roles."""
    call_command("load_catalog", password="old-parol-1", stdout=io.StringIO())
    call_command("load_services", password="old-parol-1", stdout=io.StringIO())
    monkeypatch.setenv("DEMO_PASSWORD", DEMO)
    out = run()
    assert "30 yangilandi" in out and "4 o'tkazib" in out, out  # the TEST accounts exist only in production


@pytest.mark.parametrize("value", ["", "qisqa"])
def test_needs_a_password(monkeypatch, db, value):
    monkeypatch.setenv("DEMO_PASSWORD", value)
    with pytest.raises(CommandError):
        run()
