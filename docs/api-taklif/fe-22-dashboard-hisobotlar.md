# FE-22: «Boshqaruv paneli», hisobotlar va nazoratchi paneli — API taklifi

**Holat:** asosiy sonlar uchun backend **bor** — BE-46 `GET /admin/metrics?from&to&groupBy=DAY|AFFILIATE|OPERATOR|OFFER`
(ADMIN, SUPERADMIN; lid voronkasi BE-28 ta'riflari bilan, moliya qismi faqat `DAY` kesimida) va BE-39
`GET /admin/reports/s1-s3` (+ `/csv`). Brauzer buyurtma yoki lid ro'yxatini sahifalab yig'maydi (FE-22 TC3): hamma son
serverda hisoblanadi, ekranda faqat ko'rsatiladi. Dizayndagi ayrim bloklar uchun API **yo'q** — ular quyida
(§2–§7). Kelmasa (404) blok joyida qoladi: «API kutilmoqda» izohi va `[taklif: …]` belgisi bilan (dizayn bloki
tashlanmaydi). Taklif maydoni kelmasa — «—» yoki boshqa ro'yxatdan topiladi («Kelmasa» ustuni).

Mock — `src/mocks/handlers/metrics.ts` + `src/mocks/fixtures/metrics.ts` (namuna sanasi 14.01.2027, 14:37; foizlar
mock'da ham sanoqlardan BE-46 qoidalari bilan hisoblanadi; e2e: `setMockMetricsToday` — sahifa soati bilan bir xil
«bugun»). Frontend — `src/features/adminMetrics/*`, sahifalar `src/pages/AdminDashboardPage/*`,
`src/pages/AdminReportsPage/*`, `src/pages/SupervisorDashboardPage/*`, nazoratchi «Operatorlar» → «Hisobot» tabi
(`src/pages/SupervisorOperatorsPage/components/ReportTab.tsx`).

Dizayn: Panel 1 — `admin-panel`, `admin-hisobot-sotuvchi`, `admin-hisobot-operatorlar`, `admin-hisobot-offerlar`,
`admin-hisobot-ombor`, `nazoratchi-panel` (`.planshet`, `.mobil`, `.holatlar`). Egasining qarori: nazoratchi
operatorlar hisobotini `admin-hisobot-operatorlar` ko'rinishida oladi [taklif].

## 1. Ishlatilgan endpointlar

| Endpoint | Holat | Ekranda |
|---|---|---|
| `GET /admin/metrics?from&to&groupBy=DAY` | bor (BE-46) | dashboard: lidlar oqimi, 12 ko'rsatkich (moliya — `finance.totals`), kunlar bo'yicha |
| `GET /admin/metrics?…&groupBy=AFFILIATE` | bor (BE-46) | «Sotuvchilar» hisoboti, KPI qatori, jami qator, CSV |
| `GET /admin/metrics?…&groupBy=OPERATOR` | bor (BE-46) | «Operatorlar» hisoboti (admin), CSV |
| `GET /admin/metrics?…&groupBy=OFFER` | bor (BE-46) | «Offerlar» hisoboti, eng yuqori EPC tanlanadi |
| `GET /admin/reports/s1-s3?from&to&productId`, `…/csv` | bor (BE-39) | «Offerlar» → «S1 va S3 sinovi» kartasi, CSV |
| `GET /operator/queue-summary` | bor | «Hozir» bloki: navbat, bron, onlayn operatorlar |
| `GET /supervisor/red-list` | bor | «Hozir» → «Qizil ro'yxat» soni |
| `GET /admin/users?role=AFFILIATE` (+ `sanction`) | bor (FE-15 maydoni) | sotuvchi nomlari, «Ogohlantirish» / «Haq ushlangan» belgilari |
| `GET /admin/users?role=OPERATOR_LEAD` (`isBlocked`) | bor | operator nomlari, «bugun ishlamadi» qatorlari |
| `GET /admin/fraud/incidents?state=OPEN&rule=FAKE_CONFIRM` | bor (BE-35) | operatorlar jadvalida hodisa belgisi va havolasi |
| `GET /admin/products?status=ACTIVE` | bor | offer nomi va narxi (taklif maydoni kelmasa) |
| `GET /admin/inventory/stock`, `…/shipments`, `…/lots`, `…/movements?dateFrom&dateTo` | bor (BE-17) | «Ombor» hisoboti: qoldiq, nuqson, muddat, harakatlar |
| `GET /warehouse/pick-list`, `/warehouse/handover-acts`, `/warehouse/returns` | bor (BE-19) | «Ombor»: bugungi jo'natish, akt, qaytganlar |
| `GET /supervisor/metrics?from&to&groupBy=DAY\|OPERATOR` | **taklif** (§2) | nazoratchi paneli, nazoratchi «Hisobot» tabi |
| `GET /admin/metrics/streams?from&to&affiliateId` | **taklif** (§3) | «Sotuvchilar» → qatorni ochish (sahifalar) |
| `GET /admin/reports/offers/{productId}/refusals?from&to` | **taklif** (§4) | «Offerlar» → «Natijalar va rad sabablari» |
| `GET /admin/reports/offers/{productId}/regions?from&to` | **taklif** (§5) | «Offerlar» → «Viloyatlar» |
| `GET /admin/finance/affiliate-balances` | **taklif** (§6) | dashboard → «Sotuvchilarda N so'm» |

Xatolar: BE-46 da davr 366 kundan oshsa yoki `from > to` — 400 (sahifa xato kartasi, «Qayta urinish»); moliya 8 s dan
oshsa — 503 `RECONCILIATION_TIMEOUT` (oxirgi ma'lumot «N dan beri yangilanmadi» banneri bilan qoladi).

## 2. BE-46 qatoriga maydonlar (`PlatformLeadMetricsRowDto`, taklif)

| Maydon | Kesim | Turi | Nima uchun | Kelmasa |
|---|---|---|---|---|
| `name` | AFFILIATE, OPERATOR, OFFER | `string \| null` | qator nomi («Kamola N.», «Simsiz quloqchinlar») | `/admin/users`, `/admin/products` dan; topilmasa — id |
| `worked` | OPERATOR | `number \| null` | tasdiq foizi maxraji — shu davrda ishlagan yaroqli lidlar («94 / 216»). Backend `approveRate` ni shundan hisoblaydi, lekin sonni bermaydi | foiz chiqadi, maxraj — «[taklif]» |
| `inTransit` | DAY, AFFILIATE, OFFER | `number \| null` | «Yo'lda» — tasdiqlangan, hali yakunlanmagan buyurtmalar | «—» |
| `goodsTotal` | DAY, AFFILIATE, OFFER | `number \| null` | o'rtacha chek asosi (yetkazilgan buyurtmalar tovar summasi) — CSV | «—» |
| `productName`, `streams` | AFFILIATE | `string \| null`, `number \| null` | «Simsiz quloqchinlar · 3 sahifa» | ikkinchi qator ko'rinmaydi |
| `price` | OFFER | `number \| null` | «262 000 so'm» | `/admin/products` dagi narx |
| `inReview` | AFFILIATE | `number \| null` | «7 ariza tekshiruvda» (lid emas) | ko'rinmaydi |

`PlatformFinanceMetricsRowDto` ga: `withdrawalsPaid: number | null` — «Pul yechish vaqti» asosi («3 ta to'langan
so'rov»). Kelmasa — asos matni chiqmaydi. `contributionPerSale` hozir `null` — ko'rsatkich «[summa]» bilan turadi.

`GET /operator/queue-summary` ga: `scheduledToday: number` — bugun rejalashtirilgan qo'ng'iroqlar («Hozir» bloki).
Kelmasa — operatorlardagi `scheduledCalls` yig'indisi.

**Filtrlar (`groupBy=AFFILIATE`):** `productId` — sotuvchi qatorlari shu mahsulot lidlari bo'yicha; `affiliateStatus`
— `ACTIVE | WARNING | HOLD` (FE-15 `sanction`). Backend noma'lum parametrni rad etsa (400) — frontend uni tashlab
qayta so'raydi, filtr tanlovi turadi, ostida «Filtr API da yo'q — hamma sotuvchi ko'rsatildi [taklif]».

**Ta'rif farqi:** dizayn foizlarni «natija kiritilgan lidlar bo'yicha» sanaydi (navbat va brondagi lidlar natija
kiritilgach qo'shiladi); BE-46 davrda kelgan hamma lidni sanaydi. Ekranda izoh: «[taklif: API davrda kelgan hamma
lidni sanaydi]». Taklif — `leads.totals` ga `resolved` (natija kiritilgan lidlar) yoki shu ta'rif bo'yicha hisob.

## 3. Nazoratchi ko'rsatkichlari — `GET /supervisor/metrics` (taklif)

BE-46 `/admin/metrics` nazoratchiga yopiq (403), dizayn: «[taklif: ko'rsatkichlar API si nazoratchiga yopiq]».

```
GET /supervisor/metrics?from=2027-01-14&to=2027-01-14&groupBy=DAY|OPERATOR
→ 200 PlatformMetricsDto (finance: null) — faqat nazoratchi jamoasidagi operatorlar lidlari bo'yicha
```

- Rol: `SUPERVISOR` (o'z jamoasi), `ADMIN`/`SUPERADMIN` — hamma.
- `groupBy`: faqat `DAY` va `OPERATOR` (boshqasi — 400).
- Qatorlar va ta'riflar BE-46 bilan bir xil (§2 maydonlari bilan).

Kelmasa (404): nazoratchi panelida «Hozir» bloki (queue-summary, red-list) ishlaydi; ko'rsatkichlar va
operatorlar jadvali o'rnida «Ko'rsatkichlar backend nazoratchiga ochganda chiqadi» kartasi; «Hisobot» tabida ham
shunday karta.

## 4. Sotuvchi sahifalari — `GET /admin/metrics/streams` (taklif)

BE-28 `STREAM` kesimi faqat sotuvchining o'ziga (`/affiliate/stats`). Admin sotuvchi qatorini ochganda:

```
GET /admin/metrics/streams?from&to&affiliateId=U-0001
→ 200 { rows: [ PlatformLeadMetricsRowDto & { code: "k7m2qa", productName, price: 262000, createdAt } ] }
```

Kelmasa (404): ochilgan qator ostida «Sahifa kesimi API da hali yo'q [taklif: GET /admin/metrics/streams]».
Eksport oynasidagi «Sahifalar bo'yicha» varianti ham shu endpointga bog'liq — hozir o'chiq.

## 5. Offer rad sabablari — `GET /admin/reports/offers/{productId}/refusals` (taklif)

```
GET /admin/reports/offers/501/refusals?from&to
→ 200 {
  validLeads: 204, finished: 90,
  outcomes: { confirmed: 102, refused: 58, noContact: 14, inProgress: 30 },
  reasons: [ { reason: "TOO_EXPENSIVE", count: 27 }, { reason: "NOT_NEEDED", count: 17 },
             { reason: "BOUGHT_ELSEWHERE", count: 9 }, { reason: "OTHER", count: 5 } ],
  notTaken: 27          // posilka — mijoz olmadi
}
```

`reason` — operator rad sababi (`LeadRejectReason`). Kelmasa (404) — karta joyida «Offer bo'yicha rad sabablari API
da hali yo'q».

## 6. Offer viloyatlari — `GET /admin/reports/offers/{productId}/regions` (taklif)

```
GET /admin/reports/offers/501/regions?from&to
→ 200 { rows: [ { regionId: "1726", name: "Toshkent shahri", leads: 46, validLeads: 39, confirmed: 21,
                  delivered: 14, refused: 4 }, …, { regionId: null, name: "Boshqa 6 hudud", … } ] }
```

Viloyat — mijoz manzili (buyurtma) bo'yicha, lid soni kamayishi tartibida; 8 tadan keyingilari bitta «Boshqa» qatorida.
Kelmasa (404) — «Viloyat kesimi API da hali yo'q».

## 7. Sotuvchilardagi pul — `GET /admin/finance/affiliate-balances` (taklif)

```
GET /admin/finance/affiliate-balances
→ 200 { held: 1277500, heldOrders: 19, available: 8752500, requested: 6520000, requestedCount: 3,
        transferDay: "2027-01-14", transferReceivedAt: null, generatedAt: "2027-01-14T09:37:00Z" }
```

- `held` — yetkazilmagan buyurtmalar uchun ushlab turilgan haq (`heldOrders` ta buyurtma);
- `available` — yechish mumkin; `requested` — yechish so'rovlarida (`requestedCount` ta);
- `transferDay`, `transferReceivedAt` — Elchi o'tkazmasi (kelmagan bo'lsa `null` — «kutilmoqda»).

Kelmasa (404) — blok «Sotuvchilar balansi jami API da hali yo'q».

## 8. Boshqa farqlar (API yo'q, frontend o'zi yig'maydi)

| Dizayn bloki | Hozir | Taklif |
|---|---|---|
| «Ombor» → «Qaytganlar» — bugun saralanganlar | faqat saralanmaganlar (`/warehouse/returns`) | `GET /warehouse/returns?sortedFrom&sortedTo` yoki `sortedToday` soni |
| «Ombor» → «Harakatlar» — tur bo'yicha jami | oxirgi 6 ta yozuv (`/admin/inventory/movements?limit=6`) | `GET /admin/inventory/movements/summary?from&to` → `{ type, qty }[]` |
| «Ombor» → jo'natish ulushi (o'tgan kunlar, 14:00 gacha tasdiqlangan / jo'natilgan) | bugungi pick-list va akt | `GET /warehouse/shipping-rate?from&to` |
| «Operatorlar» → operator yon paneli (480 px, holatlar) | ism → `/admin/users/{id}` (admin) yoki operator profili (nazoratchi) | BE-46 `OPERATOR` + operator profili API si (FE-21) birga |
| «Eksport» → «Sahifalar bo'yicha» | o'chiq | §4 endpointi bilan |
| «Yetkazish» hisoboti | bo'lim joyi, «API kutilmoqda» | BE-29 (Elchi) ko'rsatkichlari bilan alohida karta |
