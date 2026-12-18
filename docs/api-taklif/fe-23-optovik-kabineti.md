# FE-23: optovik kabineti — shartnoma, mahsulot taklifi, postavka, panel — API va taklif

**Holat:** frontend BE-30 (`/wholesaler/*`: profil, panel, mahsulot taklifi va narx hisobi, postavkalar, yopiq
hujjatlar, elektron shartnoma), BE-33 (akt-sverka) va BE-17/BE-19 (ombor qatorlari: `batch`, `expiryDate`, `expiryTracked`)
ga ulangan — `contract/openapi.json` backend `dev` holatida (frontend `dev` a5fd099). Mock — `src/mocks/handlers/`
`wholesalerCabinet.ts`, `wholesalerStock.ts`, `wholesalerProfile.ts`, `wholesalerShipmentCard.ts` (optovik va ombor
raqamlari FE-16/FE-25 fixture'lari bilan bitta manbadan: `src/mocks/fixtures/inbound.ts`).

Quyida backendda **yo'q**, ekran kutayotgan endpoint va maydonlar — taklif (§1–§10). Hammasi ixtiyoriy: maydon kelmasa
UI zaxira matn ko'rsatadi yoki blokni yashiradi, yo'l bo'lmasa (404/405) — tushunarli matn, sahifa yiqilmaydi. Taklif
maydoni so'rov tanasida bo'lsa va backend rad etsa (`forbidNonWhitelisted` → 400 «property … should not exist»), so'rov
ularsiz qayta yuboriladi (`withOptionalBody`, `src/shared/api/optionalParams.ts`).

Dizayn: Panel 3 — `optovik-royxat`, `optovik-imzo`, `optovik-yopiq`, `optovik-bosh`, `optovik-mahsulotlar`,
`optovik-taklif`, `optovik-mahsulot-karta`, `optovik-postavkalar`, `optovik-postavka-yangi`, `optovik-postavka-karta`,
`optovik-qoldiq`, `optovik-profil` (har biri `.planshet`, `.mobil`, `.holatlar` bilan). TZ: 6.9 OPT-1–OPT-4, NRX-2, OMB-3.
Admin tomoni — `docs/api-taklif/fe-25-admin-optovik.md`.

Endpointlar ro'yxati — `contract/pending-endpoints.json` («fe-23 §N»); backend qo'shgach `npm run api:sync` va ro'yxatdan
o'chiriladi (`npm run contract:check` eslatadi).

> **Backendga qo‘shildi (be908a7, BE-25):** §1 profil maydonlari (`directorName`, `cabinet`, `statusChangedAt/By`,
> `suspendReason`, `documentRequest`, `requisitesChangeRequest`, `bankChangeRequest`), §2 `reviewedAt` va admin
> `REQUEST_DOCUMENTS`, §6.5 `POST /wholesaler/shipments/{id}/disputes`, §7 `GET /wholesaler/products/{id}/sales|returns`,
> §8 `GET /wholesaler/stock/lots`, §9 `GET /wholesaler/stock/movements|defects|in-progress`,
> `POST /wholesaler/stock/lots/{id}/return-request`, `GET /wholesaler/stock/acts/{file}`, §10 `requisites-change`,
> `bank-change` (`confirm`, `DELETE` bilan), `phone-change` (`confirm` bilan) — `contract/openapi.json` da,
> `contract/pending-endpoints.json` dan o‘chirildi (FE-02, QA 12-16). Backend farqlari: `in-progress.receiving` doim `[]`,
> `defects.returnAct` doim `null` va `OT-…` akt — 404 (OMB-6, M2), `movements.handover.openNumber` doim `null`, e’tiroz
> akt tuzilganidan 14 kun ichida (`disputeUntil`, keyin 409), kabinetdan rekvizit so‘rovi backend sozlamasi
> (`WHOLESALER_REQUISITES_CHANGE_ENABLED`) o‘chiq bo‘lsa — 501.

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Ro'yxat (SMS) | `POST /auth/register/wholesaler` | WHOLESALER foydalanuvchisi + `PENDING` yozuv; yozuv ochilmasa (STIR band) — sessiya baribir, `profileCompleted: false`, `profileError` |
| Profil | `GET /wholesaler/profile`, `POST /wholesaler/profile` | yozuv yo'q — 404 (ro'yxatni yakunlash); POST — ro'yxatni yakunlash yoki rad etilgan arizani qayta yuborish |
| Elektron shartnoma PDF | `POST /wholesaler/contract/link` | 10 daqiqalik havola; qog'oz shartnomada 409 |
| Panel | `GET /wholesaler/dashboard` | `stock[]`, `stockTotals`, `money {held, payable, paid}` |
| Mahsulotlar | `GET /wholesaler/products?page&limit`, `GET /wholesaler/products/{id}`, `POST /wholesaler/products`, `POST /wholesaler/products/media` | taklif darhol `PENDING_REVIEW`; rasm — JPEG/PNG/WEBP, 10 MB |
| Narx hisobi (NRX-2) | `GET /wholesaler/products/{id}/pricing?price` | admin hisobi ichki siyosatsiz |
| Postavkalar | `GET /wholesaler/shipments?status&search&expectedFrom&expectedTo&receivedOn&page&limit`, `GET …/{id}`, `POST /wholesaler/shipments`, `GET …/{id}/act.pdf` | javobda `counts` (yorliqlar); akt — qabuldan keyin |
| Hujjatlar | `POST /wholesaler/documents/upload-policy` → yopiq joyga POST → `POST /wholesaler/documents`; `GET /wholesaler/documents`, `POST …/{id}/link` | KYC va sertifikat, PDF/JPEG/PNG 10 MB |
| Akt-sverka | `GET /wholesaler/settlements`, `GET …/{id}` | bosh sahifa banneri (to'liq sahifa — FE-24) |
| Kategoriyalar | `GET /categories` | `isBad`, `expiryTracked` — **bor** (`CategoryTreeDto`); bola kategoriya ota qiymatini meros oladi (`inheritedFlag`) |

Backend postavka qoidalari (frontend shunga moslangan): 1…100 qator, `quantity` butun 1…1 000 000, izoh 500 belgigacha,
mahsulot takrorlanmaydi, faqat `ACTIVE` mahsulot — boshqasiga 400 ««nom» hali tasdiqlanmagan (STATUS) — postavka faqat
tasdiqlangan mahsulotga». Kelish sanasi faqat format bo'yicha tekshiriladi (§6).

## 1. Profil — admin kartasidagi maydonlar kabinetda (`GET /wholesaler/profile`)

`WholesalerProfileDto` da rekvizitlar bor, lekin admin kartasidagi (fe-25 §1, §2, §8) qo'shimcha maydonlar yo'q:

| Javob maydoni | Nima uchun | Kelmasa |
|---|---|---|
| `directorName` | «Rahbar (F.I.Sh.)» — profil rekvizitlari, ro'yxat formasi | «—» |
| `cabinet {phone, invitedAt, openedAt, lastActiveAt}` | kirish raqami (profil «Kirish»), admin taklif yuborgan va birinchi kirgan vaqt | sessiya foydalanuvchisi raqami |
| `statusChangedAt`, `statusChangedBy`, `suspendReason` | `SUSPENDED` sahifasi (optovik-yopiq): «To'xtatilgan · sana · sabab» | sababsiz umumiy matn |

`directorName` so'rovda ham: `POST /auth/register/wholesaler` va `POST /wholesaler/profile` tanasida (majburiy emas).
Backend hozir 400 «property directorName should not exist» qaytaradi — frontend so'rovni usiz qayta yuboradi.

**Frontend hozir — kabinetga taklif (bor, taklif emas):** admin kiritgan optovikka kabinet admin kartasidagi «Kabinetga
taklif» bilan ochiladi — `POST /admin/wholesalers/{id}/owner {phone, name}` BE-30 da **bor** (`ENSURE_USER`): shu raqamga
WHOLESALER foydalanuvchisi yaratiladi (yoki mavjudi bog'lanadi), optovik SMS kod bilan kiradi. Raqam boshqa rolniki —
409 `PHONE_ALREADY_REGISTERED`; egasi bor — 409. Mock ham shunday ishlaydi. Kirgach — §3 (elektron imzo).

## 2. «Hujjat so'raldi» va admin ko'rgan hujjat

Admin arizani ko'rib chiqishda qo'shimcha hujjat so'raydi (admin-optovik-karta, fe-25 §2): optovik `PENDING` da qoladi,
«Tekshiruvda» sahifasida (optovik-yopiq) so'rov matni va «Hujjat yuklash» chiqadi.

| Maydon | Qayerda | Nima uchun | Kelmasa |
|---|---|---|---|
| `documentRequest {note, at}` | `GET /wholesaler/profile` | «Admin hujjat so'radi: «…» · sana» banneri va yuklash | oddiy «Tekshiruvda» sahifasi |
| `reviewedAt` | `GET /wholesaler/documents` elementi | mahsulot kartasidagi hujjatlar: «Admin ko'rgan · sana» | belgi ko'rsatilmaydi |

Hujjat yuklangach `documentRequest` yopiladi (`null`) — taklif: yangi KYC hujjat tasdig'ida backend o'zi tozalaydi.

## 3. Shartnomani kabinetda elektron imzolash — `POST /wholesaler/contract/accept`

Admin kiritgan optovik (fe-25 §2–3) shartnomasi qog'ozda: `contractVersion = null`. Kabinetga birinchi kirganda
optovik-imzo sahifasi joriy komissiya shartnomasini elektron imzolashni taklif qiladi (M1 → M2); keyinroq yangi versiya
e'lon qilinsa (`GET /legal/wholesaler-contract` versiyasi ≠ `contractVersion`) — qayta imzo.

```json
POST /api/v1/wholesaler/contract/accept
{ "contractVersion": "1.0", "consentVersion": "1.0" }
→ 200 WholesalerProfileDto (contractVersion, contractAcceptedAt yozilgan)
```

- Versiya joriy emas — 400 `OFFER_NOT_ACCEPTED` (`POST /wholesaler/profile` dagi kabi).
- `REJECTED`, `SUSPENDED` — 403.
- **Talab — shartnoma raqami va sanasi:** qog'oz shartnomasi bo'lmagan optovikda (`hasContract` = `contractNumber &&
  contractDate` yolg'on) imzo shartnoma bo'ladi — `contractNumber = "OPT-E-<id>"`, `contractDate` = bugun (Toshkent),
  o'zi ro'yxatdan o'tgandagi (BE-30 selfRegister) kabi. Aks holda backend mahsulot yaratishni `hasContract` bo'yicha
  to'sib qo'yadi (`product.service.ts` create) va admin kiritgan optovik imzodan keyin ham mahsulot taklif qila olmaydi
  (FE-23 TC1). Qog'oz shartnomasi bor optovikda raqam va sana o'zgarmaydi. Mock shunday ishlaydi.
- Audit: `wholesaler.contract.accept {contractVersion}`.

**Frontend hozir:** yo'l yo'q (404) yoki matn e'lon qilinmagan — sahifa «qog'oz shartnoma amal qiladi» deb kabinetga
o'tkazadi; tanlov shu qurilmada eslab qolinadi (`readPaperAccepted`), qayta so'ralmaydi.

## 4. Mahsulotlar ro'yxati (`GET /wholesaler/products`)

Backend faqat `page`, `limit` beradi — frontend hamma mahsulotni 100 tadan sahifalab oladi; holat yorliqlari, sonlar,
qidiruv va kategoriya filtri brauzerda. Mahsulot ko'payganda: `status`, `q` (nom yoki shtrix-kod), `categoryId`
parametrlari va javobda `counts {PENDING_REVIEW, ACTIVE, REJECTED, …}`.

| Javob maydoni | Nima uchun | Kelmasa |
|---|---|---|
| `listPrice {customer, recommended, delivery, deliveryMode: FREE\|PARTIAL\|SEPARATE}` | «Narx — mijoz ko'radi»: tasdiqlangan narx yoki tizim tavsiyasi (`recommended: true`), ko'rinadigan yetkazish va rejim (admin ro'yxatidagi `listPrice` bilan bir xil) | faqat `approvedPrice` |
| `createdByName`, `createdByRole` | karta: «Pilotda admin kiritgan» (rol `ADMIN`/`SUPERADMIN`) yoki optovikning o'zi | qator ko'rsatilmaydi |
| `statusChangedAt`, `submittedAt`, `blockReason` | fe-12 §1 bilan bir xil | «—» |

**Qoralama** (`draft`): BE-30 da optovik qoralamasi yo'q — taklif darhol `PENDING_REVIEW`. «Qoralamani saqlash» hozir shu
qurilmada (foydalanuvchi bo'yicha `localStorage`). Taklif: `POST /wholesaler/products {…, draft: true}` → `DRAFT`, keyin
`POST /wholesaler/products/{id}/submit` (admin tomoni fe-25 §9 bilan bir xil). Backend bilmasa — qoralama qurilmada qoladi.

## 5. Taklif formasidagi narx hisobi — `GET /wholesaler/products/pricing-preview`

`GET /wholesaler/products/{id}/pricing` faqat yaratilgan mahsulot uchun. Taklif formasida (optovik-taklif «Narx») optovik
bazaviy narx, og'irlik va kategoriyani kiritganda tizim hisobini **yuborishdan oldin** ko'rishi kerak.

```
GET /api/v1/wholesaler/products/pricing-preview?basePrice=140000&weightGrams=450&categoryId=5
→ 200 { "productId": null, "basePrice": 140000, "affiliateFee": null,
        "calculation": { …/pricing dagi kabi, recommendedBaseExact siz…, "deliveryMode": "PARTIAL" },
        "evaluation": { …maxAffiliateFee siz… } | null, "approvedPrice": null, "priceStatus": null }
```

- `basePrice`, `weightGrams` — musbat butun (aks holda 400); `categoryId` — kategoriya qatlami (narx siyosati) uchun.
- `calculation.deliveryMode` — kategoriya/global yetkazish rejimi. Optovik javobida `params` yo'q, shuning uchun hozir
  rejim hisobdan chiqariladi (ko'rinadigan yetkazish 0 → «bepul», yashirilgan 0 → «alohida», aks holda «qisman»); maydon
  kelsa — shu ishlatiladi (`/pricing` javobida ham).

**Frontend hozir:** 404 — qayta urinilmaydi, forma «Narx yuborilgach hisoblanadi» deydi.

## 6. Postavkalar — optovik amallari va maydonlar

### 6.1 «Jo'natdim» — `POST /wholesaler/shipments/{id}/in-transit`

Backendda «Yo'lda» ni faqat admin/omborchi belgilaydi (`/admin/inventory/shipments/{id}/in-transit`). Optovik tovarni
jo'natganini o'zi bildiradi (optovik-postavka-karta): `DECLARED` → `IN_TRANSIT`, takror bosish xavfsiz (`IN_TRANSIT` → 200).
Boshqa holat — 409. Javob — postavka (§6.6 maydonlari bilan).

### 6.2 Bekor qilish — `POST /wholesaler/shipments/{id}/cancel {reason}`

Qabulgacha (`DECLARED`, `IN_TRANSIT`) optovik arizani bekor qiladi; sabab majburiy (400 `details: [{field: 'reason'}]`).
Qabul qilingan — 409. Natija: `status: CANCELLED`, `cancelReason`, `cancelledAt`.

`CANCELLED` holati ro'yxat filtri (`status=CANCELLED`) va `counts.CANCELLED` da ham. Ombor ro'yxatida bekor qilingan
ariza «kutilmoqda» ga tushmaydi.

### 6.3 Tahrirlash — `PATCH /wholesaler/shipments/{id}`

Faqat `DECLARED` (hali jo'natilmagan) ariza; tana `POST` bilan bir xil (`expectedAt`, `note`, `items` — to'liq ro'yxat
o'rniga qo'yiladi), qoidalar ham bir xil (§0, §6.4). Boshqa holat — 409.

### 6.4 Yaratish (`POST /wholesaler/shipments`) — qo'shimcha qoidalar

| Taklif | Nima uchun | Hozir |
|---|---|---|
| qatorda `batch` (≤ 64) va `expiryDate` (`YYYY-MM-DD`) | OMB-3: muddati kuzatiladigan kategoriyada (`expiryTracked`) optovik partiya va yaroqlilik muddatini e'londa yozadi; kelish kunida muddatga 60 kundan kam qolsa — forma ogohlantiradi (qabul qilinadi, lekin sotuvga chiqmaydi) | `DeclareInboundItemDto` da faqat `productId`, `quantity`; `forbidNonWhitelisted` — shuning uchun frontend bu maydonlarni **faqat muddatli qatorda** yuboradi. Muddatli mahsulot bo'lmasa so'rov o'zgarmaydi |
| `expectedAt` bugundan (Toshkent) oldin — 400 `details: [{field: 'expectedAt', message: 'Kelish sanasi bugundan oldin bo‘lmaydi'}]` | forma o'tgan sanani bermaydi, server ham tekshirsin | backend faqat formatni tekshiradi |
| `OUT_OF_STOCK` mahsulotga ham postavka | qoldig'i tugagan sotuvdagi mahsulot (BE-25) — aynan postavka kerak bo'lgan holat | backend faqat `ACTIVE` ni qabul qiladi; frontend `OUT_OF_STOCK` ni tasdiqlangan deb ro'yxatda beradi — server rad etsa xato matni ko'rsatiladi |

Xato matni (400) qaysi mahsulot ekanini aytadi — forma uni ko'rsatadi va mahsulotlar ro'yxatini yangilaydi.

### 6.5 Qabul aktiga e'tiroz — `POST /wholesaler/shipments/{id}/disputes`

Qabul (farq) aktidagi songa optovik e'tiroz bildiradi (optovik-postavka-karta «E'tiroz»): `multipart/form-data` —
`text` (1…1000 belgi, majburiy) va `files` (0…5 ta JPG, PNG yoki PDF, har biri 10 MB gacha).

```
POST /api/v1/wholesaler/shipments/98/disputes   (multipart: text, files[])
→ 201 { "id": "E-98", "text": "…", "createdAt": "…", "attachments": [{ "name": "rasm-1.jpg" }], "answer": null }
```

- Faqat `RECEIVED` yoki `DISCREPANCY` — aks holda 409 «E’tiroz faqat qabul aktiga bildiriladi».
- Bitta akt — bitta e'tiroz: ikkinchisi 409 «Bu aktga e’tiroz allaqachon yuborilgan».
- Matn bo'sh/uzun — 400 `details: [{field: 'text'}]`; fayl turi/hajmi/soni — 400.
- Javobni admin beradi (admin e'tirozlar oynasi — FE-26 dan keyin): `answer {text, author {id, name, role}, at,
  attachments [{name}], actChanged}` — «Akt o'zgarmaydi: …» yoki akt sonlari yangilandi.

**Frontend hozir:** 404/405 — «Bu amal hali ishlamaydi — admin bilan bog'laning» matni; karta e'tirozsiz ishlaydi.

### 6.6 Ro'yxat va karta maydonlari (`GET /wholesaler/shipments`, `GET /wholesaler/shipments/{id}`)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `inTransitAt`, `inTransitBy {id, name, role}` | bosqichlar: «Jo'natildi · vaqt · kim» (optovik yoki admin) | bosqich vaqti «—» |
| `receivingStartedAt`, `receivingBy` | omborchi sanashni boshlagan (holat hali `DECLARED`/`IN_TRANSIT`): ro'yxatda «keldi, hozir sanalmoqda», formada «P-0112 bilan 100 dona qabulda»; qabul tugagach `null` | «kutilmoqda» |
| `actAt` | akt tuzilgan vaqt | `receivedAt` |
| `defectReturn {actNumber, actAt, status: AWAITING_SIGNATURE\|SIGNED\|HANDED_OVER, totalQuantity, otherItems [{productName, quantity}]}` | brakni optovikka topshirish akti (OT-…), shu postavka braki va qaytgan tovar braki bitta aktda | brak qatori ma'lumotsiz |
| `dispute` (§6.5 shakli) | e'tiroz va admin javobi | e'tiroz bo'limida faqat «E'tiroz bildirish» |
| `cancelReason`, `cancelledAt` | §6.2 | — |

Shaxs maydoni obyekt (`{id, name, role}`) yoki tekis (`inTransitBy`, `inTransitByName`, `inTransitByRole`) bo'lishi mumkin —
frontend ikkalasini o'qiydi.

## 7. Mahsulot kartasi — sotuv va qaytganlar

### `GET /wholesaler/products/{id}/sales?from=YYYY-MM-DD&to=YYYY-MM-DD`

Optovik-mahsulot-karta «Sotuv» bloki (davr tanlovi). `from ≤ to`, aks holda 400. Boshqa optovik mahsuloti — 403.

```json
{ "from": "2027-01-08", "to": "2027-01-14", "orders": 42, "delivered": 31, "refused": 6, "saleRate": 84,
  "inProgress": { "warehouse": 3, "transit": 2 }, "cancelled": 1,
  "credited": { "amount": 4200000, "units": 30, "unitPrice": 140000, "reversedOrders": ["L-1031"] },
  "lifetime": { "units": 187, "amount": 26180000 } }
```

`orders` — tasdiqlangan lid; `saleRate` — yetkazilgan ÷ (yetkazilgan + rad), buyurtma yo'q bo'lsa `null`; `credited` —
davrda optovikka yozilgan (dona × bazaviy narx) va keyin qaytarilgan buyurtmalar.

### `GET /wholesaler/products/{id}/returns`

«Qaytganlar» bloki — hozirgi holat, eng yangisi tepada:

```json
{ "items": [{ "state": "SORTING", "orders": ["L-1102"], "at": "…", "quantity": 1, "amount": null }], "defective": 2 }
```

`state`: `RESTOCKED` (omborga qaytdi, sotuvda), `SORTING` (omborda saralanmoqda), `AT_COURIER` (Elchi'da), `REFUNDED`
(mijoz qaytardi — teskari yozuv, `amount`).

### Mahsulot maydoni `maxSalePrice`

Sotuvchi ustama bilan qo'ya oladigan eng yuqori narx — kartada «Sotuvchi … so‘mgacha oshirishi mumkin».

**Frontend hozir:** ikkala yo'l 404 — qayta urinilmaydi; «Sotuv» bloki faqat panel raqamlari bilan (pilotdan yetkazilgan,
mijozga yo'lda), «Qaytganlar» ko'rinmaydi; `maxSalePrice` kelmasa izoh chiqmaydi.

## 8. Partiyalar — `GET /wholesaler/stock/lots?productId=`

Partiya = qabul qilingan postavka qatori (optovik-qoldiq «Partiyalar», mahsulot kartasi «Partiyalar» va muddat banneri).

```json
{ "items": [{
  "id": "120-2", "number": "P-0120-2", "shipmentId": "120", "productId": "511", "productName": "Vitamin kompleksi",
  "receivedAt": "…", "declared": 60, "received": 60, "defective": 0, "onHand": 60,
  "status": "WITHDRAWN", "expiryDate": "2027-02-02", "daysLeft": 50, "saleUntil": "2026-12-04", "cell": "D-01-2",
  "expiryWarning": false } ] }
```

- `status`: `COUNTING` (sanalmoqda), `ON_SALE`, `WITHDRAWN` (muddatiga < 60 kun — sotuvdan chiqarilgan, OMB-3), `EMPTY`.
- `expiryDate`, `daysLeft` (Toshkent bugungi kunidan), `saleUntil` (muddat − 60 kun) — faqat muddati kuzatiladigan
  kategoriyada, aks holda `null`.
- `expiryWarning` — sotuvda, lekin `saleUntil` yaqin (taklif: 14 kun; xabar kuni — [TZ'da yo'q]).
- Qoldiq eski partiyadan chiqadi (FEFO/FIFO) — `onHand` shunga ko'ra; ombor `GET /admin/inventory/lots` bilan bir xil manba.

**Frontend hozir:** 404 — partiya qatorlari va muddat banneri ko'rsatilmaydi.

## 9. Qoldiq sahifasi — harakatlar, brak, jarayon, qaytarib olish, aktlar

### `GET /wholesaler/stock/movements?from&to&type&productId`

Harakatlar jurnali (davr — Toshkent kunlari, ikkalasi ham kiradi; `from ≤ to`, aks holda 400), yangisi tepada:

```json
{ "items": [{
    "id": "…", "at": "…", "type": "SHIPPED", "productId": "501", "productName": "Simsiz quloqchinlar",
    "quantity": -12, "onHand": 88, "reserved": 3, "lotNumber": "P-0110",
    "source": { "kind": "HANDOVER", "id": "T-0042", "number": "T-0042" },
    "act": { "kind": "HANDOVER", "id": "T-0042", "number": "T-0042" } }],
  "handover": { "last": { "number": "T-0042", "at": "…", "quantity": 12, "parcels": 12 }, "openNumber": "T-0043" } }
```

- `type`: `RECEIVED` (kirim), `RESERVED` (buyurtma tasdiqlandi), `RELEASED` (band bo'shadi), `SHIPPED` (Elchi'ga topshirildi),
  `RETURNED`, `DEFECT`, `WRITTEN_OFF`. `quantity` ishorali; `onHand`/`reserved` — harakatdan keyin.
- `source.kind`: `SHIPMENT` (P-…), `ORDER` (L-…), `RETURN` (L-…), `HANDOVER` (T-…), `ADJUSTMENT`; `act.kind`: `RECEIVING`,
  `DEFECT` (BA-…), `HANDOVER` (T-…).
- `handover` — oxirgi topshirish akti va bugungi ochiq akt (chiqim akt yopilganda yoziladi).

### `GET /wholesaler/stock/defects`

Hali optovikka qaytarilmagan brak va topshirish akti:

```json
{ "items": [{ "id": "…", "productId": "503", "productName": "Bolalar termos shishasi", "quantity": 2,
              "origin": "RECEIVING", "shipmentId": "98", "shipmentNumber": "P-0098", "orderNumber": null,
              "act": null, "at": "…", "comment": "2 ta shishaning qopqog‘i singan" }],
  "returnAct": { "id": "OT-0001", "number": "OT-0001", "readyAt": "…", "quantity": 4 } }
```

`origin: RETURN` — qaytgan posilkadan saralashda (`orderNumber`, brak akti `act {id, number}` BA-…). `returnAct` — tayyor
topshirish akti: vakil imzolagach brak qoldiqdan chiqadi.

### `GET /wholesaler/stock/in-progress`

```json
{ "returning": [{ "productId": "501", "sorting": 3, "atCourier": 2 }],
  "receiving": [{ "shipmentId": "112", "number": "P-0112", "productId": "501", "productName": "…", "declared": 100, "counted": 98, "defective": 2 }],
  "reservedOrders": [{ "productId": "504", "orders": ["L-1232"] }] }
```

Mijoz olmagan posilkalar (omborda saralanmoqda / Elchi'da), hozir sanalayotgan postavkalar (qabul yakunlanmagan) va bandni
ushlagan buyurtmalar («mavjud 0» banneri: «u ham bandda (L-1232)»).

### `POST /wholesaler/stock/lots/{id}/return-request`

Muddati sabab sotuvdan chiqqan yoki muddati yaqin partiyani qaytarib olish so'rovi (optovik-qoldiq 1.3/1.4, mahsulot kartasi
muddat banneri). Faqat faol optovik.

```json
POST /api/v1/wholesaler/stock/lots/120-2/return-request
{ "quantity": 60, "comment": "Keyingi hafta olib ketamiz" }
→ 201 { "id": "RR-0001", "lotId": "120-2", "quantity": 60, "status": "REQUESTED", "createdAt": "…", "comment": "…" }
```

- `quantity` — butun 1…`onHand` (400); `comment` — ixtiyoriy, 500 belgigacha.
- Partiya yo'q — 404; qoldiqsiz — 409 «Partiyada qoldiq yo‘q»; ochiq so'rov bor — 409.
- Olib ketish kuni va akt — admin bilan (admin oynasi — FE-18 «ombor-optovikka»).

### `GET /wholesaler/stock/acts/{id}.pdf`

Brak akti (BA-…), brakni topshirish akti (OT-…) va kuryerga topshirish akti (T-…) — `Content-Disposition` bilan PDF;
boshqa optovik akti yoki yo'q — 404.

**Frontend hozir:** har bir yo'l 404 — qayta urinilmaydi, blok yashiriladi yoki KPI «—» bilan qoladi; so'rov oynasi
«Bu amal hali ishlamaydi» matnini ko'rsatadi.

## 10. Profil — rekvizit, bank va kirish raqamini o'zgartirish

BE-30 da optovik o'z rekvizitini o'zgartira olmaydi («Qamrovda yo'q», 4-savol). Taklif: kabinetdan **so'rov** yuboriladi,
admin tasdiqlaydi (admin tomoni — fe-25 §8); tasdiqlanguncha eskisi amal qiladi.

### Rekvizitlar — `POST /wholesaler/profile/requisites-change`, `DELETE …/requisites-change/{id}`

```json
POST { "name": "Namuna Savdo MChJ", "directorName": "Karimov Aziz", "address": "Toshkent, …", "documentId": "D-17" }
→ 201 { "id": "RQ-1", "name": "…", "directorName": "…", "address": "…" | null, "fileName": "guvohnoma.pdf" | null,
        "requestedAt": "…", "status": "PENDING", "note": null }
```

- `name`, `directorName` majburiy; `address`, `documentId` (asos hujjat — oldin `POST /wholesaler/documents` bilan yuklangan
  o'z yopiq hujjati) ixtiyoriy. Hujjat topilmasa — 400 `details: [{field: 'documentId'}]`.
- STIR o'zgarmaydi: tanada `tin` — 400 (boshqa STIR — yangi ariza).
- Ochiq (`PENDING`) so'rov bor — 409. `DELETE` — o'z ochiq so'rovini qaytarib olish (`{id}`), yo'q — 404.

### Bank hisobi — `POST /wholesaler/profile/bank-change`, `POST …/bank-change/{id}/confirm`, `DELETE …/bank-change/{id}`

Ikki qadam: yangi hisob + bank xati → kirish raqamiga SMS kod → tasdiq.

```json
POST /bank-change { "bankName": "…", "bankMfo": "00873", "bankAccount": "20208000405128739001", "documentId": "D-18" }
→ 201 { "requestId": "BC-1", "sentTo": "+998900000002", "expiresAt": "…(5 daqiqa)" }

POST /bank-change/BC-1/confirm { "code": "123456" }
→ 201 { "id": "BC-1", "bankName": "…", "bankMfo": "…", "bankAccount": "…", "file": { "id": "D-18", "fileName": "bank-xati.pdf" },
        "fileName": "bank-xati.pdf", "requestedAt": "…", "status": "PENDING", "note": null }
```

- MFO 5 raqam, hisob 20 raqam; hozirgi hisob bilan bir xil — 400; bank xati (`documentId`) majburiy.
- Ochiq so'rov bor — 409. Kod: noto'g'ri — 400 `INVALID_CODE`, muddati o'tgan — 410 `CODE_EXPIRED` (kirish kodi bilan
  bir xil). Tasdiqlanguncha o'tkazma eski hisobga.

### Kirish raqami — `POST /wholesaler/profile/phone-change`, `POST …/phone-change/{id}/confirm`

```json
POST /phone-change { "phone": "+998901234567" }  → 201 { "requestId": "PC-1", "sentTo": "+998901234567", "expiresAt": "…" }
POST /phone-change/PC-1/confirm { "code": "123456" } → 200 { "phone": "+998901234567" }
```

Kod **yangi** raqamga (5 daqiqa); raqam `+998` va 9 raqam, hozirgisi bilan bir xil — 400. Tasdiqda raqam almashadi va
hamma sessiyalar yopiladi (qayta kirish kerak); `cabinet.phone` ham yangilanadi.

### `GET /wholesaler/profile` — qo'shimcha maydonlar

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `contractFile {fileName, uploadedAt, uploadedBy}` | qog'oz shartnoma skani (fe-25 §3) — «Shartnoma» bo'limida fayl | faqat raqam va sana |
| `requisitesChangeRequest` (yuqoridagi shakl) | «So'rov tekshiruvda» / «Rad etildi: «izoh»» banneri, «Qaytarib olish» | so'rov holati ko'rinmaydi |
| `bankChangeRequest {id, bankName, bankMfo, bankAccount, fileName \| file {id, fileName}, requestedAt, status, note}` | bank so'rovi banneri; `REJECTED` + `note` — rad etish sababi | — |

`APPROVED` so'rov frontendda ko'rsatilmaydi (yangi qiymat profilning o'zida). Bank xati va asos hujjat «Hujjatlar» ro'yxatida
ham chiqadi (oddiy KYC hujjat).

**Frontend hozir:** 404/405/501 — «Bu amal hali ishlamaydi — admin orqali o'zgartiriladi» xabari; profil o'zgarmaydi.

## Ochiq savollar

1. **«Jo'natdim» kim bosadi** (§6.1): optovikmi, adminmi yoki ikkalasi ham — TZ'da yo'q. Hozir ikkalasi (admin — ombor yo'li).
2. **Bekor qilish `IN_TRANSIT` da** (§6.2): yo'lda bo'lgan tovar bekor qilinsa ombor ogohlantiriladimi — [TZ'da yo'q].
3. **`OUT_OF_STOCK` ga postavka** (§6.4): backend ruxsat bermaguncha qoldig'i tugagan mahsulotga ariza 400 bilan qaytadi.
4. **Muddat ogohlantirishi kuni** (§8 `expiryWarning`): `saleUntil` dan necha kun oldin — taklif 14, TZ'da yo'q.
5. **Rad etilgan rekvizit/bank so'rovi** (§10): rad etilgan so'rov optovik yopguncha (`DELETE`) profilda qoladimi yoki
   yangi so'rov yuborilganda almashadimi — frontend ikkalasini ko'taradi (`REJECTED` + `note` banneri, yangi so'rov ochiq).
6. **E'tiroz javobi** (§6.5): akt o'zgarsa (`actChanged`) yangi akt PDF raqami saqlanadimi yoki o'sha akt yangilanadimi.
