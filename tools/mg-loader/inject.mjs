// Puts the MG loading screen (tools/mg-loader/dist/<panel>.html, made by build.mjs) right after <body> in every
// page of a panel's static export, so it paints before any JS loads. The app hides it by calling
// window.MGLoader.ready() once React has mounted (see src/components/providers.tsx). React 19 skips unknown
// elements in <body> while hydrating, and the loader removes itself afterwards.
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const dist = join(dirname(fileURLToPath(import.meta.url)), "dist");

function* htmlFiles(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) yield* htmlFiles(p);
    else if (name.endsWith(".html")) yield p;
  }
}

export function injectLoader(outDir, panel) {
  const block = readFileSync(join(dist, `${panel}.html`), "utf8");
  let n = 0;
  for (const file of htmlFiles(outDir)) {
    const html = readFileSync(file, "utf8");
    if (html.includes('id="mgl"')) continue;
    const m = /<body[^>]*>/.exec(html);
    if (!m) continue;
    const at = m.index + m[0].length;
    writeFileSync(file, html.slice(0, at) + block + html.slice(at));
    n++;
  }
  console.log(`MG loader injected into ${n} page(s)`);
}
