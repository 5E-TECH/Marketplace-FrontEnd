# FE-83: Takroriy xarid — kampaniyalar (admin) va sotuvchi ulushi — API (real va taklif)

**Holat (backend dev `22a9115`, lokal backend 2026-12-23):**

- **BE-110** (takroriy xarid narxi va olib kelgan sotuvchiga ulush, SAYT-5) backendda **bor**: sotuvchi statistikasi
  `GET /affiliate/stats/repeat-share`, ulush yetkazilganda moliyaga avtomatik yoziladi (AFFILIATE / AFFILIATE_FEE, HOLD →
  AVAILABLE, qaytarilsa teskari yozuv). Ulush foizi — catalog-service sozlamasi `REPEAT_PURCHASE_SHARE_PERCENT`, sukut
  **0** (EQ-29 hali tanlanmagan — rejim o‘chiq). Frontend foizni hech qayerda o‘zi yozmaydi: sotuvchi sahifasi
  `lastSharePercent` dan, admin sahifasi taklif sozlamasidan (§1) oladi.
- **BE-108** (mijoz roziligi, SAYT-4) **bor**: admin raqam bo‘yicha rozilik holati va tarixi, bekor qilish.
- **BE-109** (takroriy xarid kampaniyalari: avvalgi mijozga SMS va mijoz Telegram boti orqali taklif) backendda **yo‘q**.
  Admin sahifasi quyidagi shaklni taklif qiladi; real serverda yo‘llar 404 «Cannot GET …» — sahifa «server hali
  bermaydi» holatini ko‘rsatadi (soxta raqam yo‘q), rozilik bloki ishlayveradi.
- **SF-14** (asosiy sayt: shaxsiy taklif sahifasi `/taklif/{kalit}`, obuna) — o‘sha **BE-109** ning mijoz tomoni
  (`docs/api-taklif/sf-14-takroriy-taklif-obuna.md`, storefront repo). Ikkala taklif **bitta backend karta**: kampaniya
  yaratadigan har taklif (kalit, narx, muddat) SF-14 dagi `GET /storefront/repeat-offers/{token}` javobiga aylanadi (§4).

Dizayn: taxtalar chizilmagan (dizayn repo `origin/main` `e2f7fd2` da `sotuvchi-takroriy-ulush` №94 va
`admin-takroriy-xarid` №189 yo‘q; DZ-16/DZ-17). Ekranlar E naqshlarida: admin — «Ommaviy xabarlar» (`admin-ommaviy-xabarlar`
№186, FE-62): yangi xabar formasi, segment oynasi, ko‘rib chiqish, tarix jadvali va tafsilot oynasi; sotuvchi — «Balans»
(`sotuvchi-balans` №75, FE-07) hamyon kartalari va «Sifat va choralar · Reyting» (FE-58) bo‘lim tablari.

| Ekran | Yo‘l | Rollar | Menyu (karkas-E) |
| --- | --- | --- | --- |
| Sotuvchi «Takroriy xarid ulushi» (№94) | `/affiliate/balance/repeat-share` | AFFILIATE | «Balans» ichidagi «Takroriy xarid» tabi |
| Admin «Takroriy xarid kampaniyalari» (№189) | `/admin/site-content/repeat-purchase` (`/admin/site-content` ham shu sahifa) | ADMIN, SUPERADMIN | «Sayt kontenti» bandi, «Takroriy xarid» tabi |

Frontend: `src/features/repeatPurchase/*`, `src/pages/AffiliateRepeatSharePage/*`, `src/pages/AdminRepeatCampaignsPage/*`,
mock — `src/mocks/handlers/repeatPurchase.ts` (real va taklif yo‘llari backend kabi qat’iy: notanish maydon 400
`property X should not exist`, noto‘g‘ri rol 403, yo‘q yozuv 404).

## 0. Hozir ishlatiladigan real endpointlar

