/**
 * URL prefix of this build: "" on its own subdomain (studio.marosimgo.uz), "/studio" etc. in one-domain
 * path mode (PANEL_BASE_PATH, set by `npm run build:panel`). <Link> and the router add it themselves;
 * public/ assets and hard navigations (window.location) need it added by hand.
 */
export const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

/** A public/ asset or hard-navigation URL with the build's prefix. */
export function withBase(path: string): string {
  return BASE_PATH + path;
}

/** The current location without the build's prefix, for ?next= (router.replace adds the prefix back). */
export function currentAppPath(): string {
  const { pathname, search } = window.location;
  const path = BASE_PATH && pathname.startsWith(BASE_PATH) ? pathname.slice(BASE_PATH.length) || "/" : pathname;
  return path + search;
}

/**
 * The sign-in page, for a hard navigation. Path mode: the site's single /login (it sends each account to
 * its own panel; this panel's own /login is 404 for signed-out visitors), with ?next= carrying the prefix.
 * Own subdomain: this panel's /login.
 */
export function signInUrl(next?: string): string {
  const back = next && next !== "/" ? BASE_PATH + next : "";
  return "/login" + (back ? `?next=${encodeURIComponent(back)}` : "");
}
