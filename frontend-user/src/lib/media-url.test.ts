import assert from "node:assert/strict";
import { test } from "node:test";

import { thumbUrl } from "./media-url.ts";

test("media images get a resized address, absolute or relative", () => {
  assert.equal(thumbUrl("https://marosimgo.uz/media/venues/a.webp", 480), "https://marosimgo.uz/media/_w480/venues/a.webp");
  assert.equal(thumbUrl("/media/venues/a.JPG", 320), "/media/_w320/venues/a.JPG");
});

test("everything else is left alone", () => {
  for (const url of [
    "/media/_w480/venues/a.webp",
    "https://marosimgo.uz/api/v1/public/studios/1/portfolio/2/file/main/",
    "/media/clip.mp4",
    "data:image/png;base64,AAAA",
    "blob:https://marosimgo.uz/1",
  ])
    assert.equal(thumbUrl(url, 720), url);
});
