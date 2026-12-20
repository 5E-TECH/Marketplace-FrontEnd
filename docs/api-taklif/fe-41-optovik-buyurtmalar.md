# FE-41: optovik «Buyurtmalar» va «Qaytgan tovar va brak» — API va taklif

**Holat:** frontend backend `dev` (be908a7) dagi BE-25 / BE-30 yo'llariga ulangan: KPI, «Sotuv hisoboti», qaytganlar,
brak, brak akti PDF va panel sonlari — server hisobi. Optovikning **buyurtmalar ro'yxati**, **buyurtma holat tarixi va pul
yozuvlari**, **brakni topshirish aktlari** va **brak rasmlari** backendda yo'q — quyida taklif (§1–§4). Yo'l bo'lmasa
(404 «Cannot GET …») sahifa «… server hali bermaydi» deydi: soxta qator chiqmaydi, dizayndagi bloklar (filtrlar, KPI,
tablar, izoh) joyida qoladi.

Mock — `src/mocks/handlers/wholesalerOrders.ts`, `src/mocks/fixtures/wholesalerOrders.ts` (buyurtmalar ombori — taklif
ro'yxati va `/sales` mocki bitta manbadan: 7 kunlik davr dizayndagi 102 / 63 / 27 / 70% / 8 680 000 ni beradi, butun
davr — panel «Sotilgan» bilan bir xil). Mock tekshiruvlari backend tartibida: avval `status`, keyin sana, davr, sahifa,
mahsulot (404 / 403), xato tanasi `{statusCode, message, errorCode, details[]}`.

Dizayn: `optovik-buyurtmalar` (`.planshet`, `.mobil`, `.holatlar`, №242) va E-Optovik-Tolovlar «Sotuv hisoboti».
`optovik-qaytganlar` (№246) **chizilmagan** — mavjud taxtalar (optovik-buyurtmalar, optovik-qoldiq, ombor-optovikka)
naqshidan qurilgan; mazmuni — sahifalar-ro'yxati 340-qator. TZ: 6.9 OPT-3.

Endpointlar ro'yxati — `contract/pending-endpoints.json` («fe-41 §N»); backend qo'shgach `npm run api:sync` va ro'yxatdan
o'chiriladi (`npm run contract:check` eslatadi).

