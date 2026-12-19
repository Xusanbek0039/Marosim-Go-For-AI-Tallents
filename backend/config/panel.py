"""The web panels, served by Django itself — one deploy for the API and every panel.

Production: the same Django app answers every hostname (all in ``DJANGO_ALLOWED_HOSTS``) and picks
the panel by the host's first DNS label (``settings.PANEL_SITES``):

* ``api.marosimgo.uz``        — the API only (mobile apps)
* ``superadmin.marosimgo.uz`` — Super Admin panel  (``backend/panel/``)
* ``admin.marosimgo.uz``      — Admin panel        (``backend/panel-admin/``)
* ``studio.marosimgo.uz``     — Studio cabinet     (``backend/panel-studio/``)
* ``userlogin.marosimgo.uz``  — User cabinet       (``backend/panel-user/``)
* ``toyxona.marosimgo.uz``    — Venue cabinet      (``backend/panel-toyxona/``)
* ``xizmat.marosimgo.uz``     — Service cabinet    (``backend/panel-xizmat/``): kortej, dekoratsiya

One-domain path mode (``PANEL_PATHS=true``, e.g. ``marosim-itc-host.uz``): the first path segment picks
the panel instead — ``/studio/...``, ``/toyxona/...``, ``/xizmat/...``, ``/userlogin/...``, ``/superadmin/...``,
``/admin/...``; every other path is the landing page. Those builds are made with
``PANEL_BASE_PATH=/<site>`` (the build scripts do it) so their links and assets carry the prefix.

Every panel host also serves ``/api/v1/`` on its own origin, so the httpOnly auth cookies stay
first-party and no CORS is involved.

The panels are Next.js static exports. Every path that is not ``api/``, ``media/`` or ``static/``
is looked up in the host's build:

* ``/dashboard``          → ``dashboard.html``
* ``/dashboard.txt``, ``/_next/static/...`` → the file itself (RSC payloads, JS, CSS, images)
* ``/ceremonies/<uuid>``  → ``ceremonies/_.html`` — a dynamic segment is exported once under the
  placeholder ``_`` and the page reads the real value from the URL
* anything else           → ``404.html`` with status 404

One sign-in (path mode): ``/login`` (``backend/landing/login.html``) is the only login page. It sends each
account to its own panel by role (``ROLE_HOME``). A panel's own ``/login`` redirects there, and who may see a
panel's files is decided on the server from the signed ``mg_pu`` cookie (``panel_user``):

* the right role → the panel;
* a signed-in account of another role → 404, as if the panel did not exist;
* nobody signed in → 404 for the Super Admin / Admin panels (``HIDDEN_SITES``); the other panels send their
  pages to ``/login?next=…`` and keep their public pages (``PUBLIC_PAGES``, e.g. sign-up) and assets.

This only hides the panels; every API call still checks the access token and the role on its own.

``_next/static`` files have content hashes in their names, so they are cached for a year; HTML and
RSC payloads are revalidated on every load so a new deploy shows up immediately. All panel responses
carry the CSP the Next.js servers used to send.
"""

import mimetypes
import re
from pathlib import Path
from urllib.parse import quote

from django.conf import settings
from django.core import signing
from django.http import FileResponse, Http404, HttpResponse, HttpResponseRedirect
from django.utils._os import safe_join
from django.views.decorators.http import require_safe

PLACEHOLDER = "_"
# Pages a bare "/" opens, per site (the Super Admin / Admin panels have no root page).
HOME = {"superadmin": "/dashboard", "admin": "/dashboard"}
# Pages a panel opens without a session (the rest of the panel's proxy.ts, which a static export drops).
PUBLIC_PAGES = {
    "superadmin": ("/login",),
    "admin": ("/login",),
    "studio": ("/login",),
    "toyxona": ("/login",),
    "xizmat": ("/login",),
    "userlogin": ("/login", "/register"),
}
# One sign-in (path mode): which roles may see each panel, where each role lands, the hidden panels.
SIGN_IN = "/login"
SITE_ROLES = {
    "superadmin": ("SUPER_ADMIN",),
    "admin": ("ADMIN",),
    "studio": ("STUDIO",),
    "toyxona": ("VENUE_OWNER",),
    "xizmat": ("SERVICE_PROVIDER",),
    "userlogin": ("USER",),
}
ROLE_HOME = {role: f"/{site}" for site, roles in SITE_ROLES.items() for role in roles}
HIDDEN_SITES = {"superadmin", "admin"}
# Extra browser connections a site needs: the studio uploads videos straight to Google Drive.
EXTRA_CONNECT = {
    "studio": " https://www.googleapis.com",
    # AI Fashion Studio: WebRTC signalling to Decart (keep in sync with frontend-user/next.config.ts).
    "userlogin": " https://api.decart.ai wss://api.decart.ai https://*.decart.ai wss://*.decart.ai",
}
# The user cabinet's live try-on runs a WebAssembly body tracker and opens the camera (same origin only).
EXTRA_SCRIPT = {"userlogin": " 'wasm-unsafe-eval'"}
CAMERA_SITES = {"userlogin"}


