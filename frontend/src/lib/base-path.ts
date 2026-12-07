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
