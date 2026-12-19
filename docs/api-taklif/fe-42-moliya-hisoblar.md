# FE-42: moliya — «Hisoblar», buyurtma pul izi va «Elchi bilan hisob-kitob» — API taklifi (BE-62)

**Holat:** backendda hisoblar modeli bor (BE-22, finance-service: `account`, `journal`, `ledger_entry`, `balance_check`;
RPC lar `finance.accounts.list`, `finance.order.split`, `finance.balance-check.latest`, kechki tekshiruv har kuni 03:00),
lekin **api-gateway ularni HTTP ga chiqarmaydi** (be908a7). Frontend quyidagi taklif yo‘llariga ulangan; mock —
`src/mocks/handlers/financeAccounts.ts` + `src/mocks/fixtures/financeAccounts.ts` (shu hujjat aynan). Yo‘l 404 qaytarsa
(«Cannot GET …») ekranda «server hali bermaydi» yoziladi — soxta qator va son chiqmaydi, dizayn bloklari yashirilmaydi.

Dizayn: `moliya-hisoblar` №221, `moliya-pul-izi` №222, `moliya-elchi-hisobi` №220 (+ `.planshet`, `.mobil`,
`.holatlar`). Sahifalar: `/finance/accounts` («Balanslar» va «Pul izi» `?bolim=izi`, telefonda hisob —
`?hisob=<id>`), `/finance/elchi-account` (FE-19 dagi «Kunlik sverka» yonidagi «Hisob-kitob» tabi). Ruxsat: FINANCE,
SUPERADMIN (TZ 3); menyuda — faqat moliya. Taklif yo‘llari ham `/admin/finance/*` kabi ADMIN, FINANCE, SUPERADMIN.

Pul — butun so‘m (`number`), vaqt — ISO (UTC), kun — Toshkent `YYYY-MM-DD`. Sahifalash — boshqa ro‘yxatlar kabi
`page ≥ 1`, `1 ≤ limit ≤ 100`; noto‘g‘ri qiymat va noma’lum enum — 400 `VALIDATION_ERROR` (jim qisqartirilmaydi).

## 0. Hozir ishlatilayotgan real yo‘llar

| Endpoint | Ekranda |
|---|---|
| `GET /admin/finance/reconciliation/days?from&to` (FE-19) | «Elchi bilan hisob-kitob»: o‘tkazmalar tarixi, «Bugungi o‘tkazma», «Sverka farqi», oxirgi o‘tkazma. «Hisoblar» tepasidagi sverka qatori (FE-20 `SverkaBanner`) |
| `GET /admin/finance/reconciliation/awaiting?from&to` | Elchi’dagi pul (§6 kelmaguncha — kutilayotgan kunlar `expectedTotal` + qisman o‘tkazmalar qoldig‘i yig‘indisi, izoh bilan), yoshi bo‘yicha (1 kun va 2+ kun) |
| `GET /admin/finance/reconciliation/awaiting/items?day&page&limit` | Posilkalar ro‘yxati (§7 kelmaguncha — kutilayotgan kunlar posilkalari, brauzerda filtrlanadi) |
| `GET /admin/finance/reconciliation/late` | «Kechikkan» kartasi va qizil qator |
| `GET /admin/finance/reconciliation/items?day&state=LATE` | Kechikkan posilkalar (qizil qatordagi «L-1088 qoldig‘i 157 000») |
| `GET /admin/pricing/elchi-tariffs` | «Elchi tarifi» kartasi |
| `GET /admin/finance/settings` (`return_window_days`) | «Qaytarish muddati 10 kun» izohi |
| `GET /admin/finance/withdrawals?status` (FE-20) | «Yechishga so‘ralgan, to‘lanmagan» kartasi (REQUESTED + APPROVED + PAYING yig‘indisi) |

`GET /admin/finance/ledger` — eski `seller_ledger` jadvali (be908a7 da 0 qator), BE-22 hisoblarini bermaydi; frontend uni
ishlatmaydi.

`awaiting` kunida yoki qatorida Elchi fakti hali bo‘lmasa (`collected` / `elchiFee` / `systemCollected` — `null`),
ekranda «—» chiqadi (FE-19 QA kabi, «0» emas) va «yig‘ilgan − Elchi haqi − rad to‘lovi» formulasi ko‘rsatilmaydi —
§6/§7 kelganda bu maydonlar doim son bo‘lishi kerak.

## 1. `GET /admin/finance/accounts/summary` — hisob turlari

`finance.accounts.list` asosida, `COD_CLEARING` (texnik qarshi hisob) chiqmaydi.

