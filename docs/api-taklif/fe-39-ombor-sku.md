# FE-39: ombor — «SKU va yacheykalar», yacheyka ma’lumotnomasi va yorliqlar — API va taklif (BE-59)

**Holat:** backend `be908a7` da SKU qoldig‘i va harakatlar jurnali **bor** (BE-16/BE-17, §1) — sahifa ularni ishlatadi.
Yacheykalar ma’lumotnomasi, ko‘chirish, SKU partiyalari va tuzatish so‘rovi **yo‘q** — quyida taklif (§2–§8). Mock —
`src/mocks/handlers/skuCells.ts`, taklifni aynan takrorlaydi (rollar, xato kodlari, javob shakli).

Taklif endpointi `404` («Cannot GET …») yoki `405` qaytarsa, frontend soxta qator ko‘rsatmaydi va dizayn blokini
yashirmaydi — blok o‘rnida «Server hali bermaydi» yoziladi; real ma’lumotdan topiladigan qism ishlayveradi (§2.1, §7.1).

Dizayn (Panel 2): `ombor-sku{,.planshet,.mobil,.holatlar}` (№210), `ombor-yacheykalar{,…}` (№211), hujjat —
`hujjat-shtrix-kod{,.holatlar}` (№268). TZ: 6.6 OMB-2.

## 1. Real — frontend ishlatadigan (BE-16, BE-17)

- `GET /admin/inventory/stock?page&limit≤100` (ADMIN, WAREHOUSE, SUPERADMIN) — hamma SKU: `variantId, productName,
  shopName, sku, barcode, cell, onHand, reserved, blocked, available`. Frontend 100 talab, 20 sahifagacha oladi va skan
  kodini (shtrix-kod yoki SKU) shu ro‘yxatdan darhol topadi — TC1 (karta 1 s da), TC5.
- `GET /admin/inventory/movements?variantId&dateFrom&dateTo&type&page&limit≤100` — SKU kartasidagi «Bugungi
  harakatlar» va «Hamma harakatlar» (davr: bugun / 7 kun / 30 kun; tur filtri; CSV). Tur: `RESERVE` → «Band», `RETURN`
  → «Qaytdi», `INBOUND` → «Qabul», `ADJUST`/`WRITE_OFF` → «Tuzatish»/«Hisobdan chiqarildi».
- `GET /admin/inventory/lots` — muddatli partiyalar (§7 kelmaguncha «Partiyalar» jadvali shundan, faqat muddatlilar).
- `POST /admin/inventory/shipments/{id}/receive` — `items[].cell` qoldiqdagi `cell` ni yozadi (yacheyka shu yerdan
  paydo bo‘ladi). Yig‘ish varaqasi (`GET /warehouse/pick-list`) qatoridagi `cell` — qoldiqdagi hozirgi yacheyka:
  ko‘chirilgan SKU keyingi varaqda yangi yacheykada chiqadi.
- `POST /warehouse/tasks/{id}/scan` → `409 WRONG_ITEM`: yig‘ishdagi «noto‘g‘ri SKU» bloki skanerlangan tovarni
  bugungi posilkalarda topmasa, nomi va yacheykasini §1 dagi qoldiqdan oladi (mezon 3).

## 2. Taklif — yacheykalar ma’lumotnomasi `GET /warehouse/cells` (ADMIN, WAREHOUSE, SUPERADMIN)

```json
{ "items": [
  { "code": "B-02-1", "zone": "B", "rack": 2, "level": 1, "createdAt": "…ISO", "labelPrintedAt": "…ISO | null",
    "skus": [{ "variantId": "50101", "productName": "Simsiz quloqchinlar", "barcode": "4780012345677", "sku": "SKU-501", "onHand": 128 }] }
] }
```

- Manzil: `^[A-Z]-\d{2}-\d{1,2}$` (zona — bitta lotin harfi, javon 01–99, qavat 1–20). Javon raqami ombor bo‘yicha
  takrorlanmaydi (2-javon faqat bitta zonada).
- `skus` — shu yacheykada qoldig‘i (`onHand > 0`) bor SKU lar (qoldiqdagi `cell` bo‘yicha). Bo‘sh — `[]`.
- Qabulda (`receive`) ma’lumotnomada yo‘q manzil yozilsa — yacheyka avtomatik qo‘shiladi (`labelPrintedAt: null`).
- Tartib: zona, javon, qavat.

### 2.1. Server bermasa (404)

