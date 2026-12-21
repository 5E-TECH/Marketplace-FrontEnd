# FE-79: Yetkazish rejimi A/B sinovi va Elchi quvvat prognozi — API (mavjud va taklif)

**Holat:**

- **A/B sinovi (NRX-11, №191 `admin-ab-test`)** — backend BE-102 (dev `5d1d54a`, `AdminDeliveryTestsController`)
  to'liq ishlatiladi; taklif yo'q, faqat ochiq savollar (4-bo'lim).
- **Elchi prognozi (ELC-7, №192 `admin-elchi-prognoz`)** — backendda yo'q (BE-101 kartasi). Ekran quyidagi taklif
  API ga qurilgan; endpoint 404 qaytarsa ekran «Server Elchi prognozini hali bermaydi» holatini ko'rsatadi (soxta raqam
  yo'q). Mock taklifni to'liq bajaradi (`src/mocks/handlers/elchiForecast.ts`).

Dizayn: ikkala taxta ham chizilmagan (DZ-17). Ekranlar E naqshlarida qurilgan: A/B — «Yetkazish ko‘rinishi»
(`admin-yetkazish`) kartalari ichida va hisobot «S1 va S3 sinovi» (`admin-hisobot-offerlar`) naqshida; prognoz —
«Integratsiyalar» → «Elchi posilkalari» (`admin-elchi-posilkalar`) KPI, banner va jadval naqshida.

Joylashuv (karkas-E: «keyin: «Yetkazish ko‘rinishi» ichida», «keyin: tab «Elchi prognozi» (Integratsiyalar)»):

| Ekran | Yo'l | Rollar |
| --- | --- | --- |
| A/B sinovi | `/admin/settings/delivery` (karta + hisobot; tanlangan sinov `?sinov=ID`) | ADMIN, SUPERADMIN |
| Elchi prognozi | `/admin/integrations/forecast` («Elchi prognozi» bo'limi) | ADMIN, SUPERADMIN |

Menyu o'zgarmadi (ikkalasi mavjud bo'limlar ichida).

Frontend: `src/features/deliveryTests/*`, `src/pages/AdminSettingsPage/platform/deliveryTests/*`;
`src/features/elchiForecast/*`, `src/pages/AdminIntegrationsPage/components/ForecastView.tsx`.

## 1. A/B sinovi — ishlatilgan backend (BE-102, real backendda tekshirilgan)

| Endpoint | Ekranda |
| --- | --- |
| `GET /admin/delivery-tests` | Sinovlar ro'yxati (yangisi oldin) |
| `POST /admin/delivery-tests` `{productId, modeA, modeB, startsAt, endsAt}` → 201 | «Sinov boshlash» oynasi |
| `GET /admin/delivery-tests/{id}/report` | Hisobot: guruhlar, farq, 95% oraliq, p-qiymat, hukm |
| `POST /admin/delivery-tests/{id}/stop` | «To‘xtatish» (tasdiq oynasi bilan) |
| `GET /admin/streams?productId&status=ACTIVE&limit=1` (BE-55) | Boshlash oynasida faol sahifalar soni va A/B bo'linishi |
| `PUT /admin/products/{id}/price-policy` `{deliveryMode, comment}` (FE-48) | «Natijani qo‘llash» — g'olib rejim mahsulot darajasiga |

Backend qoidalari ekranda ham shunday (yakuniy tekshiruv — serverda, xabar o'zgarishsiz ko'rsatiladi):

- `modeA ≠ modeB` — aks holda 400 `Ikki rejim har xil bo‘lishi kerak`; `endsAt` boshlanishdan va hozirdan keyin —
  aks holda 400; o'tgan `startsAt` hozirga suriladi («Hozir» shunday yuboriladi);
- bir mahsulotda davri kesishadigan sinov — 409 `DELIVERY_TEST_OVERLAP` (`Bu mahsulotda davri kesishadigan sinov bor
  (#id)`), oynada xato ko'rinadi;
- bo'linish: mahsulotning ACTIVE sahifalari ID tartibida A, B, A, … (TC4 «oqimlar teng bo'lindi» — hisobotdagi
  `balanced` va `pagesA/pagesB`); sinov paytida paydo bo'lgan sahifa birinchi lid yoki ko'rishda kam guruhga qo'shiladi;
- to'xtatilgan yoki tugagan sinovni to'xtatish — 409 `DELIVERY_TEST_CLOSED`;
- hisobot `note` maydonidagi xizmat izohi ekranda ko'rsatilmaydi (ichida ichki belgi bor).

