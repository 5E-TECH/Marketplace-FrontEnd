# FE-21: nazoratchi — Qizil ro'yxat va qayta taqsimlash — API va taklif

**Holat:** frontend BE-35 ga ulangan (backend `dev` 6dd628d) — yangi endpoint kerak emas. Mock —
`src/mocks/handlers/supervisor.ts`, `src/mocks/fixtures/supervisorQueue.ts`.
Quyida: ishlatilgan endpointlar (§1) va backendda **yo'q**, ekran kutayotgan maydonlar — taklif (§2–§5).
Taklif maydoni kelmasa, ekran backend biladigan ma'lumot bilan ishlaydi (pastda har biri uchun «Kelmasa»).

Dizayn: Panel 1 — `nazoratchi-qizil` (`.planshet`, `.mobil`, `.holatlar` bilan) va `nazoratchi-navbat` dagi
qizil ro'yxat / o'tkazish qismlari (izoh qutisi havolasi, «L-1277 ni operatorga o‘tkazish» oynasi).

Jonli yangilanish (OPR-8 «har daqiqada»): SSE yo'q, qizil ro'yxat har 5 soniyada so'raladi (menyudagi «Navbat 14»
bilan bitta so'rov). Ko'rsatiladigan vaqt — `generatedAt`. Oxirgi muvaffaqiyatli javobdan 60 s o'tsa —
«Yangilanmayapti · oxirgi: 14:36». «Bugun o'tkazilgan» — 30 s va har o'tkazishdan keyin darhol.

## 1. Ishlatilgan endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Qizil ro'yxat | `GET /supervisor/red-list` | `generatedAt`, `queueSize`, `newWaiting`, `callbackOverdue`, `items[]` (tartib — `since ASC`) |
| Operatorlar | `GET /operator/queue-summary` | «Kimga — onlayn operatorlar»: `state`, `activeBookings/maxBookings`, `scheduledCalls`, `activity` |
| O'tkazish | `POST /supervisor/leads/{id}/transfer {operatorId, reason?}` | → `LeadTransferDto`; ommaviy o'tkazish — shu so'rov ketma-ket (alohida endpoint yo'q, egasi javobi 13) |
| Bugun o'tkazilgan | `GET /supervisor/transfers?date=YYYY-MM-DD` | Toshkent kuni; `LeadTransferDto[]` |
| Lid kartasi | `GET /admin/leads/{id}` | 409 `LEAD_NOT_TRANSFERABLE` tafsiloti (§4) va o'zgarish qatori («Umida S. navbatdan oldi») |

O'tkazish xatolari → ekran matni:

| Javob | Ekranda |
|---|---|
| 409 `OPERATOR_ON_BREAK` | «Umida S. tanaffusga chiqdi» — tanlov saqlanadi, ro'yxat darhol qayta so'raladi |
| 409 `OPERATOR_OFFLINE` | «Umida S. oflayn bo'ldi» |
| 409 `BOOKING_LIMIT_REACHED` | «Umida S.ning bronlari to'ldi — 5/5» |
| 409 `LEAD_NOT_TRANSFERABLE`, 404 | «L-1277 endi o'tkazilmaydi» + lid kartasidan oxirgi natija (§4) |
| tarmoq uzildi | toast «O'tkazilmadi — aloqa uzildi» + «Qayta urinish» |
| boshqa | «O'tkazilmadi» + server xabari |

## 2. Qizil ro'yxat qatori — `RedListItemDto` maydonlari (taklif)

