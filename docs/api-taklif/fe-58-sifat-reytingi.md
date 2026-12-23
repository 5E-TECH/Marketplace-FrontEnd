# FE-58: Sifat reytingi — API (real va hali yo'q)

**Holat:** sotuvchi kunlik reytingi backendda bor — **BE-83** (backend dev `8b8fe43`, PR #194; mahalliy backend `9de4b39`
da tekshirildi). Sotuvchi sahifasi real backendga ulangan. Barcha sotuvchilar reytingi ro'yxati (admin) backendda yo'q —
admin sahifasi real past reyting hodisalarini (BE-35, qoida QUALITY) ko'rsatadi, ro'yxat esa taklif bo'lib qoldi
(«server hali bermaydi» holati, soxta raqam yo'q). Mock backend bilan bir xil ishlaydi (`src/mocks/handlers/sellerRating.ts`,
`sellerQuality.ts`).

Dizayn: FE-58 taxtalari chizilmagan (dizayn repo `origin/main` `e2f7fd2` da `sotuvchi-reyting` №88 va
`admin-sifat-reytingi` №188 yo'q). Ekranlar E naqshlarida: sotuvchi — «Sifat va choralar» (`sotuvchi-sifat-choralar`
№87) banneri, kartalari va jadvali hamda «Statistika» grafigi; admin — «Sotuvchilar» (`admin-sotuvchilar` №150) holat
kartalari, filtrlari, jadvali va telefon kartalari, «Firibgarlik markazi» hodisalar jadvali; chegaralar oynasi —
«Firibgarlik qoidalari» saqlash oynasi naqshida.

| Ekran | Yo'l | Rollar |
| --- | --- | --- |
| Sotuvchi «Sifat va choralar · Reyting» (№88 `sotuvchi-reyting`) | `/affiliate/quality/rating` | AFFILIATE |
| Admin «Sotuvchi sifat reytingi» (№188 `admin-sifat-reytingi`) | `/admin/sellers/rating` (`?kun&holat&tasir&saralash&q&sahifa&qatorlar`) | ADMIN, SUPERADMIN |

Frontend: `src/features/sellerRating/*`, `src/pages/AffiliateRatingPage/*`, `src/pages/AdminSellerRatingPage/*`.

## 1. Real backend (BE-83)

### 1.1. Hisob (server ishi)