Hisobot ko'rsatkichlari (hammasi serverdan, ekran hisoblamaydi): tasdiq % = tasdiqlangan / lid; sotilish % =
yetkazilgan / (yetkazilgan + rad); platforma natijasi va natija/lid; farq A − B (ulushda foiz punkti, natijada so'm),
95% oraliq, p-qiymat va hukm `SIGNIFICANT` (p < 0,05) yoki `INSUFFICIENT` («yetarli emas»).

## 2. Elchi quvvat prognozi — taklif (BE-101)

Mavjud Elchi endpointlari (`/admin/integration/summary`, `…/shipments`, `…/geo/sync`) prognoz bermaydi; viloyatlar
ro'yxati `/regions` (SOATO) bilan bir xil kodda bo'lishi taklif qilinadi.

### 2.1. `GET /admin/integration/elchi-forecast?days=7` (ADMIN, SUPERADMIN)

`days` — 1..14 butun (sukut 7); boshqa parametr — 400 (`forbidNonWhitelisted`), noto'g'ri `days` — 400
`VALIDATION_ERROR` (`details[{field:'days'}]`).

```ts
interface ElchiForecastDto {
  generatedAt: string;            // ISO, prognoz hisoblangan vaqt
  dates: string[];                // 'YYYY-MM-DD' (Toshkent), ertadan boshlab, `days` ta
  regions: Array<{
    regionCode: string;           // SOATO (`/regions` dagi viloyat)
    name: string;
    parcels: number[];            // `dates` tartibida — kutilayotgan posilkalar
    total: number;
  }>;                             // ko'pidan ozga (total bo'yicha)
  totals: number[];               // har kun jami
  total: number;
  schedule: { time: string; recipients: number };  // kunlik yuborish vaqti (Toshkent, 'HH:MM') va qabul qiluvchilar soni
  lastSend: ElchiForecastSendDto | null;
}
```

### 2.2. `GET /admin/integration/elchi-forecast/sends?page=1&limit=20` (ADMIN, SUPERADMIN)

Kunlik yuborish jurnali (TC5, ELC-7 «har kuni yuboriladi»): yangisi oldin; `limit` ≤ 100; javob
`{ items: ElchiForecastSendDto[], total, page, limit }`.

```ts
interface ElchiForecastSendDto {
  id: string;
  day: string;                    // 'YYYY-MM-DD' — qaysi kun uchun yuborilgan (Toshkent)
  forecastFrom: string;           // prognozning birinchi kuni
  days: number;
  status: 'SENT' | 'FAILED' | 'PENDING';
  trigger: 'SCHEDULE' | 'MANUAL';
  createdAt: string;
  sentAt: string | null;
  attempts: number;
  total: number;                  // yuborilgan prognozdagi jami posilka
  regions: number;
  error: string | null;           // oxirgi urinish xatosi (FAILED)
  actorName: string | null;       // MANUAL — kim bosgan
}
```

### 2.3. `POST /admin/integration/elchi-forecast/send` (ADMIN, SUPERADMIN)

Tana bo'sh (`{}`; boshqa maydon — 400). Bugungi prognozni jadvaldan tashqari hozir yuboradi (xato bo'lgan, kechikkan
yoki qo'shimcha). Javob — 200 (`@HttpCode(HttpStatus.OK)`, BE-102 `stop` kabi buyruq) va `ElchiForecastSendDto`
(`trigger: 'MANUAL'`; yuborish navbatga tushsa `PENDING`).
Navbatda yoki yuborilayotgan yuborish bor — 409 `FORECAST_SEND_PENDING`. Audit: `elchi.forecast.send`.

### 2.4. Kunlik yuborish (server ishi)

Har kuni `schedule.time` da (taklif 18:00 Toshkent) server prognozni hisoblaydi va Elchi jamoasiga yuboradi; natija
jurnalga `SCHEDULE` bo'lib yoziladi. Xato bo'lsa — qayta urinishlar (taklif: 3 marta, 5 daqiqa oraliq), keyin `FAILED`
va ichki xabarnoma (FE-30 qo'ng'iroqcha) — ekranda qizil banner va «Qayta yuborish».

Ekran holatlari (`sendState`): yuborildi (bugun), xato, navbatda, kutilmoqda (vaqt hali kelmagan), kechikdi (vaqt
o'tgan, bugun yuborilmagan), hali yuborilmagan.

## 3. Mock

- `src/mocks/handlers/deliveryTests.ts` — BE-102 nusxasi (validatsiya xabarlari, 400/404/409, bo'linish, statistik
  hisob `src/mocks/deliveryTestStats.ts` — backend `stats.ts` ning aynan ko'chirmasi). Ssenariy cookie
  `mockDeliveryTests`: `error` (ro'yxat 500), `reportError` (hisobot 500), `forbidden` (403).
- `src/mocks/handlers/elchiForecast.ts` — 2-bo'lim taklifi. Ssenariy cookie `mockElchiForecast`: `failed` (oxirgi
  jadval yuborishi xato), `missing` (hamma yo'l 404 — backendda hali yo'q), `error` (prognoz 500).

## 4. Ochiq savollar (ega / backend)

A/B sinovi:

1. **Qo'llash.** BE-102 da «g'olib rejimni qo'llash» yo'q. Ekran FE-48 yo'lini ishlatadi:
   `PUT /admin/products/{id}/price-policy {deliveryMode, comment}` (izohda sinov raqami). Alohida
   `POST /admin/delivery-tests/{id}/apply {arm}` kerakmi (audit sinovga bog'lansin)?
2. **Minimal lid soni.** Hozir faqat p < 0,05. Har guruhda minimal lid (masalan 100) bo'lmaguncha «yetarli emas»
   deyilsinmi? (BE-102 docs ochiq savoli.)
3. **Platforma natijasi** — `lead.platform_income` yig'indisi; moliya ledgeri bilan solishtirish kerakmi?
4. **Hisobot izohi** (`note`) — ichki belgi bilan; foydalanuvchiga ko'rsatiladigan matn bo'lsa, toza matn kerak.

Elchi prognozi:

5. **Kanal va qabul qiluvchilar** — Elchi jamoasiga qanday yuboriladi (e-mail, Telegram, Elchi API)? Kimlar?
6. **Vaqt** — kunlik yuborish vaqti (taklif 18:00) va ufq (7 kun) tasdiqlansin; sozlamaga chiqarilsinmi?
7. **Hisoblash usuli** — oxirgi 4 hafta buyurtmalari, tasdiq va yig'ish navbati asosidami? Bayram kunlari?
8. **Qayta urinish** — soni va oralig'i; `FAILED` dan keyin kim xabardor qilinadi?
