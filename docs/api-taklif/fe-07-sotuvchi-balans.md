# FE-07: Sotuvchi «Balans» va pul yechish — API taklifi

**Holat:** balans, pul yechish so'rovlari (BE-23) va to'lov kartasi (BE-32) backendda **bor** — frontend ularni
o'zgartirmasdan ishlatadi (§1). Bu hujjat faqat **yetishmayotgan** narsalarni taklif qiladi: balans harakatlari
ro'yxati (§2), xato sababi kodi (§3), rad etilgan vaqt (§4), kvitansiya (§5), provayderdan qaytish manzili (§6) va
«Tekshiruvda» ko'rsatkichi (§7).

Mock — `src/mocks/handlers/sellerFinance.ts`, namunalar `src/mocks/fixtures/sellerFinance.ts`
(`mockSellerFinance` cookie = `design` | `rich` | `negative` | `statuses`; `mockPayoutCard` = `pilot` |
`provider-error`). Frontend — `src/features/sellerFinance/*`, sahifa `src/pages/AffiliateBalancePage/*`, karta bloki
Profilda (`src/pages/SellerProfilePage`).

Dizayn: Panel 2 — `sotuvchi-balans`, `sotuvchi-pul-yechish`, `sotuvchi-yechish-tarixi`, `sotuvchi-karta`
(`.planshet`, `.mobil`, `.holatlar`).

## 1. Ishlatilgan endpointlar (backendda bor)

| Endpoint | Nima uchun |
| --- | --- |
| `GET /affiliate/balance` → `AffiliateBalanceDto` | hamyon (`available`, `hold`), blok sababi (`blockReason`), qoidalar (`minAmount`, `taxPercent`, `twoApprovalAbove`), `selfEmployed` |
| `GET /affiliate/withdrawals?page&limit&status` → `WithdrawalPageDto` | «So‘rov holati» (oxirgi so'rov), «Pul yechish so‘rovlari» tabi; `status=PAID` — «kartaga yechilgan» jami |
| `POST /affiliate/withdrawals {amount}` → `WithdrawalDto` | so'rov yuborish; xatolar — 400 `BUSINESS_RULE_VIOLATION` (matn bo'yicha, §3) |
| `GET /affiliate/payout-card` → `PayoutCardInfoDto` | karta niqobi (`8600 **** **** 1234`), `enabled: false` — pilot |
| `POST /affiliate/payout-card/session` → `{url, expiresAt}` | provayder sahifasi (yangi oynada); 503 — pilot, 502 — provayder xatosi, 429 |
| `GET /affiliate/stats?from&to` (BE-28) | «Jami yozilgan haq» = `incomeHold + incomeAvailable` — «Statistika» (FE-06) bilan bir manba |

Tenglik (FE-07 mezon 2): `stats.incomeHold = balance.hold`, `stats.incomeAvailable = balance.available + Σ PAID.amount`,
ya'ni **jami = mavjud + ushlab turilgan + kartaga yechilgan**. Frontend «Jami» ni `from=2026-01-01` dan so'raydi —
backend sotuvchining birinchi sahifasi kunidan sanaydi.

## 2. Balans harakatlari — `GET /affiliate/balance/movements` (taklif)

Dizayn «Tarix → Balans harakatlari»: har yozuv buyurtma raqamiga bog'langan — haq (asosiy + ustama), teskari yozuv,
pul yechish; holat va «Elchi pulni o‘tkazdi» kuni. Hozir bunday ro'yxat yo'q (ledger ichida). 404 bo'lsa frontend tab
o'rnida «Balans harakatlari hali ulanmagan» deb yozadi, qolgan sahifa ishlaydi.

```
GET /affiliate/balance/movements?page=1&limit=10&state=HOLD&streamCode=k7m2qa&from=2027-01-01&to=2027-01-14
(AFFILIATE; from/to — Toshkent kuni, ikkalasi ham kiradi; yangisi birinchi)
→ { items: BalanceMovementDto[], total, page, limit, totalPages }

BalanceMovementDto = {
  id: string,
  kind: 'FEE' | 'REVERSAL' | 'WITHDRAWAL' | 'FEE_CANCELLED',
  state: 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'REVIEW' | 'CANCELLED' | 'PAID',
  amount: number,              // ishorali: haq +, teskari yozuv va yechish −
  at: string,                  // yetkazildi / qaytardi / to'landi vaqti (ISO)
  leadId: string | null,       // «L-1183»
  streamCode: string | null,
  productName: string | null,
  baseFee: number | null,      // asosiy haq
  markup: number | null,       // sotuvchi ulushi ustamadan (0 — ustama yo'q)
  pagePrice: number | null,    // ustama hisobi: sahifa narxi − tasdiqlangan narx
  approvedPrice: number | null,
  releasedAt: string | null,   // Elchi pulni o'tkazgan vaqt (HOLD da null)
  originalAmount: number | null, originalAt: string | null,   // teskari yozuvda — asl yozuv
  withdrawalId: string | null, cardMask: string | null,       // yechish yozuvida
  taxAmount: number | null, netAmount: number | null,
  reason: string | null        // tekshiruvda / bekor qilingan haq sababi
}
```

