# FE-18: ombor — qaytganlarni saralash, Elchi’dan qabul, optovikka topshirish va qaytarish so‘rovi — API va taklif

**Holat:** frontend BE-17 (qaytganlar, saralash, brak akti PDF) va BE-44 (qaytarish so‘rovi) ga moslangan — backend
`dev` da, kontraktda bor. Mock — `src/mocks/handlers/returns.ts` va `src/mocks/handlers/leadOrders.ts` (BE-44 muddat
qoidasi bilan). Quyida: frontend ishlatadigan real shakl (§1–2) va backendda **yetishmayotgan** narsalar — taklif (§3–6).
Taklif endpointi 404/405/501 qaytarsa, frontend tegishli blokni yashiradi yoki oddiyroq ko‘rinishga o‘tadi — hech narsa
buzilmaydi.

Dizayn (Panel 2): `ombor-qaytganlar`, `ombor-optovikka`, `admin-buyurtma-karta`, `admin-qaytarishlar`; hujjatlar —
`hujjat-brak-akti`, `hujjat-qaytgan-qabul`, `hujjat-optovikka-topshirish`.

## 1. Qaytganlar — real (BE-17)

- `GET /warehouse/returns` (ADMIN, WAREHOUSE, SUPERADMIN) — «Qaytmoqda» posilkalar, eng eskisi birinchi, 200 tagacha.
  Ombor sahifasi (`/warehouse/returns`) va admin «Rad va qaytarishlar» (`/admin/orders/returns`) — «Saralanmagan»
  belgisi shu ro‘yxatdan.
- `POST /warehouse/returns/{orderId}/grade { items: [{ variantId, sellable, defective }], comment? }` (WAREHOUSE,
  SUPERADMIN) — har tovar uchun yaroqli + brak = posilkadagi son. Yaroqli — qoldiqqa qaytadi (TC1), brak — akt (TC2).
  `409` — buyurtma «Qaytmoqda» emas: frontend server xabarini ko‘rsatadi, ro‘yxatni yangilaydi.
- `GET /warehouse/returns/{orderId}/defect-act.pdf` — brak akti PDF (`hujjat-brak-akti`), `PrintDialog` orqali.
  Brak yo‘q posilkada `409`. Akt raqami frontendda `BA-` + buyurtma ID (6 xona) — §3.1 dagi `defectAct` kelmaguncha.

## 2. Qaytarish so‘rovi — real (BE-44)

- `POST /admin/orders/{id}/returns { items, reason, comment? }` — faqat `DELIVERED`/`REMITTED` buyurtmada; sababsiz,
  muddat o‘tgan (`RETURN_WINDOW_DAYS`, default 10 kun — birinchi qabul qilingan `DELIVERED` dan) yoki yetkazilmagan —
  `400`; ochiq so‘rov bor — `409`. Natija — buyurtma `RETURN_REQUESTED`, holat tarixida kim/qachon/sabab (TC4).
- Frontend: tugma faqat «Yetkazildi» buyurtma kartasida (TC6); sabab bo‘sh bo‘lsa «So‘rovni qayd etish» yopiq (TC5);
  `4xx` rad javobi oynaning o‘zida qizil blokda ko‘rsatiladi («Qaytarish muddati (10 kun) o‘tgan»), oyna yopilmaydi.
- Admin ro‘yxati `GET /admin/orders?status=` bitta holat qabul qiladi — «Rad va qaytarishlar» 4 ta so‘rov yuboradi
  (`REFUSED`, `RETURNING`, `RETURNED_GRADED`, `RETURN_REQUESTED`, har biri 100 tagacha) va ularni birlashtiradi (§6.1).

## 3. Taklif — saralash (dizayn: ombor-qaytganlar)

### 3.1. `GET /warehouse/returns` qatoriga maydonlar

| Maydon | Tip | Nima uchun |
|---|---|---|
| `reason` | `REFUSED` \| `CUSTOMER_RETURN` | «Mijoz olmadi» / «Mijoz qaytardi» belgisi |
| `reasonAt`, `deliveredAt` | ISO \| null | «rad etdi 14:20», «yetkazilgan 02.12» |
| `arrivedAt` | ISO \| null | omborga kelgan payt; `null` — hali Elchi’da (saralash ro‘yxatiga kirmaydi). Maydon umuman kelmasa — hamma posilka omborda deb olinadi |
| `receiptId` | string \| null | qaysi qabul aktida keldi (QQ-…) |
| `qrCodeToken` | string \| null | yorliqdagi QR skan qilinganda posilkani darhol topish |
| `scannedBy`, `sortDeadline` | string \| ISO | kim qabul qildi; saralash muddati (kelmasa — kelgan kunning 23:59, Toshkent) |
| `items[].barcode`, `items[].cell`, `items[].onHand` | string \| number | «mavjud 128 → 129 dona», «B-02-1 ga qo‘ying» |
| `items[].wholesalerName`, `items[].lot`, `items[].lotNote` | string \| null | brak kimga qaytadi, partiya |