Frontend yacheykalarni qoldiqdan yig‘adi — faqat qoldiq qatorida yozilgan yacheykalar (qoldig‘i 0 bo‘lgani — «bo‘sh»);
ma’lumotnomadagi boshqa bo‘sh yacheyka va yorliq belgisi ko‘rsatilmaydi (soxta qator yo‘q); «Yacheykalar» tabida «Yacheykalar ma’lumotnomasini server hali bermaydi» izohi,
«Yacheyka qo‘shish» oynasi ochiladi, saqlashda «Server hali bermaydi». Yacheyka yorlig‘i (§5) baribir chop etiladi.

## 3. Taklif — yacheyka qo‘shish `POST /warehouse/cells` (WAREHOUSE, SUPERADMIN)

`{ "zone": "D", "rack": 4, "levelFrom": 1, "levelTo": 3 }` → `201 { "items": [ …§2 shakli ] }` (D-04-1, D-04-2,
D-04-3). Bitta yacheyka — `levelTo` siz yoki `levelFrom = levelTo`.

| Xato | Qachon |
|---|---|
| `400 VALIDATION_ERROR` | zona bitta harf emas; javon 1–99 emas; qavat 1–20 emas yoki «gacha» < «dan» |
| `409 RACK_TAKEN` | shu raqamli javon boshqa zonada bor |
| `409 CELL_EXISTS` | manzillardan biri allaqachon bor (xabarda qaysi) |

Qo‘shilgan yacheyka darhol §2 ro‘yxatida — FE-16 qabulidagi yacheyka maydoni bo‘sh va yorlig‘i chop etilgan
yacheykalarni tavsiya qiladi (TC6).

## 4. Taklif — manzilni tahrirlash va o‘chirish

- `PATCH /warehouse/cells/{code} { zone, rack, level }` → `200 §2 shakli`. Manzil o‘zgarsa `labelPrintedAt: null`
  (eski yorliq endi o‘qilmaydi). `404 CELL_NOT_FOUND`, `409 CELL_OCCUPIED` (tovar bor), `409 RACK_TAKEN`,
  `409 CELL_EXISTS`, `400 VALIDATION_ERROR`.
- `DELETE /warehouse/cells/{code}` → `204`. `404 CELL_NOT_FOUND`, `409 CELL_OCCUPIED` — tovar bor yacheyka
  o‘chirilmaydi («avval ko‘chiring»).

## 5. Taklif — yorliq chop etildi `POST /warehouse/cells/labels { codes: [...] }` (1–200 ta)

→ `200 { items: [§2] }`, har biriga `labelPrintedAt = now`. `404 CELL_NOT_FOUND` — ro‘yxatdagi birinchi topilmagan.

Yorliqning o‘zi (SKU — EAN-13 yoki Code128, yacheyka — Code128) **frontendda** chiziladi va chop etiladi
(`hujjat-shtrix-kod`: A4 stiker varag‘i 63.5 × 38.1 mm, 21 ta; yacheyka — 180 × 50 mm, varaqda 4 ta). Server PDF
kerak emas; termo printer (model va yorliq o‘lchami) tanlangach — alohida qaror. Server faqat «chop etilgan» belgisini
saqlaydi: ko‘chirish ro‘yxatiga faqat yorlig‘i chop etilgan bo‘sh yacheyka chiqadi (dizayn qoidasi).

## 6. Taklif — SKU ni boshqa yacheykaga ko‘chirish `POST /warehouse/skus/{variantId}/move` (WAREHOUSE, SUPERADMIN)

`{ "toCell": "B-02-3", "comment": "…≤500, ixtiyoriy" }` → `200 { variantId, cell, fromCell, movementId }`.

- Bitta SKU — bitta yacheyka: hamma dona ko‘chadi, qoldiqdagi `cell` yangilanadi; band donalar keyingi yig‘ish
  varaqasida yangi yacheykada chiqadi (§1).
- Harakatlar jurnaliga yoziladi (TC3): `type: TRANSFER`, `quantity = onHand`, `onHandAfter`, `reservedAfter`
  o‘zgarmaydi, `referenceType: CELL_MOVE`, `reason = comment`.
- Xatolar: `404 NOT_FOUND` (SKU), `404 CELL_NOT_FOUND` (ma’lumotnomada yo‘q manzil), `400 VALIDATION_ERROR` (o‘sha
  yacheyka; izoh 500 dan uzun), `409 CELL_OCCUPIED` (yacheykada boshqa SKU bor — xabarda qaysi).

### 6.1. Harakatlar jurnaliga maydonlar (`GET /admin/inventory/movements` qatori)

