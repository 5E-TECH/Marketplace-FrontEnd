# FE-51: moliya — optoviklar bilan haftalik hisob-kitob, akt va e'tirozlar — API va taklif

**Holat:** frontend BE-33 (`admin/finance/settlements`) va BE-46 (`admin/finance/act-responses`) ga to'liq ulangan —
backend `dev` be908a7 kontrakti (`contract/openapi.json`), real tekshiruv — backend `dev` b0e9ab7 da; yangi endpoint
kutilmaydi. b0e9ab7 da `PUT …/settings` ga majburiy `comment` qo'shilgan — frontend kontrakti yangilanguncha maydon
`SettlementSettingsInput` tipida qo'lda. Mock —
`src/mocks/handlers/financeSettlements.ts` (ishga tushirish, bank fayli, «To‘landi», sozlamalar) va
`src/mocks/handlers/wholesalerPayments.ts` (ro'yxat, akt, e'tirozlar) — backend qoidalari, status kodlari va xato
matnlari bilan bir xil.

Sahifalar: `/finance/wholesaler-settlements` (moliya-optovik-hisob, №224) va `/finance/wholesaler-settlements/:id`
(moliya-optovik-akt, №225). Dizayn chizilmagan — moliya-yechish (FE-20) va optovik-tolovlar (FE-24) uslubida.
Rollar: FINANCE va SUPERADMIN (FINANCE menyusida). TZ: 6.8 MOL-7.

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Rol | Izoh |
|---|---|---|---|
| Aktlar | `GET /admin/finance/settlements?status&periodEnd&page&limit` | ADMIN, FINANCE, SUPERADMIN | tablar soni — `limit=1` `total`; «Tayyor» va «Bank faylida» — 100 tadan |
| Akt | `GET /admin/finance/act-responses/acts/{id}` | ADMIN, FINANCE, SUPERADMIN | qatorlar, qabul, e'tirozlar (moliyaga `paidBy`, `answeredBy` ochiq) |
| E'tirozlar | `GET /admin/finance/act-responses/disputes` | ADMIN, FINANCE, SUPERADMIN | ochiqlari birinchi |
| Javob | `POST /admin/finance/act-responses/disputes/{id}/answer {comment}` | FINANCE, SUPERADMIN | 3–2000 belgi; 409 — javob bor |
| Akt PDF | `GET /admin/finance/settlements/{id}/act.pdf` | ADMIN, FINANCE, SUPERADMIN | `PrintDialog` |
| Bank fayli | `GET /admin/finance/settlements/bank-file?periodEnd` | FINANCE, SUPERADMIN | CSV qatorlari sanaladi (TC3); 409 — rekvizit yo'q, 404 — to'lanadigan akt yo'q |
| «To‘landi» | `POST /admin/finance/settlements/{id}/paid` | FINANCE, SUPERADMIN | faqat EXPORTED; optovikka «Pul o‘tkazildi» (BE-47, `dedupeKey`) |
| Qo'lda tuzish | `POST /admin/finance/settlements/run` | FINANCE, SUPERADMIN | `skipped` sababi xabarda |
| Sozlamalar | `GET /admin/finance/settlements/settings` | FINANCE, SUPERADMIN | qaytarish muddati, to'lovchi rekvizitlari |
| Sozlamalarni o'zgartirish | `PUT /admin/finance/settlements/settings {…, comment}` | SUPERADMIN | faqat o'zgargan maydonlar + majburiy izoh (BE-27: 3–500 belgi, auditga `finance.settlement-settings.update`); izohsiz yoki maydonsiz — 400 |

Optovikka xabar (`wholesaler_paid`, `data: {settlementId, number}`) bosilsa — `/wholesaler/payments/acts/{settlementId}`.
BE-68 dan xabar «To‘landi» tranzaksiyasida finance outboxiga yoziladi va relay orqali (bir necha soniyada) keladi —
takror bosish yangi hodisa bermaydi.

## 1. Ro'yxatda optovik nomi (`wholesalerName`)

`WholesalerSettlementDto` faqat `wholesalerId` beradi, FINANCE esa `GET /admin/wholesalers` ni o'qiy olmaydi (ADMIN,
WAREHOUSE, SUPERADMIN). Hozir moliyaga «Optovik #7», superadminga — optoviklar ro'yxatidan nom. Taklif: ro'yxat, akt va
e'tiroz DTO lariga `wholesalerName: string` (katalogdan, akt PDF dagi kabi). Kelsa — frontend o'zgarishsiz ishlatadi
(`FinanceSettlement.wholesalerName`).

## 2. Akt qatorida mahsulot nomi (`productName`)

`WholesalerSettlementItemDto` da `productId` bor, nomi yo'q — akt sahifasida «mahsulot #501». Taklif: `productName`.

## 3. Ro'yxatda optovik javobi

Ro'yxat qatorida qabul va e'tiroz holati yo'q — sahifa har qator uchun `acts/{id}` so'raydi (20 ta so'rov). Taklif:
`WholesalerSettlementDto` ga `acceptedAt`, `openDisputeAt` (yoki `response: NONE|ACCEPTED|OPEN|ANSWERED`) va shu bo'yicha
filtr.

## 4. Dizayndagi, backendda yo'q holat va amallar (soxta tugma yo'q)

- **Bank qaytardi** — backendda holat yo'q (EXPORTED → PAID). Kerak bo'lsa: `POST …/{id}/returned {reason}` → READY ga
  qaytarish yoki alohida `RETURNED`, optovikka xabar.
- **Tuzatib qayta chiqarish** — akt qo'lda o'zgarmaydi; qaytgan tovar bank faylida avtomatik chiqadi, to'langandan keyin
  qaytgani keyingi aktdan ushlanadi. Akt sahifasida shu halol izoh bor.
- **To'lovni ushlash (sabab)** — backendda yo'q; «To‘landi» optovik qabulini kutmaydi. Kerak bo'lsa: `POST …/{id}/hold
  {reason}` / `…/release`, bank fayli ushlangan aktni chiqarmaydi.
