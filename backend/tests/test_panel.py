"""The panels' static exports are served by Django, one build per subdomain."""

import re

import pytest
from django.test import Client as AnonymousClient

from apps.accounts.models import Role


class Client(AnonymousClient):
    """A browser that is signed in (the session hint cookie); test_panel_pages_need_a_session covers one that is not."""

    def __init__(self, *args, **kwargs):
        super().__init__(*args, **kwargs)
        self.cookies["mg_session"] = "1"


@pytest.fixture
def build(tmp_path, settings):
    (tmp_path / "_next/static/chunks").mkdir(parents=True)
    (tmp_path / "index.html").write_text("<html>root</html>")
    (tmp_path / "dashboard.html").write_text("<html>dashboard</html>")
    (tmp_path / "dashboard.txt").write_text("rsc")
    (tmp_path / "404.html").write_text("<html>not found</html>")
    (tmp_path / "_next/static/chunks/app.js").write_text("console.log(1)")
    (tmp_path.parent / "secret.txt").write_text("nope")
    studio = tmp_path.parent / "studio-build"
    (studio / "ceremonies/_").mkdir(parents=True, exist_ok=True)
    (studio / "index.html").write_text("<html>studio home</html>")
    (studio / "ceremonies/_.html").write_text("<html>ceremony detail</html>")
    (studio / "ceremonies/_.txt").write_text("ceremony rsc")
    (studio / "ceremonies/_/__next.page.txt").write_text("segment rsc")
    (studio / "404.html").write_text("<html>studio 404</html>")
    settings.PANEL_SITES = {"superadmin": tmp_path, "admin": tmp_path.parent / "missing", "studio": studio}
    settings.PANEL_HOST_SITES = {"panel.example.com": "superadmin"}
    settings.PANEL_DEFAULT_SITE = ""
    settings.ALLOWED_HOSTS = [
        "superadmin.marosimgo.uz",
        "api.marosimgo.uz",
        "studio.marosimgo.uz",
        "admin.marosimgo.uz",
        "panel.example.com",
        "localhost",
    ]
    return tmp_path


def panel():
    return Client(HTTP_HOST="superadmin.marosimgo.uz")


def test_pages_assets_and_cache_headers(build):
    res = panel().get("/dashboard")
    assert res.status_code == 200 and b"dashboard" in b"".join(res.streaming_content)
    assert res["Cache-Control"] == "no-cache" and "default-src 'self'" in res["Content-Security-Policy"]
    assert res["Content-Type"].startswith("text/html")
    js = panel().get("/_next/static/chunks/app.js")
    assert js.status_code == 200 and "immutable" in js["Cache-Control"]
    assert panel().get("/dashboard.txt", {"_rsc": "x"}).status_code == 200
    assert panel().get("/").url == "/dashboard"


def test_unknown_path_is_404_page_and_traversal_is_refused(build):
    res = panel().get("/nope")
    assert res.status_code == 404 and b"not found" in b"".join(res.streaming_content)
    assert panel().get("/../secret.txt").status_code == 404
    assert panel().get("/%2e%2e/secret.txt").status_code == 404


def test_api_host_has_no_panel_but_api_still_works(build):
    api = Client(HTTP_HOST="api.marosimgo.uz")
    assert api.get("/dashboard").status_code == 404
    assert api.get("/").status_code == 200
    assert api.get("/api/v1/health/live/").status_code == 200
    # the panel host reaches the API on its own origin too
    assert panel().get("/api/v1/health/live/").status_code == 200
    # unknown API paths stay API 404s, not the panel
    assert panel().get("/api/v1/does-not-exist/").status_code == 404


def test_panel_is_read_only(build):
    assert panel().post("/dashboard").status_code in (403, 405)


def body(res):
    return b"".join(res.streaming_content)


