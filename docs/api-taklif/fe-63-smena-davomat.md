# FE-63: Smena jadvali va davomat — backend BE-88 ga ulandi

**Holat:** ekranlar backend BE-88 ga ulangan (backend dev `4553e04`, PR #198; lokal tekshiruv — `9de4b39`). Taklif API
(`GET|PUT /supervisor/shifts` ommaviy jadval, `GET /supervisor/attendance`, `GET /operator/shifts` kunlar bilan) olib
tashlandi — backend boshqacha qurdi, frontend backendga moslandi. Manba: backend
`docs/BE-88-SMENA-JADVALI.md`, `apps/api-gateway/src/leads/operator-shifts.controller.ts`,
`apps/lead-service/src/operator-shift.service.ts`, `operator-shift-calc.ts`, `libs/common/src/dto/operator-shift.dto.ts`.

TZ: OPR-9 «Smena jadvali va ish vaqti hisobi», mezon — «Kechikish va tanaffuslar hisobotda». Sahifalar: №111
`operator-smenam`, №131 `nazoratchi-smena`. Dizayn: taxta chizilmagan — E naqshlarida («Operatorlar → Hozir / Hisobot»,
«Statistikam»).

| Ekran | Yo'l | Rollar (ekran) | API |
| --- | --- | --- | --- |
| Nazoratchi «Smena» — haftalik jadval | `/supervisor/operators?tab=shift` (`&hafta=YYYY-MM-DD`) | SUPERVISOR | `GET /supervisor/team`, `GET /supervisor/shifts`, `POST /supervisor/shifts`, `PATCH|DELETE /supervisor/shifts/{id}` |
| Nazoratchi «Smena» — davomat | `/supervisor/operators?tab=shift&view=attendance` (`&davr…&holat=late|breaks|absent`) | SUPERVISOR | `GET /supervisor/shifts/report`, `GET /supervisor/shifts/report/csv` |
| Operator «Smenam» | `/operator/shift` (`?hafta=`) — menyuda «Statistikam» dan oldin | OPERATOR_LEAD | `GET /operator/shifts/report`, `GET /operator/state` |
| Superadmin «Sozlamalar → Lid qoidalari» — kechikish chegarasi | `/admin/settings/lead-rules` (qator «Operator smenaga kechikdi») | SUPERADMIN o'zgartiradi, ADMIN ko'radi | `GET /admin/settings/leads`, `PUT /admin/settings/leads/late_threshold_minutes` |

Frontend: `src/features/shifts/*`, `src/pages/SupervisorOperatorsPage/components/Shift*.tsx`,
`src/pages/OperatorShiftPage/*`, sozlama — `src/features/platformSettings/lib/settingsCatalog.ts` (`LEAD_SPECS`),
`src/pages/AdminSettingsPage/platform/RulesSection.tsx`. Kontrakt — `src/shared/api/contractAssertions.ts`
(`OperatorShiftDto`, `OperatorShiftDayDto`, `OperatorShiftSummaryDto`, `OperatorShiftReportDto`,
`CreateOperatorShiftDto`, `UpdateOperatorShiftDto`).

## 1. Backendda bor (real) va frontend qanday ishlatadi

| Endpoint | Frontend |
| --- | --- |
| `GET /supervisor/shifts?from&to` | Haftalik jadval kataklari (`OperatorShiftDto[]`). Nazoratchida — hozirgi jamoasi; jamoa yo'q — bo'sh. |
| `POST /supervisor/shifts` `{ operatorId, date, start, end, comment? }` → 201 | Bo'sh katakka smena; «du–ju ga ham» — har kun alohida POST. |
| `PATCH /supervisor/shifts/{id}` `{ date?, start?, end?, comment? }` | Faqat o'zgargan maydonlar; izohni o'chirish — `comment: null`. |
| `DELETE /supervisor/shifts/{id}` → `{ id, deleted: true }` | «Dam olish» tanlansa. |
| `GET /supervisor/shifts/report?from&to` | Davomat: KPI, filtrlar, smenalar jadvali, operatorlar jami, chegara (`lateThresholdMinutes`). |
| `GET /supervisor/shifts/report/csv?from&to` | «Eksport» — server fayli (`operator-shifts_<from>_<to>.csv`, BOM, «;», CRLF), `X-Requested-With` bilan; audit `operator.shift.export`. |
| `GET /operator/shifts/report?from&to` | «Smenam»: bugun (kecha + bugun — tungi smena uchun) va hafta. |
| `GET /admin/settings/leads` (`late_threshold_minutes`, `rule: 0`, 0–120, sukut 10) | «Lid qoidalari» kartasidagi raqamsiz qator; superadmin tahrirlaydi (BE-48 oqimi: izoh, kuchga kirish vaqti, tarix). |

`GET /operator/shifts` (operatorning smenalar ro'yxati) backendda bor, lekin ekran hisobot javobidan foydalanadi (unda
smena vaqtlari ham bor) — alohida so'rov kerak emas.

## 2. Backendda yo'q (frontend kutmaydi)

- **Ommaviy saqlash** (bir so'rovda ko'p katak, «hammasi yoki hech biri») yo'q — frontend so'rovlarni ketma-ket yuboradi,
  biri rad etilsa (409, 403…) qolganlari davom etadi; natija: «N ta yangi, N ta o'zgardi, N ta olib tashlandi» va saqlanmagan
  kunlar ro'yxati server sababi bilan. Oynada hammasi rad etilsa — oyna ochiq, sabab oynada.
- **Smena tanaffusi ruxsati** (`breakMinutes`) yo'q — «Tanaffus oshgan» filtri va KPI olib tashlandi; tanaffus — soni va
  jami vaqti (smena ichida).
- **Ketish / erta ketish** (`checkOutAt`, `earlyLeaveMinutes`) yo'q — ustun va KPI olib tashlandi; «Ishlagan» o'rniga
  backend «Ishda» (`onlineMinutes`, smena ichidagi «Onlayn»).
- **Dam olish kuni qatori** yo'q — hisobotda faqat smenalar; «Smenam» haftasi 7 kunni o'zi quradi, smenasiz kun — «Dam olish».
- **Jamoa jami** (`totals`) yo'q — frontend operatorlar jamini qo'shadi (`shiftTotals`); kelgan / kutilayotgan soni —
  smena holatlaridan.
- **YaTT operator** tushunchasi backendda yo'q (BE-80 hali yo'q) — har OPERATOR_LEAD «Smenam» ni ochadi; jamoasiz operatorga
  smenani faqat ADMIN/SUPERADMIN qo'ya oladi (nazoratchi doirasi — jamoa).
