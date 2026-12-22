# FE-79: Yetkazish rejimi A/B sinovi va Elchi quvvat prognozi — API (mavjud va taklif)

**Holat:**

- **A/B sinovi (NRX-11, №191 `admin-ab-test`)** — backend BE-102 (dev `5d1d54a`, `AdminDeliveryTestsController`)
  to'liq ishlatiladi; taklif yo'q, faqat ochiq savollar (4-bo'lim).
- **Elchi prognozi (ELC-7, №192 `admin-elchi-prognoz`)** — backend BE-101 (dev `1c296dd`,
  `AdminElchiForecastController`, `checkout-service/elchi-forecast.service.ts`, `docs/BE-101-ELCHI-PROGNOZ.md`)
  ishlatiladi: `GET /admin/elchi-forecast` va `GET /admin/elchi-forecast/dispatches` (2-bo'lim). Avvalgi taklif
  yo'llari (`/admin/integration/elchi-forecast`, `…/sends`, `…/send`) olib tashlandi. Hali taklif — faqat
  yuborilmagan kunni qo'lda qayta yuborish (§2.3). Endpoint 404 qaytarsa (eski backend) ekran «Server Elchi prognozini
  hali bermaydi» holatini ko'rsatadi (soxta raqam yo'q).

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

## 2. Elchi quvvat prognozi — backend BE-101 (real backendda tekshirilgan) va qolgan taklif

### 2.1. `GET /admin/elchi-forecast` (ADMIN, SUPERADMIN) — bor

Query DTO yo'q (parametrlar e'tiborsiz). Hozirgi holatdan hisoblanadi — saqlanmaydi, yuborilmaydi.

```ts
interface ElchiForecastDto {
  key: string;            // 'elchi-forecast:<YYYY-MM-DD>' — idempotent kalit (ekranda yo'q)
  asOfDate: string;       // prognoz tuzilgan kun (Toshkent)
  generatedAt: string;
  method: string;         // 'PENDING_PLUS_WEEKDAY_AVG_4W' (ekranda yo'q)
  weeks: number;          // o'rtacha uchun haftalar (4) — ekrandagi usul izohida
  days: Array<{           // ertadan boshlab ELCHI_FORECAST_DAYS kun (sukut 3, 1–6)
    date: string;
    total: number;
    regions: Array<{      // har kunda bir xil ro'yxat, SOATO tartibida
      regionSoato: string;
      regionName: string | null;  // Elchi geo keshidan; olinmasa — null (ekranda «Viloyat 1726»)
      pending: number;    // tasdiqlangan, hali Elchi'ga topshirilmagan (CONFIRMED, PICKING, PACKED) — faqat ertangi kunda
      average: number;    // oxirgi 4 hafta haftaning shu kunidagi yangi buyurtmalar o'rtachasi (2 xona)
      forecast: number;   // pending + ceil(o'rtacha)
    }>;
  }>;
}
```

