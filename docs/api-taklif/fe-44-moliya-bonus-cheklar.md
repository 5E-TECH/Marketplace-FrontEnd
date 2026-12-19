# FE-44: moliya — operator bonuslari va fiskal cheklar — API taklifi

**Holat:** backend be908a7 da bu sahifalar uchun endpoint **yo‘q**. Bor narsalar:

- `GET /admin/operator-bonus` — upsell bonusi stavkasi (sozlama), faqat ADMIN/SUPERADMIN (FINANCE → 403);
- `GET /operator/stats?from&to` — operatorning **o‘z** statistikasi (`upsellBonus`, `upsellBonusCount`,
  `upsellBonusCancelled`), boshqa operatorni ko‘rib bo‘lmaydi;
- `lead.operator_bonus` jadvali (`operator-bonus.service.ts`) — bonus yozish va bekor qilish;
- chekni Elchi kuryeri chiqaradi (EQ-09); `elchi-integration` `fiscalProblem()` (parcel.service.ts:110) chek maydonlari
  yetmasa posilkani chek maydonlarisiz yuboradi, lekin natija (chek raqami, summa, holat) saqlanmaydi.

Frontend quyidagi endpointlarga ulangan (`src/features/financeBonus/api/bonusApi.ts`,
`src/features/financeReceipts/api/receiptsApi.ts`), mock — `src/mocks/handlers/financeBonus.ts`,
`src/mocks/handlers/financeReceipts.ts` (backend qoidalari bilan aynan). Real backendda 404 yoki 403 kelsa sahifa
«server hali bermaydi» holatini ko‘rsatadi — **soxta qator chizilmaydi**.

Dizayn: `moliya-cheklar` (+ `.planshet`, `.mobil`, `.holatlar`), `hujjat-operator-bonus` (+ `.holatlar`) — lid repo,
branch `dizayn/storefront-yonalishlar`. «Operator bonuslari» sahifasi uchun alohida dizayn (№228) chizilmagan — jadval
FE-24 uslubida, ustunlar `hujjat-operator-bonus` dan.

Sahifalar: `/finance/operator-bonuses`, `/finance/receipts` — FINANCE va SUPERADMIN (menyuda faqat moliya). Operator,
admin va boshqa rollar — 403 sahifasi.

## 1. `GET /admin/finance/operator-bonuses?month=YYYY-MM` — oylik hisob

Rollar: FINANCE, SUPERADMIN. `month` — Toshkent oyi; noto‘g‘ri yoki kelajak oy — 400 `VALIDATION_ERROR`
(`details[].field = "month"`).

```json
{
  "month": "2026-12",
  "from": "2026-12-01",
  "to": "2026-12-19",
  "closed": false,
  "generatedAt": "2026-12-19T09:14:00.000Z",
  "items": [
    {
      "operatorId": "22",
      "operatorName": "Dilnoza Rahimova",
      "confirmed": 48, "delivered": 30, "refused": 9, "pending": 9,
      "saleRate": 77,
      "salesBonus": null,
      "upsellBonusEarned": 120000, "upsellBonusEarnedCount": 12,
      "upsellBonusCancelled": 20000, "upsellBonusCancelledCount": 2,
      "upsellBonus": 100000, "upsellBonusCount": 10,
      "total": 100000
    }
  ]
}
```

Qoidalar (`lead-stats.service.ts:405-485` bilan bir xil — frontend mock ham shu):

- `upsellBonusEarned/Count` — `earned_at` shu oyda bo‘lgan `lead.operator_bonus` qatorlari (operator = `operator_id`);
- `upsellBonusCancelled/Count` — `cancelled_at` shu oyda bo‘lganlar (yozilgan oyi qanday bo‘lishidan qat’i nazar);
- `upsellBonus = earned − cancelled`, `upsellBonusCount = earnedCount − cancelledCount` — `/operator/stats` dagi
  `upsellBonus`, `upsellBonusCount`, `upsellBonusCancelled` bilan bir xil nom va qiymat (qabul mezoni 3);