- **Admin ekrani**: backend ADMIN/SUPERADMIN ga hamma operator smenasini beradi, lekin admin uchun smena sahifasi kartada
  yo'q — ekran faqat nazoratchida.

## 3. Hisob qoidalari (hammasi serverda; frontend qayta hisoblamaydi)

- Kelish — smena kunidagi birinchi «Onlayn» (oyna: `max(Toshkent 00:00, oldingi smena tugashi)` … smena oxiri).
- Kechikish — `kelish − smena boshi` (butun daqiqa), faqat chegaradan **oshsa** (aynan chegara — kechikish emas); chegara —
  smena boshida amaldagi `late_threshold_minutes` (har smenada `lateThresholdMinutes`), hisobot tepasida — hozirgi qiymat.
  Kelmagan operatorda kechikish soni yo'q (eski taklifdagi «Kechikmoqda: 20 daq» o'smaydi) — holat «Hali kelmadi».
- Kelmadi — smena tugadi, kelish yo'q. Tanaffus — smena ichidagi «Tanaffus» bo'laklari (soni, jami). Ishda — smena ichidagi
  «Onlayn».
- Smena: bir operatorga bir kunda bitta (409 «Bu operatorga shu kunga smena allaqachon bor»), vaqt bo'yicha kesishmaydi
  (409 «Smena shu operatorning {kun} kungi smenasi bilan vaqt bo‘yicha kesishadi»), 1–16 soat, tugash ≤ boshlanish — tungi
  smena (ertasi kuni). Davr — ko'pi bilan 62 kun.

