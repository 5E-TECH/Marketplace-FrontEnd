# FE-64: Qo‘ng‘iroq sifatini baholash — varaqa, baho, haftalik kvota, operator baholari (taklif API)

**Holat:** backendda yo'q (BE-89 kartasi; backend dev `72bb464` da baholash, varaqa va kvota kodi yo'q — taklif yo'llari
`404 «Cannot GET /api/v1/…»` qaytaradi). Ekranlar shu taklifga qurilgan; yo'l 404 bo'lsa har ekran «… server hali
bermaydi» holatini ko'rsatadi (soxta ball yo'q), sahifaning qolgan qismi (pleyer, ro'yxat, filtrlar, qoidalar)
ishlayveradi. Mock taklifni to'liq bajaradi: `src/mocks/handlers/callEvaluations.ts`.

TZ: TEL-12 — «Sifat baholash: nazoratchi yozuvni baholash varaqasi bo‘yicha baholaydi, ball operator reytingiga ta’sir
qiladi. Har operatordan haftasiga kamida 5 qo‘ng‘iroq baholanadi». Ega qarori (BE-89, 2026-12-22): mezon va
og‘irliklarni admin kiritadi va o‘zgartiradi; kvota — haftasiga kamida 5.

Dizayn: taxtalar chizilmagan (DZ-19). Joylashuv karkas-E bo'yicha, menyu o'zgarmadi:

| Ekran | № | Yo'l | Rollar | Naqsh |
| --- | --- | --- | --- | --- |
| «Sifat bahosi» kartasi va «Haftalik kvota» | 129 `nazoratchi-baholash` | `/supervisor/recordings` (pleyer ostida; kvota — ro'yxat ostida) | SUPERVISOR | «Qo‘ng‘iroq yozuvlari» kartalari (FE-11) |
| «Haftalik kvota» (faqat ko'rish) | — | `/admin/recordings` | ADMIN, SUPERADMIN | o'sha |
| «Baholash varaqasi» | 130 `nazoratchi-varaqa` | `/supervisor/recordings/scorecard` (ko'rish), `/admin/recordings/scorecard` (tahrir) | SUPERVISOR; ADMIN, SUPERADMIN | «Taqiqlangan tovarlar» ro'yxat kartalari |
| «Sifat baholarim» | 112 `operator-baholarim` | `/operator/stats/evaluations` (Statistikam tabi) | OPERATOR_LEAD | «Statistikam» KPI va kartalar |

Frontend: `src/features/callEvaluation/*`, `src/pages/SupervisorRecordingsPage/components/{EvaluationCard,EvaluationForm,QuotaCard}.tsx`,
`src/pages/ScorecardPage/*`, `src/pages/OperatorEvaluationsPage/*`.

## 1. Mavjud API (o'zgarmaydi, real backendda ishlaydi)

| Endpoint | Ekranda |
| --- | --- |
| `GET /calls?tab&operatorId&from&to&page&limit` (SUPERVISOR, ADMIN, SUPERADMIN) | Yozuvlar ro'yxati; baho tanlangan qo'ng'iroqqa qo'yiladi |
| `POST /calls/{id}/recording-link` | Pleyer (tinglash audit jurnaliga yoziladi — TEL-7) |
| `GET /operator/queue-summary`, `GET /staff/operators/stats` | Operatorlar va bugungi ko'rsatkichlar |

## 2. Taklif endpointlari (BE-89)

Hamma javob umumiy konvertda (`{ success, data }`), xatolar NestJS shaklida
(`{ statusCode, message, errorCode }`; class-validator — `message: string[]`, `forbidNonWhitelisted`).
Vaqtlar ISO 8601 (UTC), hafta — Toshkent vaqti bo'yicha dushanba–yakshanba, `week` = dushanba sanasi `YYYY-MM-DD`.

### 2.1. `GET /call-evaluations/template` (SUPERVISOR, ADMIN, SUPERADMIN)

Joriy varaqa:

```json
{
  "version": 3,
  "criteria": [
    { "id": "c1", "title": "Salomlashish va tanishtirish", "description": "Ism, kompaniya, qo‘ng‘iroq sababi", "maxScore": 10 },
    { "id": "c3", "title": "Buyurtmani tasdiqlash", "description": null, "maxScore": 25 }
  ],
  "maxTotal": 100,
  "weeklyQuota": 5,
  "updatedAt": "2026-12-16T06:30:00.000Z",
  "updatedByName": "Nodira Karimova"
}
```

Query parametr yo'q (boshqasi — 400). OPERATOR_LEAD — 403.

### 2.2. `PUT /call-evaluations/template` (ADMIN, SUPERADMIN)

Varaqa to'liq yuboriladi (tartib — massiv tartibi); yangi mezonda `id` yo'q, server beradi.

```json
{ "version": 3, "criteria": [ { "id": "c1", "title": "Salomlashish", "description": "…", "maxScore": 15 }, { "title": "Yangi mezon", "maxScore": 10 } ] }
```

Tekshiruv (400):

- `version` — musbat butun; `criteria` — 1…15 element; har mezonda faqat `id?`, `title`, `description?`, `maxScore`;
- `title` — trim'dan keyin 2…80 belgi; nomlar takrorlanmaydi (katta-kichik harfsiz) — `Mezon nomlari takrorlanmasin`;
- `description` — ≤ 300 belgi (bo'sh — `null` saqlanadi); `maxScore` — butun 1…100;
- ballar yig'indisi = 100 — `Ballar yig‘indisi 100 bo‘lishi kerak (hozir N)`;
- noma'lum `id` — `Varaqada bunday mezon yo‘q`.

`version` joriy versiya emas — **409 `TEMPLATE_VERSION_CONFLICT`** (boshqa admin o'zgartirgan). Muvaffaqiyat — 200,
yangi varaqa (`version + 1`). Audit: `call-evaluation.template.update` (oldingi va yangi mezonlar). SUPERVISOR — 403.

Saqlangan baholar o'zgarmaydi: har baho o'z varaqasi nusxasini (`scores[].title`, `maxScore`, `templateVersion`) saqlaydi.

### 2.3. `GET /call-evaluations/quota?week=YYYY-MM-DD` (SUPERVISOR, ADMIN, SUPERADMIN)

`week` — ixtiyoriy (sukut — joriy hafta), faqat dushanba; kelgusi hafta — 400 `Kelgusi hafta uchun kvota yo‘q`.

```json
{
  "week": "2026-12-14",
  "weekEnd": "2026-12-20",
  "target": 5,
  "operators": [
    { "operatorId": "22", "operatorName": "Dilnoza Rahimova", "evaluated": 2, "averagePercent": 81, "lastEvaluatedAt": "2026-12-16T05:10:00.000Z" }
  ]
}
```

`operators` — hamma faol operator (baho bo'lmasa `evaluated: 0`, `averagePercent: null`). Ekran: kvota yetmaganlar tepada,
joriy haftada «yana N ta», o'tgan haftada bajarilmagan — «Bajarilmadi» (TC4).

### 2.4. `GET /calls/{id}/evaluation` (SUPERVISOR, ADMIN, SUPERADMIN)

Qo'ng'iroq bahosi — `CallEvaluationDto` yoki `null` (baholanmagan, 200). Qo'ng'iroq yo'q — 404 `Qo‘ng‘iroq topilmadi`.

### 2.5. `POST /calls/{id}/evaluation` (SUPERVISOR)

```json
{ "templateVersion": 3, "scores": [ { "criterionId": "c1", "score": 10 }, { "criterionId": "c3", "score": 20 } ], "comment": "Manzilni yaxshi tekshirdingiz…" }
```

- 400: `templateVersion` musbat butun; `scores` ≥ 1, har elementda faqat `criterionId`, `score` (butun ≥ 0); `comment`
  trim'dan keyin 3…1000 belgi; har mezonga aynan bitta ball — `Har mezonga bitta ball qo‘ying`; ball mezon `maxScore`
  idan katta — `«…» uchun ball 0 dan N gacha`;
- 404 — qo'ng'iroq yo'q; 409 `RECORDING_NOT_READY` — yozuvi tayyor emas (`recording ≠ READY`);
- 409 `CALL_ALREADY_EVALUATED` — bitta qo'ng'iroqqa bitta baho (ekran mavjud bahoni ko'rsatadi);
- 409 `TEMPLATE_VERSION_CONFLICT` — varaqa o'zgargan (ekran yangi varaqani yuklaydi, ballarni qayta so'raydi);
- 201 — `CallEvaluationDto`. Audit: `call.evaluation.create` (`leadId`, `operatorId`, `total`, `maxTotal`).
  ADMIN, SUPERADMIN, OPERATOR_LEAD — 403.

### 2.6. `GET /operator/evaluations?page&limit` (OPERATOR_LEAD)

Faqat o'z baholari (yangisi oldin); `page ≥ 1`, `limit` 1…100 (sukut 20); boshqa parametr — 400. Boshqa operator
bahosini so'rash yo'li yo'q (BE-89 TC: «operator boshqa operator bahosini → 403»).

```json
{
  "items": [ "CallEvaluationDto…" ],
  "total": 16, "page": 1, "limit": 10,
  "summary": { "week": "2026-12-14", "weekEvaluated": 2, "target": 5, "averagePercent": 81, "count30": 9 }
}
```

`averagePercent` — oxirgi 30 kun baholari o'rtachasi (baho yo'q — `null`), `count30` — ularning soni.

### 2.7. `CallEvaluationDto`

| Maydon | Turi | Izoh |
| --- | --- | --- |
| `id` | string | |
| `callId`, `leadId` | string | |
| `operatorId`, `operatorName` | string | baholangan operator |
| `evaluatorId`, `evaluatorName` | string | nazoratchi |
| `createdAt` | ISO | baho vaqti |
| `callAt` | ISO | qo'ng'iroq vaqti (`LeadCall.requestedAt`) |
| `durationSeconds` | number \| null | |
| `productName` | string \| null | lid mahsuloti |
| `templateVersion` | number | |
| `total`, `maxTotal` | number | ball va varaqa maksimumi |
| `percent` | number | `round(total × 100 / maxTotal)` |
| `scores[]` | `{ criterionId, title, maxScore, score }` | baho paytidagi varaqa nusxasi |
| `comment` | string | operator ko'radi |
| `week` | `YYYY-MM-DD` | kvota haftasi (baho vaqti bo'yicha, Toshkent) |

## 3. Ochiq savollar (BE-89)

1. **Bahoni tuzatish.** Xato baho qanday tuzatiladi — nazoratchi 24 soat ichida o'zgartiradimi yoki faqat admin?
   Hozir ekran va mock: bitta qo'ng'iroqqa bitta baho, o'zgartirish yo'q.
2. **Reyting formulasi.** TEL-12 «ball operator reytingiga ta’sir qiladi» — qaysi reyting va qanday og'irlik bilan
   (FE-21 operator profili «Sifat bahosi» bloki hozircha bo'sh qoldi).
3. **Kvota qamrovi.** Nazoratchi kvotada hamma operatorni ko'radimi yoki faqat o'z jamoasini (`/supervisor/team`)?
   Real bazada nazoratchi 28 ning jamoasi yo'q. Mock — hamma operator.
4. **Kim baholaydi.** Admin ham baholay oladimi? Hozir faqat SUPERVISOR (admin kvota va baholarni ko'radi).
5. **Hafta oxiri ogohlantirishi.** BE-89 TC «4 → hafta oxirida ogohlantirish»: kimga (nazoratchi, admin), qaysi
   kanal (bildirishnoma FE-30) va qachon (yakshanba 18:00?). Frontend bildirishnomani ko'rsatishga tayyor emas — alohida.
6. **Qaysi qo'ng'iroq hisoblanadi.** Kvotaga qo'ng'iroq vaqti emas, baho vaqti haftasi olinadi (taklif) — mos keladimi?
