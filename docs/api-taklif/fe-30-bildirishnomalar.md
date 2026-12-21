# FE-30: Xabarlar — sotuvchi va admin panelida qo‘ng‘iroqcha — API va taklif

**Holat:** qo‘ng‘iroqcha backend `dev` be908a7 dagi BE-47 endpointlari bilan ishlaydi (§1) — yangi endpoint
kerak emas. Backend xabarni `title` + `body` matni bilan beradi; dizayndagi qator (mahsulot · sahifa kodi, o‘ngda
summa, pastda izoh) uchun `data` ga maydonlar **taklif** (§2–§4). Kelmasa sahifa buzilmaydi: sarlavha o‘rnida backend
`body` (unda buyurtma raqami, tovar va haq bor), ostida turning izohi; bosilganda — bo‘lim sahifasi (aniq qatorsiz).

Mock — `src/mocks/fixtures/notifications.ts` + `src/mocks/handlers/common.ts` (har foydalanuvchiga o‘zi; e2e
yordamchilari: `resetMockNotifications(now)`, `pushMockSellerOrderNotification`, `depleteMockOfferStock`).
Frontend — `src/features/notifications/*` (qo‘ng‘iroqcha, panel, telefon varag‘i, «Hammasi o‘qildi» oynasi),
`src/pages/AffiliateHomePage/components/NewsToday.tsx` (sotuvchi-bosh «Bugungi xabarlar» — shu turlar).

Dizayn: Panel 2 — `umumiy-bildirishnomalar` (`.planshet`, `.mobil`, `.holatlar`), `umumiy-karkas` (qo‘ng‘iroqcha
joyi), `xabar-sotuvchi`, `xabar-pul`, `xabar-xodim` (va `.holatlar`). Manba — TZ 6.12.

## 1. Ishlatilgan endpointlar (bor)

| Endpoint | Ekranda |
|---|---|
| `GET /notifications?page=1&limit=20` | qo‘ng‘iroqcha soni (`unreadCount`), panel ro‘yxati, sotuvchi-bosh «Bugungi xabarlar». Faqat joriy foydalanuvchiniki (token `sub`) — foydalanuvchi ID si so‘rovda **yo‘q** (TC4) |
| `PATCH /notifications/{id}/read` | xabar bosilganda (oldin optimistik o‘qilgan, xato bo‘lsa qaytariladi). Boshqa foydalanuvchiniki — 404 |
| `PATCH /notifications/read-all` | «Hammasi o‘qildi» → tasdiq oynasi → «O‘qilgan qilish» |

Yangilanish: FE-02 `useLiveQuery` — har 60 s (fon varag‘ida ham), oynaga qaytilganda darhol; ulanish uzilsa umumiy
«Aloqa yo‘q» bannerida. Sessiya tugagan bo‘lsa so‘rov yuborilmaydi.

Turlar (backend `apps/notification-service`):

