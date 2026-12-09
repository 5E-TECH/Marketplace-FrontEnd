# FE-10: operator softfoni va server qo'ng'irog'i — API va taklif

**Holat:** frontend BE-15 ga ulangan (backend `dev` 6dd628d, `docs/BE-15-TELEFONIYA.md`). Mock —
`src/mocks/telephony.ts` (qo'ng'iroq bosqichlari, yozuv holati, natija tekshiruvi TEL-4), `src/mocks/handlers/operator.ts`
(`/operator/leads/{id}/call`, `/operator/calls/*`, `/operator/softphone`), `src/mocks/handlers/supervisor.ts`
(`/calls/{id}/recording-link` — operatorning o'z qo'ng'irog'i). Quyida: ishlatilgan endpointlar (§1) va backendda
**yo'q**, ekran kutayotgan endpoint va maydonlar — taklif (§2, §3, §5, §6; §4 — backendda bor). Taklif maydoni kelmasa, ekran usiz ishlaydi.

Dizayn: Panel 1 — `operator-softfon` (+ `.holatlar` 1–40, `.planshet`, `.mobil`), `umumiy-qurilma-ruxsatlari`,
`operator-karkas` («Softfon: ulangan / uzildi / xato», planshetda holat menyusi), `operator-lid-kartasi` (17 — yozuv
pleyeri), `operator-natija`, `operator-bosh` (8 — mikrofon yo'q, 13 — softfon serveri javob bermaydi).

Jonli yangilanish: SSE yo'q. Qo'ng'iroq davomida `GET /operator/calls/{id}` har 1 soniyada, tugagach yozuv
`LIVE`/`PENDING` bo'lsa — har 5 soniyada.

## 1. Ishlatilgan endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Telefoniya bormi | `GET /operator/state` → `callEnabled` | `false` — «Qo'ng'iroq qilish» yo'q, natija qo'lda (FE-08 dagidek) |
| Qo'ng'iroq (F3) | `POST /operator/leads/{id}/call` | so'rovda raqam yo'q; javob `LeadCallDto`. Xatolar: 503 `TELEPHONY_NOT_CONFIGURED`, 502 `TELEPHONY_FAILED` («Qo'ng'iroq ulanmadi», F3 — qayta), 409 `OPERATOR_PHONE_MISSING` / `CALL_ACTIVE` / `CALL_REQUEST_EXPIRED` |
| Bosqich | `GET /operator/calls/{id}` | `status`, `answeredAt`, `durationSeconds`, `endReason`, `suggestedOutcome`, `recording` |
| Tugatish (F3) | `POST /operator/calls/{id}/hangup` | |
| Natija | `POST /operator/leads/{id}/result` | tizim aniqlagan natija (`suggestedOutcome`) — «Natijani tasdiqlash», boshqa plitkalar yopiq (TEL-4). 409 `CALL_REQUIRED` / `CALL_OUTCOME_MISMATCH` — xabar |
| Lid kartasi | `GET /operator/leads/{id}` → `attempts[].call` | urinish yozuvi: ▶ faqat o'z urinishida (§3) |
| Tinglash | `POST /calls/{id}/recording-link {mode: LISTEN}` | «Qo'ng'iroq yozuvi» oynasi ochilganda so'raladi; operator — faqat o'zinikini (boshqasi 403). Har ochilish audit `call.recording.listen` (TC4) |
| Bugungi urinishlar | `GET /operator/attempts?limit=10` | `items[].call` (`id`, `recording`, `durationSeconds`) — ▶ faqat `recording: READY` da (§4) |

## 2. Brauzer softfoni — `GET /operator/softphone` (taklif, EQ-02)

Server qo'ng'irog'i avval operatorning ichki raqamini chaqiradi. Ichki raqam brauzerdagi softfon bo'lsa, brauzer SIP over
WSS orqali provayderga ro'yxatdan o'tishi kerak. Buning uchun ma'lumot backendda yo'q.

```
GET /operator/softphone   (OPERATOR_LEAD — faqat o'zi uchun)
→ {
    wssUrl: "wss://sip.provayder.uz:7443",      — provayderning SIP WebSocket manzili
    sipUri: "sip:1003@pbx.example.uz",          — operatorning ichki raqami
    authUser: "1003",
    authPassword: "…",                          — qisqa muddatli (masalan 12 soat), saqlanmaydi
    displayName: "Dilnoza R.",
    iceServers: [{ urls: "stun:…" }, { urls: "turn:…", username, credential }],
    expiresAt: "2027-01-14T21:00:00.000Z"       — undan 1 daqiqa oldin frontend qayta so'raydi
  }
404 SOFTPHONE_NOT_AVAILABLE — operatorga mobil raqam yoki faqat stol telefoni biriktirilgan
```

- **404** — ekran «Stol telefoni» rejimida: qo'ng'iroq stol telefoniga keladi, mikrofon so'ralmaydi (12–14-kadrlar).
- **5xx yoki tarmoq xatosi** — «Telefoniya bilan aloqa yo'q — qo'ng'iroq qilib bo'lmaydi» (operator-bosh 13),
  «Keyingi lid» yopiq. «Xato raqami» — javobdagi `requestId`. Frontend har 30 soniyada o'zi qayta so'raydi,
  «Qayta ulanish» — darhol.
- Parol jurnalga yozilmasin; javob `Cache-Control: no-store` bilan.

## 3. Lid urinishida `operatorId` (taklif)

`LeadAttemptDto` da faqat `operatorName` bor. Operator faqat o'z qo'ng'irog'ini tinglaydi (TEL-7). Shuning uchun ▶ faqat
o'z urinishida ko'rsatiladi («Faqat o'z qo'ng'iroqlaringizni tinglaysiz», operator-lid-kartasi 17).

```
attempts[]: { at, operatorId, operatorName, outcome, comment, call }
```

**Kelmasa:** `operatorName` joriy foydalanuvchining qisqa ismi («Dilnoza R.») bilan solishtiriladi. Bir xil qisqa ismli
ikki operator bo'lsa, ▶ ikkalasida ham chiqadi. Boshqasiniki bosilsa — backend 403, oynada «Yozuvni ochib bo'lmadi».

## 4. `GET /operator/attempts` — `call` (backendda bor, taklif emas)

«Bugungi urinishlarim» jadvalidagi ▶ (operator-bosh, «L-1230 yozuvini tinglash») backenddagi
`OperatorAttemptItemDto.call` (`LeadAttemptCallDto`: `id`, `startedAt`, `answered`, `durationSeconds`, `recording`) dan
olinadi; real backendda tekshirildi (6dd628d). ▶ — faqat `recording: READY` da; qo'ng'iroqsiz urinishda `call` yo'q.

## 5. `LeadCallDto` — ogohlantirish va nazoratchi (taklif)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `notice: { state: PLAYING \| PLAYED \| SKIPPED, seconds }` | TEL-5: suhbat boshida yozuv haqidagi avtomatik xabar. «Yozilmoqda · ogohlantirish» qizil chizig'i (`seconds` davomida to'ladi); `SKIPPED` — sariq «Avtomatik xabar eshittirilmadi — 1-gapni o'zingiz o'qing» (11-kadr) | chiziq va xabar yo'q, «Qo'ng'iroq» bo'limida «Ogohlantirish» qatori yo'q |
| `supervisor: { name, mode: LISTEN \| WHISPER \| BARGE, since }` | 2-bosqich (TEL-11): «Rustam Q. tinglamoqda» (21–23-kadrlar) | ko'rsatilmaydi |

## 6. Lid tarixida qo'ng'iroq (taklif)

Backend natija saqlanguncha qo'ng'iroqni lid tarixiga va urinishlarga yozmaydi. Frontend joriy qo'ng'iroqni o'zi
ko'rsatadi: «Urinishlar»da «3-urinish · suhbat boshlandi · yozilmoqda», tarixda «Qo'ng'iroq — tizim orqali, mijoz javob
berdi». Bu qatorlar sahifa yangilansa yo'qoladi.

Taklif: `LeadHistoryEntryDto` ga qo'ng'iroq yozuvi (`kind: CALL`, `callId`, `answered`) — qo'ng'iroq boshlanganda.
Natija kiritilmay bron tugasa ham, qo'ng'iroq tarixda qoladi («Qo'ng'iroq yozuvi (01:48) lid tarixida qoldi»,
operator-lid-kartasi 1).

## 7. Infratuzilma — xavfsizlik sarlavhalari (TC5, backend `deploy/Caddyfile`)

Brauzer softfoni ishlashi uchun (hozir ikkalasi ham to'sadi):

| Sarlavha | Hozir (6dd628d) | Kerak |
|---|---|---|
| `Permissions-Policy` (`security_headers`, 15-qator) | `microphone=()` — mikrofon butunlay taqiqlangan | `microphone=(self)` — faqat panel domeni |
| `Content-Security-Policy` (91-qator) `connect-src` | `'self' {$API_ORIGIN}` | `+ wss://<provayder SIP WSS manzili>` (EQ-02 dan keyin) |

`media-src 'self' blob: {$API_ORIGIN}` — yozuv pleyeri uchun yetarli (yozuv `blob:` sifatida o'ynaydi).
Provayder TURN ishlatsa, `connect-src` ga TURN manzili kerak emas (WebRTC ICE CSP bilan cheklanmaydi).

## 8. SIP kutubxonasi (frontend, EQ-02 dan keyin)

Softfon dvigateli interfeysi tayyor (`src/features/operator/softphone/engine.ts`): ro'yxatdan o'tish, kiruvchi
chaqiruvni avtomatik qabul qilish (`expectCall` dan keyin 30 s), ovozsiz, mikrofon va karnayni tanlash, uzilish va
qayta ulanish. Hozir faqat `mock://` manzili uchun namuna dvigatel bor. Haqiqiy dvigatel uchun `sip.js` (MIT) taklif
qilinadi; provayder tanlangach, `createEngine.ts` ga qo'shiladi. Ungacha softfon sozlamasi kelsa ham, qo'ng'iroq stol
telefoniga keladi.

## 9. Provayder javob bermadi — qo'ng'iroq `REQUESTED` da qoladi ([savol] backendga)

Real backendda (6dd628d) tekshirildi: provayder `POST /calls` ga 5xx bersa yoki 3 s da javob bermasa, lead-service
qo'ng'iroqni «natija noma'lum» deb `REQUESTED` da qoldiradi (201, `failure` faqat bazada) va hodisa kelmaydi. Bunday
qo'ng'iroq 1 kun «faol» hisoblanadi (`ACTIVE_CALL`). Shu vaqtda operatorning boshqa lidlaridagi qo'ng'iroqlari ham
409 `CALL_ACTIVE` oladi. 4xx yoki ulanib bo'lmasa — 502 `TELEPHONY_FAILED`.

**Frontend hozir:** qo'ng'iroq 15 soniya `REQUESTED` dan siljimasa, «Qo'ng'iroq ulanmadi · Telefoniya liniyasi javob
bermadi» ko'rsatiladi (operator-softfon 18). So'rov `POST /operator/calls/{id}/hangup` bilan darhol tugatiladi, F3 —
yangi qo'ng'iroq (`useLeadCall`, `CALL_STALL_MS`).

**Taklif:** backend ham shunday qo'ng'iroqni N soniyadan keyin `FAILED` bilan yopsin, yoki `LeadCallDto` da
`failure`/`startUnknown` belgisini bersin. Shunda sahifa yopilib qolsa ham operator bloklanmaydi.
