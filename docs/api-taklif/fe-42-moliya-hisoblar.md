# FE-42: moliya — «Hisoblar», buyurtma pul izi va «Elchi bilan hisob-kitob» — API (BE-62) va qolgan taklif

**Holat (backend b0e9ab7):** BE-62 chiqdi — `admin-finance-accounts.controller.ts`, rollar **faqat FINANCE va
SUPERADMIN** (ADMIN ham 403 «Bu amal uchun ruxsat yetarli emas»). Frontend quyidagi haqiqiy yo‘llarga ulangan; mock —
`src/mocks/handlers/financeAccounts.ts` + `src/mocks/fixtures/financeAccounts.ts` (backend aynan: 400 matnlari, noma’lum
parametr «property X should not exist», tartib, sahifa). Backendda hali **yo‘q** yo‘llar (§5, §8) — taklif bo‘lib qoladi;
ular 404 qaytarsa ekranda «server hali bermaydi», soxta son yo‘q.

Dizayn: `moliya-hisoblar` №221, `moliya-pul-izi` №222, `moliya-elchi-hisobi` №220 (+ `.planshet`, `.mobil`,
`.holatlar`). Sahifalar: `/finance/accounts` («Balanslar» va «Pul izi» `?bolim=izi`, hisob — `?hisob=<TUR>:<ega|->`,
eski havola `?sotuvchi=<id>` → `AFFILIATE:<id>`), `/finance/elchi-account` (FE-19 «Kunlik sverka» yonidagi «Hisob-kitob»).

## 0. Ishlatilayotgan haqiqiy yo‘llar

| Endpoint | Ekranda |
|---|---|
| `GET /admin/finance/accounts` (BE-62) | Hisob turlari jadvali va kartalari (7 tur; COD_CLEARING — faqat «Σ = 0» izohida), sarlavha, «Sotuvchilarda mavjud / ushlab turilgan», kechki tekshiruv belgisi va qizil banner (`check.accountDiffs`), «Platforma hisoblari» guruhi |
| `GET /admin/finance/accounts?type=AFFILIATE\|WHOLESALER&ownerId&page&limit` | Sotuvchilar / Optovik ro‘yxati (`owners`). Hisoblar ≤ 100 — bitta so‘rov (`limit=100`), ism bo‘yicha qidiruv, saralash va sahifa ekranda; > 100 — server sahifasi, qidiruv faqat ega ID si bo‘yicha (`ownerId`), tartib — balans kamayishi |
| `GET /admin/finance/accounts/{type}/{ownerId\|-}/entries?state&page&limit` | Hisob kartasi (oxirgi 8 yozuv), «Barcha yozuvlar» paneli (tablar — `state`; tab sonlari — har holatga `limit=1` so‘rovining `total`i), formula — `verification` (jonli MOL-1) |
| `GET /admin/finance/elchi-account` | Elchi’dan kutilayotgan pul (`awaiting`), yosh guruhlari 0–2 / 3–7 / 8+ kun, kechikkan (`awaiting.late`), ledger ko‘prigi (`ledger`), ELCHI hisobi (`balance.lines`) |
| `GET /admin/finance/elchi-account/parcels?bucket&search&page&limit` | Elchi’dagi posilkalar (eskisi tepada): tablar — yosh guruhlari; buyurtma/trek aniq qidiruvi; mahsulot va kun filtri — tabdagi posilkalar ≤ 100 bo‘lsa ekranda, aks holda o‘chiq + izoh |
| `GET /admin/finance/reconciliation/days`, `/awaiting`, `/late`, `/items` (FE-19) | O‘tkazmalar tarixi, «Bugungi o‘tkazma», «Sverka farqi»; kechikkan — Elchi hisobi ochilmasa |
| `GET /admin/finance/withdrawals?status` va `?affiliateId&limit=1` (FE-20) | «Yechishga so‘ralgan, to‘lanmagan»; ro‘yxatdagi «Pul yechish» ustuni va karta niqobi (oxirgi so‘rovdan) |
| `GET /admin/finance/self-employed?page&limit` (sotuvchi ma’lumotnomasi, FE-20) | Sotuvchi ismi (BE-62 ism bermaydi); topilmasa «Sotuvchi #id» |
| `GET /admin/pricing/elchi-tariffs`, `GET /admin/finance/settings` | «Elchi tarifi» kartasi, «Qaytarish muddati» izohi |

`GET /admin/finance/elchi-account/tariff-gaps` (Q78) backendda bor — ekranda hali ishlatilmaydi (dizaynda bloki yo‘q).

## 1–4, 6, 7. Taklifdan haqiqiy API ga o‘tdi (b0e9ab7)