`ReturnInspectionDto` ga: `defectAct` (akt raqami, «BA-0043») va `inspectedByName` («Otabek N.»).

### 3.2. Shu kuni saralanganlar — `GET /warehouse/returns/graded?date=YYYY-MM-DD`

`{ items: [{ orderId, qrCodeToken, shipmentId, productName, quantity, reason, reasonAt, arrivedAt, receiptId, sellable,
defective, cell, defectAct, inspectedBy, inspectedAt }] }`. Saralangan posilka BE-17 ro‘yxatidan chiqib ketadi —
jadvaldagi «Sotuvga yaroqli» / «Brak» qatorlari va qayta skanda «allaqachon saralangan» shu ro‘yxatdan. 404 bo‘lsa —
shu qurilmada saralanganlar kun bo‘yicha saqlanadi (`localStorage`), boshqa qurilmada ko‘rinmaydi.

### 3.3. Brak rasmlari — `POST /warehouse/returns/{orderId}/photos` (multipart `files`, 2 tagacha)

Saralashdan keyin brak aktiga ilova. 404 — rasm maydoni yashiriladi.

### 3.4. Brak aktlari — `GET /warehouse/defect-acts`

`{ items: [{ number, orderId, productName, quantity, createdAt, wholesalerActId, handoverState: AWAITING_SIGNATURE |
HANDED | NEXT }] }` — optovikka hali topshirilmagan aktlar bloki. 404 — blok shu kuni saralangan brakdan quriladi.

## 4. Taklif — Elchi kuryeridan qabul (hujjat-qaytgan-qabul)

> **Backendda bor (dev 0d2c3b2, `docs/BE-25-FE18-QAYTGANLAR.md`).** Taklifdan farqi: Elchi ro‘yxati avtomatik kelmaydi
> (EQ-06) — akt bo‘sh ochiladi, `POST` tanasida kuryer hujjatidan `{ elchiListNo?, expectedCount? (1…1000) }`; `lines` —
> faqat qabul qilingan (skanerlangan) posilkalar; `expectedCount` dan kam qabul qilinsa — `SHORT`, kuryer izohi majburiy
> (400 `details[note]`); skansiz akt yakunlanmaydi (409), skanli akt bekor qilinmaydi (409). Frontend: «Elchi’dan qabul»
> oynasi (ikkala maydon ixtiyoriy, E uslubida — taxtada chizilmagan), hisob `expectedCount` bo‘yicha, kelmaganlar raqamsiz
> son bilan; mock shu qoidalarda.

Hozir backend posilka omborga qachon kelganini bilmaydi: «Qaytmoqda» = Elchi’da ham, omborda ham. Taklif — qabul akti:

- `GET /warehouse/return-receipts?date=` → `{ items: ReturnReceipt[], atCourier }` (`atCourier` — hali Elchi’da).
- `POST /warehouse/return-receipts` — kuryer keldi, Elchi qaytarish ro‘yxati bilan yangi akt (`QQ-0020`, `OPEN`).
- `POST /warehouse/return-receipts/{id}/scans { code }` → `{ result: ACCEPTED | DUPLICATE | NOT_LISTED, orderId,
  receipt }`. Ro‘yxatda yo‘q kod qabul qilinmaydi (holat faqat oldinga o‘zgaradi).
- `POST /warehouse/return-receipts/{id}/finish { note? }` — yetishmasa kuryer izohi bilan (`SHORT`);
  `POST /warehouse/return-receipts/{id}/cancel`; `GET /warehouse/return-receipts/{id}/pdf` — 2 nusxa, ikki imzo.
- `ReturnReceipt`: `{ id, status: OPEN | DONE | SHORT | CANCELLED, arrivedAt, finishedAt, elchiListNo, courierNote,
  lines: [{ orderId, productName, barcode, scannedAt }] }`.

404 — «Elchi’dan qabul» tugmasi va tashriflar bloki yashiriladi, hamma «Qaytmoqda» posilka saralanadi.

