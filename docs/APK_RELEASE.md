# MarosimGo APK'ni haqiqiy foydalanuvchilarga topshirish

Mijoz ilovasi (`apk/Android ilova`) foydalanuvchilarga sayt orqali tarqatiladi:
`https://<domen>/downloads/MarosimGo.apk` (landing'dagi "Yuklab olish" tugmalari). Fayl
`backend/landing/downloads/MarosimGo.apk` da turadi va `main` ga push qilinganda ITC-HOST avtomatik deploy qiladi.

Bu hujjat ilovani sinov holatidan **haqiqiy foydalanuvchilar** uchun chiqarish tartibini beradi.

---

## 0. Debug va release farqi

| | Debug (`npm run apk`) | Release (`npm run apk:release`) |
|---|---|---|
| Imzo | Kompyuterdagi vaqtinchalik debug kalit | Doimiy, sizga tegishli release kalit |
| Kimga | Dasturchi, sinovchilar | Haqiqiy foydalanuvchilar |
| Yangilash | Boshqa kompyuterda yig'ilsa, yangilanmaydi (imzo boshqa) | Har doim ustidan yangilanadi |
| Saytga chiqadi | Yo'q | Ha, avtomatik nusxalanadi |

> **Muhim:** hozir saytda debug imzoli APK turibdi. Birinchi release chiqqanda eski APK o'rnatgan
> foydalanuvchilar **bir marta** eski ilovani o'chirib, yangisini o'rnatishi kerak. Android boshqa imzoli
> ilovani ustidan o'rnatmaydi va "Ilova o'rnatilmadi" deb chiqaradi. Keyingi barcha yangilanishlar
> o'chirmasdan, oddiy o'rnatish bilan bo'ladi.

---

## 1. Release kalitini yaratish (bir martalik)

> **Holat:** kalit 2026-12-09 da yaratilgan (`android/marosimgo-release.jks`, SHA-256 `10:95:52:E7:...`).
> Parollar loyiha ildizidagi `apk-imzo-kaliti.txt` faylida (gitga kirmaydi). Quyidagi buyruq faqat
> kalitni yangi kompyuterda qayta yaratish kerak bo'lsa yoki boshqa ilova uchun kerak.

Kalit ilovaning "pasporti". **Yo'qolsa, ilovani hech qachon yangilab bo'lmaydi.**
Uni faqat ilova egasi yaratadi va saqlaydi.

```bash
cd "apk/Android ilova/android"
"$JAVA_HOME/bin/keytool" -genkeypair -v \
  -keystore marosimgo-release.jks -alias marosimgo \
  -keyalg RSA -keysize 2048 -validity 10000
```

Keytool parol va ism/tashkilot so'raydi. Keyin shu papkada `keystore.properties` faylini yarating:

```properties
storeFile=marosimgo-release.jks
storePassword=<kalit ombori paroli>
keyAlias=marosimgo
keyPassword=<kalit paroli>
```

Ikkala fayl ham `.gitignore` da, gitga **tushmaydi**. Ularni darhol zaxiralang: parol menejeri va
shifrlangan fleshka yoki bulut. Kompyuter buzilsa ham kalit saqlanib qolishi kerak.

---

## 2. Server tayyorligi (har release oldidan)

Ilova production serverga ulanadi (`DEFAULT_SERVER`, `www/js/api.js`). Chiqarishdan oldin:

1. **Server ishlayapti:** `GET /api/v1/health/ready/` → `200`.
2. **AI kiyib ko'rish yoqilgan:** ITC-HOST o'zgaruvchilarida AI xizmati kaliti bo'lishi kerak (`FAL_KEY`
   yoki `OPENAI_API_KEY`). Faqat `DECART_API_KEY` bo'lsa yetmaydi: u veb-kabinetdagi jonli kamera rejimi
   uchun, ilova esa surat rejimidan foydalanadi. Tekshirish: ilovaga
   kirib **AI Studio → Kiyib ko'rish** ni oching. Yashil "AI kiyib ko'rish ishlamoqda" yozuvi chiqishi kerak.
   Kalit yo'q bo'lsa ilova "hozircha yoqilmagan" deydi va tugma o'chiq turadi.
3. **Liboslar katalogi to'la:** admin panelda kamida bir nechta libos `APPROVED` holatida bo'lishi va
   "AI reference" rasmi yuklangan bo'lishi kerak (faqat shular ilovada chiqadi).