| Endpoint | Rol | Qayerda |
| --- | --- | --- |
| `GET /affiliate/stats/repeat-share?from&to` (BE-110) | AFFILIATE | Sotuvchi: buyurtmalar soni, jami ulush, ushlab turilgan, mavjud, qaytarilgan, oxirgi foiz. Davr — yetkazilgan kun (Toshkent), ikkala chegara kiradi; bo‘sh — butun davr. 400: `from: YYYY-MM-DD sana kerak`, `from to dan katta bo‘lmasin` |
| `GET /affiliate/balance` (BE-23) | AFFILIATE | «Balans» tabi: ulush boshqa haqlar bilan bir hisobda (HOLD → AVAILABLE) |
| `GET /admin/marketing-consents?phone=+998…` (BE-108) | ADMIN, SUPERADMIN | Admin «Mijoz roziligi»: holat (`GRANTED`, `REVOKED`, `null` — yozuv yo‘q), matn versiyasi, manba, vaqtlar, tarix (oxirgi 100) |
| `POST /admin/marketing-consents/revoke {phone, note?}` (BE-108) | ADMIN, SUPERADMIN | Mijoz so‘rovi bilan bekor qilish (izoh ≤ 500); takror bekor qilish — o‘zgarishsiz |
| `GET /admin/products?tab=ACTIVE&cpaEnabled=true` | ADMIN, SUPERADMIN | Kampaniya tovari tanlovi (faol mahsulotlar) |

Sotuvchi faqat o‘z ulushini ko‘radi: so‘rovda sotuvchi ID si yo‘q, server uni tokendan oladi (`@CurrentUser('sub')`).
Boshqa rol — 403.

## 1. Sozlama: ulush foizi (BE-109, oyna «ulush foizi»)

BE-110 da foiz — muhit o‘zgaruvchisi; admin panelida ko‘rinmaydi. Admin sahifasi joriy foizni, taklif muddatini va
yuborish oynasini serverdan ko‘rsatishi kerak.

```
GET /api/v1/admin/repeat-campaigns/settings                 ADMIN, SUPERADMIN
200 RepeatCampaignSettingsDto {
  "sharePercent": 3,                 // 0 — o‘chiq (takroriy narx va ulush yo‘q); 2 xonagacha kasr; BE-110 sozlamasi
  "offerTtlHours": 72,               // taklif muddati sukuti (SF-14 taklifi: 72 soat)
  "sendWindow": { "from": "09:00", "to": "18:00" },   // BE-108 SMS_QUIET_HOURS (Toshkent), reklama SMS shu oynada
  "channels": { "SMS": true, "TELEGRAM": false },     // TELEGRAM — mijoz boti ulanganmi (hozir yo‘q)
  "updatedAt": "2027-01-10T09:12:00.000Z" | null,
  "updatedBy": { "id": "8", "name": "Akmal Sobirov" } | null
}

PATCH /api/v1/admin/repeat-campaigns/settings               SUPERADMIN
body { "sharePercent": 2 }           // @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(99.99) — env Joi bilan bir xil (0 ≤ x < 100)
200 RepeatCampaignSettingsDto        // audit: repeat-purchase.settings.update (eski → yangi)
400 class-validator (`details[].field = sharePercent`), notanish maydon — `property X should not exist`
403 ADMIN
```

- Yangi foiz faqat **keyingi** takroriy buyurtmalarga ta’sir qiladi: yozilgan ulush va yuborilgan taklif narxi
  o‘zgarmaydi (BE-110 `order_repeat_purchase.share_percent` — buyurtmada muhrlanadi).
- Ochiq savol (ega, EQ-29): foiz 2 yoki 3 — tanlov oynada erkin son (cheklovni ega aytsa `@IsIn([0, 2, 3])` ga
  o‘tkaziladi). Hozircha sahifada SUPERADMIN o‘zgartiradi, ADMIN faqat ko‘radi.

## 2. Kampaniyalar (BE-109, SAYT-4 + SAYT-5)