- Cron `40 0 * * *` (Asia/Tashkent, `affiliate-quality-rating.scheduler.ts`, bitta instansiyada): har kuni **00:40** da
  kechagi kun (`day`) uchun har sotuvchiga bitta qator — `lead.affiliate_quality_daily` (PK `affiliate_id, day`;
  `ON CONFLICT DO NOTHING` — yozilgan kun keyin o'zgarmaydi, hisob paytidagi chegaralar `rules` JSON da qoladi).
- Davr: `[day − windowDays + 1 00:00, day + 1 00:00)` Toshkent vaqti, **hamma sahifalar birga**.
- Qator faqat davrda lid (natijasi bor yoki qo'ng'iroq qilingan) yoki yetkazilgan/rad etilgan buyurtma bo'lgan sotuvchiga
  yoziladi — tarixda bo'sh kunlar bo'lishi mumkin.
- Ko'rsatkichlar: `validRate = validLeads / leads`, `confirmRate = confirmed / validLeads`,
  `saleRate = delivered / (delivered + refused)` (davrda yakunlangan buyurtma yo'q — `null`); butun foiz.
- Daraja (`quality`): `leads < minLeads` — `NOT_RATED` (sababsiz); yaroqli yoki tasdiq chegaradan past (BE-65
  `sellerQuality` qoidasi) — `LOW`; sotilish — faqat `quality_min_sale_percent > 0` va davrda yakunlangan buyurtma
  bo'lsa; aks holda `OK`. `lowReasons` — `VALID`, `CONFIRM`, `SALE`.
- Chegaralar — BE-65 firibgarlik sozlamasi (`quality_window_days`, `quality_min_leads`, `quality_min_valid_percent`,
  `quality_min_confirm_percent`) + yangi `quality_min_sale_percent` (0..100, sukut **0** — chegara yo'q, API da
  `salePercent: null`).
- `LOW` bo'lsa — BE-35 hodisasi: qoida `QUALITY`, `subject_key = affiliate:<id>`, `stream_id = null`; ochiq hodisa bo'lsa
  xulosa, dalil va taklif yangilanadi (ochilgan vaqt o'zgarmaydi), admin shu davr boshidan keyin qaror qilgan bo'lsa
  (`closed_at ≥ from`) — hodisa ochilmaydi. Taklif qilingan chora: sotuvchi avval sifat bo'yicha ogohlantirilgan bo'lsa
  (`WARN`, nishon AFFILIATE) — `BLOCK_AFFILIATE`, aks holda `WARN`. Dalil (`evidence`):
  `{ source: "AFFILIATE_DAILY_RATING", day, from, to, leads, valid, confirmed, delivered, refused, validRate, confirmRate,
  saleRate, lowReasons, thresholds }`; xulosa: `Sotuvchi #<id>: kunlik sifat reytingi past (<day>) — <sabablar>; <n> lid`.
  Qarorni admin «Firibgarlik markazi» (FE-21) da qabul qiladi (`WARN`, `BLOCK_AFFILIATE`, `DISMISS`).

### 1.2. Endpointlar

| Endpoint | Rollar | Ekranda |
| --- | --- | --- |
| `GET /affiliate/quality` (BE-65 + BE-83: `rating`, `ratingHistory`, `rules.salePercent`) | AFFILIATE (ID tokendan; boshqa rol — 403) | Sotuvchi: oxirgi kun reytingi (holat, ko'rsatkichlar, sabablar), tarix grafigi va jadvali (oxirgi 30 qator, yangisi birinchi), chegaralar, «Hozir (oxirgi N kun)» jonli qatori, joriy jazo. Query DTO yo'q — parametrlar e'tiborsiz (`?affiliateId=` boshqa sotuvchini bermaydi) |
| `GET /affiliate/measures/overview`, `GET /affiliate/measures` (BE-66) | AFFILIATE | Ta'sir: amaldagi ogohlantirish (sabab, «… gacha» = `createdAt + 30 kun`), ushlangan haq, to'xtatilgan sahifa, blok |
| `GET /admin/fraud/incidents?rule=QUALITY&page=1&limit=100` (BE-35) | ADMIN, SUPERADMIN | Admin: «Past reyting — firibgarlik hodisalari» — `evidence.source = AFFILIATE_DAILY_RATING` qatorlari (kun, lid, foizlar = sotuvchi kunining raqamlari), holat, taklif, «Ochish» → `/admin/fraud/incidents/:id` |
| `GET /admin/settings/fraud`, `PUT /admin/settings/fraud/{key}` (BE-65; o'zgartirish faqat SUPERADMIN) | ADMIN ko'radi, SUPERADMIN o'zgartiradi | «Chegaralar» oynasi (`quality_min_sale_percent` ham) va admin sahifa izohi |

`AffiliateQualityDayDto` (`rating` va `ratingHistory[]`):

```json
{
  "day": "2027-01-13", "from": "2027-01-06T19:00:00.000Z", "to": "2027-01-13T19:00:00.000Z",
  "leads": 64, "validLeads": 34, "confirmed": 11, "delivered": 6, "refused": 3,
  "validRate": 53, "confirmRate": 32, "saleRate": 67,
  "quality": "LOW", "lowReasons": ["VALID"],
  "rules": { "windowDays": 7, "minLeads": 50, "validPercent": 60, "confirmPercent": 25, "salePercent": null },
  "computedAt": "2027-01-13T19:40:05.000Z"
}
```

Yangi sotuvchi (hali hisoblanmagan) — `rating: null`, `ratingHistory: []`.

## 2. Backend va eski UI farqlari (backendga moslandi)

| Eski taklif / UI | Backend (BE-83) | Qanday hal qilindi |
| --- | --- | --- |
| Alohida `GET /affiliate/quality/rating?days=7..90` (`latest`, `days`, `nextCalcAt`) | Mavjud `GET /affiliate/quality` ga `rating`, `ratingHistory` (30 qator) qo'shildi; query yo'q | Sotuvchi sahifasi `GET /affiliate/quality` ni o'qiydi; `?days` yo'q, tarix 30 qator |
| `date`, `level` | `day`, `quality` | Tiplar, ekran, mock, URL filtri (`holat`) — `quality` |
| `from` — sana (`YYYY-MM-DD`) | `from`, `to` — ISO vaqt (`[from, to)`, Toshkent yarim tuni) | Davr matni: `from` ning Toshkent sanasi — `day` |
| Har kun yozuvida `sanction` (hisob paytidagi jazo) | Kun yozuvida jazo yo'q | Tarix jadvalidan «Ta’sir» ustuni olib tashlandi; joriy jazo — BE-66 choralari / `quality.sanction` |
| Hisob 01:00, `calcTime`, `nextCalcAt` API da | 00:40 (cron), API vaqtni bermaydi | Ekran doimiy `00:40` (`RATING_CALC_TIME`) va keyingi hisobni o'zi hisoblaydi |
| `minSaleOrders` (10), sotilish chegarasi sukut 50% | `minSaleOrders` yo'q; `quality_min_sale_percent` sukut 0 → `salePercent: null` | «chegara yo‘q»: sotilish % ko'rinadi, reytingga ta'sir qilmaydi; superadmin «Chegaralar» oynasida sotilish chegarasini o'rnatadi (real kalit) |
| Tarix — har kun bor | Lid/natija bo'lmagan kunga qator yo'q | Grafik kalendar kunlari bo'yicha, bo'sh kun — bo'sh katak («shu kun hisob yo‘q»), soxta qiymat chizilmaydi |
| Reyting faqat ko'rsatadi, chora — admin | `LOW` → QUALITY hodisasi (taklif WARN, keyin BLOCK_AFFILIATE) | Sotuvchi matni: «keyingi qadam — bloklash»; admin sahifasida hodisalar bo'limi |
| `GET /affiliate/quality/rating?days=5` — 400 | Query DTO yo'q — 200 | 400 testlari olib tashlandi; e2e va real tekshiruv `?affiliateId=` e'tiborsizligini tekshiradi |

## 3. Backendda hali yo'q (taklif)

### 3.1. `GET /admin/seller-ratings` (ADMIN, SUPERADMIN) — barcha sotuvchilar kunlik reytingi

BE-83 faqat sotuvchining o'z reytingini va past reyting hodisasini beradi; admin uchun barcha sotuvchilar ro'yxati
(me'yordagilar va hisoblanmaganlar bilan) yo'q. Real backendda yo'l 404 «Cannot GET» — admin sahifasi «Barcha
sotuvchilarning kunlik reytingi ro‘yxatini server hali bermaydi» deydi va pastda real hodisalar bo'limini ko'rsatadi.
Admin «Sotuvchilar» ro'yxati manba sifatida olinmadi: u BE-46 davr ko'rsatkichlarini beradi (kunlik reyting
raqamlariga teng emas).

Parametrlar (hammasi ixtiyoriy; boshqasi — 400 `property X should not exist`):

| Parametr | Qiymat |
| --- | --- |
| `day` | `YYYY-MM-DD`; sukut — oxirgi hisoblangan kun; kelajak — 400 |
| `quality` | `OK` \| `LOW` \| `NOT_RATED` |
| `sanction` | `WARNING` \| `HOLD` \| `BLOCKED` \| `NONE` (jazosiz) |
| `search` | ism, telefon (≥ 4 raqam) yoki ID; ≤ 100 |
| `sort` | `quality` (sukut: `LOW`, `NOT_RATED`, `OK`) \| `leads` \| `validRate` \| `confirmRate` \| `saleRate` \| `lowDays` |
| `page`, `limit` | butun; `limit` 1..100 (sukut 20) |

```json
{
  "day": "2027-01-13", "latest": "2027-01-13", "computedAt": "2027-01-13T19:42:00.000Z",
  "rules": { "windowDays": 7, "minLeads": 50, "validPercent": 60, "confirmPercent": 25, "salePercent": null },
  "counts": { "ALL": 41, "OK": 22, "LOW": 9, "NOT_RATED": 10 },
  "items": [{
    "affiliateId": "107", "name": "Diyor Saidov", "phoneMasked": "****0107",
    "day": "2027-01-13", "leads": 64, "validLeads": 34, "confirmed": 11, "delivered": 6, "refused": 3,
    "validRate": 53, "confirmRate": 32, "saleRate": 67, "quality": "LOW", "lowReasons": ["VALID"],
    "incidentId": "41", "sanction": "WARNING",
    "previous": { "validRate": 55, "confirmRate": 31, "saleRate": 70, "quality": "LOW" }, "lowDays": 6
  }],
  "total": 41, "page": 1, "limit": 10, "totalPages": 5
}
```

Qatorlar — `lead.affiliate_quality_daily` (o'sha `day`), `incidentId` — `affiliate_quality_daily.incident_id`;
`counts` — qidiruvdan keyin, `quality`/`sanction` filtridan oldin; `previous` — `day − 1` qatori; `lowDays` — `day` bilan
tugaydigan ketma-ket `LOW` qatorlar; `sanction` — admin «Sotuvchilar» bilan bir ustunlik (BLOCKED > HOLD > WARNING).

### 3.2. Boshqa bo'shliqlar

1. **Hisob vaqti va keyingi hisob API da yo'q** — ekran `00:40` ni doimiy deb oladi; cron vaqti o'zgarsa frontend ham
   o'zgaradi. Taklif: `GET /affiliate/quality` javobiga `rating.nextCalcAt` (yoki `rules.calcTime`).
2. **Admin uchun bir sotuvchi tarixi** (`GET /admin/sellers/{id}/rating`) — sotuvchi kartasida grafik uchun; hozir admin
   faqat hodisa dalilidagi oxirgi past kunni ko'radi.
3. **Qayta hisoblash** — admin/superadmin uchun hisobni qo'lda ishga tushirish yo'q (faqat cron).
4. **Hodisada sotuvchi ismi yo'q** (`FraudIncidentDto.affiliateName`) — ekran ismni `GET /admin/users/{id}` dan oladi
   (FE-21 bilan bir xil).
5. FE-21 hodisalar ro'yxati xulosadagi `#<son>` ni lid ID si deb `L-<son>` ga aylantiradi — kunlik reyting xulosasidagi
   «Sotuvchi #21» u yerda «Sotuvchi L-21» bo'lib ko'rinadi (FE-21 da tuzatish kerak; FE-58 sahifasi xulosani
   ko'rsatmaydi, raqamlarni dalildan oladi).

## 4. Mock

`src/mocks/handlers/sellerRating.ts` — backend jarayoni kabi: Toshkent 00:40 da (00:42 da yoziladi) kechagi kun,
`windowDays` kunlik davr, `NOT_RATED`/`LOW`/`OK` qoidasi, sotilish chegarasi 0 — `null`, lid/natija yo'q kun — qatorsiz,
`LOW` — firibgarlik omborida QUALITY hodisasi (`upsertMockRatingIncident`, backend `upsertOpen` kabi). Soat —
firibgarlik mock soati (`setMockFraudNow`); cron o'rnida jarayon reyting so'ralganda (sotuvchi sifati, admin ro'yxati,
`GET /admin/fraud/incidents?rule=QUALITY`) o'tkazib yuborilgan kunlarni ketma-ket hisoblaydi. `GET /affiliate/quality` —
`sellerQuality.ts` (faqat AFFILIATE, boshqasi 403). Taklif `GET /admin/seller-ratings` — qat'iy NestJS validatsiyasi
bilan. Cookie `mockSellerRating`: `missing` — admin ro'yxati 404 «Cannot GET» (real backend hozir shunday), `legacy` —
reyting maydonlarisiz eski javob, `empty` — hali hisoblanmagan, `slow`, `error` (500).