def test_each_subdomain_gets_its_own_panel(build):
    studio = Client(HTTP_HOST="studio.marosimgo.uz")
    home = studio.get("/")
    assert home.status_code == 200 and b"studio home" in body(home)
    assert "https://www.googleapis.com" in home["Content-Security-Policy"]
    assert "googleapis" not in panel().get("/dashboard")["Content-Security-Policy"]
    assert studio.get("/dashboard").status_code == 404  # the Super Admin page is not on the studio host
    assert studio.get("/api/v1/health/live/").status_code == 200
    explicit = Client(HTTP_HOST="panel.example.com").get("/dashboard")
    assert explicit.status_code == 200 and b"dashboard" in body(explicit)


def test_dynamic_segments_use_the_placeholder_export(build):
    studio = Client(HTTP_HOST="studio.marosimgo.uz")
    page = studio.get("/ceremonies/dfe97f48-7712-461f-bffa-a125b3aa50a9")
    assert page.status_code == 200 and b"ceremony detail" in body(page)
    assert b"ceremony rsc" in body(studio.get("/ceremonies/dfe97f48.txt"))
    assert b"segment rsc" in body(studio.get("/ceremonies/dfe97f48/__next.page.txt"))
    missing = studio.get("/ceremonies/x/y/z")
    assert missing.status_code == 404 and b"studio 404" in body(missing)
    assert studio.get("/ceremonies/../../secret.txt").status_code == 404


def test_flattened_segment_prefetch_urls_match_export_directories(build, settings):
    segment = build / "admins/__next.!KHBhbmVsKQ/admins/__PAGE__.txt"
    segment.parent.mkdir(parents=True)
    segment.write_text("admin page segment")
    root_segment = build / "__next.!KHBhbmVsKQ/__PAGE__.txt"
    root_segment.parent.mkdir(parents=True)
    root_segment.write_text("root segment")
    studio_root = settings.PANEL_SITES["studio"]
    dynamic = studio_root / "ceremonies/_/__next.!KGFwcCk/ceremonies/$d$id/__PAGE__.txt"
    dynamic.parent.mkdir(parents=True)
    dynamic.write_text("dynamic ceremony segment")

    response = panel().get("/admins/__next.!KHBhbmVsKQ.admins.__PAGE__.txt", {"_rsc": "prefetch"})
    assert response.status_code == 200
    assert body(response) == b"admin page segment"
    assert response["Cache-Control"] == "no-cache"
    assert response["Content-Type"].startswith("text/plain")
    assert body(panel().get("/__next.!KHBhbmVsKQ.__PAGE__.txt")) == b"root segment"
    studio = Client(HTTP_HOST="studio.marosimgo.uz")
    response = studio.get(
        "/ceremonies/dfe97f48-7712-461f-bffa-a125b3aa50a9/__next.!KGFwcCk.ceremonies.$d$id.__PAGE__.txt"
    )
    assert response.status_code == 200
    assert body(response) == b"dynamic ceremony segment"
    assert panel().get("/admins/__next.!KHBhbmVsKQ..admins.__PAGE__.txt").status_code == 404


def test_unbuilt_panel_and_unknown_host(build, settings):
    res = Client(HTTP_HOST="admin.marosimgo.uz").get("/dashboard")
    assert res.status_code == 404 and "build" in res.content.decode()
    assert Client(HTTP_HOST="localhost").get("/dashboard").status_code == 404  # API-only by default
    settings.PANEL_DEFAULT_SITE = "superadmin"  # development
    assert Client(HTTP_HOST="localhost").get("/dashboard").status_code == 200


