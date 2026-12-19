# FE-37: admin — Elchi posilkalari navbati, webhooklar va integratsiya jurnali — API va taklif

**Holat:** frontend backend `be908a7` ga ulangan: `GET /admin/integration/shipments`, `GET /admin/integration/webhooks`,
`POST /admin/integration/geo/sync`, buyurtma kartasidagi `POST /admin/orders/{id}/elchi/refresh|resend` va
`GET /admin/orders/{id}` (posilka holati va xatosi), `GET /warehouse/handover-acts` (oxirgi aktlar). Mock —
`src/mocks/handlers/adminIntegrations.ts` (backend qoidalari va quyidagi taklif bilan). §1–§6 — backendda **yetishmayotgan**
narsalar. Taklif kelmasa frontend tegishli qismni yashiradi yoki halol izoh chiqaradi — soxta qiymat chizilmaydi.

Dizayn: `admin-elchi-posilkalar` (№161), `admin-integratsiya-jurnali` (№162) — `.holatlar`, `.planshet`, `.mobil`.
Sahifa: `/admin/integrations` (ADMIN, SUPERADMIN): «Elchi posilkalari», `/admin/integrations/journal` — «Jurnal»,
`/admin/integrations/system` — «Tizim holati» (keyingi karta). Telefonda webhook tanasi —
`/admin/integrations/webhooks/{eventId}`, «So‘rov va javob» — `/admin/integrations/journal/{id}`.

## 0. Ishlatilayotgan endpointlar

| Endpoint | Ekranda |
|---|---|
| `GET /admin/integration/shipments?shipmentState=created` | «Elchi’da» va «Yetkazildi» tablari (§1 `view` kelmaguncha — hammasi), «Elchi’da yaratilgan» KPI (`limit=1` → `total`) |
| `GET /admin/integration/shipments?shipmentState=missing` | «Yaratish navbati» tabi va KPI — **navbatda qolgan posilka** (qabul mezoni) |
| `GET /admin/orders/{id}` → `parcel.state`, `parcel.error` | Navbat qatoridagi «Xato» va backend xato matni (`ELCHI_REJECTED: …` yoki `INVALID_EVENT: …`) — ro‘yxat bermagani uchun har qator uchun (§1.4) |
| `GET /admin/integration/webhooks?orderId&result&page&limit` | Webhook jurnali; «Posilka:» maydoni → `orderId` (TC2), chiplar → `result` |
| `POST /admin/orders/{id}/elchi/refresh` | «Holatni yangilash» (202: `applied`, `detail`; Elchi javob bermasa `elchiStatus=null`) |
| `POST /admin/orders/{id}/elchi/resend` | «Qayta yuborish» (faqat `parcel.state=FAILED`, buyurtma topshirilmagan; 409 — matni oynada) |
| `POST /admin/integration/geo/sync` | «Viloyatlarni sinxronlash» oynasi: natija toastda, xato oynada |
| `GET /warehouse/handover-acts?page=1&limit=20` | «Yaratish navbati · oxirgi aktlar», «oxirgi akt T-0042», «Akt» filtri; PDF — `…/{id}/pdf` |

Qoidalar frontendda:
- Tablar: `elchi` = `created` (+`view=AT_ELCHI`), `delivered` = `created` (+`view=DELIVERED`), `problem` = `all`
  (+`view=PROBLEM`), `queue` = `missing`, `all` = `all`. Backend `view` ni 400 bilan rad etsa, parametr tashlanadi va
  ekranda «Bu tab hozircha barcha posilkalarni ko‘rsatadi» izohi chiqadi; rad etilgan parametr sessiya davomida qayta
  yuborilmaydi.
- Qidiruv (`search`), «Mahsulot», «Viloyat», «Akt», «Topshirildi» filtrlari — §1.2; rad etilsa izoh chiqadi. Raqamli
  qidiruv `search` bo‘lmasa avval trek (`shipmentId`) bo‘yicha ketadi; topilmasa yoki matn raqam bo‘lmasa — shu tabning
  eng yangi 100 posilkasi (`limit=100`) ichida buyurtma raqami, trek yoki mijoz/manzil bo‘yicha izlanadi va «Qidiruv oxirgi
  N ta posilka ichida bajarildi» izohi chiqadi (eski posilka topilmasligi mumkin — server `search` kerak).
- Ro‘yxatda yo‘q ustunlar (MAHSULOT, AKT, ELCHI’DA) — birorta qatorda maydon kelmasa ustun yashiriladi; manzil —
  `deliveryAddress`.
- Webhook natijasi: `APPLIED` — «Qo‘llandi», `NOOP` — «O‘zgarishsiz», `REJECTED` — «Orqaga — rad», `IGNORED` —
  «E’tiborsiz». «Bizda» ustuni `detail` matnidan o‘qiladi (`A → B: faqat oldinga`, `holatga ta’siri yo‘q: x (A)`,
  `oraliq: A → B → C`) — §2.1 kelguncha. `refresh:` bilan boshlangan `eventId` — «admin so‘rovi».