`state` filtri: `HOLD | AVAILABLE | REVERSED | REVIEW | CANCELLED`. Noto'g'ri qiymat — 400 `VALIDATION_ERROR`.

## 3. Pul yechish xatosi — alohida kod (taklif)

Hozir `POST /affiliate/withdrawals` ning hamma qoida xatolari bitta `400 BUSINESS_RULE_VIOLATION`, farqi faqat matnda.
Frontend matnni o'qib ajratadi (`src/features/sellerFinance/lib/withdrawalErrors.ts`):

| Matn boshi | Sabab |
| --- | --- |
| «Eng kam so‘rov — …» | `BELOW_MIN` |
| «O‘zini o‘zi band qilganlik maqomi tasdiqlanmagan …» | `NOT_SELF_EMPLOYED` |
| «Bugun so‘rov yuborilgan: kuniga bitta so‘rov» | `DAILY_LIMIT` |
| «Yechish mumkin bo‘lgan summa … — so‘ralgani …» | `OVER_AVAILABLE` |
| «amount: butun so‘m bo‘lishi kerak» | `INVALID_AMOUNT` |

Matn o'zgarsa sabab yo'qoladi (umumiy xato ko'rinadi). Taklif: `details.reason` yoki alohida kodlar
(`WITHDRAWAL_BELOW_MIN`, `WITHDRAWAL_NOT_SELF_EMPLOYED`, `WITHDRAWAL_DAILY_LIMIT`, `WITHDRAWAL_OVER_AVAILABLE`) —
frontend ularni allaqachon birinchi navbatda tekshiradi.

## 4. Rad etilgan vaqt — `WithdrawalDto.rejectedAt` (taklif)

`REJECTED` so'rovda kim va qachon rad etgani yo'q (`paidAt`, `failedAt` bor). Bosqichlarda «Rad etildi — [vaqt] ·
moliya bo‘limi» vaqtsiz ko'rinadi. Taklif: `rejectedAt: string | null` (va `rejectedBy`).

## 5. Kvitansiya — `GET /affiliate/withdrawals/{id}/receipt` (taklif)

Dizayn: to'langan so'rovda «Kvitansiya (PDF)». Javob — `application/pdf` (`Content-Disposition` bilan); so'rov `PAID`
bo'lmasa yoki kvitansiya hali yo'q — 404 (frontend «Kvitansiya hali tayyor emas» deydi).

## 6. Provayderdan qaytish

`PAYOUT_RETURN_URL` — `https://<kabinet>/profile?karta=qaytdi`. Frontend shu belgini ko'rsa karta so'rovini 3 s da
qayta so'raydi va yangi karta kelganda «Karta qo‘shildi» deydi. Provayder sahifasi yangi oynada ochiladi; brauzer
oynani to'ssa — joriy oynada.

Pilot (`enabled: false`): karta qo'shib bo'lmaydi, pul yechish ochiq (to'lovni moliya qo'lda o'tkazadi) — karta talab
qilinmaydi. Pilotda `card` kelsa ham so'rov kartaga bog'lanmaydi (`payoutMode: MANUAL`) — frontend «Pul yechish»
blokida va tasdiq oynasida kartani emas, «moliya bo‘limi qo‘lda o‘tkazadi» izohini ko'rsatadi. `enabled: true` va karta
yo'q — frontend «Pul yechish uchun to‘lov kartasi kerak» deb tugmani yopadi.

## 7. Ochiq savollar

- **«Tekshiruvda» ko'rsatkichi** (dizayn: firibgarlik tekshiruvidagi haq, hamyonda 4-ko'rsatkich) — `AffiliateBalanceDto`
  da maydon yo'q; ko'rsatilmadi. Taklif: `review: number`, `reviewLeads: number`.
- **«1 tasi qaytarildi»** (jami ostidagi izoh) — qaytarilgan buyurtmalar soni manbasi yo'q; ko'rsatilmadi.
- **Bloklangan hisob** (dizayn holati «Hisobingiz bloklangan») — `blockReason` da `BLOCKED` yo'q.
