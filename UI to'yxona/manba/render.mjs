// ekranlar.html dagi har bir ekranni PNG qiladi (390x844, 3x => 1170x2532) + umumiy ko'rinish.
// Ishga tushirish: node "UI to'yxona/manba/render.mjs"   (Chrome yoki Edge kerak)
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..");
const html = join(here, "ekranlar.html");
const browser = [
  process.env.CHROME,
  "C:/Program Files/Google/Chrome/Application/chrome.exe",
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
  "/usr/bin/google-chrome",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
].find((p) => p && existsSync(p));
if (!browser) throw new Error("Chrome/Edge topilmadi (CHROME=... bilan ko'rsating)");

const ids = [...readFileSync(html, "utf8").matchAll(/<section class="screen[^"]*" id="([^"]+)"/g)].map((m) => m[1]);
const profile = mkdtempSync(join(tmpdir(), "mg-ui-"));
const shot = (url, file, size, scale = 3) =>
  execFileSync(browser, [
    "--headless=new", "--disable-gpu", "--hide-scrollbars", `--force-device-scale-factor=${scale}`,
    `--user-data-dir=${profile}`, `--window-size=${size}`, "--virtual-time-budget=3000",
    `--screenshot=${file}`, url,
  ], { stdio: "ignore" });

const base = pathToFileURL(html).href;
for (const id of ids) {
  shot(`${base}#${id}`, join(out, `${id}.png`), "390,844");
  console.log(`${id}.png`);
}
// umumiy: 4 ustun x 3 qator
shot(base, join(out, "00-umumiy-korinish.png"), "1716,2660", 1.5);
console.log("00-umumiy-korinish.png");
rmSync(profile, { recursive: true, force: true });
