# FE-24: optovik to'lovlari va akt-sverka — API va taklif

**Holat:** frontend BE-30 (`GET /wholesaler/dashboard` → `money`), BE-33 (akt-sverka, akt PDF) va BE-46 (optovik qabuli
va e'tirozi, moliya ko'rinishi) ga ulangan — `contract/openapi.json` backend `dev` holatida (frontend `dev` db22561).
Mock — `src/mocks/handlers/wholesalerPayments.ts` va `src/mocks/fixtures/wholesalerPayments.ts` (panel puli, aktlar va
admin kartasi bitta manbadan: ushlab turilgan, to'lanadigan va to'langan summa jurnal yozuvlaridan yig'iladi).

Quyida backendda **yo'q**, ekran kutayotgan endpoint va maydonlar — taklif (§1–§3). Hammasi ixtiyoriy: yo'l bo'lmasa
(404) — «Pul harakatlari jurnali serverda hali yo'q» izohi, sahifaning qolgani (pul holati, akt, qabul, e'tiroz) ishlaydi;
maydon kelmasa — blok yashiriladi yoki donasiz matn.

Dizayn: Panel 3 — `optovik-tolovlar` (`.planshet`, `.mobil`, `.holatlar`). Chizilmagan, shu dizayn tilida qurilgan:
`optovik-aktlar` («Akt-sverkalar» tabi), `optovik-otkazmalar` («Bank o'tkazmalari» tabi), `optovik-akt` (akt sahifasi,
postavka kartasi uslubida), `hujjat-akt-sverka` (backend PDF — `PrintDialog` da). Moliya tomoni (`moliya-optovik-akt`,
`moliya-optovik-hisob`) chizilmagan — e'tiroz admin kartasidagi akt-sverkalar jadvalida «Optovik javobi» ustunida
ko'rinadi (§0). TZ: 6.8 MOL-7, 6.9 OPT-3, DZ-08.