**Mijoz ma'lumoti:** hamma javobda mijoz ismi, telefoni, manzili (tuman, ko'cha, mo'ljal) **bo'lmasligi** kerak — faqat
viloyat (SOATO kodi va nomi). Bu karta talabi («mijoz raqami va manzili yo'q»).

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Mahsulotlar | `GET /wholesaler/products?page&limit` | `ACTIVE`, `OUT_OF_STOCK`, `ARCHIVED` — filtr, KPI va hisobot qatorlari |
| Sotuv | `GET /wholesaler/products/{id}/sales?from&to` | KPI «Sizga yozildi / Yetkazilgan / Mijoz olmadi» va «Sotuv hisoboti»: mahsulotlar va ≤ 366 kunlik bo'laklar yig'indisi; «Barchasi» — birinchi mahsulot kunidan |
| Qaytishlar | `GET /wholesaler/products/{id}/returns` | «Qaytgan tovar va brak»: Elchi'da, saralanmoqda, omborga qaytdi, mijoz qaytardi (oxirgi 30 kun) |
| Brak | `GET /wholesaler/stock/defects` | qabulda va qaytgan posilkadan brak, izoh, brak akti (BA-…) |
| Jarayonda | `GET /wholesaler/stock/in-progress` | KPI «Qaytmoqda»: Elchi'da + omborda saralanmoqda |
| Panel | `GET /wholesaler/dashboard` | KPI «Qaytgan», «Brak» — panel bilan bir xil (OPT-3) |
| Brak akti PDF | `GET /wholesaler/stock/acts/{BA-…}.pdf` | qaytgan posilka brak akti; qabuldagi brak — `GET /wholesaler/shipments/{id}/act.pdf` |
| Viloyatlar | `GET /regions/tree` | «Viloyat» filtri (SOATO) |

Backend qoidalari (frontend shunga moslangan): `sales` kogortasi — davrda **tasdiqlangan** buyurtmalar, hozirgi holati
bo'yicha; `delivered` ichida `RETURN_REQUESTED` va rad etilmagan qaytish yo'li ham bor; `credited` — davrda yetkazilgan,
keyin teskari yozilganlarsiz (`reversedOrders`); `lifetime` — panel `sold` bilan bir xil. «Sotuv hisoboti» ustunlari:
Jo'natildi = `delivered + refused + inProgress.warehouse + inProgress.transit` (bekor qilinmaganlari), Yo'lda =
`warehouse + transit`, Sotilish = `saleRate`. Sotuv **viloyat kesimida yo'q** — viloyat filtri tanlansa KPI «—» va
«viloyat kesimidagi hisobni server hali bermaydi» (§5).

## 1. Buyurtmalar ro'yxati — `GET /wholesaler/orders`

«Buyurtmalar» jadvali (optovik-buyurtmalar): optovik tovari bor buyurtmalar, holat o'zgargan vaqti bo'yicha yangisi
tepada. Ko'p tovarli buyurtmada (FE-29) faqat shu optovikning qatorlari. Backendda yo'q — BE-61 (`lead_orders` +
`lead_order_items`, `ledger`).

So'rov (hammasi ixtiyoriy):

| Parametr | Qiymat | Tekshiruv |
|---|---|---|
| `status` | `WAREHOUSE` (CONFIRMED, PICKING, PACKED), `TRANSIT` (HANDED_TO_ELCHI, IN_TRANSIT), `DELIVERED` (DELIVERED, REMITTED, SETTLED), `RETURN` (RETURN_REQUESTED, REFUSED, RETURNING, RETURNED_GRADED), `CANCELLED`; bo'lmasa — hammasi | boshqa qiymat — 400 `details[{field:"status"}]` |
| `search` | buyurtma raqami (`L-1276`, `1276`) | — |
| `productId` | o'z mahsuloti | yo'q — 404 `NOT_FOUND`, boshqa optovikniki — 403 `FORBIDDEN` (`/sales` kabi) |
| `regionCode` | viloyat SOATO kodi | — |
| `from`, `to` | `YYYY-MM-DD`, **tasdiqlangan** kun (Toshkent) — `/sales` kogortasi bilan bir xil | format — 400; `from > to` — 400 |
| `page`, `limit` | standart 1 va 10; `limit` 1…100 | 400 |

Javob:

```json
{
  "items": [
    {
      "id": "1276",
      "number": "L-1276",
      "confirmedAt": "2027-01-14T08:55:00.000Z",
      "regionCode": "1706",
      "regionName": "Buxoro viloyati",
      "lines": [{ "productId": "501", "productName": "Simsiz quloqchinlar", "quantity": 1, "unitPrice": 140000 }],
      "status": "PICKING",
      "statusAt": "2027-01-14T09:36:00.000Z",
      "grade": null,
      "money": { "state": "PENDING", "amount": 0 }
    }
  ],
  "total": 102,
  "page": 1,
  "limit": 10,
  "counts": { "ALL": 102, "WAREHOUSE": 8, "TRANSIT": 3, "DELIVERED": 61, "RETURN": 29, "CANCELLED": 1 },
  "returnCounts": { "RETURN_REQUESTED": 2, "REFUSED": 2, "RETURNING": 4, "RETURNED_GRADED": 21 }
}
```

- `counts` — `status` dan boshqa filtrlar bilan (tablar soni); `returnCounts` — «Qaytish» tabi tarkibi (jadval izohi),
  dizayndagi guruhlar bo'yicha: `REFUSED` — **bugun** (Toshkent kuni) rad etilgan, hali Elchi'da; `RETURNING` — oldingi
  kunlarda rad etilib Elchi'da turgani + omborda saralanayotgani («Qaytmoqda · Elchi’da · 13.01 dan», «omborda 14:21 ·
  saralanmoqda»). Qator `status` i o'zgarmaydi (`REFUSED`) — frontend nishonni ham shu qoida bilan ko'rsatadi.
- `grade` — `RETURNED_GRADED` da `{sellable, defective}` (saralash natijasi: «yaroqli, omborga» / «brak»), boshqasida `null`.
- `money.state`: `PENDING` (yetkazilmagan — «yetkazilgach yoziladi»), `NONE` (bekor, mijoz olmadi — «yozilmaydi»),
  yetkazilgach — `ledger` yozuvi holati `HELD` | `PAYABLE` | `PAID` | `REVERSED` (fe-24 §1 bilan bir xil). `amount` —
  ishorali: sotuv `+quantity × unitPrice`, teskari `−…`; `PENDING`/`NONE` — 0. Summa moliya yozuvi bilan bir xil
  bo'lishi kerak (TC4).
- Boshqa optovikning buyurtmasi ro'yxatga **kirmaydi** (TC5).

## 2. Buyurtma — `GET /wholesaler/orders/{id}`

Holat tarixi va pul yozuvlari oynasi (optovik-buyurtmalar.holatlar 2.1/2.2; telefonda — sahifa 3.1). §1 qatori +:

```json
{
  "id": "912", "number": "L-0912", "status": "RETURN_REQUESTED", "statusAt": "2027-01-14T06:42:00.000Z",
  "history": [
    { "status": "CONFIRMED", "at": "2027-01-09T05:20:00.000Z" },
    { "status": "DELIVERED", "at": "2027-01-10T09:30:00.000Z" },
    { "status": "REMITTED", "at": "2027-01-11T11:05:00.000Z" },
    { "status": "RETURN_REQUESTED", "at": "2027-01-14T06:42:00.000Z" }
  ],
  "entries": [
    { "id": "E-1", "kind": "SALE", "amount": 140000, "quantity": 1, "unitPrice": 140000, "state": "PAYABLE", "at": "2027-01-10T09:30:00.000Z", "settlementNumber": null },
    { "id": "E-2", "kind": "REVERSAL", "amount": -140000, "quantity": -1, "unitPrice": 140000, "state": "REVERSED", "at": "2027-01-14T06:42:00.000Z", "settlementNumber": null }
  ],
  "nextSettlementDate": "2027-01-18",
  "returnWindowDays": 10
}
```

