# FE-41: optovik «Buyurtmalar» va «Qaytgan tovar va brak» — API va taklif

**Holat:** frontend backend `dev` **b0e9ab7** ga ulangan. BE-61 qo'shdi: `GET /wholesaler/orders` (buyurtmalar ro'yxati)
va `GET /wholesaler/returns` (qaytgan posilkalar + OT-aktlar). KPI, «Sotuv hisoboti», brak, brak akti PDF va panel sonlari —
BE-25 / BE-30. Backendda hali yo'q: **buyurtma holat tarixi va pul yozuvlari** (§2), ro'yxatdagi bir nechta maydon va
parametr (§1.2), OT-akt qatorlari (§3), **brak rasmlari** (§4), viloyat kesimidagi sotuv (§5). Yo'q narsa uchun sahifa
soxta son chiqarmaydi: dizayn bloki joyida qoladi, mavjud ma'lumotdan to'ldiriladi yoki qisqa izoh beradi.

Mock — `src/mocks/handlers/wholesalerOrders.ts`, `src/mocks/fixtures/wholesalerOrders.ts`: BE-61 bilan aynan bir xil
(qator — buyurtma × mahsulot, tab qoidasi, `counts`/`units`, tartib `created_at DESC, order_id DESC, product_id`,
tekshiruv xatolari gateway formatida). Buyurtmalar ombori `/sales` mocki bilan bitta manba: 7 kunlik davr dizayndagi
102 / 8 / 3 / 62 / 27 / 1 / 1 ni beradi, butun davr — panel «Sotilgan» bilan bir xil.

Dizayn: `optovik-buyurtmalar` (`.planshet`, `.mobil`, `.holatlar`, №242) va E-Optovik-Tolovlar «Sotuv hisoboti».
`optovik-qaytganlar` (№246) **chizilmagan** — mavjud taxtalar (optovik-buyurtmalar, optovik-qoldiq, ombor-optovikka)
naqshidan qurilgan; mazmuni — sahifalar-ro'yxati 340-qator. TZ: 6.9 OPT-3.

Endpointlar ro'yxati — `contract/pending-endpoints.json` («fe-41 §N»). Parametr va maydon takliflari (§1.2, §3) yo'l
emas — kontrakt tekshiruvi ularni bilmaydi, shu hujjatda.

