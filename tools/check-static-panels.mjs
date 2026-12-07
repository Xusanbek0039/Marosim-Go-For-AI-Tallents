import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";

let pages = 0;
let assets = 0;
// Build folder -> URL prefix of a path-mode build (npm run build:panel); "" for a subdomain build.
const PREFIX = { panel: "/superadmin", "panel-admin": "/admin", "panel-user": "/userlogin", "panel-studio": "/studio", "panel-toyxona": "/toyxona" };
for (const panel of Object.keys(PREFIX)) {
  const root = resolve("backend", panel);
  function visit(dir) {
    for (const item of readdirSync(dir, { withFileTypes: true })) {
      const file = join(dir, item.name);
      if (item.isDirectory() && item.name !== "_next") visit(file);
      else if (item.isFile() && item.name.endsWith(".html")) {
        pages++;
        const html = readFileSync(file, "utf8");
        for (const match of html.matchAll(/(?:src|href)="((?:\/[a-z]+)?\/_next\/[^"?]+)(?:\?[^"]*)?"/g)) {
          const url = decodeURIComponent(match[1]);
          assert.ok(url.startsWith("/_next/") || url.startsWith(`${PREFIX[panel]}/_next/`), `${panel}: wrong prefix ${url}`);
          const rel = url.slice(url.indexOf("/_next/"));
          assert.ok(existsSync(join(root, rel)), `${panel}: missing ${rel}`);
          assets++;
        }
        // the MG loader's fonts must carry the build's prefix too (they 404ed at /mg-loader/ once)
        for (const [, url] of html.matchAll(/url\((\/[^)]*mg-loader\/[^)]+)\)/g)) {
          assert.ok(existsSync(join(root, url.slice(url.indexOf("/mg-loader/")))), `${panel}: missing ${url}`);
          assert.ok(!url.startsWith("/mg-loader/") || !html.includes(`${PREFIX[panel]}/_next/`), `${panel}: unprefixed ${url}`);
        }
        if (item.name === "login.html") {
          // Some exported login routes render inside a client-only Suspense boundary.
          for (const [form] of html.matchAll(/<form\b[^>]*>/g)) {
            assert.match(form, /method="post"/, `${panel}: unsafe login form method`);
          }
        }
      }
    }
  }
  visit(root);
}
console.log(`${pages} HTML pages and ${assets} asset references verified`);
