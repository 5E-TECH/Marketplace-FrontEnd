# FE-11: nazoratchi paneli — Navbat, Operatorlar «Hozir», Qo'ng'iroq yozuvlari — API va taklif

**Holat:** frontend BE-13 / BE-25 / BE-35 / BE-41 / BE-42 ga ulangan (backend `dev` 6dd628d). Mock —
`src/mocks/handlers/supervisor.ts`, `src/mocks/fixtures/supervisorQueue.ts`, `src/mocks/fixtures/supervisorCalls.ts`.
Quyida: ishlatilgan endpointlar (§1) va backendda **yo'q**, ekran kutayotgan endpoint va maydonlar — taklif (§2–§6).
Taklif endpointi 404 bersa yoki taklif parametri 400 bilan rad etilsa, ekran backend biladigan ma'lumot bilan ishlaydi.

Dizayn: Panel 1 — `nazoratchi-navbat`, `nazoratchi-operatorlar` («Hozir» tabi), `nazoratchi-yozuvlar` (har biri
`.planshet`, `.mobil`, `.holatlar` bilan); aloqa uzilganda — `umumiy-aloqa-uzildi`.

Jonli yangilanish: SSE yo'q, har 5 soniyada so'rov (TC1, TC2 — «5 s ichida»). Qo'ng'iroqlar ro'yxati — 30 s.

## 1. Ishlatilgan endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Operatorlar holati | `GET /operator/queue-summary` | `operators[] {operatorId, name, state, activeBookings, maxBookings, scheduledCalls, activity}` |
| Navbat hajmi, kechikkanlar | `GET /supervisor/red-list` | `queueSize` — menyudagi «Navbat 14» va yuqori qatordagi «Navbatda: 14 ta lid»; `items[]` — qizil ogohlantirish |
| Navbat ro'yxati (zaxira) | `GET /admin/leads?tab=ACTIVE&limit=100` | §2 endpointi yo'q bo'lsa: `queuePosition`, `callbackAt`, `statusAt`, `operatorId` dan uchala tab yig'iladi |
| Lid tafsiloti | `GET /admin/leads/{id}` | o'ng panel (navbat, yozuvlar); yozuvlar sahifasida «Lid va buyurtma», «Lid tarixi» — §8 |
| Operatorga o'tkazish | `POST /supervisor/leads/{id}/transfer {operatorId, reason?}` | navbatdagi lid tafsilotida (dizaynda M2 belgisi bilan) |
| Qo'ng'iroqlar | `GET /calls?from&to&operatorId&leadId&recording&page&limit` | «Yozuvsiz» tabi — `recording=MISSING`; `missingRecordings` — qizil banner |
| Tinglash | `POST /calls/{id}/recording-link {mode: LISTEN}` | havola 10 daqiqa; audit `call.recording.listen` (TC3) |
| Yuklab olish | `POST /calls/{id}/recording-link {mode: DOWNLOAD}` | nazoratchida tugma yo'q (TC4, TEL-7). Yuklab olish havolasi ochilsa (`/supervisor/recordings?call={id}&download=1`) frontend shu so'rovni bir marta yuboradi → backend 403 va audit `call.recording.denied`; ekranda «Xato 403 · yuklab olish» kartasi (holatlar 13) va «Yozuvni tinglash» |
| Operator ko'rsatkichlari | `GET /supervisor/metrics?from&to&groupBy=OPERATOR` | BE-55: faqat SUPERVISOR, faqat o'z jamoasi (admin — `/admin/metrics`) — §4 |

## 2. Navbat ro'yxati — `GET /supervisor/queue` (taklif)

Bitta so'rovda uchala tab (Navbatda, Bronda, Rejalashtirilgan) — har 5 soniyada. `/admin/leads` sahifasi 100 tadan
oshmaydi va navbat tartibida saralamaydi; oxirgi urinish va bron muddati unda yo'q.

```
GET /supervisor/queue   (SUPERVISOR, ADMIN, SUPERADMIN)
→ { generatedAt, items: QueueLead[] }

QueueLead = AdminLeadListItem dagi: id, createdAt, status (NEW | BOOKED | CALLBACK), customerName, regionName,
  productId, productName, attemptsCount, operatorId, operatorName, callbackAt, queuePosition, statusAt
  + lastAttempt: { outcome, operatorId, operatorName, at } | null   — «Band · Umida S. · 13:36»
  + bookedUntil: string | null                                       — «Natija muddati 14:38», «Qoldi 00:18»
```

