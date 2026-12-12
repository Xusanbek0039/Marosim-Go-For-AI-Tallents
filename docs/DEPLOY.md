# Deploy

## Hozirgi production — ITC-HOST (Docker, avtomatik deploy)

| | |
|---|---|
| Servis | `marosim-go-for-ai-tallents` (ITC-HOST, loyiha "marosim-go / Production") |
| Manzil | https://marosim-go-for-ai-tallents.itc-host.uz |
| Kod | `main` branch, `backend/` papkasi (`backend/Dockerfile`) |
| Deploy | `main`ga push → `backend/` o'zgargan bo'lsa avtomatik build va deploy |
| Tekshiruv | `/api/v1/health/ready/` |
| Rejim | Bitta domen, yo'l rejimi: `PANEL_PATHS=true`, `PANEL_DEFAULT_SITE=landing` (pastdagi jadval) |

Panellar `npm run build:panel` bilan prefiks (`/studio`, `/toyxona`, ...) bilan build qilinadi va commit qilinadi;
tekshirish: `node tools/check-static-panels.mjs`. Prefiksli build `/go/<site>/` (`PANEL_SWITCH`) rejimida ishlamaydi —
panel JS fayllari 404 beradi.

O'zgaruvchilar, loglar, qayta ishga tushirish va rollback — ITC-HOST paneli yoki uning MCP serveri
(`https://itc-host.uz/mcp`, tokeni `itc-host.txt` da, git'ga kirmaydi). O'zgaruvchi keyingi deploy'dan keyin kuchga kiradi.

---

Quyidagisi — cPanel (Passenger) uchun eski yo'riqnoma, subdomenlar bilan.

## cPanel, bitta backend, yettita domen

Faqat `backend/` papkasi deploy qilinadi. Bitta Django ilovasi (Passenger) barcha domenlarga javob beradi,
Node.js kerak emas:

| Domen | Nima ochiladi | Build papkasi |
|---|---|---|
| `marosimgo.uz`, `www.marosimgo.uz` | Loyiha haqidagi landing sahifa | `backend/landing/` (qo'lda yozilgan, build kerak emas) |
| `api.marosimgo.uz` | Faqat API (`/api/v1/`) — mobil ilovalar | — |
| `superadmin.marosimgo.uz` | Super Admin panel + `/api/v1/` | `backend/panel/` |
| `admin.marosimgo.uz` | Admin panel + `/api/v1/` | `backend/panel-admin/` |
| `studio.marosimgo.uz` | Studiya kabineti + `/api/v1/` | `backend/panel-studio/` |
| `userlogin.marosimgo.uz` | Foydalanuvchi (kelin-kuyov, mehmon) kabineti + `/api/v1/` | `backend/panel-user/` |
| `toyxona.marosimgo.uz` | To'yxona kabineti + `/api/v1/` | `backend/panel-toyxona/` |
| `xizmat.marosimgo.uz` | Xizmat (kortej, dekoratsiya) kabineti + `/api/v1/` | `backend/panel-xizmat/` |

Domen qaysi panelni olishi uning birinchi qismidan aniqlanadi (`studio.` → studiya). Har bir panel API'ni
o'z domenida chaqiradi, shuning uchun cookie'lar first-party bo'lib qoladi va CORS kerak bo'lmaydi.

## 1. Panellarni build qilish (o'z kompyuteringizda)

```bash
cd frontend         && npm run build:panel        # → backend/panel/
cd frontend         && npm run build:panel:admin  # → backend/panel-admin/
cd frontend-studio  && npm run build:panel        # → backend/panel-studio/
cd frontend-user    && npm run build:panel        # → backend/panel-user/
cd frontend-toyxona && npm run build:panel        # → backend/panel-toyxona/
cd frontend-xizmat  && npm run build:panel        # → backend/panel-xizmat/
```

Build fayllari gitga commit qilinadi, server ularni `git pull` bilan oladi.

## 2. cPanel sozlamalari

1. **Domains:** asosiy domen `marosimgo.uz` va `api`, `superadmin`, `admin`, `studio`, `userlogin`, `toyxona` subdomenlari.
2. **Setup Python App:** Application root = `backend/`, startup file = `passenger_wsgi.py`,
   entry point = `application`, Application URL = `api.marosimgo.uz`.
3. Qolgan domenlar (`marosimgo.uz`, `superadmin`, `admin`, `studio`, `userlogin`, `toyxona`) ham **shu bitta** ilovaga ulanishi kerak. cPanel bitta ilovaga bitta URL
   bersa, `api` subdomenining document root'idagi `.htaccess` faylidan Passenger qatorlarini
   (`PassengerAppRoot`, `PassengerBaseURI`, `PassengerPython` va boshqalar) ularning document root'laridagi
   `.htaccess` ga nusxalang. Ikkinchi Python ilova yaratmang.
4. **SSL/TLS Status → Run AutoSSL:** barcha domenlarga (`www` bilan) sertifikat chiqaring.
5. `backend/.env` faylini `backend/.env.production.example` asosida to'ldiring.

> **`.env` formati:** `KALIT=qiymat`, `=` atrofida va vergullardan keyin bo'sh joy qoldirmang.
> `DJANGO_ALLOWED_HOSTS = a, b` ko'rinishidagi qatorni Django **e'tiborsiz qoldiradi** ("Invalid line"),
> natijada har bir so'rov 400 xato beradi.

```dotenv
DJANGO_ALLOWED_HOSTS=marosimgo.uz,www.marosimgo.uz,api.marosimgo.uz,superadmin.marosimgo.uz,admin.marosimgo.uz,studio.marosimgo.uz,userlogin.marosimgo.uz,toyxona.marosimgo.uz,xizmat.marosimgo.uz
CSRF_TRUSTED_ORIGINS=https://superadmin.marosimgo.uz,https://admin.marosimgo.uz,https://studio.marosimgo.uz,https://userlogin.marosimgo.uz,https://toyxona.marosimgo.uz,https://xizmat.marosimgo.uz
CORS_ALLOWED_ORIGINS=https://superadmin.marosimgo.uz,https://admin.marosimgo.uz,https://studio.marosimgo.uz,https://userlogin.marosimgo.uz,https://toyxona.marosimgo.uz,https://xizmat.marosimgo.uz
MEDIA_UPLOAD_BROWSER_ORIGINS=https://studio.marosimgo.uz
PANEL_URL=https://superadmin.marosimgo.uz
```

## 3. Har deploy'da (cPanel Terminal, virtualenv ichida)

```bash
cd ~/marosimgo && git pull
cd backend
pip install -r requirements.txt
python manage.py migrate          # umumiy cache jadvalini ham yaratadi
python manage.py check --deploy
touch tmp/restart.txt             # yoki "Setup Python App" → Restart
```

## 4. Tekshirish

```bash
curl https://api.marosimgo.uz/api/v1/health/ready/
# {"status":"ok","checks":{"database":"ok","cache":"ok"}}
```

Super Admin → Monitoring sahifasida "Healthy" yashil bo'lishi kerak. Holat sariq ("Degraded") bo'lsa:

- `checks.cache = "fail"` — `.env` dagi `CACHE_URL` ishlamayotgan Redis'ga qarayapti. Uni o'chiring
  (bazadagi cache ishlatiladi) yoki Redis'ni ishga tushiring.
- Cache "ok" bo'lsa, oxirgi 15 daqiqada so'rovlarning 5% dan ko'pi 5xx xato bergan yoki p95 > 2 s.
  Monitoring → Errors bo'limida qaysi endpoint xato berayotganini ko'ring.

## Bitta domen, yo'l rejimi (subdomenlarsiz)

Hostingda subdomen ochib bo'lmasa (masalan `marosim-itc-host.uz`), har bir panel o'z yo'lida ochiladi:

| Yo'l | Panel |
|---|---|
| `/` va boshqa hamma yo'l | Landing |
| `/superadmin/` | Super Admin |
| `/admin/` | Admin |
| `/studio/` | Studiya kabineti |
| `/userlogin/` | Foydalanuvchi kabineti |
| `/toyxona/` | To'yxona kabineti |
| `/api/v1/` | API |

`npm run build:panel` panellarni shu prefiks bilan build qiladi (standart holat). Subdomenlar uchun
prefikssiz build kerak bo'lsa: `PANEL_BASE_PATH= npm run build:panel`.

```dotenv
DJANGO_ALLOWED_HOSTS=marosim-itc-host.uz,www.marosim-itc-host.uz
CSRF_TRUSTED_ORIGINS=https://marosim-itc-host.uz,https://www.marosim-itc-host.uz
CORS_ALLOWED_ORIGINS=https://marosim-itc-host.uz
MEDIA_UPLOAD_BROWSER_ORIGINS=https://marosim-itc-host.uz
PANEL_URL=https://marosim-itc-host.uz/superadmin
PANEL_PATHS=true
PANEL_DEFAULT_SITE=landing
```

## Ko'p foydalanuvchi uchun

- **Cache:** login bloklash va so'rovlar cheklovi (rate limit) barcha worker jarayonlar uchun umumiy
  bo'lishi kerak. Production'da standart cache — asosiy bazadagi jadval (`migrate` yaratadi). Redis
  bo'lsa: `CACHE_URL=redis://127.0.0.1:6379/0`.
- **Baza:** SQLite WAL rejimida ishlaydi va yozuvchilar 20 soniyagacha navbat kutadi. Shunga qaramay,
  bir vaqtda minglab yozuv bo'lsa PostgreSQL yoki MySQL'ga o'ting (`DATABASE_URL=postgres://...`).
  Ulanishlar qayta ishlatiladi (`DB_CONN_MAX_AGE`, standart 60 s).
- **Passenger:** cPanel'da bir nechta jarayon ishlashiga ruxsat bering ("Setup Python App" yoki hosting
  tarifi orqali).