def csp(site: str) -> str:
    return "; ".join(
        [
            "default-src 'self'",
            f"script-src 'self' 'unsafe-inline'{EXTRA_SCRIPT.get(site, '')}",  # Next.js bootstraps inline
            "style-src 'self' 'unsafe-inline'",
            "img-src 'self' data: blob:",
            "media-src 'self' blob:",
            "font-src 'self'",
            f"connect-src 'self'{EXTRA_CONNECT.get(site, '')}",
            "frame-ancestors 'none'",
            "form-action 'self'",
            "base-uri 'self'",
            "object-src 'none'",
        ]
    )


IMMUTABLE = "public, max-age=31536000, immutable"
REVALIDATE = "no-cache"

mimetypes.add_type("text/plain", ".txt")
mimetypes.add_type("application/javascript", ".js")
mimetypes.add_type("font/woff2", ".woff2")
mimetypes.add_type("model/gltf+json", ".gltf")  # landing: /models/*.gltf (hero 3D)
mimetypes.add_type("application/wasm", ".wasm")  # WebAssembly.instantiateStreaming needs it
mimetypes.add_type("application/vnd.android.package-archive", ".apk")  # landing: /downloads/*.apk


# One-domain mode (PANEL_SWITCH=true, e.g. a hosting subdomain before marosimgo.uz is connected): a host that
# names no panel serves the one picked at /go/<site>/, remembered in this cookie. Every panel is a static
# export with root-relative assets, so the cookie only chooses which build answers; the API checks roles.
SWITCH_COOKIE = "mg_panel"
GO_PATH = re.compile(r"^go(?:/(?P<site>[a-z]+))?/?$")
# Landing links to the panel subdomains, rewritten to /go/<site>/ in one-domain mode.
SUBDOMAIN_LINK = re.compile(r"https://(?:(?P<sub>[a-z]+)\.)?marosimgo\.uz/(?P<rest>[^\"'\s<>]*)")


def site_for(request) -> str | None:
    """The panel this host serves, or None (API-only host)."""
    host = request.get_host().split(":")[0].lower()
    site = settings.PANEL_HOST_SITES.get(host) or host.split(".")[0]
    if site not in settings.PANEL_SITES:
        site = settings.PANEL_DEFAULT_SITE
        picked = request.COOKIES.get(SWITCH_COOKIE)
        if settings.PANEL_SWITCH and picked in settings.PANEL_SITES:
            site = picked
    return site if site in settings.PANEL_SITES else None


def _go(request, site: str | None):
    """/go/<site>/?next=/path: remember the panel for this browser and open it."""
    site = site or "landing"
    if site not in settings.PANEL_SITES:
        raise Http404
    nxt = request.GET.get("next", "/")
    if not nxt.startswith("/") or nxt.startswith("//") or "\\" in nxt:
        nxt = "/"
    response = HttpResponseRedirect(nxt)
    response.set_cookie(SWITCH_COOKIE, site, max_age=365 * 24 * 3600, samesite="Lax", secure=request.is_secure())
    return response


def _switch_link(match: re.Match) -> str:
    sub, rest = match["sub"] or "landing", match["rest"]
    site = "landing" if sub == "www" else sub
    if site not in settings.PANEL_SITES:
        return match[0]
    if settings.PANEL_PATHS:
        return f"/{rest}" if site == "landing" else f"/{site}/{rest}"
    return f"/go/{site}/" + (f"?next=/{rest}" if rest else "")


