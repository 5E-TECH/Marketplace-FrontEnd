# FE-44: moliya — operator bonuslari va fiskal cheklar — API taklifi

**Holat (backend dev b0e9ab7, 2026-12-20):**

- **Bor (BE-51, `admin-operator-bonus-report.controller.ts`)** — frontend ulangan, taklifdan chiqarildi:
  - `GET /admin/finance/operator-bonuses?month=YYYY-MM` — oylik hisobot (`OperatorBonusReportDto`);
  - `GET /admin/finance/operator-bonuses/csv?month=YYYY-MM` — xuddi shu hisobot CSV da (UTF-8 BOM, «;», oxirida «Jami»),
    yuklab olish auditga yoziladi (`finance.operator-bonus.export`), audit yozilmasa — 503.
  - Rollar: FINANCE, SUPERADMIN; boshqasi — 403 «Bu amal uchun ruxsat yetarli emas». Query da faqat `month`
    (gateway `forbidNonWhitelisted` — boshqa parametr 400 «property … should not exist»); `month` YYYY-MM emas — 400
    `["month: YYYY-MM kerak"]`. Kelajak oy — 200 (bo‘sh), `to` — har doim oyning oxirgi kuni.
- **Yo‘q** (taklif, quyida): bonuslar ro‘yxati (§2), vedomost PDF (§3), fiskal cheklar (§4–§6), hisobot qatoriga tasdiq
  va rad sonlari (§1a).
- `GET /admin/operator-bonus` (sozlama) FINANCE ga hali 403 — lekin endi kerak emas: hisobotda `saleBonusSetting` va
  `upsellBonusSetting` bor (§7 yopildi).
- Chekni Elchi kuryeri chiqaradi (EQ-09); `elchi-integration` `fiscalProblem()` (parcel.service.ts) chek maydonlari
  yetmasa posilkani chek maydonlarisiz yuboradi, lekin natija (chek raqami, summa, holat) saqlanmaydi (b0e9ab7 da ham).

Frontend: `src/features/financeBonus/api/bonusApi.ts`, `src/features/financeReceipts/api/receiptsApi.ts`; mock —
`src/mocks/handlers/financeBonus.ts` (hisobot va CSV — backend bilan aynan), `src/mocks/handlers/financeReceipts.ts`.
Taklif endpointi real backendda 404 qaytarsa sahifa «server hali bermaydi» holatini ko‘rsatadi — **soxta qator
chizilmaydi**. 403 — «ruxsat yo‘q» xatosi (u «hali bermaydi» emas).

Dizayn: `moliya-cheklar` (+ `.planshet`, `.mobil`, `.holatlar`), `hujjat-operator-bonus` (+ `.holatlar`) — lid repo,
branch `dizayn/storefront-yonalishlar`. «Operator bonuslari» sahifasi uchun alohida dizayn (№228) chizilmagan — jadval
FE-24 uslubida, ustunlar `hujjat-operator-bonus` dan.

Sahifalar: `/finance/operator-bonuses`, `/finance/receipts` — FINANCE va SUPERADMIN (menyuda faqat moliya). Operator,
admin va boshqa rollar — 403 sahifasi.

## 1. Oylik hisobot — backendda bor (BE-51)

Frontend shu maydonlarni ko‘rsatadi: `sales` («Mijoz oldi»), `salesBonusEarned` («Sotuv bonusi»), `upsells` va
`upsellBonusEarned` («Upsell bonusi»), `cancelledCount`/`cancelled` («Qaytarib olingan», shundan `cancelledReturned` va
`cancelledFraud`), `total` («Jami»); jami qatori — serverdagi `totals`; stavka — `saleBonusSetting`, `upsellBonusSetting`.
CSV — server fayli (frontend o‘zi yasamaydi). Qabul mezoni 3: `salesBonus`/`upsellBonus` operatorning `/operator/stats`
(shu oy davri) bilan bir xil — real backendda tekshirilgan.

### 1a. Taklif — hisobot qatoriga tasdiq va rad sonlari

`hujjat-operator-bonus` taxtasidagi «Tasdiqlangan», «Mijoz olmadi», «Yakunlanmagan», «Sotilish» ustunlari uchun
`OperatorBonusReportRowDto` ga (va CSV ga) qo‘shish:

```json
{ "confirmed": 48, "refused": 9, "pending": 9, "saleRate": 77 }
```

- `confirmed` — shu oyda shu operator tasdiqlagan buyurtmalar (`lead.confirmed_by`, `confirmed_at` oy ichida);
- `refused` — ulardan mijoz olmagani; `pending` — hali yakunlanmagani;
- `saleRate = round(delivered × 100 / (delivered + refused))`, maxraj 0 — `null`.

Kelmaguncha frontendda bu ustunlar qoladi, katakda «—» va izoh «oylik hisobotda hali yo‘q». FINANCE uchun boshqa manba
yo‘q (`/admin/metrics` — 403). Eslatma: `sales` faqat sotuv bonusi yozilgan buyurtmalarni sanaydi — stavka 0 bo‘lgan
paytda yetkazilganlar kirmaydi (sahifada qoida sifatida yozilgan).

## 2. `GET /admin/finance/operator-bonuses/{operatorId}/lines?month=YYYY-MM` — bonuslar ro‘yxati

Rollar: FINANCE, SUPERADMIN. `operatorId` — raqam. Shu oyda yozilgan **yoki** bekor qilingan `lead.operator_bonus`
qatorlari (ikkala tur), hisobot qatori shulardan yig‘iladi:

```json
{
  "items": [
    {
      "id": "981", "kind": "UPSELL", "leadId": "5512", "orderId": "7710", "orderNumber": "L-1155",
      "productId": "503", "productName": "Aqlli soat", "amount": 10000,
      "earnedAt": "2026-11-28T10:12:00.000Z", "cancelledAt": "2026-12-03T08:00:00.000Z", "cancelReason": "RETURNED",
      "earnedInPeriod": false, "cancelledInPeriod": true
    },
    {
      "id": "982", "kind": "SALE", "leadId": "5520", "orderId": "7731", "orderNumber": "L-1170",
      "productId": "501", "productName": "Simsiz quloqchinlar", "amount": 5000,
      "earnedAt": "2026-12-04T09:00:00.000Z", "cancelledAt": null, "cancelReason": null,
      "earnedInPeriod": true, "cancelledInPeriod": false
    }
  ]
}
```

`cancelReason` — `RETURNED` | `FRAUD` (bekor qilinmagan bo‘lsa `null`). Kelmasa (404) — oynada hisobot qatoridagi
summalar (sotuv, upsell, qaytarib olingan: qaytarish / firibgarlik, oy jami) va «server bonuslar ro‘yxatini hali
bermaydi».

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

## 7. FINANCE uchun stavka — yopildi

Hisobotda `saleBonusSetting` va `upsellBonusSetting` bor — sahifa stavkani shundan ko‘rsatadi, `GET /admin/operator-bonus`
(FINANCE ga 403) chaqirilmaydi.

## 8. Xatolar

- 401 — umumiy; 403 — «ruxsat yo‘q» xato holati (sahifa marshruti boshqa rollarga 403 ekrani);
- 404 — endpoint yo‘q → «server hali bermaydi» holati (soxta ma’lumot ko‘rsatilmaydi);
- 400 `VALIDATION_ERROR` + `message[]` + `details[]` — noto‘g‘ri `month`/`date`/`status`/`issuer`/`page`/`limit`,
  ortiqcha parametr — «property … should not exist» (backend `forbidNonWhitelisted`);
- 503 — CSV auditi yozilmadi (backend matni toastda).