**Kerak:** rozilik bergan avvalgi mijozlarga (tovar yoki kategoriya bo‘yicha segment) SMS / Telegram orqali shaxsiy
taklif — pastroq (takroriy) narx, muddat, bir bosishda buyurtma. Natija: nechta mijozga ketdi, nechtasi rozilik yo‘qligi
uchun chiqarildi, nechtasi havolani ochdi, buyurtma berdi, yetkazildi, tushum va sotuvchilarga yozilgan ulush.

### 2.1. Kirish (ko‘rib chiqish va yaratish uchun umumiy)

```
RepeatCampaignInputDto {
  "productId": "4",                          // @Matches(/^[1-9]\d{0,18}$/) — taklif qilinadigan faol tovar
  "segment": {                               // RepeatCampaignSegmentDto, shartlar VA bilan
    "source": "SAME_PRODUCT" | "CATEGORY",   // shu tovarni olganlar yoki kategoriyadan olganlar
    "categoryId"?: "12",                     // source = CATEGORY bo‘lsa majburiy (ichki kategoriyalar ham kiradi)
    "deliveredFrom"?: "2026-10-01",          // oxirgi yetkazilgan buyurtma sanasi (Toshkent), ikkala chegara kiradi
    "deliveredTo"?: "2026-12-31",
    "idleDays"?: 14                          // @IsInt @Min(0) @Max(365): oxirgi N kunda buyurtmasi yo‘qlar; sukut 14
  },
  "channels": ["SMS"],                       // @ArrayMinSize(1) @ArrayUnique @IsIn(['SMS', 'TELEGRAM'])
  "offerTtlHours": 72,                       // @IsInt @Min(24) @Max(168)
  "sendAt"?: "2027-01-15T04:00:00.000Z" | null   // yo‘q yoki null — hozir; o‘tmish yoki 30 kundan keyin — 400
}
```

**Rozilik filtri — majburiy, parametr emas.** Qabul qiluvchilar faqat BE-108 RPC `lead.marketing-consent.recipients`
(faqat `GRANTED`) dan olinadi; har SMS da obunadan chiqish havolasi (`unsubscribeUrl`), bildirishnoma turi
`customer_marketing` — notification-service 18:00–09:00 da yubormaydi, keyingi 09:00 ga suradi va yuborish paytida
rozilikni qayta tekshiradi (BE-108 ikki qatlami). Kampaniya bu filtrni o‘chira olmaydi.

Segment asosi — **yetkazilgan** lid buyurtmalari telefonlari (takrorsiz). BE-110 qoidasi bo‘yicha mijozni olib kelgan
sotuvchi — telefonning birinchi yetkazilgan buyurtmasi sotuvchisi; birinchi buyurtmasi asosiy saytdan bo‘lgan mijoz ham
segmentga kiradi, lekin uning takroriy buyurtmasida ulush yo‘q.

### 2.2. Ko‘rib chiqish

```
POST /api/v1/admin/repeat-campaigns/preview                 ADMIN, SUPERADMIN
body RepeatCampaignInputDto
200 RepeatCampaignPreviewDto {
  "candidates": 412,                         // segmentdagi mijozlar (telefon bo‘yicha)
  "recipients": 268,                         // roziligi bor va kanali bor
  "excluded": { "noConsent": 121, "revoked": 17, "noChannel": 6 },   // candidates = recipients + Σ excluded
  "byChannel": { "SMS": 268, "TELEGRAM": 0 },
  "offer": { "regularPrice": 262000, "offerPrice": 240000, "sharePercent": 3, "share": 7200 } | null,
  "smsText": "Elchi: Simsiz quloqchin endi 240 000 so‘m (72 soat). Buyurtma: https://…/taklif/… Obunadan chiqish: https://…",
  "sendAt": "2027-01-15T04:00:00.000Z",     // haqiqiy yuborish vaqti: oynadan tashqarida — keyingi 09:00
  "previewToken": "rc1.8f0c…"               // yaratishda yuboriladi; segment yoki qabul qiluvchilar o‘zgarsa 409
}
400 class-validator; 404 { message: "Mahsulot topilmadi" } (faol emas yoki yo‘q); 404 { message: "Kategoriya topilmadi" }
```