**Mijoz ma'lumoti:** hamma javobda mijoz ismi, telefoni, manzili (tuman, ko'cha, mo'ljal) **yo'q** — faqat viloyat nomi
(BE-61 shunday). Bu karta talabi («mijoz raqami va manzili yo'q»).

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Buyurtmalar | `GET /wholesaler/orders?status&productId&from&to&page&limit` | jadval, tablar soni (`counts`), telefon «Yana 10 ta» |
| Qaytganlar | `GET /wholesaler/returns?kind&productId&page&limit` | «Hammasi / Mijoz olmadi / Mijoz qaytardi» tablari, saralash natijasi, brak akti, OT-aktlar («Olib ketildi») |
| Mahsulotlar | `GET /wholesaler/products?page&limit` | `ACTIVE`, `OUT_OF_STOCK`, `ARCHIVED` — filtr, KPI va hisobot qatorlari |
| Sotuv | `GET /wholesaler/products/{id}/sales?from&to` | KPI «Sizga yozildi / Yetkazilgan / Mijoz olmadi» va «Sotuv hisoboti»: mahsulotlar va ≤ 366 kunlik bo'laklar yig'indisi; «Barchasi» — birinchi mahsulot kunidan |
| Brak | `GET /wholesaler/stock/defects` | «Brak» tabi: qabulda va qaytgan posilkadan brak, izoh, brak akti (BA-…), imzo kutayotgan OT-akt |
| Jarayonda | `GET /wholesaler/stock/in-progress` | KPI «Qaytmoqda»: Elchi'da + omborda saralanmoqda |
| Panel | `GET /wholesaler/dashboard` | KPI «Qaytgan», «Brak» — panel bilan bir xil (OPT-3) |
| Akt PDF | `GET /wholesaler/stock/acts/{BA-… / OT-…}.pdf` | qaytgan posilka brak akti, topshirish akti; qabuldagi brak — `GET /wholesaler/shipments/{id}/act.pdf` |
| Viloyatlar | `GET /regions/tree` | «Viloyat» filtri (nomi bo'yicha, §1.2) |

Backend qoidalari (frontend shunga moslangan):

- `/wholesaler/orders` tablari — hozirgi holat: `WAREHOUSE` (tasdiqlangan, yig'ilmoqda, qadoqlangan), `TRANSIT`
  (Elchi'ga topshirilgan, yo'lda), `DELIVERED` (yetkazildi, pul o'tkazildi, yopildi **va qaytarish so'ralgan**),
  `REFUSED` (mijoz olmadi: `REFUSED`, jurnalida `REFUSED` bor `RETURNING`/`RETURNED_GRADED`), `RETURNED` (yetkazilgandan
  keyin mijoz qaytardi: qaytish yo'lida, jurnalida `REFUSED` yo'q), `CANCELLED`. Dizayndagi bitta «Qaytish» tabi o'rniga
  ikki tab («Mijoz olmadi», «Mijoz qaytardi») — backend shunday ajratadi.
- `counts`, `units` — tabsiz, davr va mahsulot bo'yicha; `total` — tanlangan tab qatorlari. Davr — buyurtma yaratilgan
  (tasdiqlangan) Toshkent kuni, `/sales` kogortasi bilan bir xil: `/sales.delivered = counts.DELIVERED + counts.RETURNED`,
  `/sales.refused = counts.REFUSED`.
- `amount` — bazaviy narx × dona, **har qatorda** (omborda va bekorda ham); ma'nosi tabga bog'liq: frontend «Sizga»
  ustunida yetkazilganda «+summa · sizga yozildi», mijoz qaytarganda «−summa · teskari yozildi», omborda va yo'lda
  «yetkazilgach yoziladi», mijoz olmadi va bekorda «yozilmaydi» deb ko'rsatadi.
- `units.DELIVERED` (butun davr) = panel `stockTotals.sold`; `DELIVERED` qatorlari `amount` yig'indisi = panel `money`
  held + payable + paid (TC4, lokal bazada 6 dona / 720 000).
- Tekshiruv — gateway `ValidationPipe` (whitelist + forbidNonWhitelisted): ro'yxatda yo'q parametr (`search`,
  `regionCode`, `/returns` ga `status`) — 400 «property X should not exist»; maydon xatolari `message` massiv va
  `details[{field, error}]`; `from > to` — `message` matn. Frontend bunday parametr yubormaydi, `limit` ≤ 100.
- Boshqa optovik mahsuloti (`productId`) — 200, bo'sh ro'yxat (403 emas). Optovik yozuvi yo'q — 403.

## 1. Buyurtmalar ro'yxati — `GET /wholesaler/orders` (BE-61 — bor)

### 1.1 Frontend qanday ishlatadi

- Kompyuter va planshet: `status` (tab), `productId`, `from`, `to`, `page`, `limit=10`; Pager — `total` bo'yicha.
- Telefon «Yana 10 ta»: ketma-ket sahifalar (`page=1,2,…`, `limit=10`) — `limit` oshirilmaydi (100 chegarasi).
- Qidiruv (buyurtma raqami) va «Viloyat» filtri backendda yo'q (§1.2): ular tanlansa frontend `status` siz, `limit=100`
  bitta so'rov yuboradi; `total ≤ 100` bo'lsa qidiruv/viloyat va tab sonlari shu qatorlardan, ko'p bo'lsa — jadval
  o'rnida «davr yoki mahsulotni toraytiring» izohi, tab sonlari «—» (soxta son yo'q).
- Ko'p mahsulotli buyurtma (FE-29) — har mahsulot alohida qator (`orderId:productId`), bir xil raqam.

### 1.2 Taklif (BE-61 ga qo'shimcha)

| Nima | Taklif | Nega (dizayn) | Hozir frontendda |
|---|---|---|---|
| `search` | buyurtma raqami (`L-1276`, `1276`) — `orderNumber` bo'yicha | qidiruv maydoni (optovik-buyurtmalar) | `total ≤ 100` da sahifada, ko'p bo'lsa izoh |
| `regionCode` + qatorda `regionCode` | viloyat SOATO kodi bo'yicha filtr | «Viloyat» filtri | `regionName` (nom) bo'yicha sahifada, `total ≤ 100` |
| qatorda `statusAt` | holat o'zgargan vaqt | «Holat · o'zgardi» ustuni, telefon «… · o'zgardi 14:36» | ustun nomi «Holat», ostida holat izohi (vaqtsiz) |
| qatorda `money.state` | `HELD` / `PAYABLE` / `PAID` / `REVERSED` (fe-24 §1 yozuvi) | «Sizga» ustuni: «ushlab turilgan», «to'lanadigan» | «sizga yozildi» / «qaror kutilmoqda» / «teskari yozildi» |
| `statusCounts` | tanlangan tab ichida `orderStatus` bo'yicha soni | «Mijoz olmadi — 27 ta: Elchi'da 2 · qaytmoqda 2 · qaytib keldi 23» | tarkib faqat hamma qator bitta sahifada bo'lsa, aks holda faqat jami |

## 2. Buyurtma — `GET /wholesaler/orders/{id}` (taklif, backendda yo'q — 404 «Cannot GET»)

Holat tarixi va pul yozuvlari oynasi (optovik-buyurtmalar.holatlar 2.1/2.2; telefonda — sahifa 3.1). §1 qatori +:

```json
{
  "orderId": "912", "orderNumber": "L-912", "createdAt": "2027-01-09T05:20:00.000Z", "regionName": "Samarqand viloyati",
  "status": "RETURNED", "orderStatus": "RETURNED_GRADED", "statusAt": "2027-01-14T07:15:00.000Z",
  "lines": [{ "productId": "501", "productName": "Simsiz quloqchinlar", "quantity": 1, "unitPrice": 140000 }],
  "history": [
    { "status": "CONFIRMED", "at": "2027-01-09T05:20:00.000Z" },
    { "status": "DELIVERED", "at": "2027-01-10T09:30:00.000Z" },
    { "status": "REMITTED", "at": "2027-01-11T11:05:00.000Z" },
    { "status": "RETURN_REQUESTED", "at": "2027-01-14T06:42:00.000Z" },
    { "status": "RETURNING", "at": "2027-01-14T06:47:00.000Z" },
    { "status": "RETURNED_GRADED", "at": "2027-01-14T07:15:00.000Z" }
  ],
  "entries": [
    { "id": "E-1", "kind": "SALE", "amount": 140000, "quantity": 1, "unitPrice": 140000, "state": "PAYABLE", "at": "2027-01-10T09:30:00.000Z", "settlementNumber": null },
    { "id": "E-2", "kind": "REVERSAL", "amount": -140000, "quantity": -1, "unitPrice": 140000, "state": "REVERSED", "at": "2027-01-14T06:42:00.000Z", "settlementNumber": null }
  ],
  "nextSettlementDate": "2027-01-18",
  "returnWindowDays": 10
}
```

- `status` — §1 tabi, `orderStatus` — buyurtma holati (BE-61 qatori bilan bir xil nomlar); `lines` — buyurtmadagi
  optovikning hamma mahsulotlari (boshqa optovik qatori yo'q).
- `history` — `order_status_history` dan faqat qabul qilingan holat va vaqt (kim o'zgartirgani, izoh — **yo'q**).
- `entries` — shu buyurtma bo'yicha optovik `ledger` yozuvlari; `settlementNumber` — kirgan akt-sverka (`AS-…`).
- `nextSettlementDate`, `returnWindowDays` — oynadagi izoh uchun («keyingisi 18.01.2027», «qaytarish muddati 10 kun»).
- Yo'q yoki boshqa optovikniki — 404 `errorCode: "ORDER_NOT_FOUND"` (borligi bilinmaydi). Bu kod yo'lning o'zi yo'qligidan
  (404 `NOT_FOUND` «Cannot GET …») farqlanadi: birinchisida «Buyurtma topilmadi», ikkinchisida «server hali bermaydi» va
  oynada ro'yxat qatoridagi holat, summa va viloyat.

## 3. Qaytganlar — `GET /wholesaler/returns` (BE-61 — bor) va taklif

Frontend: «Hammasi / Mijoz olmadi / Mijoz qaytardi» — server `kind`, `counts`, sahifa (`limit=20`); qator — bosqich
(`AT_COURIER` — Elchi'da, `SORTING` — saralanmoqda, `SORTED` + `sorting` — omborga qaytdi / brak), brak akti
(`sorting.defectAct` → `stock/acts/{BA-…}.pdf`), mijoz qaytarganida teskari summa (`amount`). «Brak» tabi —
`stock/defects` (qabuldagi brak ham). «Olib ketildi» — `acts` dan `HANDED`, imzo kutayotgani — «Tayyor akt: OT-… ·
N dona». Avvalgi `GET /wholesaler/stock/return-acts` taklifi **o'rniga** shu javobdagi `acts` ishlatiladi (pending'dan
olib tashlandi).

Taklif:

| Nima | Taklif | Nega | Hozir frontendda |
|---|---|---|---|
| `search` | buyurtma, brak akti (BA-…) yoki OT-akt raqami | qidiruv maydoni | `total ≤ 100` da sahifada, ko'p bo'lsa izoh |
| `acts[].items` | akt qatorlari: `{productId, productName, quantity, kind: DEFECT / LOT_RETURN, basis}` | «Olib ketildi» jadvalida «Tovarlar» ustuni | qatorlar soni va brak / qaytarib olish donasi |
| `sorting.defectComment` | omborchi izohi (saralash) | brak oynasi «Sabab» | `stock/defects` dagi yozuvdan (buyurtma + mahsulot bo'yicha), topilmasa «—» |

## 4. Brak rasmlari — `stock/defects` qatoriga `photos`

Brak oynasi «sabab va rasm» (sahifalar-ro'yxati 340): omborchi saralashda olgan rasmlar (fe-18 §3.3 yuklash taklifi).

```json
{ "id": "RET-2", "…": "…", "comment": "2 ta soat ekrani singan", "photos": ["https://…/defects/RET-2/1.jpg"] }
```

Maydon bo'lmasa — oynada «rasmlarni server hali bermaydi»; bo'sh massiv — «rasm yo'q». Mock backend kabi `photos`
bermaydi; rasm bloki e2e da (fe41-tc TC2) javobni test ichida kengaytirib tekshiriladi.

## 5. Sotuv viloyat kesimida (ixtiyoriy)

`GET /wholesaler/products/{id}/sales` ga ixtiyoriy `regionCode` (yoki §1 ga `summary {delivered, refused, credited}`) —
viloyat filtri tanlanganda KPI ham shu viloyat bo'yicha bo'lishi uchun. Hozir viloyat tanlansa KPI «—».
b0e9ab7 dagi `GET /wholesaler/analytics` (BE-99) `regions[]` da viloyat bo'yicha `orders / delivered / refused` bor, lekin
**summa** (`credited`) yo'q — «Sizga yozildi» uchun baribir kerak (bu kartada analitika ishlatilmagan).

## 6. Ochiq savollar

- Buyurtma raqami: backend `L-${id}` (nolsiz, `L-70`), dizayn va mock `L-0912` (4 xonali). Frontend qidiruvda bosh
  nollarni e'tiborsiz qoldiradi; backend yagona formatni aniqlashtirsin.
- Brak akti raqami: backend `BA-` + 6 xonali buyurtma ID si (`BA-000013`), FE-23 mocki `BA-0041` — mock qoldiq
  sahifasi bilan bir raqam uchun eski formatda qoldi.
- «Barchasi» davrida «Sizga yozildi» — `/sales` dagi `lifetime` (panel `stockTotals.sold` va `money` held + payable + paid
  bilan bir xil, OPT-3 / TC4). Kogorta `credited` ning pilot boshidan yig'indisi undan farq qiladi: lokal bazada 1-mahsulot
  — `credited` 5 dona / 600 000, `lifetime` 6 dona / 720 000 = panel «Sotilgan 6» = moliya 720 000 = BE-61
  `units.DELIVERED` 6. Frontend «Barchasi» da `lifetime` ni, qolgan davrlarda `credited` ni ko'rsatadi.