def _path_site(path: str) -> tuple[str, str] | None:
    """PANEL_PATHS: ``studio/grafik`` → (``studio``, ``grafik``); None when no panel prefix."""
    first, _, rest = path.lstrip("/").partition("/")
    if first in settings.PANEL_SITES and first != "landing":
        return first, rest
    return None


def _safe(root: Path, rel: str) -> Path | None:
    try:
        return Path(safe_join(root, rel))
    except Exception:  # noqa: BLE001 — SuspiciousFileOperation / ValueError: path escapes the build
        return None


def _resolve_dirs(root: Path, parts: list[str]) -> list[str] | None:
    """Directory segments, each one literal if it exists, else the ``_`` placeholder directory."""
    resolved: list[str] = []
    for part in parts:
        if part in ("", ".", ".."):
            return None
        for candidate in (part, PLACEHOLDER):
            folder = _safe(root, "/".join([*resolved, candidate]))
            if folder is not None and folder.is_dir():
                resolved.append(candidate)
                break
        else:
            return None
    return resolved


def _find(root: Path, path: str) -> Path | None:
    """The build file for a URL path, or None. ``safe_join`` refuses anything outside the build."""
    path = path.strip("/")
    if not path:
        file = root / "index.html"
        return file if file.is_file() else None
    *dirs, name = path.split("/")
    folders = _resolve_dirs(root, dirs)
    if folders is None:
        return None
    stem, dot, ext = name.partition(".")
    names = [name, f"{name}.html", f"{name}/index.html"]
    # Next exports segment payloads into directories, while the browser flattens
    # their segment names into a URL: __next.group.route.__PAGE__.txt.
    if name.startswith("__next.") and name.endswith(".txt"):
        segments = name[len("__next.") : -len(".txt")].split(".")
        if len(segments) > 1 and all(segments):
            names.append(f"__next.{segments[0]}/" + "/".join(segments[1:]) + ".txt")
    # ``abc`` → ``_.html`` / ``_/index.html``; ``abc.txt`` → ``_.txt`` (the RSC payload of that page)
    names += [f"{PLACEHOLDER}{dot}{ext}"] if dot else [f"{PLACEHOLDER}.html", f"{PLACEHOLDER}/index.html"]
    for candidate in names:
        file = _safe(root, "/".join([*folders, candidate]))
        if file is not None and file.is_file():
            return file
    return None


def _safe_path(value: str | None, default: str = "/") -> str:
    """A same-site path from a ``next`` parameter (no scheme, host or ``//``), else ``default``."""
    if not value or not value.startswith("/") or value.startswith("//") or "\\" in value:
        return default
    return value


def sign_in_url(next_path: str = "") -> str:
    return SIGN_IN + (f"?next={quote(next_path, safe='')}" if next_path and next_path != "/" else "")


def panel_user(request):
    """The account the signed ``mg_pu`` cookie names (active, not deleted), or None. One query per request."""
    if hasattr(request, "_panel_user"):
        return request._panel_user
    from apps.accounts.models import User
    from apps.accounts.tokens import PANEL_USER_SALT

    user = None
    raw = request.COOKIES.get(settings.AUTH_COOKIES["PANEL_USER"])
    if raw:
        max_age = settings.SIMPLE_JWT["REFRESH_TOKEN_LIFETIME"].total_seconds()
        try:
            user_id = signing.loads(raw, salt=PANEL_USER_SALT, max_age=max_age)
        except signing.BadSignature:
            user_id = None
        if user_id:
            user = User.objects.filter(pk=user_id, is_active=True, deleted_at__isnull=True).only("id", "role").first()
    request._panel_user = user
    return user


def _not_found(request):
    """The landing page's 404 — the same answer as for a path that never existed."""
    root = Path(settings.PANEL_SITES["landing"])
    page = _find(root, "404")
    if page is None:
        raise Http404
    return _respond(root, "landing", page, status=404)


def _gate(request, site: str, path: str, prefix: str):
    """Path mode: who may see ``site`` at all (see the module docstring). None = go on serving."""
    page = "/" + path.strip("/")
    user = panel_user(request)
    if user is not None and user.role not in SITE_ROLES.get(site, ()):
        return _not_found(request)
    if user is None and site in HIDDEN_SITES:
        return _not_found(request)
    first = page[1:].split("/", 1)[0]
    if first == "login" or first.startswith("login."):
        # A panel's own sign-in page is gone (its HTML and the RSC payloads a client-side jump fetches): the
        # one at /login takes over, keeping where to go back to.
        nxt = _safe_path(request.GET.get("next"))
        return HttpResponseRedirect(sign_in_url(prefix + nxt if nxt != "/" else prefix))
    return None