| Taklif (oldingi) | Haqiqiy (BE-62) | Ekrandagi farq |
|---|---|---|
| §1 `accounts/summary` (`withEntries`, `heldOrders`, `basis`) | `accounts` → `types[]` (`accountCount`, `hold`, `available`, `balance`, `reversed`, `feeHeld`, `nightlyDiff`), `totals.zeroSum` | «N tasida yozuv» o‘rniga «N ta hisob» (hisob birinchi yozuv bilan ochiladi); «Har yozuv asosi» — umumiy matn (narxlar API da yo‘q); ushlab turilgan buyurtmalar soni o‘rniga — `feeHeld` |
| §2 `accounts?group&entries&search&sort` | `accounts?type&ownerId&page&limit` → `owners` | Ega ismi, oqim kodi, mahsulot, karta, ochiq buyurtmalar — yo‘q (ism — sotuvchi ma’lumotnomasidan, karta — FE-20 oxirgi so‘rovidan); «Yozuvi yo‘q» filtri — o‘chiq (yozuvsiz egada hisob yo‘q), izoh bilan |
| §3 `accounts/{id}/entries?view` (`counts`, `sums`, `breakdown`) | `accounts/{type}/{ownerId}/entries?state…` → `account`, `verification`, sahifa | Formula «4 × 65 000 − …» o‘rniga holatlar bo‘yicha yig‘indi (`verification`) va «Σ REVERSED = 0»; teskari qilingan asl yozuv — `state: REVERSED` (oldingi holati `availableAt` dan) |
| §4 `balance-check` | `accounts` → `check` (`accountDiffs`, `stale`, …) | — |
| §6 `elchi-account` (`atElchi`, `byAge` bugun/kecha/2+, `account`, `remitted`) | `elchi-account` → `awaiting` (0–2 / 3–7 / 8+), `ledger`, `balance`, `transfers` | Rad etilgan posilka «Elchi’dan kutilayotgan» ga kirmaydi; guruhlar bo‘yicha yig‘ilgan va Elchi haqi yo‘q (faqat soni va qoldig‘i); «pilot boshidan o‘tkazilgan» — FE-19 kunlaridan |
| §7 `elchi-account/parcels?tab&productId&finishedOn` (`counts`, `products`) | `elchi-account/parcels?bucket&search` | Tablar — yosh guruhlari (Yetkazildi / Rad etildi / Kechikkan o‘rniga); mahsulot va kun filtri — faqat ≤ 100 posilkada |

## Qolgan taklif (backendda yo‘q yoki yetishmaydi)

1. **Ega ismi** `owners[]` da (`ownerName`, sotuvchi uchun oqim kodi) — moliya optoviklar ro‘yxatini o‘qiy olmaydi (403),
   sotuvchi ismi faqat JShShIR arizasidan; ism bo‘yicha qidiruv va saralash (`search`, `sort=available|-available`) —
   100 dan ortiq hisobda ekran faqat ID bo‘yicha qidiradi.
2. **Yozuvsiz egalar** (`entries=WITHOUT`) — «Yozuvi yo‘q» tabi uchun: tasdiqlangan, hali yozuvi yo‘q sotuvchilar.
3. **Yosh guruhi bo‘yicha yig‘ilgan va Elchi haqi** (`awaiting.buckets[].collected`, `elchiFee`) — dizayndagi
   «Yoshi bo‘yicha» jadvali ustunlari.
4. **Posilkalar filtri** `productId`, `finishedOn` (server tomonda) — 100 dan ortiq posilkada mahsulot va kun filtri.
5. **«Har yozuv asosi»** (`basis`) — tur bo‘yicha stavka (sotuvchi haqi 65 000, optovik narxlari, kol-markaz 12 000 …).
6. **Rad etilgan posilkalar** Elchi’dagi posilkalar ro‘yxatida (`parcels`, `state: REFUSED`, kutilgan summa manfiy —
   rad to‘lovi) — dizayndagi «Rad etildi» tabi; hozir backend faqat yetkazilgan, qaytarilmagan, qoldig‘i > 0 posilkani beradi,
   ekranda bu tab yo‘q va izohda «rad etilgan posilka bu ro‘yxatga kirmaydi» deyilgan.
7. §5 pul izi va §8 eksport/akt — quyida.

## 5. `GET /admin/finance/orders/{number}/trail` — buyurtma pul izi (b0e9ab7 da yo‘q)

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
  "entries": [{ "id", "journalKind", "account": "AFFILIATE", "ownerId", "ownerName", "streamCode", "lineKind", "amount",
    "state", "reversesEntryId", "createdAt", "availableAt", "reversedAt" }],   // COD_CLEARING yo‘q; asl teskari — REVERSED
  "duplicates": [{ "at": "…", "eventId": "elchi:sold:1071" }],      // takroriy webhook — yozuv qo‘shilmagan
  "balances": [{ "account": "AFFILIATE", "ownerId", "ownerName", "available" }],  // sotuvchi va optovik hisoblari
  "receipt": { "number": "CH-0161", "amount": 329000, "issuedAt": "…", "issuer": "virtual kassa", "fiscalSign": null }
}
```

«O‘tkazma» bloki (`Elchi o‘tkazmasi`) FE-19 dan (`reconciliation/items?day`) olinadi — bu yerda takrorlanmaydi.

## 8. Eksport va akt (b0e9ab7 da yo‘q; fayl — `downloadFile` orqali, contract:check ko‘rmaydi)

| Yo‘l | Fayl |
|---|---|
| `GET /admin/finance/accounts/export?format=csv\|pdf` | `hisoblar_YYYY-MM-DD.csv` — hisob, turi, egasi, ushlab turilgan, mavjud, yozuvlar soni |
| `GET /admin/finance/accounts/{type}/{ownerId\|-}/entries/export?format=csv` | `yozuvlar_<TUR>_<ega>_YYYY-MM-DD.csv` — yozuv, buyurtma, asos, summa, holat, vaqtlar |
| `GET /admin/finance/elchi-account/export?format=csv\|pdf` | `elchi_hisob_YYYY-MM-DD.csv` — buyurtma va trek, yakunlangan vaqt va yoshi, yig‘ilgan, Elchi haqi, qolgan (kutiladi). Mijoz ismi va telefoni **yo‘q**; tayyorlash auditga yoziladi |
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
6. **Bugun yakunlangan posilkalar** — BE-62 `elchi-account` ularni beradi (`notYetDue`), hal bo‘ldi.
7. **`/admin/finance/ledger`** eski `seller_ledger` ni o‘qiydi (BE-22 dan keyin bo‘sh) — o‘chirilsinmi yoki §3 ga
   yo‘naltirilsinmi?
