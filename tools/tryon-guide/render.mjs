// Ilovadagi "Qanday ishlaydi?" videosini yig'adi: scene.html (shots/ dagi ilova ekranlari) -> www/assets/tryon-guide.mp4 + .jpg
//   FFMPEG=<ffmpeg yo'li> node tools/tryon-guide/render.mjs [stills <papka>]
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const out = join(here, "..", "..", "apk", "Android ilova", "www", "assets");
const taps = readFileSync(join(here, "shots", "taps.json"), "utf8");
const CHROME = process.env.CHROME || "C:/Program Files/Google/Chrome/Application/chrome.exe";
const FPS = 30, WORKERS = 3;

async function openScene() {
  const port = 9300 + Math.floor(Math.random() * 5000);
  const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${port}`, `--user-data-dir=${mkdtempSync(join(tmpdir(), "mgg-"))}`,
    "--hide-scrollbars", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
  let url;
  for (let i = 0; i < 100 && !url; i++) {
    try { url = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((x) => x.type === "page")?.webSocketDebuggerUrl; } catch { /* hali ochilmagan */ }
    await new Promise((r) => setTimeout(r, 150));
  }
  if (!url) { chrome.kill(); throw new Error("Chrome ishga tushmadi"); }
  const ws = new WebSocket(url);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const wait = new Map();
  ws.onmessage = (m) => { const d = JSON.parse(m.data); if (!wait.has(d.id)) return; const [ok, no] = wait.get(d.id); wait.delete(d.id); d.error ? no(new Error(d.error.message)) : ok(d.result); };
  const cdp = (method, params = {}) => new Promise((ok, no) => { wait.set(++id, [ok, no]); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (expression) => { const r = await cdp("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails)); return r.result.value; };
  await cdp("Emulation.setDeviceMetricsOverride", { width: 720, height: 1280, deviceScaleFactor: 1, mobile: false });
  await cdp("Page.enable");
  await cdp("Page.navigate", { url: pathToFileURL(join(here, "scene.html")).href });
  for (let i = 0; i < 100 && !(await ev("document.readyState==='complete'&&typeof render==='function'").catch(() => false)); i++) await new Promise((r) => setTimeout(r, 100));
  await ev(`P=${taps};render(3);Promise.all([...document.images].map(i=>i.decode())).then(()=>document.fonts.ready).then(()=>1)`);
  const frame = async (t) => {
    await ev(`render(${t});new Promise(r=>requestAnimationFrame(()=>r(1)))`);
    return Buffer.from((await cdp("Page.captureScreenshot", { format: "jpeg", quality: 95 })).data, "base64");
  };
  return { ev, frame, close: () => new Promise((r) => { ws.onclose = r; cdp("Browser.close").catch(() => {}); }) };
}

if (process.argv[2] === "stills") {
  const s = await openScene();
  for (const t of [1, 3.2, 5, 7.4, 9, 10.7, 12, 13.5, 16, 17]) writeFileSync(join(process.argv[3], `g${String(t).padStart(4, "0")}.jpg`), await s.frame(t));
  await s.close();
} else {
  const scenes = await Promise.all(Array.from({ length: WORKERS }, openScene));
  const total = Math.round((await scenes[0].ev("DUR")) * FPS);
  const frames = new Array(total);
  await Promise.all(scenes.map(async (s, w) => { for (let i = w; i < total; i += WORKERS) frames[i] = await s.frame(i / FPS); }));
  writeFileSync(join(out, "tryon-guide.jpg"), await scenes[0].frame(1));
  await Promise.all(scenes.map((s) => s.close()));
  const ff = spawn(process.env.FFMPEG || "ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-r", String(FPS), "-i", "-", "-vf", "scale=in_range=full:out_range=tv,format=yuv420p",
    "-c:v", "libx264", "-profile:v", "main", "-preset", "slow", "-crf", "25", "-g", "30", "-movflags", "+faststart", join(out, "tryon-guide.mp4")], { stdio: ["pipe", "inherit", "inherit"] });
  for (const f of frames) if (!ff.stdin.write(f)) await new Promise((r) => ff.stdin.once("drain", r));
  ff.stdin.end();
  const code = await new Promise((r) => ff.on("close", r));
  if (code) throw new Error(`ffmpeg: ${code}`);
  console.log(`tryon-guide.mp4 tayyor (${total} kadr)`);
}
