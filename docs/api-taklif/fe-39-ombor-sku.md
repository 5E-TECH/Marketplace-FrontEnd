# FE-39: ombor — «SKU va yacheykalar», yacheyka ma’lumotnomasi va yorliqlar — API va taklif (BE-59)

**Holat (backend dev `1c296dd`):** BE-59 **bor** — kod skani, SKU ko‘chirish, SKU yorlig‘i PDF, yacheykalar
ma’lumotnomasi (ro‘yxat, qo‘shish, tahrir va faollik) va yorliq o‘lchami (§2). Sahifa ularni ishlatadi; mock
(`src/mocks/handlers/skuCells.ts`, joylashish qoidasi — `src/mocks/handlers/cellPlacements.ts`) backendni aynan
takrorlaydi: rollar, `ValidationPipe` xatolari, servis xato kodlari va matnlari, javob shakli.

Backendda **hali yo‘q** — taklif (§3–§7): yorliq «chop etildi» belgisi, muddatsiz partiyalar, tuzatish so‘rovi,
harakatlar jurnalidagi xodim ismi va lid raqami, qoldiq qatoridagi turkum/og‘irlik. Taklif yo‘li `404` («Cannot …»)
qaytarsa frontend soxta qator ko‘rsatmaydi — blok o‘rnida «Server hali bermaydi», real ma’lumotdan topiladigan qism
ishlayveradi.

Dizayn (Panel 2): `ombor-sku{,.planshet,.mobil,.holatlar}` (№210), `ombor-yacheykalar{,…}` (№211), hujjat —
`hujjat-shtrix-kod{,.holatlar}` (№268). TZ: 6.6 OMB-2.

## 1. Real — BE-16, BE-17, BE-19

- `GET /admin/inventory/stock?page&limit≤100` (ADMIN, WAREHOUSE, SUPERADMIN) — hamma SKU: `variantId, productName,
  shopName, sku, barcode, cell, onHand, reserved, blocked, available`. Frontend 100 talab, 20 sahifagacha oladi va skan
  kodini (shtrix-kod yoki SKU) shu ro‘yxatdan darhol topadi — TC1 (karta 1 s da); server skani (§2.1) tasdiqlaydi.
  `cell` — SKU ning **asosiy** yacheykasi (`stock.cell`); boshqa yacheykalardagi dona bu yerda yo‘q (§2.1 dan).
- `GET /admin/inventory/movements?variantId&dateFrom&dateTo&type&page&limit≤100` — SKU kartasidagi «Bugungi
  harakatlar» va «Hamma harakatlar» (davr: bugun / 7 kun / 30 kun; tur filtri; CSV).
- `POST /admin/inventory/shipments/{id}/receive` — `items[].cell` (BE-59 bilan): yacheyka ma’lumotnomaga bog‘lanadi
  (yo‘q bo‘lsa — yaratiladi, zona — kod prefiksi; **nofaol bo‘lsa — 400** «Yacheyka X faol emas — boshqa yacheyka
  tanlang»), asosiy yacheyka o‘zgarsa eski asosiydagi dona o‘sha yacheykada qoladi. FE-16 «Qabulni yakunlash»
  oynasidagi yacheyka tavsiyasi — §2.4 ro‘yxatidagi faol va bo‘sh yacheykalar (TC6).
- `GET /warehouse/pick-list` qatoridagi `cell` — BE-59 qoidasi: asosiy yacheykada dona bo‘lsa — u, bo‘lmasa eng ko‘p
  dona turgan yacheyka. `POST /warehouse/tasks/{id}/scan` → `409 WRONG_ITEM`: yig‘ishdagi «noto‘g‘ri SKU» bloki
  skanerlangan tovarni bugungi posilkalarda topmasa, nomi va yacheykasini §2.1 SKU skanidan oladi (mezon 3).

## 2. Real — BE-59 (`WarehouseSkuController`, ADMIN, WAREHOUSE, SUPERADMIN)

### 2.1. Kod skani `GET /warehouse/sku/{code}?type=sku|cell`

`type` berilmasa — avval yacheyka (katta-kichik harf farqsiz), keyin SKU yoki shtrix-kod (aniq moslik).

- `{ type: "SKU", code, sku: { variantId, productId, productName, variantName, sku, barcode, scanCode, onHand,
  reserved, blocked, available, cell, cells: [{ code, zone, quantity, primary }], lots: [{ id, batch, expiryDate,
  sellableUntil, quantity, cell, blocked }], movements: [oxirgi 10] } }` — SKU kartasi: asosiy yacheyka (`cell`),
  «Yana: B-02-3 · 28 dona» (boshqa yacheykalar), muddatli partiyalar.
- `{ type: "CELL", code, cell: §2.4 qatori, items: [{ variantId, productName, sku, quantity, primary, lots }] }` —
  yacheyka kartasi (undagi tovarlar va partiyalar).
- `404 CODE_NOT_FOUND` — «Noma’lum kod» ogohlantirishi (TC2); `409 AMBIGUOUS_CODE` — shtrix-kod bir nechta tovarda:
  ogohlantirishda server matni («SKU ni skanerlang»), karta ochilmaydi. `400` — kod bo‘sh yoki 100 belgidan uzun.

