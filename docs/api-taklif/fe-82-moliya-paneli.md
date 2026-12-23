# FE-82: «Moliya paneli» — API (mavjud va taklif)

**Holat:** backendda (dev `22a9115`) moliya paneli uchun alohida yo'l yo'q — kutilayotgan karta BE-105. Panel
bloklarining ko'pi mavjud moliya API laridan quriladi (1-bo'lim, real backendda tekshirilgan). Faqat **kunlik pul
oqimining chiqim qismi** va **pul yechish muddati** uchun yangi yo'l kerak — `GET /admin/finance/panel` (2-bo'lim).
Yo'l 404 qaytarsa, ekran shu ikki joyda «… server hali bermaydi» deydi (soxta raqam yo'q), pul oqimi grafigi esa
faqat real Elchi o'tkazmalarini kirim sifatida ko'rsatadi.

Dizayn: taxta chizilmagan (DZ-18). Sahifalar ro'yxati №230 `moliya-panel` («Kunlik pul oqimi, qoldiqlar, Elchi hisobi,
sverka farqi, yechish muddati»; holatlar «davr; to‘ldirilgan; farq bor»; namuna «E-Admin-Dashboard (pul bloki)»).
Ekran FE-22 «Boshqaruv paneli» (KPI qatori, davr tanlash, «Real vaqtda yangilanadi · HH:MM») va FE-42 «Elchi bilan
hisob-kitob» (kutilayotgan pul, yosh bo'laklari) naqshlarida.

| Ekran | Yo'l | Rollar | Menyu |
| --- | --- | --- | --- |
| Moliya paneli | `/finance/panel` (davr `?davr=last7\|…\|custom&dan&gacha`) | FINANCE, SUPERADMIN | FINANCE — «Moliya» bo'limida birinchi |

Frontend: `src/features/financePanel/*`, `src/pages/FinancePanelPage/*`, mock `src/mocks/handlers/financePanel.ts`.

## 1. Ishlatilgan mavjud backend (real backendda tekshirilgan)

| Endpoint | Rollar | Panelda |
| --- | --- | --- |
| `GET /admin/finance/accounts` (BE-62) | FINANCE, SUPERADMIN | «Qoldiqlar»: sotuvchilar, optoviklar, platforma, call-markaz, soliq — ushlab turilgan (`hold`) va mavjud (`available`), hisoblar soni |
| `GET /admin/finance/elchi-account?from&to` (BE-62) | FINANCE, SUPERADMIN | «Elchi bilan hisob»: kutilayotgan pul (`awaiting` — soni, summasi, 0–2 / 3–7 / 8+ kun, kechikkan, muddati kelmagan), Elchi hisobi qoldig'i (`balance`); davrdagi o'tkazmalar (`transfers.days` = `reconciliation/days`): «Elchi o'tkazmalari» KPI, pul oqimining Elchi kirimi, «Sverka farqi» KPI (Σ `openDiff`) |
| `GET /admin/finance/withdrawals?status&page&limit` (BE-32) | ADMIN, FINANCE, SUPERADMIN | «To‘lovga kutilayotgan» karta: REQUESTED + APPROVED + PAYING so'rovlar soni, summasi, kartaga o'tadigani, 24 soatdan oshgani |

Ta'riflar (ekran hisoblamaydi, faqat jamlaydi):

- **Elchi kirimi (kun)** — `transfers.days[]` da `transferAt` bor kun uchun `elchiTotal` (o'tkazma − Elchi ushlagan rad
  to'lovi); kun — `remittance_item.created_at` ning Toshkent sanasi (sverka kuni bilan bir xil).
- **Sverka farqi** — davr kunlaridagi `openDiff` yig'indisi (faqat ochiq MISMATCH; qisman o'tkazma farq emas), maqsad
  0 so'm.
- **24 soatdan oshgan so'rov** — FE-20 qoidasi: `createdAt` dan 24 soat o'tgan ochiq so'rov.

`/admin/metrics` (BE-46, `finance.metrics.platform` — `withdrawalMedianHours`, `reconciliationDiff`) FINANCE ga 403 —
shuning uchun median muddat panel yo'lida so'raladi (2-bo'lim).

## 2. Taklif: `GET /admin/finance/panel?from&to`

Rollar: FINANCE, SUPERADMIN (ADMIN — 403, `accounts` va `elchi-account` kabi; ochiq savol §4.1).

Query (`whitelist` + `forbidNonWhitelisted`):

| Parametr | Qoida |
| --- | --- |
| `from` | majburiy, `YYYY-MM-DD` (Toshkent kuni) |
| `to` | majburiy, `YYYY-MM-DD`; `from ≤ to`; davr ≤ 366 kun |

Javob `FinancePanelDto`:

```jsonc
{
  "generatedAt": "2026-12-23T09:40:12.000Z",
  "from": "2026-12-17",
  "to": "2026-12-23",
  "cashFlow": {
    // Davrning HAR kuni (bo'sh kun — nollar bilan), eskisi birinchi.
    "rows": [
      {
        "day": "2026-12-22",
        "inflow":  { "elchi": 2451000, "other": 0 },
        "outflow": { "affiliatePayouts": 683075, "wholesalerPayouts": 0, "other": 0 },
        "net": 1767925
      }
    ],
    "totals": { "inflow": { "elchi": 0, "other": 0 }, "outflow": { "affiliatePayouts": 0, "wholesalerPayouts": 0, "other": 0 }, "net": 0 }
  },
  "withdrawals": {
    "paidCount": 4,          // davrda to'langan (paid_at davr ichida) so'rovlar
    "paidAmount": 1450000,   // Σ amount
    "paidNet": 1435500,      // Σ (amount − 1% soliq) — kartaga o'tgani
    "medianHours": 6.5       // so'rovdan to'lovgacha, percentile_cont(0.5), soat, 1 kasr; to'langani yo'q — null
  }
}
```

Ta'riflar (hamma summa — so'm, butun son):

| Maydon | Manba |
| --- | --- |
| `inflow.elchi` | Kun bo'yicha Elchi o'tkazmasi — `reconciliation/days` dagi `elchiTotal` (shu kunda `transferAt` bo'lsa), aynan shu so'rov bilan (panel va «Elchi sverkasi» bir xil son ko'rsatsin) |
| `inflow.other` | Boshqa kirim (onlayn to'lov va h.k.) — hozircha 0; §4.2 |
| `outflow.affiliatePayouts` | `withdrawal_request` PAID, `paid_at` shu kunda — Σ (amount − tax) (kartaga ketgani) |
| `outflow.wholesalerPayouts` | Optovik akt-sverkalari PAID, `paid_at` shu kunda — to'langan summa (`WHOLESALER_PAID` jurnali) |
| `outflow.other` | Boshqa chiqim (operator bonuslari, xaridorga qaytarish) — hozircha 0; §4.2 |
| `net` | Σ inflow − Σ outflow |
| `withdrawals.medianHours` | BE-46 `withdrawalMedianHours` qoidasi, lekin butun davr uchun bitta qiymat |

Xatolar (gateway `ValidationPipe` va servis):

| Holat | Javob |
| --- | --- |
| `from`/`to` yo'q yoki formati xato | 400 `VALIDATION_ERROR`, `message` — class-validator massivi (`from must match /^\d{4}-\d{2}-\d{2}$/ regular expression`), `details[]` |
| Noma'lum parametr | 400 `property X should not exist` |
| `from > to` | 400 `from > to` |
| Davr > 366 kun | 400 `Davr 366 kundan oshmasin` |
| Sessiya yo'q | 401 |
| Rol mos emas | 403 `FORBIDDEN` |
| O'qish muddati tugadi | 503 `RECONCILIATION_TIMEOUT` (BE-46 `readWithTimeout` kabi) |

Yangilanish: frontend panelni har 30 soniyada va oynaga qaytilganda qayta so'raydi; `generatedAt` — server javob
vaqti. Kesh kerak emas (hammasi indeksli yig'indilar); kesh qilinsa — 30 soniyadan qisqa.

## 3. Frontend mock (MSW) qoidasi

`src/mocks/handlers/financePanel.ts` shu taklifni qat'iy bajaradi (400/401/403 yuqoridagidek). Sonlar boshqa mocklardan
olinadi: Elchi kirimi — sverka kunlari (`elchi-account.transfers` bilan bir xil), sotuvchilarga chiqim — to'langan
yechish so'rovlari, optoviklarga — to'langan akt-sverkalar. Cookie `mockFinancePanel=missing` — haqiqiy backend kabi
404 `Cannot GET /api/v1/admin/finance/panel` (`errorCode: NOT_FOUND`): ekran chiqim va muddatni «server hali bermaydi»
deb ko'rsatadi; `error` — 500; `slow` — javobsiz.

## 4. Ochiq savollar

1. **ADMIN ko'radimi?** TZ 6.8 MOL-9 — moliya roli. `accounts`/`elchi-account` ADMIN ga 403, shuning uchun panel ham
   FINANCE + SUPERADMIN. ADMIN ham ko'rishi kerak bo'lsa — uchala yo'lda birga ochilsin.
2. **Boshqa kirim va chiqim turlari.** Onlayn to'lovlar (keyingi bosqich), operator bonuslari, xaridorga qaytarishlar —
   qaysi jurnal turlaridan olinishi backend bilan kelishilsin; hozircha `other` = 0.
3. **Soliq o'tkazmasi.** 1% soliq (TAX hisobi) davlatga o'tkazilganda chiqim bo'ladimi — `outflow.tax` qo'shilsinmi?
4. **SSE.** «Real vaqtda» hozir 30 soniyalik so'rov bilan; moliya hodisalari uchun SSE kanali bo'lsa, frontend
   `useLiveQuery` ichini almashtiradi (sahifa o'zgarmaydi).
