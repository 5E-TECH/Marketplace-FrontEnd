# FE-63: Smena jadvali va davomat — API taklifi (BE-88)

**Holat:** backend dev `72bb464` da smena, tanaffus yoki davomat haqida hech narsa yo'q. `operator_state` jadvalida faqat
joriy holat (`ONLINE` / `BREAK` / `OFFLINE`) va `state_since` bor — holatlar tarixi saqlanmaydi, shuning uchun kechikish
va tanaffusni hozirgi backend hisoblay olmaydi. Ekranlar quyidagi taklif API ga qurilgan; endpoint 404 qaytarsa ekran
«Server … hali bermaydi» deb yozadi (soxta raqam yo'q), qolgan qismlar (jamoa ro'yxati, joriy holat) real API dan
ishlayveradi. Mock taklifni to'liq bajaradi: `src/mocks/handlers/shifts.ts`, `src/mocks/shiftStore.ts`, hisob qoidalari —
`src/mocks/attendanceRules.ts` (unit test: `src/mocks/attendanceRules.test.ts`).

TZ: OPR-9 «Smena jadvali va ish vaqti hisobi» (2-bosqich), mezon — «Kechikish va tanaffuslar hisobotda».
Sahifalar: №111 `operator-smenam` (Smenam: smena jadvali, boshlash, tugatish, kechikish; holatlar «bugun; boshlanmagan;
kechikdi; tanaffus hisobi»), №131 `nazoratchi-smena` (jadval, kechikish, tanaffus; holatlar «haftalik; kechikkanlar;
tanaffus»).