### 4.2. Bir vaqtda bitta ochiq akt (taklif, 2026-12-26)

Backend (0d2c3b2, `return-receipt.service.ts` `create`) ochiq akt bor-yo‘qligini tekshirmaydi — ikki qurilma bir vaqtda
akt ochsa, posilkalar ikki aktga bo‘linadi va kuryer ikki chala akt imzolaydi. Taklif: `OPEN` akt bo‘lsa `POST
/warehouse/return-receipts` → 409 `{ code: 'RECEIPT_OPEN', details: [{ id }] }` (yoki o‘sha aktni qaytarish).

Frontend hozir (backendsiz): yaratishdan oldin ro‘yxatni yangilaydi — ochiq akt bo‘lsa yangisini ochmaydi, shunga o‘tadi
(«QQ-… allaqachon ochiq»). Baribir ikkita ochiq akt bo‘lsa — ishlanayotgani barqaror (shu qurilmada ochilgan/skanerlangan,
bo‘lmasa eng eskisi), qolganlari ogohlantirishda «QQ-… ga o‘tish» tugmasi bilan.

### 4.3. Ro‘yxatda yo‘q posilka — `POST /warehouse/returns/alerts { code }`

Omborchi posilkani chetga qo‘yadi va «Adminga xabar berish» bosadi — admin bildirishnomasi. 404 — tugma xato toast beradi.

## 5. Taklif — optovikka topshirish (dizayn: ombor-optovikka, hujjat-optovikka-topshirish)

Backendda optovikka qaytarish operatsiyasi yo‘q (`WholesalerAttentionDefectNotReturnedDto`: «faqat o‘sadi»). Taklif:

- `GET /warehouse/wholesaler-returns` → `{ ready: [{ wholesalerId, wholesalerName, lines }], acts: WholesalerAct[]
  (imzo kutilmoqda), upcoming: [{ productName, quantity, basis }], sortingReturns, handed: WholesalerAct[] (bugun) }`.
  Qator: `{ id, productName, barcode, lot, source: INBOUND | RETURN, basis (BA-… / P-…), basisAt, orderId, note,
  quantity }`.
- `POST /warehouse/wholesaler-returns/acts { wholesalerId, lineIds }` → `WholesalerAct` (OT-…, `AWAITING_SIGNATURE`).
- `POST /warehouse/wholesaler-returns/acts/{id}/handover { representative, proxyNo?, objection?, scans: [{ barcode,
  quantity }] }` — skanlar aktdagi son bilan teng bo‘lishi shart (aks holda `400`), brak qoldiqdan chiqadi, `HANDED`.
  Aktda yo‘q tovar va ortiqcha dona — frontendda bloklanadi (skan shu qurilmada yig‘iladi).
- `GET /warehouse/wholesaler-returns/acts/{id}/pdf` — 2 nusxa; `POST /warehouse/wholesaler-returns/acts/{id}/signed`
  (multipart `file`) — ikki imzoli skan; akt yo‘q — `404`, topshirilmagan — `409`.
- `WholesalerAct`: `{ id, wholesalerId, wholesalerName, status, createdAt, createdBy, handedAt, handedBy,
  representative, proxyNo, objection, lines }`.

404 — sahifa «hali ulanmagan» kartasini va qaytganlarga havolani ko‘rsatadi.

## 6. Qolgan savollar (TZ’da yo‘q)

- 6.1. Admin ro‘yxati bir nechta holatni (`status=REFUSED,RETURNING,…`) qabul qilsa — 4 so‘rov o‘rniga bitta, server
  sahifalash bilan. Hozir har holatdan 100 tagacha; 100 ga yetsa ro‘yxat ostida eslatma.
- 6.2. `admin-qaytarishlar` dagi «Rad etish haqi», «Manfiy balans» ko‘rsatkichlari, «PUL» ustuni va so‘rovni
  tasdiqlash/rad etish/pulni qaytarish amallari — lid buyurtma uchun API yo‘q (`GET /admin/orders/returns/summary`
  kerak bo‘ladi); frontendda ko‘rsatilmaydi.
- 6.3. «Olib ketmadi» holati (optovik muddatida kelmadi) — muddat qoidasi yo‘q (31-qaror), ko‘rsatilmaydi.
- 6.4. Aktda yo‘q shtrix-kodning mahsulot nomi va yacheykasi — SKU qidiruv API kerak; hozir faqat kod ko‘rsatiladi.
- 6.5. Vakil skanlari sahifa yangilansa saqlanmaydi (aktni qaytadan skanerlash kerak).