- o‘tgan oy hisobi keyingi qaytarishdan o‘zgarmaydi; oy jami manfiy bo‘lishi mumkin;
- `confirmed/delivered/refused/pending` — operator tasdiqlagan buyurtmalar (shu oyda tasdiqlangan), `saleRate =
  round(delivered × 100 / (delivered + refused))`, maxraj 0 — `null`;
- `salesBonus` — sotuv bonusi (14-qoida) backendda hisoblanmaydi: hozircha `null`; qoida kelsa — so‘m;
- `total = (salesBonus ?? 0) + upsellBonus` — ish haqiga o‘tadigan summa;
- `closed` — oy tugagan (`to` = oyning oxirgi kuni), aks holda `to` — bugun;
- operatorlar `operatorId` bo‘yicha, faqat shu oyda tasdig‘i yoki bonusi bor operatorlar.

Frontend CSV ni shu qatorlardan o‘zi yasaydi (jami qatori yo‘q, «Jami» ustuni yig‘indisi ekrandagi jamiga teng — TC2).

## 2. `GET /admin/finance/operator-bonuses/{operatorId}/lines?month=YYYY-MM` — bonuslar ro‘yxati

Rollar: FINANCE, SUPERADMIN. Shu oyda yozilgan **yoki** bekor qilingan qatorlar:

```json
{
  "items": [
    {
      "id": "981", "kind": "UPSELL", "leadId": "5512", "orderId": "7710", "orderNumber": "L-1155",
      "productId": "503", "productName": "Aqlli soat", "amount": 10000,
      "earnedAt": "2026-11-28T10:12:00.000Z", "cancelledAt": "2026-12-03T08:00:00.000Z",
      "earnedInPeriod": false, "cancelledInPeriod": true
    }
  ]
}
```

Kelmasa (404) — oynada faqat jami summalar va «server bonuslar ro‘yxatini hali bermaydi».

## 3. `GET /admin/finance/operator-bonuses/statement?month=YYYY-MM` — vedomost (PDF)

Rollar: FINANCE, SUPERADMIN. `application/pdf`, `Content-Disposition: attachment; filename="operator-bonus_12.2026.pdf"`.
Ichida: §1 dagi qatorlar, jami, imzo joylari. Kelmasa (404) — sahifada «Vedomost hali tayyor emas» va CSV taklifi.

## 4. `GET /admin/finance/receipts?date&status&issuer&search&page&limit` — cheklar ro‘yxati

Rollar: FINANCE, SUPERADMIN — **faqat o‘qish** (qabul mezoni 4): chekni Elchi kuryeri chiqaradi, moliya qayta yubormaydi
va tuzatmaydi. Bitta buyurtmaga bitta chek (yetkazilgan COD buyurtmalar).

- `date` — Toshkent kuni (`YYYY-MM-DD`, yetkazilgan kun), yo‘q — hamma kunlar;
- `status` — `ISSUED` | `PENDING` | `ERROR` | `AMOUNT_MISMATCH` | `NO_RECEIPT`;
- `issuer` — `ELCHI_COURIER` | `VIRTUAL_KASSA` | `ELECTRONIC` (hozir faqat Elchi kuryeri; qolganlari — keyingi variant);
- `search` — buyurtma raqami (`L-1155`, `1155`) yoki chek raqami;
- `page` (1…), `limit` (≤ 100). Noto‘g‘ri qiymat — 400 `VALIDATION_ERROR`.