def test_root_domain_serves_the_landing_page(settings):
    from django.conf import settings as conf

    settings.PANEL_SITES = {**settings.PANEL_SITES, "landing": conf.BASE_DIR / "landing"}
    settings.PANEL_HOST_SITES = {"marosimgo.uz": "landing", "www.marosimgo.uz": "landing"}
    settings.ALLOWED_HOSTS = ["marosimgo.uz", "www.marosimgo.uz"]
    for host in ("marosimgo.uz", "www.marosimgo.uz"):
        res = Client(HTTP_HOST=host).get("/")
        assert res.status_code == 200 and b"MarosimGo" in body(res)  # no redirect to /dashboard
    assert Client(HTTP_HOST="marosimgo.uz").get("/fonts/jakarta-latin.woff2").status_code == 200
    sitemap = Client(HTTP_HOST="marosimgo.uz").get("/sitemap.xml")
    assert sitemap.status_code == 200 and "xml" in sitemap["Content-Type"]
    pages = re.findall(r"<loc>https://marosimgo\.uz(/[^<]*)</loc>", body(sitemap).decode())
    assert "/" in pages
    for page in pages:  # every listed page exists and may be indexed
        res = Client(HTTP_HOST="marosimgo.uz").get(page)
        assert res.status_code == 200 and b'content="noindex"' not in body(res)
    assert b"Sitemap: https://marosimgo.uz/sitemap.xml" in body(Client(HTTP_HOST="marosimgo.uz").get("/robots.txt"))
    missing = Client(HTTP_HOST="marosimgo.uz").get("/nope")
    assert missing.status_code == 404 and b"Bosh sahifaga" in body(missing)


@pytest.mark.parametrize(
    ("host", "site", "folder"),
    [
        ("userlogin.marosimgo.uz", "userlogin", "panel-user"),
        ("toyxona.marosimgo.uz", "toyxona", "panel-toyxona"),
        ("xizmat.marosimgo.uz", "xizmat", "panel-xizmat"),
    ],
)
def test_user_and_venue_cabinets_have_their_own_subdomains(settings, host, site, folder):
    from django.conf import settings as conf
    from django.test import RequestFactory

    from config.panel import site_for

    settings.ALLOWED_HOSTS = [host]
    assert site_for(RequestFactory(HTTP_HOST=host).get("/")) == site
    assert conf.PANEL_SITES[site].name == folder


def test_only_the_user_panel_may_connect_to_decart():
    """AI Fashion Studio (frontend-user) needs WebRTC signalling to Decart; no other panel does."""
    from config.panel import csp

    user = csp("userlogin")
    connect = next(d for d in user.split("; ") if d.startswith("connect-src"))
    assert "wss://api.decart.ai" in connect and "https://*.decart.ai" in connect
    assert "'wasm-unsafe-eval'" in user  # the AR mode's body tracker still works
    for site in ("superadmin", "admin", "studio", "toyxona", "xizmat", "landing"):
        assert "decart" not in csp(site)
    # the keys must be real site names, or the user cabinet silently loses its camera and Decart
    from django.conf import settings

    from config.panel import CAMERA_SITES, EXTRA_CONNECT, EXTRA_SCRIPT

    assert set(EXTRA_CONNECT) | set(EXTRA_SCRIPT) | CAMERA_SITES <= set(settings.PANEL_SITES)


def test_one_domain_mode_picks_panel_by_cookie(build, settings, tmp_path):
    landing = tmp_path.parent / "landing-build"
    landing.mkdir(exist_ok=True)
    (landing / "index.html").write_text(
        '<a href="https://studio.marosimgo.uz/">s</a><a href="https://userlogin.marosimgo.uz/obuna">o</a>'
        '<a href="https://marosimgo.uz/">h</a><a href="https://shop.marosimgo.uz/">x</a>'
    )
    settings.PANEL_SITES = {**settings.PANEL_SITES, "landing": landing, "userlogin": landing}
    settings.PANEL_DEFAULT_SITE = "landing"
    settings.PANEL_SWITCH = True
    settings.ALLOWED_HOSTS = ["app.host.uz"]
    c = Client(HTTP_HOST="app.host.uz")

    html = c.get("/").content.decode()
    assert 'href="/go/studio/"' in html and 'href="/go/userlogin/?next=/obuna"' in html
    assert 'href="/go/landing/"' in html and "https://shop.marosimgo.uz/" in html

    go = c.get("/go/studio/", {"next": "//evil.example"})
    assert go.status_code == 302 and go.url == "/" and go.cookies["mg_panel"].value == "studio"
    assert b"studio home" in b"".join(c.get("/").streaming_content)
    assert c.get("/go/nope/").status_code == 404
    assert c.get("/go/").cookies["mg_panel"].value == "landing"

    settings.PANEL_SWITCH = False
    c.cookies["mg_panel"] = "studio"
    assert c.get("/go/studio/").status_code == 404


