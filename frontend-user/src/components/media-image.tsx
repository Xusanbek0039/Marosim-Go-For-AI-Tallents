"use client";

import { type ImgHTMLAttributes, useState } from "react";

import { type ThumbWidth, thumbUrl } from "@/lib/media-url";

type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src" | "width" | "loading" | "onError"> & {
  src: string;
  /** Size of the copy to download (px): 320 for small tiles, 480 for cards, 720 for page covers. */
  width: ThumbWidth;
  /** The page's main picture: download it first instead of waiting for layout. */
  priority?: boolean;
};

/**
 * Catalog photo: downloads a small WebP copy, only when it is about to scroll into view. If the server has
 * no copy (404), it shows the original.
 */
export function MediaImage({ src, width, priority, alt = "", ...rest }: Props) {
  const small = thumbUrl(src, width);
  const [failed, setFailed] = useState<string | null>(null);
  return (
    // eslint-disable-next-line @next/next/no-img-element -- static export: the backend resizes, not next/image
    <img
      {...rest}
      // Before src: React sets attributes in order, and loading must be known when the download starts.
      loading={priority ? "eager" : "lazy"}
      fetchPriority={priority ? "high" : undefined}
      decoding="async"
      src={failed === small ? src : small}
      alt={alt}
      onError={() => setFailed(small)}
    />
  );
}