### 2.2. Ko‘chirish `POST /warehouse/sku/{variantId}/move` → `200` SKU (§2.1 `sku` shakli)

`{ fromCell, toCell, quantity, lotId? }`. Frontend tanlangan yacheykadagi **hamma donani** ko‘chiradi (dizayn:
«Ko‘chiriladi: 128 dona · hammasi»); SKU bir nechta yacheykada tursa — «Joriy yacheyka» o‘rnida qaysi yacheykadan
tanlanadi. Qoldiq o‘zgarmaydi; jurnalda `TRANSFER`, `quantity` — ko‘chgan dona, `referenceType: CELL_MOVE`,
`referenceId` — qabul qilgan yacheyka ID si, `reason: "Yacheyka B-02-1 → B-02-3"` (TC3: «Hamma harakatlar»da yangi
qator, izoh ustunida shu matn).

Oldingi taklifdan farq va qarorlar:

- Yacheykada bir nechta SKU turishi mumkin — band yacheykaga ko‘chirish xato emas, dialogda eslatma («… da boshqa
  tovar ham bor»). Bo‘sh yacheykalar ro‘yxati — faol va bo‘sh yacheykalar (§2.4).
- Izoh maydoni yo‘q (backend qabul qilmaydi; dizayn taxtasida ham yo‘q).
- Xatolar dialogda server matni bilan: `400` (bir xil yacheyka), `404 SKU_NOT_IN_STOCK`, `404 CELL_NOT_FOUND`,
  `409 CELL_INACTIVE`, `409 INSUFFICIENT_IN_CELL` («B-02-1 da bu tovardan 100 dona bor — 128 ko‘chirib bo‘lmaydi»).
  Nofaol yoki ma’lumotnomada yo‘q yacheyka yozilsa — yuborishdan oldin to‘xtatiladi.

### 2.3. SKU yorlig‘i `GET /warehouse/sku/{variantId}/label?copies(1–100)&cell` → PDF; `GET /warehouse/settings/sku-label`

«Yorliq chop etish» oynasida «Termo printer» formati: server PDF (Code 128 — `scanCode`, nom, SKU, yacheyka; o‘lcham
sozlamadan, sukut 100 × 60 mm, har nusxa alohida bet). A4 stiker varag‘i (63.5 × 38.1 mm, varaqda 21 ta, EAN-13)
avvalgidek brauzerda chiziladi (dizayn sukuti). Yacheyka yorlig‘i (Code 128, 180 × 50 mm, varaqda 4 ta) — brauzerda.
`PUT /warehouse/settings/sku-label` (faqat ADMIN, SUPERADMIN) — omborchi sahifasida ishlatilmaydi.

### 2.4. Yacheykalar `GET /warehouse/cells?search&zone&active&page&limit(1–200)`, `POST /warehouse/cells`, `PATCH /warehouse/cells/{id}`

- Ro‘yxat: `{ items: [{ id, code, zone, isActive, quantity, skuCount, createdAt, updatedAt }], total, page, limit }`
  (tartib — kod). Frontend 200 talab, 20 sahifagacha oladi. Dona va SKU soni — shundan; tovar nomlari — qoldiqdagi
  asosiy yacheykadan (sonlar to‘liq mos kelsa), mos kelmasa (tovar ko‘chirilgan) — o‘sha yacheyka skanidan (§2.1,
  `type=cell`, 50 tagacha yacheyka).
- Qo‘shish: «Yacheyka qo‘shish» oynasi (zona, javon, qavat dan…gacha) har manzil uchun `POST { code, zone }` →
  `201`; takror (harf farqsiz) — `409 CELL_EXISTS` «Yacheyka D-04-1 allaqachon bor». Qo‘shilgan yacheyka darhol
  FE-16 qabulida tanlanadi (TC6).
- Tahrir: `PATCH { code?, zone?, isActive? }`; kod o‘zgarsa SKU larning asosiy yacheykasi ham yangilanadi.
- **O‘chirish yo‘q** — o‘rniga `isActive: false`: amal «Nofaol qilish» (faqat bo‘sh yacheyka; dizayn qoidasi «tovar bor
  yacheyka o‘chirilmaydi»), ro‘yxatda «Nofaol» belgisi, «Faollashtirish» bilan qaytadi. Nofaol yacheyka ko‘chirish va
  qabul tavsiyasida yo‘q; qabulda qo‘lda yozilsa server 400 beradi.

### 2.5. Server bermasa (eski backend, 404)

Kod skani — qoldiq ro‘yxatidan (soxta ma’lumotsiz); yacheykalar — faqat qoldiqda yozilgan yacheykalar, «Yacheykalar
ma’lumotnomasini server hali bermaydi» izohi; ko‘chirish va termo yorliqda «Server hali bermaydi»; A4 va yacheyka
yorlig‘i baribir chop etiladi.

## 3. Taklif — yorliq «chop etildi» belgisi

