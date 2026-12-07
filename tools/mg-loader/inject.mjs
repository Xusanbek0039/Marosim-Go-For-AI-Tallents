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

// Runs right after the loader: lifts it out of <body> before React hydrates the document. React 19 skips
// stray tags there only in some cases; a <div> ahead of the app's markup failed hydration (minified
// error #418) and React re-rendered the whole page on the client. The overlay moves to <html>, its <style>
// to <head>, and the already-run loader scripts are dropped, so <body> holds exactly what Next rendered.
const LIFT =
  '<script data-mgl-script>(function(){var d=document,b=d.body,l=d.getElementById("mgl");if(l)d.documentElement.appendChild(l);' +
  'for(var n=b.firstChild;n;){var x=n.nextSibling;if(n.nodeName==="STYLE"&&n.textContent.indexOf("#mgl")>=0)d.head.appendChild(n);' +
  'else if(n.nodeName==="SCRIPT"&&n.hasAttribute("data-mgl-script"))b.removeChild(n);n=x}})()</script>';

// basePath: the build's URL prefix in one-domain path mode ("/studio"), "" on its own subdomain. The loader's
// fonts and logo live in the panel's public/mg-loader/, so their absolute URLs need the prefix too.
export function loaderBlock(panel, basePath = "") {
  const block = readFileSync(join(dist, `${panel}.html`), "utf8").replaceAll("/mg-loader/", `${basePath}/mg-loader/`);
  return block.replaceAll("<script>", "<script data-mgl-script>") + LIFT;
}

export function injectLoader(outDir, panel, basePath = "") {
  const block = loaderBlock(panel, basePath);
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
