// Gradle bilan APK yig'adi va natijani loyiha ildizidagi apk/ papkasiga ko'chiradi.
// JDK va Android SDK joyi: JAVA_HOME / ANDROID_HOME, bo'lmasa C:\Users\<user>\android-build\{jdk,sdk}.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const android = join(root, "android");
const toolDir = join(homedir(), "android-build");
const JAVA_HOME = process.env.JAVA_HOME || join(toolDir, "jdk");
// Android Studio SDK'ni standart holatda %LOCALAPPDATA%\Android\Sdk ga o'rnatadi.
const studioSdk = process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, "Android", "Sdk") : "";
const ANDROID_HOME = process.env.ANDROID_HOME || process.env.ANDROID_SDK_ROOT
  || (existsSync(join(toolDir, "sdk")) || !studioSdk || !existsSync(studioSdk) ? join(toolDir, "sdk") : studioSdk);

writeFileSync(join(android, "local.properties"), `sdk.dir=${ANDROID_HOME.replace(/\\/g, "/")}\n`);

const isWin = process.platform === "win32";
const env = { ...process.env, JAVA_HOME, ANDROID_HOME, ANDROID_SDK_ROOT: ANDROID_HOME };
// Windows'da kalit "Path" bo'ladi: yangi "PATH" qo'shsak, ikkita kalit chiqib cmd.exe topilmay qoladi.
const pathKey = Object.keys(env).find((k) => k.toUpperCase() === "PATH") || "PATH";
env[pathKey] = `${join(JAVA_HOME, "bin")}${isWin ? ";" : ":"}${env[pathKey] || ""}`;

// `node scripts/build-apk.mjs --release` — haqiqiy foydalanuvchilar uchun imzolangan APK (docs/APK_RELEASE.md).
const release = process.argv.includes("--release");
if (release && !existsSync(join(android, "keystore.properties"))) {
  throw new Error("android/keystore.properties topilmadi: release APK faqat doimiy kalit bilan imzolanadi. docs/APK_RELEASE.md ga qarang.");
}

// Yo'lda bo'sh joy bor ("Android ilova"), shuning uchun gradlew'ni cwd orqali nisbiy chaqiramiz.
const args = [release ? "assembleRelease" : "assembleDebug", "--no-daemon", "--console=plain"];
if (isWin) execFileSync(process.env.ComSpec || "cmd.exe",["/d", "/c", ".\\gradlew.bat", ...args], { cwd: android, env, stdio: "inherit" });
else execFileSync("./gradlew", args, { cwd: android, env, stdio: "inherit" });

const built = release
  ? join(android, "app", "build", "outputs", "apk", "release", "app-release.apk")
  : join(android, "app", "build", "outputs", "apk", "debug", "app-debug.apk");
if (!existsSync(built)) throw new Error(`APK topilmadi: ${built}`);
const outDir = root;
mkdirSync(outDir, { recursive: true });
const out = join(outDir, "MarosimGo.apk");
copyFileSync(built, out);
console.log(`\nAPK tayyor (${release ? "release, imzolangan" : "debug"}): ${out}`);
if (release) {
  // Sayt orqali tarqatish: landing /downloads/MarosimGo.apk (main'ga push qilinganda avtomatik deploy bo'ladi).
  const landing = join(root, "..", "..", "backend", "landing", "downloads", "MarosimGo.apk");
  copyFileSync(built, landing);
  console.log(`Saytga nusxalandi: ${landing}`);
}
