# FE-28: Sotuvchi → «Postback va API» — API taklifi

**Holat:** backend (dev be908a7) da asosiy narsa bor. BE-11/BE-14: `PATCH /affiliate/streams/{id}` postback manzili,
siri va Meta CAPI tokenini yozadi (sir va token shifrlanadi, javobda faqat `hasPostbackSecret` / `hasCapiToken`),
ichki manzilni SSRF tekshiruvi rad etadi. BE-14 va BE-31: `GET /affiliate/postbacks` va `GET /affiliate/capi-deliveries`
— jurnal (`page`, `limit`, `streamId`; sotuvchi tokendan, boshqa sotuvchining sahifasi bo'yicha bo'sh ro'yxat).
BE-43: `GET/POST /affiliate/api-keys`, `DELETE /affiliate/api-keys/{id}` va hamkor lid API `POST /partner/leads`
(`X-Api-Key`, `Idempotency-Key`, daqiqasiga 60 ta).

Quyida dizayn (`sotuvchi-postback-piksel`, `sotuvchi-yuborish-jurnali`, `sotuvchi-api-kalitlar`, `sotuvchi-api-hujjat`,
`sotuvchi-sahifa-sozlash` holatlari) talab qiladigan, backendda **yo'q** narsalar. Frontend har biriga tayyor: endpoint
404 / 405 / 501 qaytarsa yoki maydon kelmasa — tushunarli holat, sahifa ishlayveradi.

Mock — `src/mocks/handlers/affiliateIntegrations.ts`, `src/mocks/fixtures/integrations.ts`, sahifa sozlamasi —
`src/mocks/handlers/affiliate.ts`. Frontend — `src/features/affiliateIntegrations/*`, sahifalar
`src/pages/AffiliatePostbackPage`, `AffiliateDeliveryLogPage`, `AffiliateApiKeysPage`, `AffiliateApiDocsPage`,
`AffiliatePageSettingsPage` («Postback va piksellar» bo'limi).

## 0. Ishlatilgan mavjud endpointlar

| Endpoint | Nima uchun |
|---|---|
| `GET /affiliate/streams` | Sahifa tanlash; `postbackUrl`, `hasPostbackSecret`, `hasCapiToken`, piksellar |
| `PATCH /affiliate/streams/{id}` | `postbackUrl` (`null` — o'chirish), `postbackSecret`, `capiToken`, `metaPixelId`, `tiktokPixelId` |
| `GET /affiliate/postbacks` | Jurnal «Postback» va «So‘nggi yuborishlar» |
| `GET /affiliate/capi-deliveries` | Jurnal «Meta CAPI», piksel kartasidagi oxirgi server hodisasi va «token rad etildi» ogohlantirishi |
| `GET /affiliate/api-keys`, `POST`, `DELETE …/{id}` | Kalitlar ro'yxati, yaratish (to'liq kalit bir marta), bekor qilish |
| `POST /partner/leads` | Faqat hujjatda (manzil, maydonlar, kodlar) — panel uni chaqirmaydi |

Sir frontendda yaratiladi (`pbs_` + 32 belgi, `crypto.getRandomValues`) va `postbackSecret` maydoniga yoziladi —
backend sirni o'zi yaratmaydi va qaytarmaydi, shuning uchun u faqat saqlash oynasida bir marta ko'rinadi.
«Sahifani sozlash» dizaynida sir sotuvchining o'zi yozadigan «Kalit so‘z» — ikkala yo'l ham shu maydonga yozadi.

## 1. «Sinov postback» — `POST /affiliate/streams/{id}/postback-test` (taklif)

```
POST /affiliate/streams/{id}/postback-test   (AFFILIATE, faqat o'z sahifasi)
→ 200 PostbackTestDto
404 — sahifa bu sotuvchiniki emas; 409 — postback manzili saqlanmagan

PostbackTestDto = AffiliatePostbackDto & {
  event: 'test',              — yangi hodisa turi (lidsiz), jurnalda «Sinov»
  leadId: null,
  url: string,                — makrolar qiymat bilan almashgan haqiqiy so'rov manzili
  responseBody: string | null — treker javobining boshi (1 KB gacha)
}
```

Birinchi urinish darhol (sinxron, 10 soniya), o'tmasa — odatdagi 1, 2, 4, 8 daqiqa navbati. Qator jurnalga yoziladi.
`{status}` makrosi `test`, `{lead_id}` va `{click_id}` bo'sh, sub — sahifa sozlamasidagi qiymatlar.
Frontend: 404 / 405 / 501 bo'lsa «Sinov postback hozircha ishlamaydi — birinchi haqiqiy lid kelganda natija jurnalda
ko‘rinadi» deb yozadi.

## 2. Qator tafsiloti — `GET /affiliate/postbacks/{id}`, `GET /affiliate/capi-deliveries/{id}` (taklif)

```
GET /affiliate/postbacks/{id}          (AFFILIATE, faqat o'z sahifalari; aks holda 404)
GET /affiliate/capi-deliveries/{id}
→ 200 DeliveryDetailDto

DeliveryDetailDto = {
  attempts: { number: number, at: string, responseCode: number | null, error: string | null }[],
  request: {
    method: 'GET' | 'POST',
    url: string,                       — postback: makrolar almashgan manzil; CAPI: graph.facebook.com/…/events
    headers: Record<string, string>,   — User-Agent, X-Elchi-Timestamp, X-Elchi-Signature (sir emas — imzo)
    body: string | null                — CAPI: JSON (telefon faqat xeshlangan, token YO'Q)
  } | null,                            — postback manzili yo'q edi («O‘tkazib yuborildi») — null
  response: { status: number | null, body: string | null } | null   — oxirgi urinish javobi, 1 KB gacha
}
```

Frontend: 404 bo'lsa oynada faqat ro'yxatdagi maydonlar (holat, urinishlar n/5, oxirgi javob kodi, keyingi urinish)
va «Har urinishning so‘rovi va javobi hozircha ko‘rsatilmaydi» izohi.

## 3. «Qayta yuborish» — `POST /affiliate/postbacks/{id}/retry` (taklif)

```
POST /affiliate/postbacks/{id}/retry   (AFFILIATE, faqat o'z sahifalari)
→ 200 AffiliatePostbackDto (status PENDING, attempts 0, nextAttemptAt — hozir)
409 — qator «Xato» emas (SENT / PENDING), «O‘tkazib yuborildi» yoki «Sinov»
```

Faqat 5 urinishdan keyin «Xato» bo'lgan postback uchun (sotuvchi trekerni tuzatgach). Yangi 5 urinish, imzo yangi vaqt
bilan. Frontend: 404 / 405 bo'lsa «Qayta yuborish hozircha ishlamaydi. Treker sozlamasini tuzating — keyingi hodisalar
yetib boradi.»

## 4. Postback qatorida xato matni (taklif)

`AffiliatePostbackDto` da `lastError` yo'q (CAPI qatorida bor). Taklif: `lastError: string | null` — «Javob kelmadi
(10 soniya)», «Domen topilmadi», «HTTP 500» — jurnaldagi «Xato» katakchasi ostida. Kelmasa javob kodi ko'rsatiladi.

## 5. Jurnal filtrlari va sanoq (taklif)

`GET /affiliate/postbacks` va `GET /affiliate/capi-deliveries` ga qo'shimcha ixtiyoriy parametrlar:

| Parametr | Qiymat | Dizayndagi joy |
|---|---|---|
| `event` | postback: `lead` `confirmed` `rejected` `delivered` `test`; CAPI: `LEAD` `PURCHASE` | «Hodisa» |
| `status` | `PENDING` `SENT` `FAILED` `SKIPPED` (`SKIPPED` — `FAILED` va `attempts = 0`) | «Holat» |
| `from`, `to` | `YYYY-MM-DD`, Toshkent kuni (`createdAt`) | «Davr»: bugun, 7 kun, 30 kun, hammasi |
| `leadId` | lid raqami | qidiruv «L-1284» |

Javobga `summary: { SENT: number, PENDING: number, FAILED: number }` — `status` filtrisiz, qolgan filtrlar bilan
(«Yuborildi 61 · Navbatda 1 · Xato 2»).

Hozirgi backend `forbidNonWhitelisted` bilan noma'lum parametrni 400 bilan rad etadi. Frontend shu 400 da
parametrlarsiz qayta so'raydi: aniq tanlangan filtr bo'lsa — «Bu filtr hozircha ishlamaydi» holati, faqat standart
«Oxirgi 7 kun» tashlansa — hamma yozuvlar va «Davr bo‘yicha saralash hozircha ishlamaydi» izohi; `summary` kelmasa —
sanoq qatori ko'rsatilmaydi.

## 6. Kalit nomi, oxirgi 4 belgi va cheklov sanog'i (taklif)

```
POST /affiliate/api-keys   body: { name: string }   — 1–60 belgi, sotuvchi uchun («Asosiy landing»)

AffiliateApiKeyDto += {
  name: string | null,
  last4: string,                  — kalitning oxirgi 4 belgisi: ro'yxatda «••••hJ2s» (dizayn)
  throttledToday: number | null,  — bugun 429 bilan rad etilgan so'rovlar
  lastThrottledAt: string | null  — oxirgisi qachon
}
```

Hozir `POST` tanasiz (DTO yo'q) — frontend `{ name }` yuboradi, backend uni e'tiborsiz qoldiradi; nom shu sessiya
davomida ko'rinadi (sahifa yangilansa — «Nomsiz kalit»). `last4` kelmasa — «elk_7Qm2••••». Cheklov ogohlantirishi
(«Cheklovga yetildi») faqat `throttledToday > 0` kelsa chiqadi.

## 7. Sir va token saqlangan sana (taklif)

```
AffiliateStreamDto += {
  postbackSecretSetAt: string | null,   — «saqlangan · 07.01.2027», «Yangi sir» oynasida
  capiTokenSetAt: string | null
}
```

Kelmasa faqat «saqlangan» yoziladi.

## 8. Ma'lumot uchun: frontend tekshiruvlari

- Postback manzili: http:// yoki https:// va host (`@IsUrl({ require_protocol: true })` bilan bir xil). Ichki manzilni
  (127.0.0.1, 10.x, 192.168.x, [::1], ichki IP ga ochiladigan domen) frontend tekshirmaydi — backend matni
  («Ichki/xususiy manzilga so'rov taqiqlangan (SSRF)», «Domen topilmadi») maydon ostida chiqadi.
- Manzilni o'chirish — `postbackUrl: null` (bo'sh satrni `@IsUrl` rad etadi).
- Sir va token javobda hech qachon kelmaydi; frontend ham ularni keshga yozmaydi, faqat ko'rsatish oynasida bir marta.