Ekranda: KPI «Ertaga» (`days[0].total`, shundan tasdiqlangan — `pending` yig'indisi), «3 kun jami», «Eng band
viloyat»; jadval viloyat × kun (`forecast`; katakning `title` ida tasdiqlangan va o'rtacha), jami qatori (`day.total`),
usul izohi (`weeks`). Ekran sonlarni qayta hisoblamaydi; faqat qatorlarni ko'pidan ozga tartiblaydi.

### 2.2. `GET /admin/elchi-forecast/dispatches?page&limit` (ADMIN, SUPERADMIN) — bor

Kunlik yuborish tarixi (TC5, ELC-7): kunga bitta qator (`forecast_date` PK), yangisi tepada. `page`, `limit` —
`@Type(() => Number) @IsInt @Min(1)`, `limit @Max(100)`, ortiqcha parametr — 400 `property X should not exist`
(xabarlar class-validator tartibida: Max, Min, IsInt). `page` 1 000 000 ga qisiladi; `totalPages = ceil(total/limit)`
(bo'sh tarixda 0).

```ts
interface ElchiForecastDispatchDto {
  date: string;                  // yuborish kuni (Toshkent)
  status: 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';
  channel: string;               // 'off' | 'stub' | (EQ-06 dan keyin) haqiqiy kanal
  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  nextAttemptAt: string | null;  // PENDING da keyingi urinish
  sentAt: string | null;
  reference: string | null;      // kanal javobidagi ID
  alertedAt: string | null;      // FAILED — adminlarga xabar vaqti
  nextDayTotal: number;          // yuborilgan nusxadagi ertangi kun jami
  forecast: ElchiForecastDto;    // muzlatilgan nusxa
  createdAt: string;
}
```

Server ishi: cron har 5 daqiqada; Toshkent vaqti `ELCHI_FORECAST_TIME` (sukut 18:00) dan o'tgan bo'lsa kunning qatori
yaratiladi (prognoz muzlatiladi) va kanal orqali yuboriladi; xato — 15 daqiqadan keyin qayta, jami 4 urinish, keyin
`FAILED` va har faol ADMIN/SUPERADMIN ga `elchi_forecast_failed` xabari (frontendda bosilsa — shu sahifa).
`ELCHI_FORECAST_CHANNEL=off` (sukut, EQ-06 gacha) — qator `SKIPPED`: prognoz saqlanadi, Elchi'ga yuborilmaydi; ekran
buni ochiq aytadi («Elchi’ga yuborish kanali hali ulanmagan»).

Ekrandagi holat (eng yangi qator va bugungi kun): yuborildi / saqlandi (kanal o'chiq) — bugungi qator; yuborilmoqda
yoki qayta urinish (`PENDING`, sariq banner); yuborilmadi (`FAILED`, qizil banner, adminlarga xabar vaqti); kutilmoqda
— bugungi qator hali yo'q; hali yo'q — tarix bo'sh.

### 2.3. Taklif (backendda yo'q): `POST /admin/elchi-forecast/dispatches/{date}/retry` (ADMIN, SUPERADMIN)

BE-101 hujjati: «`FAILED` kunini qo'lda qayta yuborish tugmasi hozir yo'q». Ekran uni faqat qizil banner (oxirgi qator
`FAILED`) ichida taklif qiladi. Taklif shakli BE-101 modeliga mos (kunga bitta qator, yangi qator yaratilmaydi):

- tana yo'q (boshqa maydon — 400 `property X should not exist`); `{date}` — `YYYY-MM-DD`, aks holda 400;
- shu kun qatori yo'q — 404 `Bu kun uchun yuborish yo‘q`; holat `FAILED` emas — 409 `ELCHI_FORECAST_NOT_FAILED`;
- muzlatilgan nusxa bilan bitta qo'shimcha urinish (`attempts + 1`); muvaffaqiyat — `SENT`, `sentAt`; xato — `FAILED`
  qoladi, `lastError` yangilanadi; javob — 200 `ElchiForecastDispatchDto`; audit `elchi.forecast.retry`.

Server yo'lni bilmasa (404 `Cannot POST …`) — oynada «Server qo‘lda qayta yuborishni hali bermaydi…» izohi, tugma
yopiladi, xato toasti yo'q (real backendda tekshirilgan).

Hali ochiq (ekranga kerak bo'lsa): prognoz javobida yuborish vaqti (`ELCHI_FORECAST_TIME`) va kanal holati yo'q — ekran
«bugun 18:00 da yuboriladi» yoki «kechikdi» deb ayta olmaydi, faqat «bugungisi hali yo'q» deydi. `GET /admin/elchi-forecast`
javobiga `schedule: { time, channel, enabled }` qo'shilishi taklif qilinadi.

## 3. Mock

- `src/mocks/handlers/deliveryTests.ts` — BE-102 nusxasi (validatsiya xabarlari, 400/404/409, bo'linish, statistik
  hisob `src/mocks/deliveryTestStats.ts` — backend `stats.ts` ning aynan ko'chirmasi). Ssenariy cookie
  `mockDeliveryTests`: `error` (ro'yxat 500), `reportError` (hisobot 500), `forbidden` (403).
- `src/mocks/handlers/elchiForecast.ts` — BE-101 nusxasi (hisob usuli, 3 kun, SOATO tartibi, class-validator xabarlari,
  sahifa qisish, `totalPages`, 401/403) + §2.3 taklifi. Sukut — backend sukuti kabi kanal `off` (`SKIPPED`). Ssenariy
  cookie `mockElchiForecast`: `sent` (kanal `stub`), `failed` (oxirgi kun 4 urinishda xato, adminlarga xabar), `retry`
  (2 urinish xato, keyingisi 15 daqiqada), `empty` (tarix bo'sh), `noNames` (geo kesh javob bermadi), `missing` (hamma
  yo'l 404 — eski backend), `error` (prognoz 500).

## 4. Ochiq savollar (ega / backend)

A/B sinovi:

1. **Qo'llash.** BE-102 da «g'olib rejimni qo'llash» yo'q. Ekran FE-48 yo'lini ishlatadi:
   `PUT /admin/products/{id}/price-policy {deliveryMode, comment}` (izohda sinov raqami). Alohida
   `POST /admin/delivery-tests/{id}/apply {arm}` kerakmi (audit sinovga bog'lansin)?
2. **Minimal lid soni.** Hozir faqat p < 0,05. Har guruhda minimal lid (masalan 100) bo'lmaguncha «yetarli emas»
   deyilsinmi? (BE-102 docs ochiq savoli.)
3. **Platforma natijasi** — `lead.platform_income` yig'indisi; moliya ledgeri bilan solishtirish kerakmi?
4. **Hisobot izohi** (`note`) — ichki belgi bilan; foydalanuvchiga ko'rsatiladigan matn bo'lsa, toza matn kerak.

Elchi prognozi (BE-101 dan keyin qolgani):

5. **Kanal (EQ-06)** — Elchi'ga haqiqiy yuborish kanali (partner API, e-pochta yoki Telegram) va payload formati.
   Shungacha real backendda har kun `SKIPPED` — ELC-7 «Elchi jamoasiga yuboriladi» to'liq bajarilishi shu qarorga
   bog'liq.
6. **Qo'lda qayta yuborish** — §2.3 taklifi kerakmi (BE-101: «kerak bo'lsa — alohida karta»)?
7. **Yuborish vaqti ekranda** — §2.3 oxiridagi `schedule` maydoni.
