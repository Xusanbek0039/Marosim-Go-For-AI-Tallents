# MarosimGo — To'yxona egalari ilovasi (UI maketlar)

To'yxona egalari (VENUE_OWNER) uchun mobil ilova ekranlari. Uslub mijoz APK bilan bir xil:
Alata / Instrument Sans shriftlari, bordo→to'q sariq gradient, `#FBF9F6` fon, MarosimGo logosi.
Funksiyalar `frontend-toyxona` paneli va backend `venues` API'siga mos (zallar, smenalar, bandlik
jadvali, bron so'rovlari, galereya, jamoa, galichka).

| Fayl | Ekran |
|---|---|
| `00-umumiy-korinish.png` | Barcha ekranlar bitta rasmda |
| `01-yuklanish.png` | Loading (splash): logo + "Marosim GO" + "To'yxona kabineti" |
| `02-kirish.png` | Telefon + parol bilan kirish |
| `03-bosh-sahifa.png` | Daromad, bandlik %, yangi so'rovlar, bugungi tadbirlar |
| `04-jadval.png` | Zal bo'yicha oylik kalendar, smena holatlari (band / so'rov / yopiq / bo'sh) |
| `05-sorovlar.png` | Bron so'rovlari: tasdiqlash / rad etish, raqobatdagi so'rovlar ogohlantirishi |
| `06-sorov-tafsiloti.png` | So'rov tafsiloti (bottom sheet), ichki izoh |
| `07-zallar.png` | Zallar, sig'im, narx va smenalar |
| `08-mijoz-yozish.png` | To'yxona o'zi mijoz yozishi yoki slotni yopishi |
| `09-biznes-profil.png` | Katalogdagi profil, muqova, galereya (20 tagacha) |
| `10-jamoa.png` | A'zolar va rollar: Egasi / Menejer / Jadval yurituvchi / Kuzatuvchi |
| `11-galichka.png` | Galichka (premium) tariflari va oylik to'lov |
| `12-tungi-rejim.png` | Bosh sahifa — tungi mavzu |

Rasmlar 1170×2532 (390×844 @3x). Manba: `manba/ekranlar.html` (brauzerda ochsangiz hammasi
yonma-yon, `#03-bosh-sahifa` kabi — bitta ekran). PNGlarni qayta yaratish:
`node "UI to'yxona/manba/render.mjs"` (Chrome yoki Edge kerak).