- `offer` — BE-110 `repeatPurchasePrice` (katalog «takroriy» rejimi): `⌈(tasdiqlangan − sotuvchi haqi) / (1 − ulush%)⌉`
  1 000 ga yuqoriga, ulush `⌊narx × ulush%⌋`. `null` — ulush 0, qizil holat yoki narx tasdiqlangandan arzon emas:
  kampaniya yaratilmaydi (400 `NO_OFFER`). Sayt narxi va SMS dagi narx — shu `offerPrice` (BE-110 «xavflar» 2-band:
  mijoz ko‘rgan narx = buyurtma narxi).

### 2.3. Yaratish, ro‘yxat, tafsilot, bekor qilish

```
POST /api/v1/admin/repeat-campaigns                         ADMIN, SUPERADMIN
body RepeatCampaignInputDto & { "name": "Quloqchin — qishki takroriy" (3–80), "previewToken": "rc1.…" }
201 RepeatCampaignDto (status SCHEDULED)
400 class-validator | { errorCode: "NO_OFFER" } | { errorCode: "NO_RECIPIENTS" }
409 { errorCode: "PREVIEW_STALE" }          // ko‘rib chiqilgandan keyin segment, narx yoki rozilik o‘zgardi

GET /api/v1/admin/repeat-campaigns?status&page&limit        ADMIN, SUPERADMIN
200 { "items": RepeatCampaignDto[], "total", "page", "limit" (≤ 100), "totalPages",
      "counts": { "SCHEDULED": 1, "SENDING": 0, "SENT": 3, "CANCELLED": 1, "FAILED": 0 } }   // filtrsiz sonlar
400 status noto‘g‘ri, limit > 100, notanish parametr

GET /api/v1/admin/repeat-campaigns/{id}                     ADMIN, SUPERADMIN
200 RepeatCampaignDto; 404 { message: "Kampaniya topilmadi" }

POST /api/v1/admin/repeat-campaigns/{id}/cancel             ADMIN, SUPERADMIN
200 RepeatCampaignDto (CANCELLED); 409 { errorCode: "CAMPAIGN_NOT_SCHEDULED" } — faqat rejalashtirilgani bekor qilinadi
```

```
RepeatCampaignDto {
  "id": "31", "name": "Quloqchin — qishki takroriy",
  "status": "SCHEDULED" | "SENDING" | "SENT" | "CANCELLED" | "FAILED",
  "product": { "id": "4", "name": "Simsiz quloqchin" },
  "segment": RepeatCampaignSegmentDto,
  "channels": ["SMS"], "offerTtlHours": 72,
  "offer": { "regularPrice": 262000, "offerPrice": 240000, "sharePercent": 3, "share": 7200 },   // yaratilgandagi
  "sendAt": "…", "createdAt": "…", "createdBy": { "id": "8", "name": "Akmal Sobirov" } | null,
  "startedAt": "…" | null, "finishedAt": "…" | null, "cancelledAt": "…" | null, "lastError": "…" | null,
  "results": {
    "candidates": 412, "recipients": 268, "excludedNoConsent": 138,   // noConsent + revoked
    "sent": 268, "failed": 0, "unsubscribed": 4,                       // yuborilgan SMS/Telegram, STOP yoki havola
    "opened": 97,                // SF-14: GET /storefront/repeat-offers/{token} birinchi ochilishi
    "ordered": 31,               // SF-14: POST …/order (taklif ORDERED)
    "confirmed": 27, "delivered": 22,
    "revenue": 5280000,          // yetkazilganlar sotuv summasi (takroriy narx × soni)
    "shareTotal": 158400         // shu kampaniya buyurtmalaridan sotuvchilarga yozilgan ulush (ledger)
  }
}
```