| `type` | Kimga | Belgi | Bosilsa |
|---|---|---|---|
| `seller_new_sale` | sotuvchi (buyurtma egasi) | «Yangi sotuv», ko‘k | Lidlar `/affiliate/leads` (backend `leadId` yubormaydi; kelsa — `?lead={leadId}`, §2) |
| `seller_delivered` | sotuvchi | «Yetkazildi», yashil | Balans `?order={orderId}` |
| `seller_refused` | sotuvchi | «Rad etildi», qizil | Lidlar `/affiliate/leads` (kelsa — `?lead={leadId}`) |
| `withdrawal_paid` | sotuvchi | «Pul o‘tkazildi», yashil | Balans `?tab=withdrawals&withdrawal={withdrawalId}` — «Pul yechish so‘rovlari», shu so‘rov ajratilgan |
| `withdrawal_failed` | sotuvchi | «To‘lov o‘tmadi», qizil | Balans `?tab=withdrawals&withdrawal={withdrawalId}` |
| `withdrawal_rejected` | sotuvchi | «Rad etildi», qizil | Balans `?tab=withdrawals&withdrawal={withdrawalId}` — **taklif** (§4) |
| `offer_out_of_stock` | sotuvchi (sahifasi bor), admin, superadmin | «Qoldiq tugadi», kulrang | sotuvchi — offer kartasi `/affiliate/offers/{productId}`; admin — «Qoldiq» `/admin/inventory` |
| `fraud_measure` | sotuvchi | chora nomi («Ogohlantirish», «Sahifa to‘xtatildi», «Sotuvchi bloklandi») | «Sifat va choralar» `/affiliate/quality` — `data = {action, streamId, streamCode}`, faqat WARN, STOP_STREAM, BLOCK_AFFILIATE (BE-66, b0e9ab7) |
| `offer_price_changed` | sotuvchi (shu offerda sahifasi bor) | belgisiz | offer kartasi `/affiliate/offers/{productId}` (BE-68) |
| `lead_callback_reminder` | operator | belgisiz | «Ish joyi» `/operator` — dizayn §4 «Ish joyi: vaqtida lid navbatda birinchi» (BE-66) |
| `fraud_fee_overdue` | admin, superadmin | belgisiz | «Ushlangan haqlar» `/admin/fraud/fees` (BE-65) |
| `lot_blocked` | admin, superadmin | belgisiz | «Qoldiq» `/admin/inventory` (BE-58) |
| `base_price_approved`, `base_price_rejected` | optovik | belgisiz | mahsulot kartasi `/wholesaler/products/{productId}` (BE-68) |
| `lot_expiry_warning`, `lot_blocked_wholesaler`, `lot_stale_weekly`, `lot_return_scheduled`, `lot_return_rejected` | optovik | belgisiz | «Qoldiq» `/wholesaler/stock` — dizayn §4 «Qoldiq → «Muddat»; partiya» (BE-58, BE-98, BE-57; backend `listPath` `/wholesaler/stock/stale-lots` — frontendda bunday sahifa yo‘q) |
| `wholesaler_return_ready`, `wholesaler_return_handed`, `wholesaler_return_cancelled` | optovik | belgisiz | «Qaytgan tovar va brak» `/wholesaler/returns` — OT-aktlar (BE-57) |
| `problem_orders_daily` | nazoratchi | belgisiz | «Buyurtmalar» → «Muammoli» `/supervisor/orders/problems` (FE-74; backend `path` `/supervisor/problem-orders` — frontendda bunday yo‘l yo‘q) |
| `broadcast`, `lot_return_requested` | hamma / admin | belgisiz | sahifasiz: frontendda sahifa yo‘q (admin «Qaytarib olish so‘rovlari») — faqat o‘qiladi |

Pul xabarlarida `data` — faqat `{withdrawalId}` (`order-sms.controller.ts` onWithdrawalPaid, onWithdrawalFailed).
Balans sahifasi `withdrawal` ni o‘qiydi: «Pul yechish so‘rovlari» tabi ochiladi, so‘rov birinchi sahifada bo‘lsa —
qatori ajratiladi (`aria-current`, moliya-yechish «so‘rov tanlangan» foni) va ko‘rinadigan joyga suriladi. ID kelmasa
— tab baribir ochiladi. So‘rov birinchi sahifada bo‘lmasa — ro‘yxat odatdagidek (sotuvchi uchun so‘rovni ID bilan
olish endpointi yo‘q: `GET /affiliate/withdrawals` faqat `page`, `limit`, `status`).

Boshqa turlar (optovik, ombor, moliya — o‘z kartalarida) belgisiz chiqadi: sarlavha — `title`, matn — `body`;
bosilganda faqat o‘qiladi. `?order=` (Balans harakatlari) — harakatlar endpointi (fe-07 taklifi) kelganda o‘qiladi;
hozir backendda yo‘q, tab «hali ulanmagan» izohini ko‘rsatadi, hamyon (ushlab turilgan) ishlaydi.

## 2. Sotuvchi buyurtma xabarlari — `data` ga (taklif)

Backend hozir: `{orderId, orderNumber, status}`.