- `GET /warehouse/cells` qatoriga `labelPrintedAt: ISO | null`; kod o‘zgarsa — `null` (eski yorliq o‘qilmaydi).
- `POST /warehouse/cells/labels { codes: [1–200] }` → `200 { items: [§2.4 + labelPrintedAt] }`, har biriga
  `labelPrintedAt = now`; `404 CELL_NOT_FOUND` — birinchi topilmagan.

Dizayn: «Yorliq» ustuni (sana / «Yorliqsiz»), «Yorliqsiz» filtri, ko‘chirish va qabulda faqat yorlig‘i chop etilgan
yacheyka. **Kelmasa:** ustunda «—», «Yorliqsiz» filtri va eslatmalari yo‘q, ko‘chirish va qabulda hamma faol bo‘sh
yacheyka; chop etilgach «Yorliq chop etildi; «chop etildi» belgisini server hali saqlamaydi.»

## 4. Taklif — SKU partiyalari `GET /warehouse/skus/{variantId}/batches`

BE-59 SKU skani faqat **muddatli** partiyalarni beradi (`lots`). Dizayndagi «Partiyalar» jadvali muddatsiz
postavkalarni ham, kutilayotganini ham ko‘rsatadi:

`{ "items": [{ "batch": "P-0097", "shipmentNumber": "P-0097", "receivedAt": "…ISO | null", "quantity": 128,
"expiryDate": "YYYY-MM-DD | null", "sellableUntil": "YYYY-MM-DD | null", "blocked": false,
"state": "IN_STOCK | EMPTY | RECEIVING", "lotId": "… | null" }] }` — kelgan sanasi bo‘yicha (qoldiq FIFO — eng
yangisidan taqsimlanadi; `RECEIVING` — e’lon qilingan / yo‘ldagi postavka).

**Kelmasa:** muddatli partiyalar §2.1 `lots` dan («Muddatsiz partiyalarni server hali bermaydi — faqat muddatli
partiyalar ko‘rsatildi»); partiyasi yo‘q SKU da «Partiyalar ro‘yxatini server hali bermaydi».

## 5. Taklif — tuzatish yoki hisobdan chiqarish so‘rovi `POST /warehouse/stock-adjust-requests` (WAREHOUSE, SUPERADMIN)

Dizayn: «Omborchi qoldiqni o‘zi o‘zgartirmaydi — so‘rov adminga».

```json
{ "variantId": "50101", "kind": "CORRECTION | WRITE_OFF", "quantity": 127, "batch": "P-0097", "lotId": null,
  "reason": "javonda 127 dona sanaldi", "idempotencyKey": "…" }
```

→ `201 { id, variantId, kind, quantity, batch, lotId, reason, status: "PENDING", requestedBy, requestedByName, createdAt }`.
`CORRECTION` — `quantity` = haqiqiy son; `WRITE_OFF` — chiqariladigan dona. Xatolar: `400 VALIDATION_ERROR` (sabab
3–500 belgi; son butun emas; haqiqiy son qoldiq bilan bir xil), `409 BELOW_RESERVED`, `404 NOT_FOUND`; takror
`idempotencyKey` — o‘sha javob. Admin tomoni — alohida karta. **Kelmasa:** dialogda «Server hali bermaydi».

## 6. Taklif — harakatlar jurnaliga maydonlar (`GET /admin/inventory/movements` qatori)

| Maydon | Tip | Nima uchun |
|---|---|---|
| `actorName` | string \| null | «Kim»: «Otabek N.»; `null` — «Tizim» |
| `orderId` | string \| null | «Band +1 · L-1262» — `RESERVATION` da `referenceId` bron ID si, buyurtma raqami emas |

**Kelmasa:** kim — «xodim #actorId» (yoki «Tizim»), asos — «bron #referenceId». Ko‘chirishdagi yacheykalar uchun
alohida maydon kerak emas — BE-59 ularni `reason` ga yozadi (§2.2).

## 7. Taklif — qoldiq qatoriga maydonlar (`GET /admin/inventory/stock`)

| Maydon | Tip | Nima uchun |
|---|---|---|
| `categoryName` | string \| null | karta sarlavhasi: «Namuna Savdo MChJ · Elektronika · 0.3 kg» |
| `weightKg` | number \| null | o‘sha qator |
| `expiryTracked` | boolean | «Muddat kuzatilmaydi» belgisi va «Muddat» ustuni |

**Kelmasa:** qator qisqaroq; muddatli partiyasi bor SKU — muddat kuzatiladi deb olinadi, qolganida belgi chiqmaydi.

## 8. Ixtiyoriy — yacheyka ro‘yxatida tovar nomlari

`GET /warehouse/cells` faqat jami dona va SKU sonini beradi. Tovar ko‘chirilgan yacheykalarda frontend nomlarni har
yacheyka skanidan oladi (§2.4). Ombor kattalashsa: ro‘yxat qatoriga `items: [{ variantId, productName, quantity }]`
(yoki `?withItems=true`) — bitta so‘rov bilan.