```jsonc
{
  "asOf": "2026-12-19T09:12:00.000Z",
  "accounts": 14, "withEntries": 12,
  "heldOrders": 19,          // HOLD yozuvli ORDER_DELIVERED buyurtmalar — «Elchi o‘tkazmasini kutmoqda»
  "availableOrders": 168,    // AVAILABLE ga o‘tgan (qaytarilgani chiqarilgan)
  "types": [{
    "type": "AFFILIATE",     // AFFILIATE | WHOLESALER | CALL_CENTER | ELCHI | TAX | PLATFORM_SERVICE
    "accounts": 9, "withEntries": 7,
    "hold": 1277500, "available": 8752500,   // keshdagi balanslar yig‘indisi (account.hold/available)
    "heldOrders": 19, "availableOrders": 168,
    "ownerName": null,        // turda bitta hisob bo‘lsa — egasi («Namuna Savdo MChJ»)
    "basis": { "fee": 65000, "feeWithMarkup": 107500 }   // «Har yozuv asosi» ustuni; null — umumiy matn
  }]
}
```

`basis`: AFFILIATE `{fee, feeWithMarkup}`, WHOLESALER `{prices: [{name, amount}]}`, CALL_CENTER `{fee}`, ELCHI `{fee}`
(yashirin yetkazish), TAX `{percent}`, PLATFORM_SERVICE `{refusalFee}`.

## 2. `GET /admin/finance/accounts?group&entries&search&sort&page&limit` — hisoblar ro‘yxati

- `group`: `SELLERS` (standart) | `WHOLESALERS` | `PLATFORM`; `entries`: `WITH` | `WITHOUT`;
  `search` (≤ 64): sotuvchi ismi, sahifa kodi, kartaning oxirgi 4 raqami yoki aniq `ownerId`;
  `sort`: `-available` (standart, kattasi tepada) | `available`. `limit` standart 20.
- Javob: `{ items: AccountRow[], total, page, limit, totalPages, counts: {SELLERS, WHOLESALERS, PLATFORM, WITH, WITHOUT}, totals: {hold, available} }`
  — `totals` filtrdagi hamma hisoblar bo‘yicha («Jami · 9 hisob»), `counts.WITH/WITHOUT` — tanlangan guruh ichida.

```jsonc
// AccountRow
{
  "id": "12", "type": "AFFILIATE", "ownerId": "42", "ownerName": "Sherzod A.",
  "streamCode": "m5t8kd", "productName": "Elektr choynak",
  "cardMask": "9860 **** **** 6672", "cardSystem": "HUMO",
  "hold": 130000, "available": -65000, "entries": 14, "lastEntryAt": "…",
  "lastWithdrawal": { "status": "REQUESTED", "amount": 500000, "createdAt": "…", "approvals": 0, "requiredApprovals": 1 },
  "openOrders": 2              // tasdiqlangan, hali yetkazilmagan — bo‘sh hisob izohi
}
```

Telefonda «Sotuvchi kartasi»dan kelganda frontend `?sotuvchi=<ownerId>` ni `search=<ownerId>&limit=1` bilan hisobga
aylantiradi.

## 3. `GET /admin/finance/accounts/{id}/entries?view&page&limit` — hisob yozuvlari

- `view`: `HOLD` | `AVAILABLE` | `REVERSED` (bo‘lmasa — hammasi), eng yangisi tepada. 404 `ACCOUNT_NOT_FOUND`.
- Ekrandagi holat: asl yozuv — teskari qilinishidan **oldingi** holati (`stateBeforeReversal`), ko‘zgu (`reversesEntryId`
  bor) — «Teskari yozildi». Shuning uchun yig‘indi: hisob qoldig‘i = Σ HOLD-ustun + Σ AVAILABLE-ustun yozuvlar
  (ko‘zgular asl yozuv ustunida, manfiy) — MOL-1.

```jsonc
{
  "account": AccountRow,
  "counts": { "ALL": 14, "HOLD": 2, "AVAILABLE": 10, "REVERSED": 2 },
  "sums": { "HOLD": 130000, "AVAILABLE": 650000, "REVERSED": -130000 },
  "breakdown": [{ "bucket": "AVAILABLE", "amount": 65000, "count": 10 }],   // formula «10 × 65 000 + …»
  "items": [{
    "id": "811", "journalId": "301", "journalKind": "ORDER_DELIVERED",   // ORDER_DELIVERED | ORDER_REFUSED | ORDER_REVERSAL | ELCHI_SETTLEMENT | WITHDRAWAL_PAID | WHOLESALER_PAID
    "orderId": "1071", "orderNumber": "L-1071", "productName": "Elektr choynak",
    "lineKind": "AFFILIATE_FEE", "amount": 65000,
    "state": "AVAILABLE", "stateBeforeReversal": null, "reversesEntryId": null,
    "createdAt": "…", "availableAt": "…", "reversedAt": null,
    "withdrawal": null          // WITHDRAWAL qatorida: { id, cardMask, cardSystem, taxAmount, netAmount }
  }],
  "total": 14, "page": 1, "limit": 20, "totalPages": 1
}
```