Endpointlar ro'yxati — `contract/pending-endpoints.json` («fe-24 §N»); backend qo'shgach `npm run api:sync` va ro'yxatdan
o'chiriladi (`npm run contract:check` eslatadi).

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Panel puli | `GET /wholesaler/dashboard` | `money {held, payable, paid}` — «Pul holati» (OPT-3); sahifa o'zi hisoblamaydi |
| Akt-sverkalar | `GET /wholesaler/settlements?page&limit` | hamma sahifalar (100 tadan) — «Akt-sverkalar», «Bank o'tkazmalari», panel kartasi |
| Akt | `GET /wholesaler/settlements/{id}` | `WholesalerActDto`: qatorlar, `acceptedAt`, `acceptedAmount`, `disputes[]` (optovikka `paidBy`, `answeredBy` yashirin) |
| Akt PDF | `GET /wholesaler/settlements/{id}/act.pdf` | `hujjat-akt-sverka` — `PrintDialog` (ko'rish, chop etish, yuklab olish) |
| Qabul | `POST /wholesaler/settlements/{id}/accept` | qabul summaga bog'liq; 409 — ochiq e'tiroz yoki `VOID` |
| E'tiroz | `POST /wholesaler/settlements/{id}/dispute {comment}` | 3…2000 belgi; 409 — qabul qilingan, ochiq e'tiroz bor yoki `VOID` |
| Moliya: e'tirozlar | `GET /admin/finance/act-responses/disputes?page&limit` | ADMIN, FINANCE, SUPERADMIN; ochiqlari birinchi — admin kartasi «Pul va aktlar» → «Optovik javobi» |
| Moliya: akt va javob | `GET /admin/finance/act-responses/acts/{id}`, `POST …/disputes/{id}/answer` | javob — FINANCE va SUPERADMIN (moliya ekrani yo'q — UI da ishlatilmaydi, e2e da API orqali) |

Backend qoidalari (frontend shunga moslangan): o'tkaziladigan summa `exportedTotal ?? max(0, totalAmount − debtDeducted)`;
`acceptedAt` faqat qabul qilingan summa hozirgi summaga teng bo'lsa (bank faylida summa o'zgarsa — qabul bekor, qayta
qabul so'raladi); qabul va e'tiroz faqat `READY` va `EXPORTED` aktida (ekran ham shunday). Admin e'tirozlar ro'yxati
optovik bo'yicha filtrlanmaydi (`status`, `settlementId`) — kartada `wholesalerId` bo'yicha ajratiladi.

## 1. Pul harakatlari jurnali — `GET /wholesaler/money/movements`

«Pul harakatlari» jadvali (optovik-tolovlar): kun × mahsulot × holat bo'yicha jamlangan qatorlar, yangisi tepada. Har
qator buyurtmalarga bog'langan (yozuv = bitta buyurtma). Backendda yo'q — BE-30 / BE-33 (`ledger` yozuvlari, Elchi
sverkasi FE-19 / BE-46).

So'rov: `state` (`HELD` | `PAYABLE` | `REVERSED` | `PAID`, bo'lmasa — hammasi), `search` (buyurtma raqami), `from`, `to`
(`YYYY-MM-DD`, yetkazilgan kun, Toshkent), `productId`, `page`, `limit` (standart 10).

```json
{
  "items": [
    {
      "id": "2027-01-12:501:PAYABLE",
      "day": "2027-01-12",
      "productId": "501",
      "productName": "Simsiz quloqchinlar",
      "state": "PAYABLE",
      "quantity": 9,
      "unitPrice": 140000,
      "amount": 1260000,
      "entries": 9,
      "elchiPaidAt": "2027-01-13T11:05:00.000Z",
      "reconciliation": "MATCHED",
      "settlementNumber": null,
      "orders": [{ "orderId": "1071", "orderNumber": "L-1071", "deliveredAt": "2027-01-12T06:30:00.000Z", "amount": 140000 }],
      "reversal": null
    }
  ],
  "total": 33, "page": 1, "limit": 10,
  "entries": 189, "amount": 22500000,
  "counts": { "ALL": 189, "HELD": 19, "PAYABLE": 169, "REVERSED": 1, "PAID": 0 }
}
```

- `amount` — ishorali (teskari yozuv manfiy); `entries`, `amount` — filtrdagi hamma qatorlar bo'yicha (sahifa emas).
- `counts` — tablar soni (yozuvlar), holatdan boshqa filtrlar bilan.
- `orders` — birinchi 5 ta (oynada 2 tasi, qolgani «yana N ta»).
- `reversal` — teskari yozuv: `{orderNumber, deliveredAt, stateBefore, elchiPaidAt, reversedAt, inSettlement}`;
  `inSettlement: true` — asl summa aktga kirgan, keyingi aktda qarz sifatida ushlanadi.

**CSV — `GET /wholesaler/money/movements/export`** (shu filtrlar, sahifasiz): har yozuv alohida qatorda (buyurtma raqami
bilan), `Content-Disposition` da fayl nomi. Frontend `downloadFile` bilan oladi (contract:check bu yo'lni ko'rmaydi).

Kelmasa (404) — karta o'rnida izoh; yuqoridagi summalar baribir moliya hisobidan.

## 2. Panel puli — dona va formula (`GET /wholesaler/dashboard` → `money`)

Admin kartasi (fe-25 §7) bilan bir xil qo'shimcha maydonlar:

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `payableQty`, `heldQty` | «168 dona · …», «19 dona · …» | donasiz matn |
| `formula: [{quantity, basePrice}]` | «Jami yozilgan: 141 × 140 000 + 46 × 60 000 = 22 500 000» | sotilgan dona × hozirgi bazaviy narx (yig'indi mos bo'lsa), bo'lmasa formulasiz |

Formula sotuv paytidagi bazaviy narx bilan bo'lishi kerak — narx o'zgarsa hozirgi narx bilan hisoblangan formula noto'g'ri
chiqadi, shuning uchun frontend yig'indi `held + payable + paid` ga teng bo'lmasa formulani ko'rsatmaydi.

## 3. Akt — «Hisobga kirmadi» (`WholesalerSettlementDto`)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `pendingAmount`, `pendingQty` | akt kartasida «Hisobga kirmadi: 17 480 000 so'm · 146 dona, muddati o'tmagan» — davrda yetkazilgan, lekin qaytarish muddati hali o'tmagan sotuv | ustun yashiriladi |

## 4. Qolgan bo'shliqlar (UI da belgilangan)

- **Qayta qabul.** Bank faylida summa o'zgarsa backend `acceptedAt` ni `null` qiladi — eski qabul ko'rinmaydi, shuning
  uchun «Qayta qabul qilish» holatini ajratib bo'lmaydi (akt «Bank faylida» deb ko'rinadi, oddiy «Qabul qilish»). Taklif:
  `previousAcceptedAt`, `previousAcceptedAmount`.
- **Bank o'tkazmasi tafsiloti.** Topshiriqnoma raqami va bank izohi yo'q (`[taklif]` belgisi). Taklif: `paymentOrderNumber`,
  `bankComment` (`PAID` aktida).
- **Moliya ekrani.** `moliya-optovik-akt` chizilmagan: FINANCE roli uchun e'tirozlar ro'yxati va javob oynasi yo'q (API bor).
  Hozircha e'tiroz ADMIN/SUPERADMIN uchun optovik kartasida ko'rinadi.