- `history` — `lead_order_status_history` dan faqat holat va vaqt (kim o'zgartirgani, izoh, operator — **yo'q**).
- `entries` — shu buyurtma bo'yicha optovik `ledger` yozuvlari; `settlementNumber` — kirgan akt-sverka (`AS-…`).
- `nextSettlementDate`, `returnWindowDays` — oynadagi izoh uchun («keyingisi 18.01.2027», «qaytarish muddati 10 kun»).
- Yo'q yoki boshqa optovikniki — 404 `errorCode: "ORDER_NOT_FOUND"` (borligi bilinmaydi). Bu kod yo'lning o'zi yo'qligidan
  (404 `NOT_FOUND` «Cannot GET …») farqlanadi: birinchisida «Buyurtma topilmadi», ikkinchisida «server hali bermaydi».

## 3. Brakni topshirish aktlari — `GET /wholesaler/stock/return-acts`

«Qaytgan tovar va brak» → «Olib ketildi» tabi: ombor tayyorlagan OT-… aktlari (fe-18 §5 — ombor tomoni), optovik
ko'rinishi. `stock/defects` → `returnAct` hozir doim `null`.

```json
{
  "items": [
    {
      "id": "OT-0001", "number": "OT-0001", "status": "READY", "readyAt": "2027-01-14T06:00:00.000Z", "signedAt": null,
      "quantity": 4,
      "lines": [
        { "defectId": "DF-0098", "productId": "504", "productName": "Bolalar termos shishasi", "quantity": 2, "origin": "RECEIVING", "basis": "P-0098", "orderNumber": null },
        { "defectId": "DF-0041", "productId": "502", "productName": "Oshxona tarozisi", "quantity": 1, "origin": "RETURN", "basis": "BA-0041", "orderNumber": "L-1012" }
      ]
    }
  ]
}
```

- `status`: `READY` (vakil imzosi kutilmoqda) | `SIGNED` (ikki imzo — brak qoldiqdan chiqdi, «olib ketildi»).
- PDF — mavjud `GET /wholesaler/stock/acts/{OT-…}.pdf` (hozir `OT-` uchun 404 — BA-/T- ishlaydi).
- Faqat o'z aktlari.

## 4. Brak rasmlari — `stock/defects` qatoriga `photos`

Brak oynasi «sabab va rasm» (sahifalar-ro'yxati 340): omborchi saralashda olgan rasmlar (fe-18 §3.3 yuklash taklifi).

```json
{ "id": "RET-2", "…": "…", "comment": "2 ta soat ekrani singan", "photos": ["https://…/defects/RET-2/1.jpg"] }
```

Maydon bo'lmasa — oynada «rasmlarni server hali bermaydi»; bo'sh massiv — «rasm yo'q».

## 5. Sotuv viloyat kesimida (ixtiyoriy)

`GET /wholesaler/products/{id}/sales` ga ixtiyoriy `regionCode` (yoki §1 javobiga `summary {delivered, refused,
credited}`) — viloyat filtri tanlanganda KPI ham shu viloyat bo'yicha bo'lishi uchun. Hozir viloyat tanlansa KPI «—».

## 6. Ochiq savollar

- §1 da davr «tasdiqlangan kun» bo'yicha (`/sales` kogortasi bilan bir xil sonlar uchun). Dizayn «Davr» ni shunday deb
  olindi; boshqacha bo'lsa (holat o'zgargan kun) — `counts` ham shunga mos bo'lishi kerak.
- Dizayndagi «Qaytish — 29 ta: … qaytib keldi 21» va panel «Qaytgan 5» turli ta'rif: «Qaytib keldi» — davrda tasdiqlangan
  va saralangan buyurtmalar, panel «Qaytgan» — pilot boshidan omborga qaytgan dona. Frontend ikkalasini serverdan oladi.
- «Barchasi» davrida «Sizga yozildi» — `/sales` dagi `lifetime` (panel `stockTotals.sold` va `money` held + payable + paid
  bilan bir xil, OPT-3 / TC4). Kogorta `credited` ning pilot boshidan yig'indisi undan farq qiladi: lokal bazada 1-mahsulot
  — `credited` 5 dona / 600 000, `lifetime` 6 dona / 720 000 = panel «Sotilgan 6» = moliya 720 000 (teskari L-13, L-8).
  Qaysi biri to'g'ri ekanini backend aniqlashtirsin; frontend «Barchasi» da `lifetime` ni, qolgan davrlarda `credited` ni
  ko'rsatadi.