```json
{
  "items": [
    {
      "id": "7710", "orderId": "7710", "orderNumber": "L-1155", "status": "ISSUED",
      "number": "CH-0188", "issuer": "ELCHI_COURIER", "issuedAt": "2026-12-19T09:08:00.000Z",
      "deliveredAt": "2026-12-19T09:06:00.000Z", "deliveryType": "HUB",
      "items": [{ "productId": "501", "name": "Simsiz quloqchinlar", "quantity": 1, "price": 262000, "mxikCode": "08517001001000000", "packageCode": "1511287" }],
      "deliveryAmount": 30000, "orderAmount": 292000, "receiptAmount": 292000,
      "wholesalerName": "Namuna Savdo MChJ", "wholesalerTin": "307418562",
      "paymentMethod": "CASH", "fiscalSign": "8A1F…", "receiptUrl": "https://…",
      "errorMessage": null, "problem": null
    }
  ],
  "total": 11, "page": 1, "limit": 20, "totalPages": 1,
  "counts": { "ALL": 11, "ISSUED": 8, "PENDING": 1, "ERROR": 1, "AMOUNT_MISMATCH": 1, "NO_RECEIPT": 0 }
}
```

Holat qoidasi (frontend `receiptStatus`):

| Holat | Qachon |
|---|---|
| `NO_RECEIPT` | `fiscalProblem()` muammo topdi — chek so‘ralmagan. `problem: { code, productId, message }`, `code`: `FISCAL_CODES_MISSING` (MXIK, qadoq kodi yoki optovik STIR yo‘q), `PRICE_INVALID`, `DELIVERY_INVALID`, `TOTAL_MISMATCH` |
| `PENDING` | chek maydonlari yuborilgan, Elchi’dan natija kelmagan |
| `ERROR` | Elchi chekni rad etdi; `errorMessage` — Elchi sababi |
| `AMOUNT_MISMATCH` | chek chiqdi, `receiptAmount ≠ orderAmount` (masalan, kuryer boshqa summa yig‘di) |
| `ISSUED` | chek chiqdi, summa teng |

Buning uchun `elchi-integration` Elchi chek natijasini (raqam, summa, fiskal belgi, havola, rad sababi) saqlashi kerak —
hozir saqlanmaydi. `counts` — `date`, `issuer`, `search` bo‘yicha (status filtrisiz).

## 5. `GET /admin/finance/receipts/summary?date` — kun xulosasi

```json
{
  "date": "2026-12-19", "total": 11, "issued": 8, "pending": 1, "problems": 2,
  "deliveredOrders": 11, "ordersAmount": 3093000, "lastIssuedAt": "2026-12-19T09:08:00.000Z",
  "attention": [ /* §4 dagi chek obyekti: ERROR, AMOUNT_MISMATCH, NO_RECEIPT — yangisi birinchi, ko‘pi bilan 5 */ ]
}
```

Sarlavha («Bugun 11 ta chek: 8 tasi chiqarildi, 2 tasida muammo bor»), meta qatori va muammoli cheklar bloki shundan.

## 6. `GET /admin/finance/receipts/export?date&status&issuer&search&format=pdf`

PDF (`application/pdf`, `Content-Disposition`), §4 filtrlari bilan. CSV frontendda §4 dan (100 tadan, ko‘pi bilan 10
sahifa) yasaladi. Kelmasa (404) — toast «PDF hali tayyor emas».

## 7. Taklif — FINANCE uchun stavkani o‘qish

`GET /admin/operator-bonus` hozir FINANCE ga 403. Sahifadagi «Bitta upsell uchun» qatori uchun FINANCE ga o‘qish
ruxsati (o‘zgartirish emas) kerak. Kelmaguncha FINANCE da «stavkani admin belgilaydi», SUPERADMIN da — summa.

## 8. Xatolar

- 401/403 — umumiy (sahifa 403 ekrani yoki «server hali bermaydi»);
- 404 — endpoint yo‘q → «server hali bermaydi» holati (soxta ma’lumot ko‘rsatilmaydi);
- 400 `VALIDATION_ERROR` + `details[]` — noto‘g‘ri `month`/`date`/`status`/`issuer`/`page`/`limit`.