Har yozuv buyurtma raqami bilan (`orderNumber`; pul yechish yozuvida — so‘rov raqami). Dublikat yo‘qligi —
`UNIQUE(journal.kind, reference_id)` va `UNIQUE(journal_id, account_id, line_kind, item_seq)` (MOL-2).

## 4. `GET /admin/finance/balance-check` — oxirgi kechki tekshiruv

`finance.balance-check.latest` javobi aynan (`{ id, startedAt, finishedAt, ok, diffAbsTotal, details: { accounts:
[{accountId, type, ownerId, hold, holdSum, available, availableSum, reversedSum}], unbalancedJournals, grossMismatch,
openRemittances } }`). Hali tekshiruv bo‘lmagan bo‘lsa — `200 null`. `ok=false` → sahifa tepasida qizil qator («Kechki
tekshiruvda farq chiqdi: Kol-markaz — qoldiq yozuvlar yig‘indisidan 12 000 so‘m ko‘p», TC1) va hisob turlari ustunida
farq belgisi.

## 5. `GET /admin/finance/orders/{number}/trail` — buyurtma pul izi

`number` — `L-1071` yoki `1071` (400 — boshqa shakl, 404 `ORDER_NOT_FOUND`). `finance.order.split` + buyurtma va
sverka ma’lumoti:

```jsonc
{
  "order": { "id": "1071", "number": "L-1071", "status": "SETTLED", "productName": "Elektr choynak",
    "goodsAmount": 299000, "markup": 0, "deliveryFee": 30000, "sellerName": "Sherzod A.", "streamCode": "m5t8kd",
    "wholesalerName": "Namuna Savdo MChJ", "deliveryMode": "PARTIAL", "deliveryPoint": "CENTER", "weightGrams": 1800,
    "createdAt": "…", "deliveredAt": "…", "refusedAt": null, "returnedAt": null, "remittedAt": "…", "statusAt": "…" },
  "cash": { "collected": 329000, "elchiFee": 40000, "visibleDelivery": 30000, "hiddenDelivery": 10000,
    "refusalFee": 0, "remittance": 289000 },                       // yig‘ishda — null
  "entries": [{ "id", "journalKind", "account": "AFFILIATE", "ownerName", "streamCode", "lineKind", "amount", "state",
    "stateBeforeReversal", "reversesEntryId", "createdAt", "availableAt", "reversedAt" }],   // COD_CLEARING yo‘q
  "duplicates": [{ "at": "…", "eventId": "elchi:sold:1071" }],      // takroriy webhook — yozuv qo‘shilmagan
  "balances": [{ "accountId", "account": "AFFILIATE", "ownerName", "available" }],  // sotuvchi va optovik hisoblari
  "receipt": { "number": "CH-0161", "amount": 329000, "issuedAt": "…", "issuer": "virtual kassa", "fiscalSign": null }
}
```

«O‘tkazma» bloki (`Elchi o‘tkazmasi`) FE-19 dan (`reconciliation/items?day`) olinadi — bu yerda takrorlanmaydi.

## 6. `GET /admin/finance/elchi-account` — Elchi’dagi pul va ELCHI hisobi

```jsonc
{
  "asOf": "…",
  "atElchi": { "amount": 2416000, "parcels": 14, "delivered": 11, "refused": 3,
    "collected": 2731000, "elchiFee": 255000, "refusalFee": 60000 },
  "byAge": [   // 0 — bugun yakunlangan, 1 — kecha, 2 — 2 kun va undan eski (yig‘indi)
    { "bucket": 0, "finishedOn": "2026-12-19", "delivered": 3, "refused": 1, "collected": …, "elchiFee": …, "refusalFee": …, "expected": … }
  ],
  "account": { "id": "5", "hold": 290000, "available": -10000,
    "hiddenOrders": 19, "hiddenAmount": 190000, "refusalOrders": 5, "refusalAmount": 100000, "perOrder": 10000 },
  "remitted": { "since": "2026-11-20", "orders": 168 }     // pilot boshidan o‘tkazilgan buyurtmalar; yo‘q — null
}
```

Kutiladi = yig‘ilgan − Elchi haqi − rad to‘lovi − qisman kelgani. **Bugun yakunlangan posilkalar** FE-19
`awaiting` da yo‘q (u faqat ertangi o‘tkazma kunini beradi) — shuning uchun §6 kelmaguncha «bugun» qatori «server hali
bermaydi» deb turadi.

## 7. `GET /admin/finance/elchi-account/parcels?tab&search&productId&finishedOn&page&limit` — Elchi’dagi posilkalar