## 1. `GET /admin/integration/shipments` — qo‘shimcha parametrlar va maydonlar

### 1.1 `view` — tablar
`view=AT_ELCHI|DELIVERED|PROBLEM`: Elchi’da (topshirilgan, yakunlanmagan: `HANDED_TO_ELCHI`, `IN_TRANSIT`, `RETURNING`),
yetkazilgan (`DELIVERED`, `REMITTED`, `SETTLED`), muammoli (nomuvofiq holat yoki `parcel.elchi_state=FAILED`). Tartib:
muammolilar tepada, keyin Elchi holati vaqti bo‘yicha yangisi.

### 1.2 Filtrlar
`search` (buyurtma raqami `L-1166`/`1166`, trek, mijoz ismi — ≤ 64), `productId`, `regionSoato`, `actId`
(`handover_act.id`), `handedFrom`/`handedTo` (YYYY-MM-DD, topshirish akti sanasi, Toshkent).

### 1.3 Javobda `counts`
`{ atElchi, delivered, problem, queue, all }` — tab sonlari (filtrlarsiz, faqat qidiruv bilan).

### 1.4 Qator maydonlari
```jsonc
{
  "elchiState": "PENDING | CREATED | FAILED",           // checkout.parcel.elchi_state
  "elchiError": "ELCHI_REJECTED: Manzil Elchi ro‘yxatida topilmadi (district_id)", // checkout.parcel.elchi_error (sirsiz)
  "queue": {                                             // integration.parcel_request (BE-20) — navbatdagi so‘rov
    "status": "PENDING", "attempts": 4, "lastError": "vaqt tugadi (15 s)", "lastErrorCode": "TIMEOUT | 503 | 400",
    "lastAttemptAt": "…", "nextAttemptAt": "…"
  },
  "productName": "Bolalar termos shishasi", "productCount": 1,
  "regionName": "Toshkent sh.", "districtName": "Chilonzor",
  "act": { "id": "230", "code": "T-0230", "at": "…" },  // topshirish akti
  "elchiStatus": "returned_to_market", "elchiStatusAt": "…", // oxirgi webhook (xom holat)
  "mismatch": { "kind": "RETURN_NOT_RECEIVED | STATUS_MISMATCH | NO_WEBHOOK", "since": "…" }
}
```
**Muhim (qabul mezoni):** hozir navbatdagi so‘rovning oxirgi xatosi (`integration.parcel_request.last_error`, masalan
`ELCHI_PLATFORM_MARKET_ID sozlanmagan`) API da yo‘q — 5xx/vaqt tugashi navbatda qayta urinadi va hech qayerda
ko‘rinmaydi. Ekranda xato faqat checkout’ga `elchi.parcel.failed` yetib kelganda (`parcel.elchi_state=FAILED`,
`elchi_error`) chiqadi. `queue` maydoni shuni yopadi.

## 2. `GET /admin/integration/webhooks` — qo‘shimcha maydonlar

### 2.1 O‘tish
`fromStatus`, `toStatus` (bizdagi holat oldin va keyin), `rawStatus` (Elchi yuborgan xom holat: `cancelled (sent)`,
`waiting_customer`), `id` (qator kaliti), `responseCode` (bizning javob: 201).

### 2.2 Dublikat va noma’lum posilka
Hozir takroriy `event_id` → `{received: true, duplicate: true}` va **jurnalga yozilmaydi**; noma’lum
`external_order_id` → 400/404, yozilmaydi. Dizayn ikkalasini ham jurnalda ko‘rsatadi: `result=DUPLICATE`
(`duplicateOf` — asl yozuv vaqti) va `result=UNKNOWN_PARCEL` (`externalOrderId`, tana saqlanadi), holat o‘zgarmaydi.
`result` filtri ularni ham qabul qilsin.

### 2.3 Javobda `counts`
`{ ALL, APPLIED, NOOP, REJECTED, DUPLICATE, UNKNOWN_PARCEL }` — chiplar sonlari. Kelmasa «Dublikat» va «Noma’lum
posilka» chiplari ko‘rsatilmaydi.

## 3. `GET /admin/integration/summary` — KPI va «Diqqat talab qiladi»

```jsonc
{
  "api": { "state": "UP | DOWN | NOT_CONNECTED", "errors5m": 0, "alertThreshold": 10, "downSince": null, "checkedAt": "…" },
  "queue": { "pending": 0, "failed": 0, "since": null, "failedOrderId": null },
  "atElchi": { "total": 29, "inTransit": 27, "returning": 2 },
  "finishedToday": { "total": 13, "delivered": 11, "refused": 2 },
  "checksToday": { "createFailed": 0, "unknownParcel": 0, "rejected": 1, "rejectedOrderId": "1183", "duplicate": 1, "duplicateOrderId": "1157" },
  "attention": [{
    "orderId": "1081", "kind": "RETURN_NOT_RECEIVED", "productName": "…", "since": "…",
    "ourStatus": "RETURNING", "elchiStatus": "returned_to_market", "elchiStatusAt": "…",
    "act": { "code": "QQ-0018", "by": "Otabek N.", "at": "…" }, "eventId": "…", "codAmount": 292000
  }]
}
```
404 bo‘lsa: «Elchi API» kartasi, banerlar, «Diqqat talab qiladi» va «Bugungi tekshiruvlar» yashiriladi; KPI faqat
backend sonlaridan («Yaratish navbati» = `missing` jami, «Elchi’da yaratilgan» = `created` jami).