def _login_redirect(request, site: str, path: str, prefix: str) -> HttpResponseRedirect | None:
    """A panel page without a session goes straight to the login page.

    The Next.js servers did this in proxy.ts; the static exports cannot, so without it the page opened,
    its API calls failed with 401 and only then did the client bounce to the login page. Optimistic only:
    the hint cookie is not a credential, Django checks the session on every API call.
    """
    public = PUBLIC_PAGES.get(site)
    if public is None or request.COOKIES.get(settings.AUTH_COOKIES["SESSION_HINT"]) == "1":
        return None
    page = "/" + path.strip("/")
    if any(page == p or page.startswith(f"{p}/") for p in public):
        return None
    query = request.META.get("QUERY_STRING", "")
    if settings.PANEL_PATHS and prefix:
        return HttpResponseRedirect(
            sign_in_url(prefix + (page if page != "/" else "") + (f"?{query}" if query else ""))
        )
    target = f"{prefix}/login"
    if page != "/":
        target += "?next=" + quote(page + (f"?{query}" if query else ""), safe="")
    return HttpResponseRedirect(target)


def _respond(root: Path, site: str, file: Path, status: int = 200) -> FileResponse:
    content_type, encoding = mimetypes.guess_type(file.name)
    response = FileResponse(file.open("rb"), status=status, content_type=content_type or "application/octet-stream")
    if encoding:
        response.headers.pop("Content-Encoding", None)
    rel = file.relative_to(root).as_posix()
    response["Cache-Control"] = IMMUTABLE if rel.startswith("_next/static/") else REVALIDATE
    response["Content-Security-Policy"] = csp(site)
    if file.suffix == ".apk":
        response["Content-Disposition"] = f'attachment; filename="{file.name}"'
        response["Cache-Control"] = REVALIDATE
    camera = "(self)" if site in CAMERA_SITES else "()"
    response["Permissions-Policy"] = f"camera={camera}, microphone=(), geolocation=()"
    return response


@require_safe
def serve_panel(request, path: str = ""):
    if settings.PANEL_PATHS and (picked := _path_site(path)):
        return _serve(request, picked[0], picked[1], prefix=f"/{picked[0]}")
    if settings.PANEL_SWITCH and (go := GO_PATH.match(path)):
        return _go(request, go["site"])
    site = site_for(request)
    if site is None:
        # api.marosimgo.uz: no panel here, just say what this host is.
        if path.strip("/") == "":
            return HttpResponse("MarosimGo API — /api/v1/", content_type="text/plain; charset=utf-8")
        raise Http404
    return _serve(request, site, path)


def _serve(request, site: str, path: str, prefix: str = ""):
    """``path`` inside ``site``'s build; ``prefix`` is the URL prefix of that build (path mode)."""
    root = Path(settings.PANEL_SITES[site])
    if not (root / "index.html").is_file():
        return HttpResponse(
            f"MarosimGo API ishlayapti. '{site}' paneli hali build qilinmagan (backend/{root.name}/ bo'sh). "
            "Build buyruqlari: docs/DEPLOY.md.",
            content_type="text/plain; charset=utf-8",
            status=404,
        )
    if settings.PANEL_PATHS and prefix and (gate := _gate(request, site, path, prefix)):
        return gate
    if path.strip("/") == "" and site in HOME:
        return HttpResponseRedirect(prefix + HOME[site])
    file = _find(root, path)
    if file is not None and file.suffix == ".html" and (login := _login_redirect(request, site, path, prefix)):
        return login
    one_domain = settings.PANEL_SWITCH or settings.PANEL_PATHS
    if file is not None and one_domain and site == "landing" and file.suffix == ".html":
        response = HttpResponse(SUBDOMAIN_LINK.sub(_switch_link, file.read_text(encoding="utf-8")))
        response["Cache-Control"] = REVALIDATE
        response["Content-Security-Policy"] = csp(site)
        return response
    if file is not None:
        return _respond(root, site, file)
    not_found = _find(root, "404")
    if not_found is None:
        raise Http404
    return _respond(root, site, not_found, status=404)