`tab`: `DELIVERED` | `REFUSED` | `LATE` (bo‘lmasa — hammasi); `finishedOn` — `YYYY-MM-DD`; `limit` standart 10; eng
eskisi tepada (Elchi o‘tkazmani shu tartibda taqsimlaydi).

```jsonc
{
  "items": [{ "orderId": "1088", "orderNumber": "L-1088", "productName": "Elektr choynak", "deliveryPoint": "DOOR",
    "kind": "DELIVERED", "finishedAt": "…", "ageDays": 3, "collected": 349000, "elchiFee": 60000, "refusalFee": 0,
    "expected": 157000, "paid": 132000, "state": "LATE" }],     // PENDING | PARTIAL | LATE (≥ 2 kun)
  "total": 14, "page": 1, "limit": 10, "totalPages": 2,
  "counts": { "ALL": 14, "DELIVERED": 11, "REFUSED": 3, "LATE": 1 },
  "products": [{ "id": "7", "name": "Elektr choynak" }]
}
```

## 8. Eksport va akt (fayl; `downloadFile` orqali — contract:check ko‘rmaydi)

| Yo‘l | Fayl |
|---|---|
| `GET /admin/finance/accounts/export?format=csv\|pdf` | `hisoblar_YYYY-MM-DD.csv` — hisob, turi, egasi, ushlab turilgan, mavjud, yozuvlar soni |
| `GET /admin/finance/accounts/{id}/entries/export?format=csv` | `yozuvlar_<id>_YYYY-MM-DD.csv` — yozuv, buyurtma, asos, summa, holat, vaqtlar |
| `GET /admin/finance/elchi-account/export?format=csv\|pdf` | `elchi_hisob_YYYY-MM-DD.csv` — buyurtma va trek, yakunlangan vaqt va yoshi, yig‘ilgan, Elchi haqi, rad to‘lovi, kutiladi. Mijoz ismi va telefoni **yo‘q**; tayyorlash auditga yoziladi |
| `GET /admin/finance/elchi-account/act?month=YYYY-MM&format=pdf` | `elchi_akt_YYYY-MM.pdf` — «Oylik akt-sverka» (o‘tkazmalar tarixi sarlavhasidagi tugma). Kelajak oy — 400 |

`Content-Disposition` da fayl nomi. Yo‘l yo‘q (404) — toast «server hali bermaydi».

## 9. Ochiq savollar va kelishmovchiliklar (egasiga)

1. **«Qo‘lda tuzatish» dialogi** (`moliya-hisoblar.holatlar`) taxtada `[taklif]` / «TZ’da yo‘q» / «qaror kerak» deb
   belgilangan — qurilmadi. Kerak bo‘lsa: `POST /admin/finance/accounts/{id}/adjustments {amount, bucket, reason,
   orderNumber?}` (ikki imzo, ADJUSTMENT jurnali, auditga) — alohida karta.
2. **Rad etilgan posilka**: backend 2 ta yozuv yozadi (Platforma −20 000, ELCHI +20 000, `ORDER_REFUSED`), dizaynda 1
   qator. Pul izida 2 qator ko‘rsatiladi (backend haqiqati), yig‘indi 0.
3. **ELCHI hisobi**: `hold` ga rad to‘lovlari ham kiradi (dizaynda faqat yashirin yetkazish 10 000 × N). O‘tkazmada
   hisobdan «Elchi ushlab qoldi» (`ELCHI_KEPT`) yozuvi bilan chiqadi. Yetkazilib, o‘tkazilgandan keyin qaytarilgan
   buyurtmada `ELCHI_KEPT` teskari qilinmaydi → `available` manfiy (har biriga −10 000). Bu to‘g‘rimi yoki Elchi qaytarishda
   yashirin qismni qaytaradimi?
4. **Qaytarilgan buyurtma** (MOL-4): har asl yozuvga ko‘zgu yoziladi, sotuvchi `available` manfiy bo‘lishi mumkin —
   keyingi daromaddan avtomatik ushlanadi (ekrandagi matn). Ushlash mexanizmi backendda tasdiqlansin.
5. **«Buyurtmani ochish»** (`/admin/orders/:id`) — FINANCE ga yopiq (ADMIN_ROLES), shuning uchun tugma faqat
   SUPERADMIN ga chiqadi. Moliyaga buyurtma kartasini o‘qish ruxsati berilsinmi?
6. **Bugun yakunlangan posilkalar** FE-19 `awaiting` da yo‘q — §6/§7 ularni bersin.
7. **`/admin/finance/ledger`** eski `seller_ledger` ni o‘qiydi (BE-22 dan keyin bo‘sh) — o‘chirilsinmi yoki §3 ga
   yo‘naltirilsinmi?