## 4. «Jurnal» — postback, Meta CAPI, SMS, karta to‘lovi, DLQ

Hozir faqat sotuvchi darajasida `GET /affiliate/postbacks` va `GET /affiliate/capi-deliveries` bor (`lead.postback_delivery`,
`lead.capi_delivery`). Admin uchun hamma sotuvchilar kesimi yo‘q — ekran 404 da «Integratsiya jurnali hali ulanmagan»
holatini ko‘rsatadi.

1. `GET /admin/integration/channels` → `[{ key: POSTBACK|CAPI|SMS|CARD_PAYOUT|DLQ, state: OK|RETRYING|ERROR|NOT_CONNECTED|EMPTY|HAS_MESSAGES, last: {at, event, orderId, code}, queued, queuedOwner, failed7d, failedOrderId, error, errorOrderId, messages, oldestAt, oldestConsumer }]`.
2. `GET /admin/integration/deliveries?status=PENDING|FAILED|SKIPPED|SENT&channel=POSTBACK|CAPI|SMS&event&search&from&to&page&limit`
   → `{items, total, page, limit, totalPages, counts: {ALL, PENDING, FAILED, SKIPPED}}`; qator: `id, channel, event, orderId,
   leadId, streamCode, sellerName, recipient, attempts, maxAttempts, responseCode, error, status, nextAttemptAt, createdAt,
   updatedAt`. Tartib: muammolilar (navbatda, xato) tepada, keyin yangisi.
3. `GET /admin/integration/deliveries/{id}` — yuqoridagi + `request: {url, method, params}` (sirsiz: imzo, token va mijoz
   raqami yo‘q) va `attemptLog: [{n, at, code, state: DONE|FAILED|WAITING|PLANNED, error}]`.
4. `POST /admin/integration/deliveries/{id}/retry` — faqat `FAILED` postback: yangi 5 urinish (o‘sha hodisa id si va imzo
   bilan); javob — yangilangan qator. 409 — boshqa holat.
5. `GET /admin/integration/deliveries/export?…` — CSV (sirsiz, mijoz raqamisiz).
6. `GET /admin/integration/card-payouts?status=FAILED` (M2) → `{items: [{id, at, sellerName, requestedAt, cardMasked, amount, requested, code, error, status}]}`.
7. `GET /admin/integration/dlq` → `{items: [{id, at, event, orderId, note, consumer, attempts, error}]}`;
   `POST /admin/integration/dlq/retry {ids}` → `{retried}` (audit yoziladi).

## 5. «Holatni yangilash» — oldindan ko‘rish

Dizaynda avval Elchi holati ko‘rsatiladi, keyin «Yetkazildi deb qo‘llash» bosiladi. Backend `refresh` darhol qo‘llaydi
(faqat oldinga). Frontend hozir bir qadamda ishlaydi: natija toastda («— Yetkazildi» / «o‘zgarish yo‘q»), Elchi javob
bermasa oynada «Qayta urinish». Taklif: `POST …/elchi/refresh?dryRun=true` → `{elchiStatus, target, wouldApply}`.

Backend `refresh` faqat `HANDED_TO_ELCHI` va `IN_TRANSIT` da ishlaydi (aks holda 409 «Posilka hozir Elchi’da emas»),
shuning uchun dizayndagi «Diqqat talab qiladi» bandida (`RETURNING`, Elchi qaytardi — omborga kelmadi) tugma
ko‘rsatilmaydi. Taklif: `RETURNING` da ham Elchi holatini o‘qishga ruxsat (qo‘llamasdan, faqat `elchiStatus` qaytsin).

## 6. Boshqa farqlar

- «Elchi sverkasi — moliya» havolasi `/finance` ga — bu marshrut faqat `FINANCE` va `SUPERADMIN` uchun; `ADMIN` da havola
  ko‘rsatilmaydi. Admin ham ko‘rishi kerak bo‘lsa — marshrut va backend `@Roles` kengaytirilsin.
- Holatlar lug‘ati (dizayn) bilan backend farqi: `cancelled (sent)` backendda `cancelled` (→ «Rad etildi», dizaynda
  «Qaytmoqda»); `closed` holatga ta’sir qilmaydi (dizaynda «Pul o‘tkazildi»); `partly_paid` → «Yetkazildi». Ekran backend
  bo‘yicha ko‘rsatadi.
- Noma’lum Elchi holati backendda 400 bilan rad etiladi va jurnalga yozilmaydi (dizayn: «jurnalga yoziladi») — §2.2 bilan
  birga hal qilinsin.