| Maydon | Tip | Nima uchun |
|---|---|---|
| `fromCell`, `toCell` | string \| null | «B-02-1 → B-02-3» (`TRANSFER`) |
| `orderId` | string \| null | «Band +1 · L-1262» — `referenceType: RESERVATION` da `referenceId` bron ID, buyurtma raqami emas |
| `actorName` | string \| null | «Kim»: «Otabek N.»; `null` — «Tizim» |

Kelmasa: `TRANSFER` qatori «Ko‘chirish», asos — havola (`#referenceId`), kim — «xodim #actorId»; band qatorida
asos — bron raqami (buyurtma raqami emas).

## 7. Taklif — SKU partiyalari `GET /warehouse/skus/{variantId}/batches`

`{ "items": [{ "batch": "P-0097", "shipmentNumber": "P-0097", "receivedAt": "…ISO | null", "quantity": 128,
"expiryDate": "YYYY-MM-DD | null", "sellableUntil": "YYYY-MM-DD | null", "blocked": false,
"state": "IN_STOCK | EMPTY | RECEIVING", "lotId": "… | null" }] }` — kelgan sanasi bo‘yicha.

- Muddatsiz tovar ham partiyalar bilan (qabul qilingan postavkalar; qoldiq FIFO — eng yangisidan taqsimlanadi).
  `EMPTY` — tugagan, `RECEIVING` — e’lon qilingan / yo‘ldagi postavka («qabulda»).
- `blocked` — `sellableUntil < bugun` (BE-17 qoidasi, `lots` bilan bir xil).

### 7.1. Server bermasa (404)

«Partiyalar» faqat muddatli partiyalardan (`GET /admin/inventory/lots`); muddatsiz SKU da «Partiyalarni server hali
bermaydi» — jadval joyida izoh, soxta qator yo‘q.

## 8. Taklif — tuzatish yoki hisobdan chiqarish so‘rovi `POST /warehouse/stock-adjust-requests` (WAREHOUSE, SUPERADMIN)

Dizayn: «Omborchi qoldiqni o‘zi o‘zgartirmaydi — so‘rov adminga». Hozir `POST /admin/inventory/adjust` WAREHOUSE
rolida ham ochiq (sinf darajasidagi `@Roles`) — taklif: omborchi faqat so‘rov yuboradi, admin tasdiqlagach `adjust`.

```json
{ "variantId": "50101", "kind": "CORRECTION | WRITE_OFF", "quantity": 127, "batch": "P-0097", "lotId": null,
  "reason": "javonda 127 dona sanaldi", "idempotencyKey": "…" }
```

→ `201 { id, variantId, kind, quantity, batch, lotId, reason, status: "PENDING", requestedBy, requestedByName, createdAt }`.

- `CORRECTION` — `quantity` = haqiqiy son (qoldiq shunga keltiriladi); `WRITE_OFF` — chiqariladigan dona.
- Xatolar: `400 VALIDATION_ERROR` (sabab 3–500 belgi; son butun emas; haqiqiy son qoldiq bilan bir xil),
  `409 BELOW_RESERVED` (tuzatish band qilingandan kam; hisobdan chiqarish `onHand − reserved` dan ko‘p),
  `404 NOT_FOUND`. Takror `idempotencyKey` — o‘sha javob.
- Admin tomoni (ro‘yxat, tasdiqlash/rad etish, bildirishnoma) — alohida karta; frontendda hozir faqat so‘rov yuborish.

## 9. Ixtiyoriy — katta katalog uchun qidiruv

Frontend skan kodini to‘liq qoldiq ro‘yxatidan topadi (20 × 100 = 2 000 SKU gacha). Katalog kattalashsa:
`GET /admin/inventory/stock?barcode=` (aniq moslik; hozirgi `search` — nom bo‘yicha) yoki
`GET /warehouse/skus/lookup?code=` → bitta qator. Frontend hozir chaqirmaydi — `pending-endpoints` ga yozilmagan.

## 10. Qoldiq qatoriga maydonlar (`GET /admin/inventory/stock`)

| Maydon | Tip | Nima uchun |
|---|---|---|
| `categoryName` | string \| null | karta sarlavhasi: «Namuna Savdo MChJ · Elektronika · 0.3 kg» |
| `weightKg` | number \| null | o‘sha qator |
| `expiryTracked` | boolean | «Muddat kuzatilmaydi» belgisi va «Muddat» ustuni (BAD, kosmetika, oziq-ovqat) |

Kelmasa: qator qisqaroq («Namuna Savdo MChJ»); muddatli partiyasi bor SKU — muddat kuzatiladi deb olinadi, qolganida
«Muddat kuzatilmaydi» belgisi chiqmaydi (taxmin qilinmaydi).