def test_apk_downloads_as_attachment(build):
    (build / "downloads").mkdir()
    (build / "downloads/App.apk").write_bytes(b"PK\x03\x04")
    res = panel().get("/downloads/App.apk")
    assert res.status_code == 200 and res["Content-Type"] == "application/vnd.android.package-archive"
    assert res["Content-Disposition"] == 'attachment; filename="App.apk"'


@pytest.fixture
def one_domain(build, settings, tmp_path):
    """Path mode on one domain: /studio/..., /superadmin/... pick the panel; the rest is the landing."""
    landing = tmp_path.parent / "landing-paths"
    landing.mkdir(exist_ok=True)
    (landing / "index.html").write_text(
        '<a href="https://studio.marosimgo.uz/">s</a><a href="https://userlogin.marosimgo.uz/obuna">o</a>'
        '<a href="https://marosimgo.uz/">h</a>'
    )
    (landing / "login.html").write_text("<html>sign in</html>")
    (landing / "404.html").write_text("<html>landing 404</html>")
    (build / "login.html").write_text("<html>super admin login</html>")
    studio = settings.PANEL_SITES["studio"]
    (studio / "login.html").write_text("<html>studio login</html>")
    (studio / "login.txt").write_text("studio login rsc")
    settings.PANEL_SITES = {**settings.PANEL_SITES, "landing": landing, "userlogin": landing}
    settings.PANEL_DEFAULT_SITE = "landing"
    settings.PANEL_PATHS = True
    settings.ALLOWED_HOSTS = ["marosim-itc-host.uz"]
    return landing


def browser(user=None) -> AnonymousClient:
    """A browser on the one domain, signed in as ``user`` (the signed mg_pu cookie the login sets)."""
    from apps.accounts.tokens import panel_user_value

    c = AnonymousClient(HTTP_HOST="marosim-itc-host.uz")
    if user is not None:
        c.cookies["mg_session"] = "1"
        c.cookies["mg_pu"] = panel_user_value(user.pk)
    return c


def body(res) -> bytes:
    return b"".join(res.streaming_content) if res.streaming else res.content


@pytest.mark.django_db
def test_path_mode_serves_each_panel_under_its_prefix(one_domain, make_user):
    studio_user, boss = make_user(Role.STUDIO), make_user(Role.SUPER_ADMIN)
    c = browser(studio_user)
    html = c.get("/").content.decode()
    assert 'href="/studio/"' in html and 'href="/userlogin/obuna"' in html and 'href="/"' in html

    for url in ("/studio", "/studio/"):
        assert b"studio home" in body(c.get(url))
    assert b"ceremony detail" in body(c.get("/studio/ceremonies/abc"))
    missing = c.get("/studio/nope")
    assert missing.status_code == 404 and b"studio 404" in body(missing)
    assert c.get("/studio/../secret.txt").status_code == 404

    s = browser(boss)
    assert s.get("/superadmin").url == "/superadmin/dashboard"
    assert b"dashboard" in body(s.get("/superadmin/dashboard"))
    assert s.get("/superadmin/_next/static/chunks/app.js").status_code == 200
    assert c.get("/api/v1/health/live/").status_code == 200


