// Shriftlar va ikonkalarni node_modules'dan www/assets ga ko'chiradi (ilova internetsiz ham chiroyli ochiladi).
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "www", "assets", "fonts");
mkdirSync(out, { recursive: true });

const nm = (p) => join(root, "node_modules", p);
const files = [
  ["@fontsource/alata/files/alata-latin-400-normal.woff2", "alata-400.woff2"],
  ["@fontsource/instrument-sans/files/instrument-sans-latin-400-normal.woff2", "instrument-400.woff2"],
  ["@fontsource/instrument-sans/files/instrument-sans-latin-500-normal.woff2", "instrument-500.woff2"],
  ["@fontsource/instrument-sans/files/instrument-sans-latin-600-normal.woff2", "instrument-600.woff2"],
  ["@fontsource/source-code-pro/files/source-code-pro-latin-500-normal.woff2", "sourcecode-500.woff2"],
  ["material-symbols/material-symbols-outlined.woff2", "material-symbols-outlined.woff2"],
];
for (const [src, dst] of files) cpSync(nm(src), join(out, dst));

for (const f of ["logo.png"]) cpSync(join(root, "resources", f), join(root, "www", "assets", f));

const css = `
@font-face{font-family:"Alata";font-weight:400;font-display:swap;src:url(fonts/alata-400.woff2) format("woff2")}
@font-face{font-family:"Instrument Sans";font-weight:400;font-display:swap;src:url(fonts/instrument-400.woff2) format("woff2")}
@font-face{font-family:"Instrument Sans";font-weight:500;font-display:swap;src:url(fonts/instrument-500.woff2) format("woff2")}
@font-face{font-family:"Instrument Sans";font-weight:600;font-display:swap;src:url(fonts/instrument-600.woff2) format("woff2")}
@font-face{font-family:"Source Code Pro";font-weight:500;font-display:swap;src:url(fonts/sourcecode-500.woff2) format("woff2")}
@font-face{font-family:"Material Symbols Outlined";font-style:normal;font-weight:100 700;font-display:block;src:url(fonts/material-symbols-outlined.woff2) format("woff2")}
.material-symbols-outlined{font-family:"Material Symbols Outlined";font-weight:normal;font-style:normal;font-size:24px;line-height:1;letter-spacing:normal;text-transform:none;display:inline-block;white-space:nowrap;word-wrap:normal;direction:ltr;-webkit-font-smoothing:antialiased;font-feature-settings:"liga";font-variation-settings:"FILL" 0,"wght" 400,"GRAD" 0,"opsz" 24}
`;
writeFileSync(join(root, "www", "assets", "fonts.css"), css.trim() + "\n");
console.log("assets copied");

// Server manzili yig'ish vaqtida: MG_SERVER berilsa (sinov, masalan http://127.0.0.1:8000) ilova shunga ulanadi,
// berilmasa production serverga. Har yig'ishda qayta yoziladi — oddiy `npm run apk` doim production.
const server = (process.env.MG_SERVER || "").trim().replace(/\/+$/, "");
if (server && !/^https?:\/\/[^\s"]+$/i.test(server)) throw new Error(`MG_SERVER noto'g'ri: ${server}`);
writeFileSync(join(root, "www", "js", "config.js"), `export const BUILD_SERVER = ${JSON.stringify(server)};\n`);
console.log(`server: ${server || "production (standart)"}`);
