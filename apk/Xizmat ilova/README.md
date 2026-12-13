# MarosimGo — Android ilova (APK)

Mijoz (USER) ilovasi: backend user API (`/api/v1/`) ustida ishlaydi, dizayn `UI apk/` dagi Stitch maketlaridan olingan. Ilovaning barcha fayllari (kod, Android loyiha, logo `resources/`, tayyor APK) shu papkada — sayt fayllariga bog'liq emas.

## Tuzilma

| Yo'l | Nima |
|---|---|
| `www/index.html` | Ilova qobig'i + animatsiyali splash |
| `www/js/api.js` | API klient: `X-Client: mobile`, Bearer token, avtomatik refresh |
| `www/js/app.js` | Router, header, pastki navigatsiya (sirpanuvchi indikator), drawer, Android "orqaga" tugmasi |
| `www/js/ui.js` | Toast, bottom-sheet (pastga tortib yopish), skeleton, ripple, formatlash |
| `www/js/screens/` | Ekranlar: `auth`, `home` (marosimlar), `catalog` (to'yxona/studiya, band qilish), `ai` (AI Studio, AI reja), `bookings`, `profile` (xabarlar, yordam, obuna) |
| `src/styles.css` | Dizayn tokenlari (oq + tungi mavzu) va barcha animatsiyalar |
| `android/` | Capacitor Android loyihasi |

## Ishlatiladigan API

`auth/login|register|refresh|logout|me`, `venues/`, `venues/{id}/`, `venues/{id}/availability/`,
`me/venue-bookings/` (+ `cancel/`), `public/studios/` (+ reaksiya), `me/studio-chats/`, `me/ceremonies/` (+ media),
`me/invitations/`, `ai-planner/plans|status|summary|items`, `me/subscriptions/status/`, `support/tickets/`.

## Server manzili

Standart: `http://127.0.0.1:3002` — telefon USB orqali ulanganda `adb reverse tcp:3002 tcp:3002` uni kompyuterdagi
`start-lan.sh` user paneliga ulaydi (Wi-Fi shart emas). Login ekranining pastidagi
**Server** tugmasi yoki Profil → Server orqali o'zgartiriladi (masalan `https://api.marosimgo.uz`).
HTTP so'rovlar Capacitor native HTTP orqali ketadi — CORS sozlash shart emas.

## Yig'ish

Talablar: Node 20+, JDK 21, Android SDK (`platforms;android-35`, `build-tools;34.0.0`).
`JAVA_HOME`/`ANDROID_HOME` berilmasa `~/android-build/{jdk,sdk}` ishlatiladi.

```bash
npm install
npm run apk      # www build -> cap sync -> gradle assembleDebug -> MarosimGo.apk (shu papkaning o'zida)
```