4. **Limitlar:** oddiy foydalanuvchiga kuniga nechta AI rasm berilishini tekshiring (`quota`,
   `grant_ai_quota` buyrug'i). Har bir AI rasm pul turadi.

---

## 3. Versiyani oshirish

Versiya bitta joyda: `apk/Android ilova/package.json` → `"version"`.
Gradle undan avtomatik `versionCode` hosil qiladi (`1.1.0` → `10100`). Har bir chiqarishda versiyani
oshiring, aks holda Android yangilanishni qabul qilmaydi:

- tuzatish: `1.1.0` → `1.1.1`
- yangi funksiya: `1.1.0` → `1.2.0`

---

## 4. Yig'ish

```bash
cd "apk/Android ilova"
npm install
npm run apk:release
```

Natija:
- `apk/Android ilova/MarosimGo.apk` (imzolangan release)
- `backend/landing/downloads/MarosimGo.apk` (avtomatik nusxa, saytda tarqatiladigan fayl)

`keystore.properties` bo'lmasa skript to'xtaydi. Bu ataylab qilingan: debug APK tasodifan saytga
chiqib ketmasligi kerak.

---

## 5. Haqiqiy telefonda tekshirish ro'yxati

Saytga chiqarishdan oldin APK'ni kamida bitta haqiqiy Android telefonga o'rnating (Android 8+ tavsiya,
minimal Android 6):

- [ ] O'rnatiladi, ikonka va splash to'g'ri
- [ ] Ro'yxatdan o'tish va kirish (telefon raqami + parol)
- [ ] To'yxonalar katalogi, to'yxona sahifasi, bron yuborish
- [ ] Bronlarim, marosimlar, AI reja
- [ ] **Kiyib ko'rish:** libos tanlash → **Kamera** (old kamera ochiladi) → surat → rozilik → natija 20–60 soniyada chiqadi
- [ ] **Kiyib ko'rish:** **Galereya** dan surat tanlash ham ishlaydi
- [ ] Natija **Obrazlarim** da paydo bo'ladi, o'chirish ishlaydi
- [ ] **Galereyaga** rasmni telefon galereyasidagi MarosimGo albomiga saqlaydi; **Ulashish** Telegram va boshqa ilovalarni ochadi
- [ ] Limit tugaganda tushunarli xabar chiqadi
- [ ] Internet o'chiq bo'lsa ilova qotmaydi, xabar chiqaradi
- [ ] Telefonning "Orqaga" tugmasi to'g'ri ishlaydi

---

## 6. Tarqatish

### Sayt orqali (hozirgi yo'l)

```bash
git add "apk/Android ilova/package.json" backend/landing/downloads/MarosimGo.apk
git commit -m "MarosimGo APK 1.1.0"
git push origin main
```

ITC-HOST `backend/` o'zgarganini ko'rib avtomatik deploy qiladi. Bir necha daqiqadan keyin sayt yangi
APK'ni beradi. Tekshirish: saytdan yuklab, fayl hajmi yangisiga mos kelishini ko'ring.

Foydalanuvchiga beriladigan qisqa yo'riqnoma:
1. Saytdan **MarosimGo** tugmasini bosing va faylni yuklab oling.
2. Faylni oching. Telefon "Noma'lum manbalar" ruxsatini so'rasa, brauzerga ruxsat bering.
3. **O'rnatish** ni bosing.
4. Eski versiya o'rnatilgan bo'lsa va "Ilova o'rnatilmadi" chiqsa (faqat birinchi release'da), eski
   MarosimGo'ni o'chirib, qayta o'rnating.

### Google Play (keyingi bosqich, ixtiyoriy)

Play Market ishonch va avtomatik yangilanish beradi. Kerak bo'ladiganlar:
- Google Play Developer hisobi (bir martalik to'lov)
- APK emas, **AAB**: `android` papkasida `gradlew bundleRelease`
- Maxfiylik siyosati sahifasi (kamera va surat AI xizmatiga yuborilishini tushuntiradi)
- Data safety formasi: telefon raqami, suratlar (AI uchun yuboriladi, saqlanmaydi)
- Avval **Internal testing** (100 tagacha sinovchi), keyin **Production**

Play'ga ham xuddi shu release kalit bilan yuklang (yoki Play App Signing'ni yoqing).

---

## 7. AI kiyib ko'rish: ilovada qanday ishlaydi

Kod: `apk/Android ilova/www/js/screens/tryon.js`, API: `www/js/api.js` → `tryon`.

1. **AI Studio → Kiyib ko'rish** → `GET /api/v1/virtual-tryon/garments/?ai=1` (faqat AI rasmi bor liboslar)
2. Libos tanlanadi → foydalanuvchi **Kamera** yoki **Galereya** dan surat beradi
3. Surat telefonda 1280 px gacha kichraytiriladi (JPEG). Bu trafikni va kutish vaqtini tejaydi
4. Rozilik belgisi (bir marta so'raladi) → `POST /api/v1/virtual-tryon/ai/render/` (multipart: `garment`, `photo`)
5. Backend suratni AI xizmatiga (fal.ai, zaxira sifatida OpenAI) yuboradi. Foydalanuvchi surati
   **saqlanmaydi**, faqat natija saqlanadi
6. Natija darhol ko'rsatiladi va **Obrazlarim** ga (`/virtual-tryon/looks/`) tushadi

Kamera uchun qo'shimcha Android ruxsati kerak emas: ilova tizim kamerasini chaqiradi va surat fayl
sifatida qaytadi.

7. Natija ostida va Obrazlarim'da **Galereyaga** va **Ulashish** tugmalari bor. Rasm
   `/virtual-tryon/looks/{id}/download/` dan olinadi: oddiy foydalanuvchida MarosimGo logosi bilan,
   Premium'da logosiz. Saqlash native ko'prik (`MainActivity.java`, `window.MGNative.saveImage/shareImage`)
   orqali ishlaydi va rasm `Pictures/MarosimGo` albomiga tushadi. Android 10+ da ruxsat so'ralmaydi,
   Android 6–9 da birinchi marta xotira ruxsati so'raladi.
