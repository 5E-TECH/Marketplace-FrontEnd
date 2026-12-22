# FE-58: Sifat reytingi — API (mavjud va taklif)

**Holat:** kunlik reyting backendda yo'q (BE-83 kartasi; backend dev `1c296dd` da `affiliate/quality/rating` va
`admin/seller-ratings` yo'llari 404 «Cannot GET»). Ekranlar quyidagi taklif API ga qurilgan; yo'l 404 qaytarsa ekran
«… server hali bermaydi» holatini ko'rsatadi (soxta raqam yo'q). Reytingning **ta'siri** (ogohlantirish, ushlangan haq,
to'xtatilgan sahifa, blok) va **jonli ko'rsatkich** — mavjud BE-65/BE-66 endpointlaridan, real backendda ishlaydi.
Mock taklifni to'liq bajaradi (`src/mocks/handlers/sellerRating.ts`).

Dizayn: taxtalar chizilmagan (DZ-16, DZ-17). Ekranlar E naqshlarida qurilgan: sotuvchi — «Sifat va choralar»
(`sotuvchi-sifat-choralar` №87) banneri, kartalari va jadvali hamda «Statistika» (`sotuvchi-statistika`) grafigi; admin
— «Sotuvchilar» (`admin-sotuvchilar` №150) holat kartalari, filtrlari, jadvali va telefon kartalari; chegaralar oynasi —
«Firibgarlik qoidalari» (`superadmin-sozlama-firibgarlik`) saqlash oynasi naqshida.