@pytest.mark.django_db
def test_one_sign_in_page_replaces_the_panel_logins(one_domain, make_user):
    anon = browser()
    assert b"sign in" in body(anon.get("/login"))
    # a public panel sends its pages to /login, with where to come back to
    assert anon.get("/studio/").url == "/login?next=%2Fstudio"
    assert (
        anon.get("/studio/ceremonies/abc", {"tab": "a b"}).url
        == "/login?next=%2Fstudio%2Fceremonies%2Fabc%3Ftab%3Da%2Bb"
    )
    # its own login page (HTML and the RSC payload a client-side jump fetches) is gone
    assert anon.get("/studio/login").url == "/login?next=%2Fstudio"
    assert anon.get("/studio/login.txt").url == "/login?next=%2Fstudio"
    assert anon.get("/studio/login", {"next": "/ceremonies/x"}).url == "/login?next=%2Fstudio%2Fceremonies%2Fx"
    assert anon.get("/studio/login", {"next": "//evil.example"}).url == "/login?next=%2Fstudio"
    # signed in: the panel's old login page still goes to the one sign-in page (never back into the panel)
    assert browser(make_user(Role.STUDIO)).get("/studio/login").url == "/login?next=%2Fstudio"


@pytest.mark.django_db
def test_admin_panels_do_not_exist_for_strangers(one_domain, make_user):
    anon = browser()
    for url in (
        "/superadmin",
        "/superadmin/",
        "/superadmin/login",
        "/superadmin/dashboard",
        "/superadmin/dashboard.txt",
        "/superadmin/_next/static/chunks/app.js",
    ):
        res = anon.get(url)
        assert res.status_code == 404 and b"landing 404" in body(res), url
    # the same answer as a path that never existed
    assert body(anon.get("/no-such-page")) == body(anon.get("/superadmin/login"))
    # an old session hint alone is not enough
    hinted = browser()
    hinted.cookies["mg_session"] = "1"
    assert hinted.get("/superadmin/dashboard").status_code == 404


@pytest.mark.django_db
def test_a_panel_of_another_role_is_404(one_domain, make_user):
    couple, boss, admin = make_user(Role.USER), make_user(Role.SUPER_ADMIN), make_user(Role.ADMIN)
    for user, url in (
        (couple, "/superadmin/dashboard"),
        (couple, "/studio/"),
        (admin, "/superadmin/dashboard"),
        (boss, "/studio/ceremonies/abc"),
    ):
        res = browser(user).get(url)
        assert res.status_code == 404 and b"landing 404" in body(res), (user.role, url)


@pytest.mark.django_db
def test_forged_stale_or_dead_panel_cookies_count_as_signed_out(one_domain, make_user, settings):
    from django.core import signing

    boss = make_user(Role.SUPER_ADMIN)
    forged = browser()
    forged.cookies["mg_pu"] = signing.dumps(str(boss.pk), salt="other-salt")
    assert forged.get("/superadmin/dashboard").status_code == 404
    forged.cookies["mg_pu"] = str(boss.pk)
    assert forged.get("/superadmin/dashboard").status_code == 404
    boss.is_active = False
    boss.save(update_fields=["is_active"])
    assert browser(boss).get("/superadmin/dashboard").status_code == 404


def test_panel_pages_need_a_session(build, settings, tmp_path):
    """Own subdomain: a panel page redirects to its own login at once instead of bouncing on a 401."""
    (build / "login.html").write_text("<html>login</html>")
    c = AnonymousClient(HTTP_HOST="superadmin.marosimgo.uz")
    assert c.get("/dashboard", {"tab": "a b"}).url == "/login?next=%2Fdashboard%3Ftab%3Da%2Bb"
    assert c.get("/login").status_code == 200
    assert c.get("/_next/static/chunks/app.js").status_code == 200  # assets and RSC payloads are not guarded
    assert c.get("/dashboard.txt").status_code == 200
    assert c.get("/nope").status_code == 404