- `items` — navbatdagi lidlar (o'rni bilan), bronda turganlar va **bugun** (Toshkent) operatorda turgan
  rejalashtirilgan qo'ng'iroqlar. Tekshiruvdagi, dublikat va yopilgan lidlar kirmaydi.
- `bookedUntil` — bron olingan vaqt + 10 daqiqa (5-qoida). Kelmasa — frontend `statusAt + 10 daq` hisoblaydi.
- `lastAttempt` kelmasa — «Oxirgi urinish» ustunida «—», rejalashtirilgan qo'ng'iroqda sabab ko'rsatilmaydi.

**404 bo'lsa:** `GET /admin/leads?tab=ACTIVE&limit=100` (5 sahifagacha), rejalashtirilganlar — `callbackAt` bugungi
kun bo'yicha frontendda. Taklif endpointi 10 daqiqa qayta so'ralmaydi.

## 3. Operator holati — `queue-summary` maydoni (taklif, FE-15 §13 bilan bir xil)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `operators[].since` | «Onlayn · 13:15 dan», «Tanaffus · 22 daq», «Oflayn · bugun kirmagan» | vaqt ko'rsatilmaydi |

## 4. Operator ko'rsatkichlari — `GET /supervisor/metrics?groupBy=OPERATOR` (QA 12-21)

Taklif qilingan `GET /admin/operators/stats` kerak emas: backendda (b0e9ab7) bor endpointlar ishlatiladi —
nazoratchi `GET /supervisor/metrics?from&to&groupBy=OPERATOR` (faqat SUPERVISOR, faqat o'z jamoasi operatorlari,
qatorda `name`), admin `GET /admin/metrics?from&to&groupBy=OPERATOR` (ADMIN, SUPERADMIN). `groupBy` faqat `DAY` yoki
`OPERATOR` — boshqa parametr yuborilmaydi.

| Ekranda | Backend maydoni | Izoh |
|---|---|---|
| urinishlar | `attempts` | davrdagi urinishlar |
| tasdiq · foiz | `confirmed`, `approveRate` | foiz maxraji — `worked` (yaroqli lidlar) |
| birinchi qo'ng'iroq | `firstCallMedianMinutes` | |
| sotilish foizi «18 / 25» | `delivered` / (`delivered` + `refused`) | davrda tasdiqlangan buyurtmalardan yakunlanganlari; «Bugun» da odatda 0 / 0 → «—» |
| qatori yo'q operator | — | «—» (backend davrda ishlamaganga qator bermaydi; dizayndagi «bugun kirmagan» kabi) |

Hali yo'q (taklif qoladi):
- `answered` — suhbat bo'lgan urinishlar (operator kartasi: «25 suhbat, 13 javobsiz»). Kelmaydi — faqat «urinishlar».
- Jamoa medianasi (birinchi qo'ng'iroq, «Hozir» jami qatori) backendda yo'q — frontend operatorlar medianalarining
  medianasini ko'rsatadi. Aniq jamoa medianasi kerak bo'lsa: javobga `team {firstCallMedianMinutes}`.

**404 / 403 bo'lsa:** ustunlarda «—».

## 5. Qo'ng'iroqlar — `GET /calls` taklif parametr va maydonlari

| Parametr | Nima uchun | Backend rad etsa |
|---|---|---|
| `disputed=true` | «Nizoli» tabi (BE-52 dan keyin ham backendda yo'q) | tab bo'sh, izoh: nizoli yozuvlar «Hammasi» ro'yxatida «Nizoli» belgisi bilan |
| `result` (`CONFIRMED`, `CALLBACK`, `REJECTED`, `INVALID`) | «Natija» filtri (lid holati bo'yicha guruh) | ro'yxat bo'sh, «Qidiruv va «Natija» filtri serverda hali yoqilmagan» |
| `search` | lid raqami yoki mijoz ismi | ro'yxat bo'sh, o'sha izoh |

Real backend (6dd628d) uchalasini ham 400 «property X should not exist» bilan rad etadi. Frontend parametrsiz qayta
so'raydi, lekin filtrlanmagan ro'yxatni filtr natijasidek ko'rsatmaydi: ro'yxat bo'sh va izoh chiqadi. Operator va davr
bo'yicha ro'yxat (backendda bor) odatdagidek ishlaydi.

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `productName` | ro'yxat qatori: «Simsiz quloqchinlar» | lid kartasidan (tanlanganda) |
| `outcome` | natija belgisi: Tasdiqlandi, Qayta qo'ng'iroq, Rad etildi, Yaroqsiz | `suggestedOutcome`, jonli — «Suhbatda» |
| `attemptNumber` | «1-urinish» | ko'rsatilmaydi |
| `endedBy` (`OPERATOR`, `CUSTOMER`, `SYSTEM`) | «operator tugatdi» | ko'rsatilmaydi |
| ~~`keptUntil`~~ → BE-52 `retention.keepUntil` (**bor**, dev 1c296dd) | «14.04.2027 gacha saqlanadi (90 kun)»; nizoli — «(1 yil, nizoli)»; kunlar `keepUntil − endedAt` dan | muddat ko'rsatilmaydi (taxmin qilinmaydi) |
| `notice {from, to}` | «Ogohlantirish bor · 00:00–00:03» (TEL-2) | ko'rsatilmaydi |
| ~~`dispute {at, by, reason, kind}`~~ → BE-52 `retention.dispute {reason, note, at, until}` (**bor**) | faktlar: «Belgiladi Admin · 14.01, 11:20» (admin sahifasida ism audit jurnalidan), avtomatik nizo — «Tizim (avtomatik)» va manba; «Sabab» — izoh | yo'q |
| BE-52 `recording: EXPIRED` (**bor**) | «Saqlash muddati tugagan — yozuvni tinglab bo‘lmaydi», pleyer yo'q | — |
| taklif: `dispute.byName` | nazoratchida kim belgilagani (auditga ruxsati yo'q) | «Admin» |
| sahifa: `disputedCount` (taklif, backendda yo'q) | «Nizoli 0» tab soni | son ko'rsatilmaydi |

## 6. Amallar (taklif)

1. ~~`POST /calls/{id}/dispute {kind, reason}`~~ — BE-52 da (dev 1c296dd) **bor**, boshqa shaklda:
   `PUT /calls/{id}/dispute {note}` (3–300 belgi) va `DELETE /calls/{id}/dispute` — faqat **ADMIN, SUPERADMIN**
   (nazoratchiga 403). Shu sababli nazoratchi «Yozuvlar»ida (va operator profilidagi tinglash oynasida) «Nizoli deb
   belgilash» tugmasi olib tashlandi — nazoratchi nizo belgisini, sababini va 1 yillik muddatni faqat ko'radi;
   belgilash va yopish — admin «Qo‘ng‘iroq yozuvlari»da (FE-34, sahifa-qongiroqlar.md §5). «Nizo turi» izohga
   qo'shiladi; muddat belgilangandan 1 yil; audit `call.recording.dispute.set` / `.clear`.
2. `POST /supervisor/operators/{id}/state {state: BREAK | OFFLINE, reason}` — [savol 62]: nazoratchi operatorni
   tanaffus yoki oflayn qiladi; onlayn qilish — faqat operatorning o'zi. Suhbatdagi operatorga — 409
   `OPERATOR_IN_CALL`. Bronlari navbatga qaytadi (operator o'zi tanaffusga chiqqandagidek). Audit:
   `operator.state.update` `{before, after, reason}`.

**404 / 405 bo'lsa:** amal tugmasi xato toast bilan «serverda hali yoqilmagan» deydi. Holat o'zgarishi «Hozir»
ro'yxatida 5 s ichida ko'rinadi; nazoratchining o'zi qilgan o'zgarish uchun «holat o'zgardi» toasti chiqmaydi.

Navbat o'sishi ogohlantirishi [taklif, savol 66 — TZ'da yo'q]: 15 daqiqada +5 ta lid va bo'sh operator yo'q —
frontend o'zi hisoblaydi (chegaralar `SupervisorQueuePage/model/liveChanges.ts`); backend chegarani bersa —
sozlamaga o'tkaziladi.

## 7. Audit nomlari

`call.recording.listen`, `call.recording.download`, `call.recording.denied`, `call.recording.play` (BE-41), BE-52
`call.recording.dispute.set`, `call.recording.dispute.clear`, `call.recording.dispute` (tizim), `call.recording.expired`,
`call.recording.retention.update` va taklif `operator.state.update` — admin «Audit jurnali»da (`/admin/audit-logs`) kod bilan, xodim
kartasidagi «Oxirgi amallari»da o'qiladigan nom bilan chiqadi: «Yozuv tinglandi · L-1276», «Yuklab olish rad etildi
· L-1276», «Operator holati · Shohruh M. — Onlayn → Tanaffus · sabab» (TC3). Audit `meta` da `leadId` bo'lsin.

Real backend (dev 6dd628d) tekshiruvi: `call.recording.listen` **havola berilganda** yoziladi — fayl provayderdan
kelmasa ham (`/call-recordings/<token>` 503). Shuning uchun pleyer xato holatida ikki xil matn: havolaning o'zi xato
bo'lsa — dizayndagi «Tinglash bo‘lmadi — audit jurnaliga yozilmaydi», havola berilib fayl yoki ijro bo'lmasa —
«Havola berilgan — tinglash so‘rovi audit jurnaliga yozildi». [savol] Dizayn (p-n1 «audit jurnaliga yozilmaydi»)
haqiqiy ijroni nazarda tutgan bo'lsa — `listen` ni `call.recording.play` bilan almashtirish backend qarori.

## 8. Lid kartasi — yozuvlar sahifasi uchun (`GET /admin/leads/{id}`, nazoratchiga)

«Lid va buyurtma» va «Lid tarixi» (nazoratchi-yozuvlar) shu kartadan:

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `attempts[].call.id` | tanlangan qo'ng'iroq urinishini topish: izoh, natija, «suhbat 03:24 · shu yozuv» | izoh ko'rsatilmaydi |
| `history[]` (`NEW → BOOKED → …`) | «Lid keldi», «Bron qilindi», urinishlar | faqat urinishlar |
| `order {id, status, createdAt}` | «Buyurtma yaratildi», nizo oynasidagi «Tasdiqlandi → Rad etildi» | qator ko'rsatilmaydi |
| taklif `order.statusAt` | «posilka rad etildi · 14.01.2027» — buyurtma holati sanasi | sana ko'rsatilmaydi |

Nazoratchi ham shu kartani o'qiy olsin (SUPERVISOR) — telefon raqami yashirin (`phone: null`, `phoneMasked`).