| Maydon | Turi | Nima uchun | Kelmasa |
|---|---|---|---|
| `leadId` | string | «Yangi sotuv» / «Rad etildi» → Lidlar, shu lid (Lidlar ro‘yxatida buyurtma ID si yo‘q — `AffiliateLeadRowDto`) | `/affiliate/leads` (filtrsiz) — hozirgi holat; mock ham yubormaydi |
| `productId` | string | (keyin) offer kartasi | — |
| `productName` | string | sarlavha «Simsiz quloqchinlar · k7m2qa» | sarlavha = `body` («L-1183 · Simsiz quloqchinlar ×1. Sotuvchi haqi: 65 000 so‘m») |
| `streamCode` | string \| null | sarlavhadagi sahifa kodi, «Hammasi o‘qildi» oynasi ro‘yxati | mahsulot nomi yoki buyurtma raqami |
| `fee` | number \| null | o‘ngda «+65 000 so‘m»; «Haqingiz 86 250 so‘m — mijoz to‘lagach yoziladi» | summa ko‘rsatilmaydi, izoh qisqa |
| `markup` | number | «L-1157 · 65 000 + ustama 21 250 · ushlab turilgan» | ustamasiz izoh |

Sotuvchiga mijoz raqami va manzili berilmaydi (BE-28) — taklifda ham yo‘q.

## 3. «Offer qoldig‘i tugadi» — `data` ga (taklif)

Backend hozir: `{productId}`, `body`: «‹nom› omborda qolmadi — yangi buyurtma qoldiq kelguncha yaratilmaydi.»

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `productName` | sarlavha «Bolalar termos shishasi» | sarlavha = `body` |
| `wholesalerName` | admin izohi «Namuna Savdo MChJ · qoldiq 0 — offer sotuvchilarga yopildi» | «Qoldiq 0 — offer sotuvchilarga yopildi» |

## 4. Pul yechish natijasi — `data` ga va yangi tur (taklif)

Backend hozir: `{withdrawalId}`; summa va karta faqat `body` matnida.

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `amount`, `tax`, `net` | o‘ngda «685 575 so‘m»; «so‘rov 14.01.2027: 692 500 so‘m, 1% soliq 6 925 so‘m» | izoh = `body` |
| `cardMask` (`8600 **** **** 7731`), `cardBrand` (`UZCARD` \| `HUMO`) | «Uzcard ···· 7731» (faqat oxirgi 4 raqam, BE-32 TC3) | brend raqam boshidan (8600/5614 — Uzcard, 9860 — Humo); karta yo‘q — izoh = `body` |
| `requestedAt` (ISO) | «so‘rov 14.01.2027, 12:47» | izoh = `body` |
| `reason` | «Sabab: …» (o‘tmadi, rad etildi) | «[sabab — provayder javobi, EQ-08]» (dizayn o‘rinbosari) |

`withdrawal_rejected` — moliya so‘rovni rad etganda (TZ 6.12 «rad etildi», `xabar-pul` 3-kadr): backendda hodisa
yo‘q (`finance.withdrawal` da `REJECTED` holati bor, xabar yuborilmaydi). Taklif: `title` «Pul yechish so‘rovi rad
etildi», `data` — yuqoridagi maydonlar va `reason`; SMS va kabinet.

## 5. Ochiq savollar

- **Saqlash muddati** — panel pastida «Saqlanadi: [muddat — TZ’da yo‘q]» (dizayn bilan bir xil o‘rinbosar). TZ va
  backendda muddat yo‘q; qaror bo‘lsa matn bitta kalitda (`notifications.keepTbd`).
- **«Hammasini ko‘rish»** — `/notifications` sahifasi (umumiy-bildirishnomalar-hammasi, bosqich «?») o‘z kartasida;
  hozir «Tez orada» sahifasi. Ro‘yxat uchun shu `GET /notifications?page&limit` (va `unreadOnly`) yetadi.
- Panel oxirgi 20 xabarni ko‘rsatadi; soni `unreadCount` dan (20 dan ko‘p bo‘lsa ham to‘g‘ri).