```
RedListItemDto += {
  operatorName: string | null   — «14:21 · Feruza Y., tanaffusda», «Sanjar B.da»
  regionName:   string | null   — panel «Ariza 13:58 · Toshkent viloyati»
  createdAt:    string           — «ariza 13:58» (ariza vaqti; `since` dan farqli)
}
```

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `operatorName` | lid egasining ismi | `queue-summary` dagi `operators[].name` (`operatorId` bo'yicha); u ham bo'lmasa — ism yozilmaydi |
| `regionName` | o'tkazish panelidagi «Ariza» qatori | faqat vaqt: «Ariza 13:58» |
| `createdAt` | «ariza 13:58» | `NEW_WAITING` da `since` (= `COALESCE(next_attempt_at, created_at)` — qayta navbatga qaytgan lidda ariza vaqti emas) |

## 3. Bugun o'tkazilganlar — `LeadTransferDto` maydonlari (taklif)

`POST /supervisor/leads/{id}/transfer` javobi va `GET /supervisor/transfers` elementi uchun:

```
LeadTransferDto += {
  fromOperatorName: string | null   — «Kimdan»: «Lola A.»
  toOperatorName:   string           — «Kimga»: «Sabina X.»
  actorName:        string           — «O'tkazdi»: «Rustam Q.»
}
```

| Maydon | Kelmasa |
|---|---|
| `fromOperatorName` | `queue-summary` dagi ism yoki `U-0038` kodi; `fromOperatorId = null` (navbatdan) — «Navbat» |
| `toOperatorName` | `queue-summary` dagi ism yoki kod |
| `actorName` | o'zi o'tkazgan bo'lsa — kirgan nazoratchi ismi («Rustam Q.»), boshqa xodim — `U-…` kodi (nazoratchilar `queue-summary` da yo'q) |

Shu bilan: lid tarixidagi o'tkazish yozuvi (`field='transfer'`) note ida `#38 → #41` o'rniga operator ismlari.

## 4. 409 `LEAD_NOT_TRANSFERABLE` — tafsilot (taklif)

Dizayn: «L-1277 endi o'tkazilmaydi» / «Lidga natija kiritildi (14:37, Dilnoza R. — Tasdiqlandi). Qizil ro'yxat
yangilandi.» 409 javobida bu yo'q.

```
409 { errorCode: 'LEAD_NOT_TRANSFERABLE', message, details: { status, at, actorName } }
```

**Kelmasa:** frontend xatodan keyin `GET /admin/leads/{id}` so'raydi va tarixdagi oxirgi yopuvchi yozuvni
(`toStatus` — NEW, BOOKED, CALLBACK dan boshqa) oladi: vaqt, `actor`, holat nomi. Karta ham kelmasa — «Lid holati
o'zgardi. Qizil ro'yxat yangilandi.»

## 5. Kelishilishi kerak bo'lgan qoidalar (frontend hozir shunday qiladi)

- **Operatorlar tartibi:** faqat onlayn; bronlari kam tepada, teng bo'lsa — bo'sh (faollik yo'q / `IDLE`), keyin
  «natija kiritmoqda», keyin qo'ng'iroqdagilar. Tanlangan lidlarning umumiy egasi ro'yxatga kirmaydi (backend 409
  beradi). 5 tadan keyingilari — «yana N ta: …» tugmasi bilan ochiladi.
- **Joy yetmasa:** tanlangan lidlar bron egallaydigan soni operatorning bo'sh joyidan ko'p bo'lsa — karta faol emas
  («bronlari to'la»). Vaqti kelmagan rejalashtirilgan qo'ng'iroq (navbat sahifasidan) bron egallamaydi.
- **Ommaviy o'tkazish:** lidlar birin-ketin yuboriladi; oyna yopilsa ham davom etadi, natija toastda. Qisman yiqilsa —
  natija oynasida «L-1282 ni boshqa operatorga» (yiqilganlar bilan panel qayta ochiladi).
- **O'zgarish qatori:** oldingi javob bilan solishtiriladi (`generatedAt` o'zgarganda); chiqqan lidni kim olgani —
  lid kartasidagi `BOOKED` egasi yoki `queue-summary` dagi `activity.leadId`. Qator 1 daqiqa turadi.
- **Qizil ro'yxatga tushish hodisasi** (navbat dizaynidagi «Qizil ro'yxatga tushdi … nazoratchiga bildirishnoma») —
  backendda yo'q; lid tarixida frontend hisoblaydi (FE-11), bildirishnoma yo'q.