Joylashuv (karkas-E: reyting — «Sifat va choralar» ichidagi tab; admin — «Sotuvchilar» bo'limidagi tab):

| Ekran | Yo'l | Rollar |
| --- | --- | --- |
| Sotuvchi «Sifat va choralar · Reyting» (№88 `sotuvchi-reyting`) | `/affiliate/quality/rating` (yorliqlar «Choralar · Reyting») | AFFILIATE |
| Admin «Sotuvchi sifat reytingi» (№188 `admin-sifat-reytingi`) | `/admin/sellers/rating` («Sotuvchilar» tabi; `?kun&holat&tasir&saralash&q&sahifa&qatorlar`) | ADMIN, SUPERADMIN |

Menyu o'zgarmadi. Frontend: `src/features/sellerRating/*`, `src/pages/AffiliateRatingPage/*`,
`src/pages/AdminSellerRatingPage/*`, `src/features/sellerQuality/ui/QualityTabs.tsx`.

## 1. Ishlatilgan mavjud backend (real backendda tekshirilgan)

| Endpoint | Ekranda |
| --- | --- |
| `GET /affiliate/quality` (BE-65, `AffiliateQualityDto`) | Sotuvchi: «Hozir (oxirgi N kun): … lid · yaroqli … · tasdiq …» — jonli qator (reyting kunidan keyingi lidlar ham) |
| `GET /affiliate/measures/overview` (BE-66) | Joriy jazo, ushlangan haq (`heldFees`), to'xtatilgan sahifalar (`streams[].status = STOPPED`, `stoppedBy`), chegaralar |
| `GET /affiliate/measures` (BE-66) | Ta'sir sababi: amaldagi «Ogohlantirish» (30 kun — backend `ADMIN_SELLER_WARNING_DAYS`), «Haq ushlab turildi», «Sahifa to‘xtatildi», «Bloklandi»; «Tafsilot» — `/affiliate/quality?measure=<id>` |
| `GET /admin/settings/fraud` (BE-65; ADMIN, SUPERADMIN) | Admin «Chegaralar» oynasi: `quality_min_valid_percent`, `quality_min_confirm_percent`, `quality_min_leads`, `quality_window_days` |
| `PUT /admin/settings/fraud/{key}` `{value, comment}` (faqat SUPERADMIN; izoh 3–500) | Superadmin chegarani o'zgartiradi (har kalitga alohida `PUT`, darhol); admin — faqat ko'radi |

Ogohlantirish muddati: `WARN` chorasi `createdAt + 30 kun` («… gacha amal qiladi») — keyingi qadam (haq ushlash,
blok) bilan almashsa amal qilmaydi (FE-46 `measureStatus` bilan bir qoida). Ushlab turish muddati — eng eski
ushlangan haq `since + fee_hold_max_days` (sotuvchiga berilmaydi — sukut 30 kun).

## 2. Taklif (BE-83)

### 2.0. Hisob qoidasi (SOT-8)

- Har kuni **01:00 da (Toshkent)** oldingi kun (`date`) uchun hisoblanadi; natija yozilgach o'zgarmaydi (kun «muzlaydi»).
- Davr: `date` bilan tugaydigan oxirgi `windowDays` kun (`from = date − windowDays + 1`), **hamma sahifalar birga**.
- Ko'rsatkichlar (BE-65 `GET /affiliate/quality` bilan bir ta'rif, faqat davr kun bo'yicha yopiq):
  - `validRate = validLeads / leads` (%, butun, yaxlitlangan);
  - `confirmRate = confirmed / validLeads` (%);
  - `saleRate = delivered / (delivered + refused)` (%) — davrda yakunlangan buyurtmalar; `delivered + refused <
    minSaleOrders` bo'lsa `null` (baholanmaydi).
- Daraja (`level`, BE-65 `quality` nomlari bilan):
  - `NOT_RATED` — `leads < minLeads`;
  - `LOW` — `validRate < validPercent` yoki `confirmRate < confirmPercent` yoki (`saleRate !== null` va
    `saleRate < salePercent`); `lowReasons` — `VALID`, `CONFIRM`, `SALE` (qaysilari past);
  - `OK` — qolgani.
- Har kun yozuvida hisob paytidagi chegaralar (`rules`) va jazo (`sanction`: `BLOCKED` > `HOLD` > `WARNING` > `null` —
  admin «Sotuvchilar» holati ustunligi) saqlanadi — chegara keyin o'zgarsa ham eski kun o'zgarmaydi.
- Sotuvchi va admin javobi **bitta yozuvdan** — kunlik hisobdan keyin raqamlar bir xil (TC4).

`RatingRules`:

```json
{ "windowDays": 7, "minLeads": 50, "validPercent": 60, "confirmPercent": 25, "salePercent": 50, "minSaleOrders": 10, "calcTime": "01:00" }
```

`RatingDay`:

```json
{
  "date": "2027-01-13", "from": "2027-01-07", "computedAt": "2027-01-13T20:04:00.000Z",
  "leads": 64, "validLeads": 34, "confirmed": 11, "delivered": 6, "refused": 3,
  "validRate": 53, "confirmRate": 32, "saleRate": 67,
  "level": "LOW", "lowReasons": ["VALID"], "sanction": "WARNING",
  "rules": { "windowDays": 7, "minLeads": 50, "validPercent": 60, "confirmPercent": 25, "salePercent": 50, "minSaleOrders": 10, "calcTime": "01:00" }
}
```

### 2.1. `GET /affiliate/quality/rating?days=30` (faqat AFFILIATE)

Sotuvchi tokendan (boshqa sotuvchini so'rab bo'lmaydi). `days` — 7..90 butun (sukut 30). Boshqa parametr — 400
(`forbidNonWhitelisted`: `property X should not exist`); noto'g'ri `days` — 400 (`days must not be greater than 90`,
`days must not be less than 7`, `days must be an integer number`). Boshqa rol — 403, sessiyasiz — 401.

```json
{
  "rules": { "...": "amaldagi chegaralar (keyingi hisob shular bilan)" },
  "latest": { "...": "RatingDay — oxirgi hisoblangan kun yoki null (hali hisoblanmagan)" },
  "days": [ "RatingDay, yangisi birinchi, days tagacha" ],
  "nextCalcAt": "2027-01-14T20:00:00.000Z"
}
```

Yangi sotuvchi (birinchi hisob bo'lmagan) — `latest: null`, `days: []` (ekran: «Reyting hali hisoblanmagan», keyingi
hisob vaqti bilan).

### 2.2. `GET /admin/seller-ratings` (ADMIN, SUPERADMIN)

Parametrlar (hammasi ixtiyoriy; boshqasi — 400):

| Parametr | Qiymat | Xato |
| --- | --- | --- |
| `date` | `YYYY-MM-DD`; sukut — oxirgi hisoblangan kun | format — 400; kelajak — 400 `date kelajakdagi kun bo‘lmasin` |
| `level` | `OK` \| `LOW` \| `NOT_RATED` | 400 `level must be one of the following values: …` |
| `sanction` | `WARNING` \| `HOLD` \| `BLOCKED` \| `NONE` (jazosiz) | 400 |
| `search` | ism, telefon (≥ 4 raqam) yoki ID; ≤ 100 | 400 |
| `sort` | `level` (sukut: `LOW`, `NOT_RATED`, `OK`; ichida yaroqli % o'sishi) \| `leads` (ko'pi tepada) \| `validRate` \| `confirmRate` \| `saleRate` (pasti tepada, `null` oxirida) \| `lowDays` (ko'pi tepada) | 400 |
| `page`, `limit` | butun; `limit` 1..100 (sukut 20) | 400 |

```json
{
  "date": "2027-01-13",
  "latest": "2027-01-13",
  "computedAt": "2027-01-13T20:04:00.000Z",
  "nextCalcAt": "2027-01-14T20:00:00.000Z",
  "rules": { "...": "amaldagi chegaralar" },
  "counts": { "ALL": 41, "OK": 22, "LOW": 9, "NOT_RATED": 10 },
  "items": [
    {
      "affiliateId": "107", "name": "Diyor Tursunov", "phoneMasked": "****0107",
      "date": "2027-01-13", "leads": 64, "validLeads": 34, "confirmed": 11, "delivered": 6, "refused": 3,
      "validRate": 53, "confirmRate": 32, "saleRate": 67, "level": "LOW", "lowReasons": ["VALID"], "sanction": "WARNING",
      "previous": { "validRate": 55, "confirmRate": 31, "saleRate": 70, "level": "LOW" },
      "lowDays": 6
    }
  ],
  "total": 41, "page": 1, "limit": 10, "totalPages": 5
}
```

- `counts` — qidiruvdan keyin, `level`/`sanction` filtridan oldin (holat kartalari).
- `previous` — `date − 1` kun (bo'lmasa `null`); `lowDays` — `date` bilan tugaydigan ketma-ket `LOW` kunlar.
- Hali hisoblanmagan kun (bugun, yoki 01:00–hisob tugaguncha kecha) — `computedAt: null`, `items: []`, `counts` nol.
- Telefon — faqat oxirgi 4 raqam (admin «Sotuvchilar» kabi).

### 2.3. Yangi sozlama kaliti `quality_min_sale_percent`

`lead.fraud_setting` ga yangi kalit: guruh `QUALITY`, birlik `PERCENT`, 0..100, sukut **50**
(`GET/PUT /admin/settings/fraud/quality_min_sale_percent`, mavjud tartib: tarix, rejalashtirish, izoh). `minSaleOrders`
(10) — kod qiymati yoki yana bir kalit (`quality_min_sale_orders`, 1..1000) — 4-bo'lim 2-savol. Server bermaguncha
admin oynasida sotilish qatori faqat ko'rinadi («yangi sozlama — server hali bermaydi»), mock firibgarlik sozlamalari
ham uni qo'shmaydi (real backend bilan bir xil).

### 2.4. Kunlik hisob (server ishi)

01:00 (Toshkent) dagi ish: hamma faol sotuvchi uchun oldingi kunni hisoblab yozadi (`lead.seller_rating_day`:
`affiliate_id`, `date`, ko'rsatkichlar, `level`, `low_reasons`, `sanction`, `rules` JSON, `computed_at`; `(affiliate_id,
date)` unikal). Qayta ishga tushsa yozilgan kun qayta hisoblanmaydi. Reytingning o'zi chora qo'llamaydi (4-bo'lim 4-savol).

## 3. Mock

`src/mocks/handlers/sellerRating.ts` — taklifni to'liq bajaradi (rollar, 400 xabarlari, filtr, saralash, sahifalash).
Soat — firibgarlik mock soati (`setMockFraudNow`), shuning uchun 01:04 dan oldin va keyin ochilgan sahifalar kunlik
hisobni ko'rsatadi (TC4). Kun birinchi so'ralganda o'sha paytdagi chegaralar bilan hisoblanadi va saqlanadi. Sotuvchilar:
Diyor (U-0107) — yaroqli lid tushgan, ogohlantirilgan; Ilhom (U-0106) — tasdiq tushgan, haqi ushlangan; Bekzod (U-0105)
— sotilish tushgan; Bobur (U-0110) — bloklangan, blokdan keyin lid yo'q; oz lidlilar — `NOT_RATED`. Cookie
`mockSellerRating`: `missing` (404 «Cannot GET»), `slow`, `error` (500), `empty` (sotuvchi hali hisoblanmagan).

## 4. Ochiq savollar (ega / backend)

1. **Formula.** Taklif — uch alohida chegara (yaroqli, tasdiq, sotilish), umumiy ball yo'q. SOT-8 «reyting» deganda
   bitta son (masalan 0–100 ball yoki og'irlikli o'rtacha) kerakmi? Kerak bo'lsa — og'irliklar va chegarasi.
2. **Sotilish chegarasi.** 50% va kamida 10 ta yakunlangan buyurtma — taklif; qiymat va `minSaleOrders` sozlanadimi?
   Sotilish yetkazish muddati tufayli kechikadi — davr lid kuni bo'yicha emas, buyurtma yakunlangan kun bo'yicha
   (taklif) bo'lsinmi?
3. **Qaysi kun hisoblanadi.** Taklif: 01:00 da oldingi to'liq kun, oxirgi `windowDays` kun (sukut 7). Davr reyting uchun
   alohida (masalan 14 yoki 30 kun) bo'lsinmi, yoki firibgarlik tekshiruvi bilan bitta `quality_window_days`mi?
4. **Avtomatik chora.** Reyting `LOW` bo'lsa ogohlantirish/ushlash avtomatikmi yoki faqat adminga signal (taklif: chora —
   admin qarori yoki mavjud firibgarlik tekshiruvi; reyting faqat ko'rsatadi)? Necha kun ketma-ket `LOW` bo'lsa?
5. **Chegaralarni kim o'zgartiradi.** Hozir firibgarlik sozlamasi — faqat SUPERADMIN (`PUT`). №188 «sozlash · oyna:
   chegaralar» admin uchunmi? Taklif: ADMIN ko'radi, SUPERADMIN o'zgartiradi (ekran shunday). Reyting chegaralari
   firibgarlik tekshiruvidan alohida bo'lishi kerakmi (hozir umumiy)?
6. **Admin uchun bir sotuvchi tarixi** — `GET /admin/sellers/{id}/rating?days=` (sotuvchi kartasida grafik) kerakmi?
   Hozir admin ro'yxatida faqat kun, oldingi kun va ketma-ket past kunlar.
7. **«Firibgarlik qoidalari» sahifasi** (FE-21) yangi `quality_min_sale_percent` kalitini ko'rsatishi kerak — backend
   qo'shgach katalogga qator qo'shiladi.