Dizayn: taxta chizilmagan (DZ-19). Ekranlar E naqshlarida: nazoratchi — «Operatorlar → Hozir» (karta, pill filtrlar,
segment, jadval, telefon kartalari) va «Operatorlar → Hisobot» (davr, KPI, eksport oynasi); operator — «Statistikam»
(«Bugun» kartasi, KPI kataklari, kunlar jadvali, telefon qopqog'i).

| Ekran | Yo'l | Rollar | API |
| --- | --- | --- | --- |
| Nazoratchi «Smena» — haftalik jadval | `/supervisor/operators?tab=shift` (`&hafta=YYYY-MM-DD`) | SUPERVISOR | `GET /supervisor/team` (real), `GET|PUT /supervisor/shifts` (taklif) |
| Nazoratchi «Smena» — davomat | `/supervisor/operators?tab=shift&view=attendance` (`&davr…&holat=late|breaks|absent`) | SUPERVISOR | `GET /supervisor/attendance` (taklif) |
| Operator «Smenam» | `/operator/shift` (`?hafta=`) — menyuda «Statistikam» dan oldin | OPERATOR_LEAD | `GET /operator/shifts` (taklif), `GET /operator/state` (real) |

Frontend: `src/features/shifts/*`, `src/pages/SupervisorOperatorsPage/components/Shift*.tsx`,
`src/pages/OperatorShiftPage/*`.

## 1. Model (backend jadvallari — taklif)

1. **`operator_shift`** — `id`, `team_id`, `operator_id`, `date` (Toshkent kuni), `start_time`, `end_time` (`HH:MM`,
   Toshkent), `break_minutes`, `updated_at`, `updated_by`. Unikal: (`operator_id`, `date`). Qator yo'q — dam olish.
2. **`operator_state_event`** — `id`, `operator_id`, `state` (`ONLINE` / `BREAK` / `OFFLINE`), `at` (timestamptz).
   Har `PUT /operator/state` (holat o'zgarsa) va nazoratchi operator holatini o'zgartirganda bitta qator yoziladi;
   sessiya tugashi (logout, bloklash, 401) — `OFFLINE` hodisasi. Davomat shu hodisalardan hisoblanadi (saqlanmaydi).
3. Sozlama `shift.graceMinutes` (sukut **5**) — kechikish chegarasi; javoblarda `graceMinutes` bo'lib qaytadi.

## 2. Hisob qoidalari (hamma son serverda; frontend qayta hisoblamaydi)

Vaqt — Toshkent (UTC+5). Tun smenasi yo'q: `end > start`, smena bir kun ichida.

| Maydon | Qoida |
| --- | --- |
| `checkInAt` | Kundagi birinchi `ONLINE` hodisasi, smena tugashidan oldin (dam olish kunida ham ko'rsatiladi). Smenadan oldin kirish — kechikish 0. |
| `status` | `DAY_OFF` — smena yo'q; kirgan: `LATE` (kechikish > `graceMinutes`) yoki `ON_TIME`; kirmagan: hozir − boshlanish ≤ chegara → `PENDING` (kelajak kun ham), smena davomida → `MISSING`, smena tugagan → `ABSENT`. |
| `lateMinutes` | `LATE` — ⌊(kirish − boshlanish) / 1 daq⌋; `MISSING` — ⌊(hozir − boshlanish)⌋ (o'sib boradi); qolganida 0. |
| `breakMinutes`, `breakCount`, `breaks[]` | Smena oralig'idagi (`start` … min(`end`, hozir)) `BREAK` bo'laklari; har bo'lak ⌊daqiqa⌋, smenadan tashqari qism kesiladi; davom etayotgan tanaffus — `to: null`. |
| `breakOverMinutes` | max(0, `breakMinutes` − smenaning `breakMinutes`). |
| `workedMinutes` | Smena oralig'idagi `ONLINE` vaqti, ⌊daqiqa⌋. |
| `checkOutAt` | Operator hozir `OFFLINE` bo'lsa — oxirgi oflayn bo'lakning boshlanishi; ishda yoki tanaffusda — `null`. |
| `earlyLeaveMinutes` | Smena tugagach va tugash paytida operator `OFFLINE` bo'lsa: tugash − oxirgi oflayn boshlanishi (smena ichida), chegaradan (`graceMinutes`) oshsa; aks holda 0. |

Jami (`totals`, `operators[]`): `shifts` (smenali kunlar), `present` (kirgan smenalar), `onTime`, `late`, `lateMinutes`
(faqat `LATE` qatorlari), `missing`, `absent`, `pending`, `breakMinutes`, `breakOver` (oshgan kunlar),
`breakOverMinutes`, `earlyLeave`, `earlyLeaveMinutes`, `workedMinutes`, `plannedMinutes` (Σ `end − start − breakMinutes`).
`totals` = `operators[]` yig'indisi.

## 3. Endpointlar

Hamma GET da faqat `from`, `to` (`YYYY-MM-DD`) — boshqa parametr `forbidNonWhitelisted` → 400
(`property X should not exist`). Xato tanasi — loyiha standarti `{ statusCode, message, errorCode, requestId,
details?: [{ field, error }] }`.

Davr qoidalari (BE-55 `checkSupervisorPeriod` uslubida): `from`/`to` yaroqli sana (`from YYYY-MM-DD sana`), `from ≤ to`
(`from to dan katta bo‘lmasin`), ko'pi bilan **31 kun** (`Davr 31 kundan oshmasin`).

### 3.1. `GET /supervisor/shifts?from&to` (SUPERVISOR)

```json
{
  "team": { "id": "T-1", "supervisorId": "U-0004", "supervisorName": "Rustam Qodirov" },
  "from": "2026-12-14", "to": "2026-12-20", "graceMinutes": 5,
  "items": [
    { "operatorId": "U-0003", "date": "2026-12-16", "start": "12:00", "end": "21:00", "breakMinutes": 60,
      "updatedAt": "2026-12-10T05:00:00.000Z", "updatedBy": { "id": "U-0004", "name": "Rustam Qodirov" } }
  ]
}
```

Faqat o'z jamoasi a'zolari (jamoa yo'q — `team: null`, `items: []`). Ro'yxatdagi operatorlar — `GET /supervisor/team`
(ekran nofaol va bloklanganlarni jadvalga chiqarmaydi).

### 3.2. `PUT /supervisor/shifts` (SUPERVISOR)

```json
{ "items": [
  { "operatorId": "U-0003", "date": "2026-12-21", "start": "09:00", "end": "18:00", "breakMinutes": 60 },
  { "operatorId": "U-0003", "date": "2026-12-22", "dayOff": true }
] }
```

Javob: `{ "saved": 1, "removed": 1, "items": [Shift…] }` (`items` — saqlangan smenalar; `removed` — o'chirilgan qatorlar).
Bitta tranzaksiya — xato bo'lsa hech narsa saqlanmaydi.

| Tekshiruv | Javob |
| --- | --- |
| `items` massiv, 1..500 ta | 400 `details[{field: "items"}]` |
| qator: `operatorId` bo'sh emas, `date` sana; smena — `start`/`end` `HH:MM`, `breakMinutes` butun 0–180; dam olish — faqat `dayOff: true` (start/end/break bilan emas); boshqa maydon — `property X should not exist` | 400, `field: "items.N.start"` va h.k. |
| bir operator va kun ikki marta | 400 `items.N` |
| `date` bugundan oldin | 400 `items.N.date` «O‘tgan kun jadvalini o‘zgartirib bo‘lmaydi» |
| `date` > bugun + 62 kun | 400 `items.N.date` |
| `end ≤ start` | 400 `items.N.end` (tun smenasi yo'q) |
| uzunlik < 1 soat yoki > 12 soat | 400 `items.N.end` |
| `breakMinutes ≥ uzunlik` | 400 `items.N.breakMinutes` |
| nazoratchida jamoa yo'q | 409 `TEAM_REQUIRED` |
| operator jamoada emas | 404 `NOT_FOUND` «Operator jamoangizda topilmadi» (+ `operatorId`) |
| operator bloklangan yoki nofaol | 409 `OPERATOR_NOT_ACTIVE` (+ `operatorId`) |

Audit: `shift.update` (kim, nechta qator, oraliq) — taklif; mock yozmaydi.

### 3.3. `GET /supervisor/attendance?from&to` (SUPERVISOR)

`to ≤ bugun` (aks holda 400 `to`). Javob:

```json
{
  "team": { "id": "T-1", "supervisorId": "U-0004", "supervisorName": "Rustam Qodirov" },
  "from": "2026-12-16", "to": "2026-12-16", "graceMinutes": 5, "generatedAt": "2026-12-16T07:00:00.000Z",
  "items": [
    { "operatorId": "U-1060", "name": "Zarina Hasanova", "date": "2026-12-16",
      "shift": { "start": "09:00", "end": "18:00", "breakMinutes": 60 },
      "status": "LATE", "checkInAt": "2026-12-16T04:26:00.000Z", "checkOutAt": null,
      "lateMinutes": 26, "breakMinutes": 0, "breakCount": 0, "breakOverMinutes": 0, "earlyLeaveMinutes": 0,
      "workedMinutes": 214, "breaks": [] }
  ],
  "operators": [{ "operatorId": "U-1060", "name": "Zarina Hasanova", "shifts": 1, "present": 1, "late": 1, "lateMinutes": 26, "…": "AttendanceTotals" }],
  "totals": { "shifts": 11, "present": 10, "onTime": 6, "late": 4, "lateMinutes": 66, "…": "AttendanceTotals" }
}
```

`items` — smenali kunlar va smenasiz kirgan kunlar (dam olish kuni kirgan bo'lsa ham ko'rinadi); `operators` — jamoaning
ishlay oladigan a'zolari (va davrda qatori borlar). Ekran: KPI — `totals`; filtrlar «Kechikkanlar» (`LATE` + `MISSING`),
«Tanaffus oshgan» (`breakOverMinutes > 0`), «Kelmadi» (`ABSENT`); CSV — `operators` + `totals` (jami qatori) yoki `items`.

### 3.4. `GET /operator/shifts?from&to` (OPERATOR_LEAD)

Faqat o'zi. Davrdagi **har kun** bitta qator (dam olish va kelajak kunlar ham: kelajak — `PENDING`), `totals` — shu
qatorlar bo'yicha. Javob: `{ from, to, graceMinutes, generatedAt, items: AttendanceDay[], totals }`.

## 4. Rollar va 404

- `GET|PUT /supervisor/shifts`, `GET /supervisor/attendance` — faqat SUPERVISOR (ADMIN, OPERATOR_LEAD — 403).
- `GET /operator/shifts` — faqat OPERATOR_LEAD (SUPERVISOR — 403).
- Endpoint yo'q (404 «Cannot GET …») — ekran: jadval kataklari «—» va «Server smena jadvalini hali bermaydi» izohi
  (jamoa ro'yxati real); davomat — «Davomat hali mavjud emas» bloki (davr va eksport qatori qoladi, eksport o'chiq);
  «Smenam» — izoh va real joriy holat («Hozirgi holatingiz: Onlayn · 17:22 dan»).

## 5. Mock

- Jamoa T-1 (nazoratchi U-0004): Dilnoza (U-0003) va U-1055 — kechki smena 12:00–21:00 (du–ju), U-1056 — almashinuvchi
  (chorshanba va yakshanba dam), qolganlar 09:00–18:00 du–ju va shanba 09:00–14:00. 9 hafta orqaga to'ldirilgan, keyingi
  hafta bo'sh.
- Bugungi kirishlar operatorlarning joriy holati (`MOCK_OPERATORS`) bilan mos: 12:00 da kechikkanlar — Zarina H. 26,
  Jamshid E. 17, Umida S. 14, Lola A. 9 daqiqa; Madina 3 daqiqa — chegara ichida.
- Holat hodisalari: `PUT /operator/state` va nazoratchining holat o'zgartirishi mock hodisa jurnaliga yozadi — operator
  «Onlayn» bo'lsa davomatda darhol kirish va kechikish ko'rinadi (TC3).
- Ssenariy cookie `mockShifts`: `missing` — 4 endpoint ham 404 «Cannot …», `error` — o'qishlar 500.

## 6. Ochiq savollar (ega / backend)

1. Kechikish chegarasi 5 daqiqami va u jamoa bo'yicha sozlanadimi (hozir bitta umumiy `graceMinutes`)?
2. Tun smenasi kerakmi (hozir yo'q — qo'ng'iroq vaqti 09:00–21:00)?
3. Smena boshlanishini faqat «Onlayn» holati bilan hisoblaymizmi yoki alohida «Smenani boshlash» tugmasi kerakmi
   (kartada «boshlash, tugatish» — hozir holat tugmasi bilan)?
4. Kechikish va tanaffus oshishi uchun jarima / bonusga ta'sir bormi (OPR-9 faqat «hisobotda» deydi)?
5. Nazoratchi o'tgan kunni tuzata oladimi (masalan, kasallik — «Kelmadi» o'rniga «Dam olish»)? Hozir o'tgan kun yopiq.
6. Admin hamma jamoalar davomatini ko'rishi kerakmi (hozir faqat nazoratchi o'z jamoasini)?
7. YaTT operator (FE-57, jamoaga kirmaydi) uchun «Smenam» kerakmi? Hozir menyuda hamma operatorga chiqadi; jamoasiz operatorning
   `GET /operator/shifts` kunlari — hammasi «Dam olish» (smena yo'q).