## 4. Eski ekran bilan farqlar (backendga moslandi)

| Eski (taklif) | Endi (BE-88) |
| --- | --- |
| Tungi smena yo'q, 1–12 soat, tanaffus maydoni | Tungi smena bor, 1–16 soat, tanaffus maydoni yo'q; izoh (300 belgigacha) bor |
| O'tgan kun yopiq, 62 kun oldinga chegarasi | O'tgan kun ham tahrirlanadi (oynada ogohlantirish), oldinga chegara yo'q; «nusxa» baribir bugundan |
| Chegara 5 daq (`graceMinutes`), o'zgarmas | 10 daq sukut, superadmin sozlamasi; smena boshidagi qiymat |
| Davomat davri ≤ 31 kun | ≤ 62 kun |
| Klient CSV (ikki fayl) | Server CSV (bitta fayl: smenalar + har operator «Jami»), audit |
| Faqat SUPERVISOR | Backend ADMIN/SUPERADMIN ga ham ruxsat beradi; ekran nazoratchida |
| Kelmagan operatorda kechikish o'sib boradi | Kechikish faqat kelgandan keyin; «Hali kelmadi» holati |

## 5. Rollar, xatolar va 404

- `/supervisor/shifts*` — SUPERVISOR, ADMIN, SUPERADMIN (boshqasi 403 «Bu amal uchun ruxsat yetarli emas»); nazoratchi
  doirasidan tashqari operator — 403 «Bu operator smenasi sizga ochiq emas».
- `/operator/shifts*` — OPERATOR_LEAD; boshqa `operatorId` — 403 «Operator faqat o‘z smenasi va hisobotini ko‘radi
  (operator ID tokendan)».
- CSV `Authorization` ham, `X-Requested-With` ham bo'lmasa — 403 «Eksport faqat panel orqali: X-Requested-With sarlavhasi kerak».
- Endpoint yo'q (eski server, 404 «Cannot GET …») — jadval kataklari «—» va izoh, davomat — «Davomat hali mavjud emas»,
  «Smenam» — izoh va real joriy holat (soxta raqam yo'q).

## 6. Mock

`src/mocks/handlers/shifts.ts` — backend bilan bir xil: ValidationPipe tartibi (ortiqcha maydon → DTO maydonlari e'lon
tartibida), servis xabarlari, 403/404/409, doira (jamoa T-1), hisobot va CSV. Hisob — `src/mocks/attendanceRules.ts`
(backend `operator-shift-calc.ts` ko'chirmasi; unit test backend misollari bilan). Chegara — mock lid sozlamasi
(`mockLeadRuleAt`). Mock farqi: foydalanuvchi ID «U-0003» ko'rinishida — `operatorId` tekshiruvi uni ham qabul qiladi.
Bugun 12:00 namunasi: kechikkanlar Zarina H. 26, Jamshid E. 17, Umida S. 12 daqiqa; Lola A. aynan 10 va Feruza Y. 3 —
chegara ichida; Dilnoza R. (12:00–21:00) — «Hali kelmadi». Ssenariy cookie `mockShifts`: `missing` — hamma yo'l 404,
`error` — o'qish 500.

## 7. Ochiq savollar (backend `[taklif]` lari — ega tasdig'i)

1. Chegara 10 daqiqa va «aynan chegarada — kechikish emas» (BE-88 taklif 1–2).
2. Nazoratchi doirasi — hozirgi jamoa: operator boshqa jamoaga o'tsa eski smenalari yangi nazoratchiga o'tadi (taklif 7).
3. Holat jurnali BE-88 dan boshlab yoziladi — undan oldingi kunlarda kelish va tanaffus yo'q (taklif 10).
4. YaTT operator (FE-57) uchun smena kerakmi — backendda YaTT tushunchasi yo'q; hozir unga smenani faqat admin qo'yadi.
