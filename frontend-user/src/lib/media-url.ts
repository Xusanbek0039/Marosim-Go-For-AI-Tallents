/** Widths the backend serves (backend/apps/core/thumbnails.py WIDTHS). */
export type ThumbWidth = 320 | 480 | 720;

/** "/media/venues/a.webp" -> "/media/_w480/venues/a.webp". Anything that is not a /media/ image stays as it is. */
export function thumbUrl(url: string, width: ThumbWidth): string {
  if (!/\.(webp|jpe?g|png)$/i.test(url)) return url;
  return url.replace(/^(https?:\/\/[^/]+)?\/media\/(?!_w\d+\/)/, `$1/media/_w${width}/`);
}
