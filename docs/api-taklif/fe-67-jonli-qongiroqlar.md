# FE-67: Nazoratchi «Jonli qo‘ng‘iroqlar» — tinglash, shivirlash, suhbatga qo‘shilish (API taklifi)

**Holat (backend dev `22a9115`):** jonli tinglash backendda yo'q — BE-92 (EQ-26 va EQ-02 qarorlarini kutmoqda: telefoniya
provayderi tinglash/shivirlash/qo'shilishni beradimi, nazoratchi qaysi telefon bilan ulanadi). Quyidagi endpointlar —
taklif (`contract/pending-endpoints.json`). Frontend:

- ro'yxat `GET /supervisor/live-calls` dan; yo'l serverda bo'lmasa (NestJS 404 `Cannot GET /api/v1/…`) — **haqiqiy**
  qo'ng'iroqlar hisobotidan: `GET /calls?recording=LIVE&limit=100` (BE-15/BE-41: javob berilgan, tugamagan, tugatish
  so'ralmagan, bir kundan yangi qo'ng'iroq; `status = CONNECTED`). Bu holatda «Holat va kuzatuv» ustunida kuzatuv «—», tugmalar o'chiq va
  halol izoh: «Tinglash, shivirlash va qo‘shilish hali ishlamaydi — Server bu amallarni hali bermaydi…». Soxta ma'lumot yo'q.
  Yo'q yo'l 10 daqiqa eslab qolinadi (har 5 soniyada 404 so'ralmaydi).
- Biznes 404 (`NOT_FOUND` «Qo‘ng‘iroq topilmadi», `MONITOR_NOT_FOUND`) — oddiy xato xabari.

Mock (`src/mocks/handlers/liveCalls.ts`, seanslar — `src/mocks/liveMonitorStore.ts`) shu taklifni backend tartibida
bajaradi: rol guard → `ParseIntPipe` (`callId`) → `ValidationPipe` (`whitelist`, `forbidNonWhitelisted`, `mode` — `@IsIn`)
→ biznes tekshiruvlar → audit. Mock = backend tekshiruvi — `src/mocks/handlers/liveCalls.test.ts`.
Real tekshiruv — `/home/hucker/elchi-wt/real/fe67-check.mjs`.

Manba: TZ 6.4 TEL-11 («Nazoratchi uchun jonli tinglash, operatorga shivirlash va suhbatga qo‘shilish — faqat nazoratchi
va admin rolida — 2-bosqich»); sahifalar-royxati №128 `nazoratchi-jonli` («Tinglash, shivirlash, suhbatga qo‘shilish»;
holatlar: ro'yxat · tinglanmoqda · shivirlanmoqda · qo'shildi · bo'sh; oyna: qo'shilish tasdig'i). Karkas-E §3.2.4:
«Qo‘ng‘iroq yozuvlari» ichidagi «Jonli» yorlig'i. Operator tomoni — operator-softfon.holatlar 21–23 («Rustam Q.
tinglaydi / gapiradi / qo‘shildi» [taklif: ko‘rinadi]) — FE-10 da qurilgan (`LeadCall.supervisor`,
docs/api-taklif/fe-10-operator-softfon.md).

Dizayn: taxta chizilmagan (DZ-19). Ekran E naqshlarida mavjud sahifalardan:

| Ekran | Yo'l | Rol | Naqsh |
| --- | --- | --- | --- |
| «Jonli» yorlig'i: sonlar, seans paneli, faol qo'ng'iroqlar | `/supervisor/recordings/live` | SUPERVISOR | Yorliqlar — «Navbat \| Taqsimot» (FE-56); sonlar — «Taqsimot» kartalari; ro'yxat (filtr tablari, jadval, telefon kartalari, izoh) — «Operatorlar — Hozir» (FE-11) |
| Qo'shilish tasdig'i (oyna) | o'sha | SUPERVISOR | `ConfirmDialog` |
| «Yozuvlar \| Jonli» yorliqlari | `/supervisor/recordings` | SUPERVISOR | o'sha |

## 1. Qanday ishlaydi

1. Nazoratchi ro'yxatda suhbatdagi qo'ng'iroqni tanlaydi va «Tinglash», «Shivirlash» yoki «Qo‘shilish» ni bosadi
   («Qo‘shilish» — faqat tasdiq oynasidan keyin: mijoz va operator nazoratchini eshitadi, ovozi yozuvga tushadi).
2. Server seans ochadi (`CONNECTING`) va provayder orqali nazoratchining **biriktirilgan telefoniga** qo'ng'iroq qiladi —
   BE-15 dagi server qo'ng'irog'i kabi (`lead.operator_phone`: EXTENSION — ichki raqam/softfon, MOBILE — mobil;
   `PUT /admin/operators/{id}/phone` nazoratchiga ham ruxsat beradi).
3. Go'shak olingach provayder nazoratchini suhbatga tanlangan rejimda ulaydi (`ACTIVE`):
   - `LISTEN` — faqat eshitadi, uni hech kim eshitmaydi;
   - `WHISPER` — operatorga gapiradi, mijoz eshitmaydi;
   - `BARGE` — suhbatga qo'shiladi, hamma eshitadi.
4. Rejim ulanishni uzmasdan almashtiriladi (`PATCH`). «To‘xtatish» (`DELETE`) — nazoratchi chiqadi, operator va mijoz
   suhbati davom etadi. Suhbat tugasa seans o'zi tugaydi (`CALL_ENDED`); telefon 30 s ichida olinmasa — `NO_ANSWER`.
5. Bir suhbatni bir vaqtda **bir kishi** kuzatadi; bir xodim bir vaqtda **bitta** suhbatni kuzatadi.
6. Operator ekranida (FE-10) faqat `ACTIVE` seans ko'rinadi: `LeadCall.supervisor = { name, mode, since }`.

## 2. `GET /api/v1/supervisor/live-calls` (SUPERVISOR, ADMIN, SUPERADMIN)

So'rov parametrlari yo'q (noma'lum parametr — 400 `property X should not exist`). Javob:

```ts
{
  items: Array<{
    id: string;                 // lead.call.id
    leadId: string;
    operatorId: string;
    operatorName: string;       // to'liq ism; interfeys «Shohruh M.» qiladi
    customerName: string;
    customerPhoneMasked: string | null; // faqat oxirgi 4 raqam: «****4567» (nazoratchiga to'liq raqam yo'q)
    productName: string | null;
    channel: 'OFFICE' | 'APP_VOIP' | 'APP_BRIDGE';
    status: 'REQUESTED' | 'RINGING_OPERATOR' | 'RINGING_CUSTOMER' | 'CONNECTED';
    requestedAt: string;
    answeredAt: string | null;  // «Suhbatda 03:05» shundan
    monitor: null | {           // suhbatni hozir kim kuzatyapti (tugamagan seans)
      sessionId: string; supervisorId: string; supervisorName: string;
      mode: 'LISTEN' | 'WHISPER' | 'BARGE'; state: 'CONNECTING' | 'ACTIVE'; since: string;
    };
  }>;
  monitor: {                    // so'rayotgan xodim tinglay oladimi
    enabled: boolean;
    reason: null | 'TELEPHONY_NOT_CONFIGURED' | 'MONITOR_UNSUPPORTED' | 'PHONE_MISSING';
    phone: null | { kind: 'EXTENSION' | 'MOBILE'; value: string }; // tizim shu raqamga qo'ng'iroq qiladi
  };
  session: null | MonitorSession; // xodimning faol seansi yoki oxirgi 60 s da tugagani (tugash sababi uchun)
  generatedAt: string;
}
```

Qoidalar: `lead.call` da `ended_at IS NULL`, `hangup_requested_at IS NULL`, `requested_at` bir kundan yangi (BE-15
`recording=LIVE` sharti, faqat javob berilmaganlari ham — `REQUESTED`, `RINGING_*`); xodimning o'z qo'ng'irog'i (ish
joyida lid olgan nazoratchi, FE-32) ro'yxatga kirmaydi. Tartib — frontendda (avval suhbatdagilar, eng uzuni tepada).
Interfeys har 5 soniyada so'raydi (telefon jiringlayotganda — har 2 soniyada); SSE bo'lsa — keyin.

## 3. Seans amallari (SUPERVISOR, ADMIN, SUPERADMIN)

```ts
type MonitorSession = {
  id: string; callId: string;
  mode: 'LISTEN' | 'WHISPER' | 'BARGE';
  state: 'CONNECTING' | 'ACTIVE' | 'ENDED';
  startedAt: string; connectedAt: string | null; endedAt: string | null;
  endReason: null | 'STOPPED' | 'CALL_ENDED' | 'NO_ANSWER' | 'FAILED';
};
```

| Amal | So'rov | Javob |
| --- | --- | --- |
| Boshlash | `POST /api/v1/supervisor/live-calls/{callId}/monitor` `{ mode }` | 201 `MonitorSession` (`CONNECTING`) |
| Rejimni almashtirish | `PATCH /api/v1/supervisor/live-calls/{callId}/monitor` `{ mode }` | 200 `MonitorSession`; o'sha rejim — 200, o'zgarishsiz, auditsiz |
| To'xtatish | `DELETE /api/v1/supervisor/live-calls/{callId}/monitor` | 200 `MonitorSession` (`ENDED`, `STOPPED`) |

Xatolar (tekshiruv tartibida):

| Kod | HTTP | Qachon | Matn (mock) |
| --- | --- | --- | --- |
| `UNAUTHENTICATED` | 401 | sessiya yo'q | — |
| `FORBIDDEN` | 403 | rol SUPERVISOR/ADMIN/SUPERADMIN emas | «Bu amal uchun ruxsat yetarli emas» |
| `VALIDATION_ERROR` | 400 | `callId` musbat butun son emas | «Validation failed (numeric string is expected)» |
| `VALIDATION_ERROR` | 400 | `mode` yo'q yoki boshqa; ortiqcha maydon | «mode must be one of the following values: LISTEN, WHISPER, BARGE», «property X should not exist» (`details[]`) |
| `TELEPHONY_NOT_CONFIGURED` | 503 | provayder ulanmagan (POST) | «Telefoniya ulanmagan» |
| `MONITOR_UNSUPPORTED` | 503 | provayder tinglashni bermaydi (POST) | «Telefoniya tinglash, shivirlash va qo‘shilishni qo‘llamaydi» |
| `OPERATOR_PHONE_MISSING` | 409 | xodimga telefon biriktirilmagan (POST) | «Sizga telefon biriktirilmagan — …» |
| `NOT_FOUND` | 404 | qo'ng'iroq yo'q (POST) | «Qo‘ng‘iroq topilmadi» |
| `CALL_NOT_ACTIVE` | 409 | suhbat tugagan, mijoz hali javob bermagan yoki o'z qo'ng'irog'i (POST) | «Suhbat tugagan» / «Mijoz hali javob bermagan» |
| `MONITOR_ACTIVE` | 409 | xodimning boshqa faol seansi bor (POST) | «Siz boshqa suhbatni tinglayapsiz — avval uni to‘xtating» |
| `MONITOR_BUSY` | 409 | suhbatni boshqa xodim kuzatyapti (POST) | «Bu suhbatni Nodira K. kuzatyapti» |
| `TELEPHONY_FAILED` | 502 | provayder qo'ng'iroqni boshlamadi (POST) | «Telefoniya qo‘ng‘iroqni boshlamadi — qayta urinib ko‘ring» |
| `MONITOR_NOT_FOUND` | 404 | shu suhbatda xodimning faol seansi yo'q (PATCH, DELETE) | «Tinglash topilmadi yoki tugagan» |

Interfeys ko'p rad etishlarni oldindan ko'rsatadi (tugma o'chiq va sababi `title` da): telefon yo'q / telefoniya
ulanmagan / provayder bermaydi — sahifa tepasidagi izoh; «mijoz javob bergach tinglash mumkin»; «Nodira K. kuzatyapti»;
«avval joriy tinglashni to‘xtating». Server baribir tekshiradi (poyga holati) — xato xabari toastda.

## 4. Audit

Har amal `user_audit` ga (`entityType: 'Call'`, `entityId: callId`), meta `{ ip, leadId, sessionId, role, … }`:

| Amal | `action` | meta |
| --- | --- | --- |
| Boshlash | `call.monitor.start` | `operatorId`, `operatorName`, `after: { mode }` |
| Rejim | `call.monitor.mode` | `before: { mode }`, `after: { mode }` |
| To'xtatish | `call.monitor.stop` | `before: { mode }` |

Taklif: seans o'zi tugashi (`CALL_ENDED`, `NO_ANSWER`, `FAILED`) ham `call.monitor.stop` bilan, `reason` meta da.
Admin «Oxirgi amallari» va xodim kartasi bu amallarni nomi bilan ko'rsatadi (`src/features/staff/lib/auditText.ts`).

## 5. Ma'lumot (taklif)

`lead.call_monitor`: `id`, `call_id` → `lead.call`, `supervisor_id`, `mode`, `state`, `provider_leg_id`, `started_at`,
`connected_at`, `ended_at`, `end_reason`. Indekslar: bitta faol seans suhbatga (`uq … WHERE ended_at IS NULL` —
`call_id`) va xodimga (`supervisor_id`). `BARGE` bo'lgan bo'lsa — `lead.call` da belgi (yozuvda uchinchi ovoz).

## 6. Mock

- Ro'yxat — operatorlarning hozirgi telefoniya bosqichi (`queue-summary` `activity`: IN_CALL → `CONNECTED`, RINGING →
  `RINGING_CUSTOMER`, CONNECTING → `RINGING_OPERATOR`) va operator ish joyidan boshlangan qo'ng'iroqlar (FE-10 telefoniya
  mocki). L-1249 — «Qo‘ng‘iroq yozuvlari» dagi jonli qo'ng'iroq (o'sha ID); qolganlari — `98` + lid raqami.
- Namuna: admin Nodira K. Temur K. ning L-1246 suhbatini tinglayapti (band qator). Nazoratchi Rustam Q. (U-0004) —
  ichki raqam 1004.
- `configureMockLiveMonitor({ supported, answerMs, failStart })`: go'shak `answerMs` da olinadi (sukut 1,5 s; `null` —
  olinmaydi, 30 s dan keyin `NO_ANSWER`), `answerMockMonitor()` — testda go'shakni olish.
- Operatorning qo'ng'irog'i (FE-10) kuzatilsa, uning `LeadCall.supervisor` i shu seansdan (faqat `ACTIVE`).

## 7. Ochiq savollar

1. **Provayder (EQ-26, EQ-02):** tanlangan telefoniya tinglash/shivirlash/qo'shilishni (ChanSpy/«coach»/«barge») beradimi?
   Bermasa — `monitor.reason = 'MONITOR_UNSUPPORTED'`, interfeys izoh bilan tayyor.
2. **Nazoratchi telefoni:** `lead.operator_phone` dan foydalanamizmi (BE-15 nazoratchiga ham ruxsat beradi) yoki
   brauzer softfoni (EQ-02) orqali? Taklif — o'sha jadval; softfon kelsa ham shu API o'zgarmaydi.
3. **Qamrov:** nazoratchi barcha qo'ng'iroqlarni ko'radimi yoki faqat o'z jamoasini (FE-15 jamoalar)? Taklif — hozircha
   hammasi (`GET /calls` dagidek), jamoa filtri keyin.
4. **Admin ekrani:** API ADMIN/SUPERADMIN ga ochiq (TZ: «nazoratchi va admin rolida»), lekin karkasda admin uchun
   «Jonli» sahifasi yo'q — interfeys hozircha faqat nazoratchida. Admin ham kerakmi va qayerda?
5. **Operator ko'radimi:** operator-softfon.holatlar 21–23 da «[taklif: ko‘rinadi]». Taklif — ha, faqat ulangan (`ACTIVE`)
   seans: «Rustam Q. tinglaydi / gapiradi / qo‘shildi» (FE-10 da tayyor). Huquqiy jihatdan yashirin tinglash kerak
   bo'lsa — `LISTEN` da `supervisor` berilmaydi.
6. **Yozuv:** qo'shilishda nazoratchi ovozi suhbat yozuviga tushadi (oynada shunday yozilgan) — provayder shuni
   qo'llaydimi; shivirlash yozuvga tushadimi?
7. **Ulanayotgan qo'ng'iroqlar ro'yxatda kerakmi** (`REQUESTED`, `RINGING_*`)? Taklif — ha (kim kimga qo'ng'iroq
   qilayotgani ko'rinadi), tinglash faqat `CONNECTED` da.
8. **Telefon jiringlash muddati** (taklif 30 s) va tugagan seansni javobda qancha saqlash (taklif 60 s).