Natija sonlari server hisobi — sahifa ularni qayta hisoblamaydi (TC1: «natijalar API bilan bir xil»). Konversiya
foizlari (ochildi / yuborildi, buyurtma / ochildi) — faqat ko‘rinish uchun shu sonlardan.

## 3. Sotuvchi: ulush yozuvlari (BE-110 qo‘shimchasi)

Sahifa №94 holatlari: «ulush yo‘q; yozuvlar». BE-110 faqat jami beradi — yozuvlar ro‘yxati yo‘q.

```
GET /api/v1/affiliate/stats/repeat-share/orders?from&to&page&limit     AFFILIATE (sotuvchi tokendan)
200 {
  "items": [{
    "orderId": "50", "orderNumber": "L-50",
    "productName": "Simsiz quloqchin",
    "deliveredAt": "2027-01-12T09:40:00.000Z",
    "sharePercent": 3, "amount": 7200,
    "state": "HOLD" | "AVAILABLE" | "REVERSED",
    "campaignId": "31" | null              // kampaniya taklifidan kelgan bo‘lsa
  }],
  "total", "page", "limit" (≤ 100), "totalPages"
}
400 — `GET /affiliate/stats/repeat-share` dagi sana xatolari
```

- Manba — `finance.repeat_purchase_share` + ledger (statistika bilan bir xil yozuvlar), yangisi tepada.
- Mijoz ismi va telefoni berilmaydi (sotuvchi mijozni ko‘rmaydi), faqat tovar va buyurtma raqami.
- Sahifa: real serverda bu yo‘l 404 — jadval o‘rnida «Yozuvlar ro‘yxatini server hali bermaydi», yuqoridagi jami
  kartalar real `GET /affiliate/stats/repeat-share` dan.

## 4. SF-14 bilan bog‘liqlik (bitta BE-109)

| Kampaniya (FE-83) | Mijoz sahifasi (SF-14) |
| --- | --- |
| `RepeatCampaignDto.id` | `RepeatOfferDto` ichida yo‘q; server taklif kalitidan kampaniyani biladi |
| Har qabul qiluvchiga bitta taklif kaliti (token, 16–128 belgi) | `GET /storefront/repeat-offers/{token}` |
| `offer.offerPrice`, `offer.regularPrice` (yaratilgandagi) | `offerPrice`, `regularPrice` (saytdagi bugungi narx) |
| `offerTtlHours` → har taklifning `expiresAt` = yuborilgan vaqt + muddat | `expiresAt`, `EXPIRED` |
| `results.opened` / `ordered` | birinchi `GET` / `POST …/order` (`ORDERED`) |
| Tovar qoldig‘i 0 | `SOLD_OUT` |

- Taklifdan kelgan lid (SF-14: manba `REPEAT`) checkout’da BE-110 yo‘lidan o‘tishi kerak (`findRepeatSeller` →
  katalog `repeat: true` → `order_repeat_purchase`), aks holda sotuvchiga ulush yozilmaydi. Hozir BE-110 faqat `SITE`
  manbasini takroriy deb belgilaydi — `REPEAT` ham qo‘shilishi kerak (ochiq savol).

## 5. Ochiq savollar (ega / backend)

1. Ulush foizi (EQ-29: 2 yoki 3) — §1 PATCH cheklovi.
2. Kampaniya yaratish huquqi: ADMIN va SUPERADMIN (taklif) yoki faqat SUPERADMIN (ommaviy xabardagidek).
3. Segment: «oxirgi yetkazilgan buyurtma» yoki «birinchi yetkazilgan buyurtma» sanasi; viloyat filtri kerakmi.
4. Bir mijozga necha kunda bitta taklif (chastota cheklovi) — taklif: 14 kun (`idleDays` sukuti bilan bir xil).
5. Telegram kanali — mijoz boti (BE-109) tayyor bo‘lgach `channels.TELEGRAM: true`.
6. Taklifdan kelgan buyurtma manbai (`REPEAT` yoki `SITE`) va BE-110 belgilash nuqtasi (§4).
