# FE-20: moliya — pul yechish so‘rovlari, «To‘landi» va JShShIR tekshiruvi — API va taklif

**Holat:** frontend BE-32 ga (`admin/finance/withdrawals`) va JShShIR arizalariga (`admin/finance/self-employed`, T01:471)
ulangan. Mock — `src/mocks/handlers/financeWithdrawals.ts` (backend qoidalari va quyidagi taklif bilan). §1 — frontend
ishlatadigan real yo‘llar, §2–6 — backendda **yetishmayotgan** narsalar. Taklif kelmasa frontend tegishli qismni yashiradi,
brauzerda o‘zi hisoblaydi yoki «—» qo‘yadi — sahifa buzilmaydi.

Dizayn: `moliya-yechish` (+ `.holatlar`, `.planshet`, `.mobil`), `admin-jshshir` (lid repo, branch
`dizayn/storefront-yonalishlar`). Sahifalar: `/finance/withdrawals` (FINANCE, SUPERADMIN; telefonda
`/finance/withdrawals/:id`), `/admin/sellers/self-employed` (ADMIN — faqat o‘qish, FINANCE, SUPERADMIN).

## 1. Ishlatilayotgan endpointlar

| Endpoint | Ekranda |
|---|---|
| `GET /admin/finance/withdrawals?status&affiliateId&page&limit` | Tablar va sonlari (har holat `limit=1` → `total`), ro‘yxat (20 tadan), «To‘lashga tayyor» reyestri (`APPROVED`), «Oxirgi amallar», mediana (`PAID`), muddati o‘tganlar ogohlantirishi |
| `POST /admin/finance/withdrawals/{id}/approve` | «Tasdiqlash» va «Tanlanganlarni tasdiqlash» (ketma-ket). 5 mln dan katta — ikki xil xodim: birinchidan keyin «Ikkinchi tasdiq kutilmoqda» (TC1). 409 `INVALID_STATE` (o‘zi qayta tasdiqlasa yoki holat o‘zgargan) — xabar toastda, ro‘yxat yangilanadi |
| `POST /admin/finance/withdrawals/{id}/reject {reason}` | «Rad etish»: sabab majburiy (tayyor variantlar + matn, ≤ 500), sotuvchiga ko‘rinadi (TC3) |
| `POST /admin/finance/withdrawals/{id}/paid` | «To‘landi» (TC2). 400 — JShShIR tasdiqlanmagan (tugma oldindan yopiq: «Belgisiz sotuvchiga «To‘landi» qo‘yib bo‘lmaydi»), 409 — balans yetmaydi / avtomatik to‘lov |
| `POST /admin/finance/withdrawals/{id}/payout-result {result, note}` | `PAYING` (kartaga yuborilgan, javob kelmagan) — «Natijani belgilash»: o‘tdi / o‘tmadi + izoh |
| `GET /admin/finance/settings` (`withdrawal_min`) | «Tekshiruv» dagi «Kamida 50 000 so‘m». O‘qib bo‘lmasa — 50 000 |
| `GET /admin/finance/self-employed?status&page&limit` | JShShIR navbati (eng eskisi tepada), «Tasdiqlangan»/«Rad etilgan» jadvallari, kartochka sonlari (`counts`); pul yechish ekranida sotuvchi ismi va JShShIR maqomi (§2 kelmaguncha — oxirgi 500 ariza) |
| `GET /admin/finance/self-employed/{id}` | Ariza paneli; `available` — «mavjud 130 000 so‘m to‘lov kutmoqda» va pul yechish «Tekshiruv» idagi balans (§2 `available` kelmaguncha) |
| `POST /admin/finance/self-employed/{id}/reveal` | «To‘liq ko‘rsatish» (JShShIR) — FINANCE/SUPERADMIN, auditga yoziladi |
| `GET /admin/finance/self-employed/{id}/document` | «Ochish» — ma’lumotnoma yangi oynada (blob) |
| `POST /admin/finance/self-employed/{id}/approve` | «Tasdiqlash» (4 ta tekshiruv belgilangach). 409 `NAME_CHANGED` — «Sotuvchi ismi o‘zgargan» |
| `POST /admin/finance/self-employed/{id}/reject {reason, comment}` | «Rad etish»: sabab ro‘yxatdan majburiy, izoh sotuvchiga ko‘rinadi |
| `GET /admin/finance/reconciliation/days`, `…/items?state=DIFF` (FE-19) | Tepadagi «Sverkada ochiq farq» qatori |
| `GET /admin/accounts?role=AFFILIATE&limit=1` | ADMIN uchun «Sotuvchilar» soni (JShShIR sahifasi) |

Qoidalar frontendda:
- Holat → chip: `REQUESTED` (tasdiqsiz) «Tasdiq kutilmoqda», `REQUESTED` + 1 tasdiq «Ikkinchi tasdiq kutilmoqda»,
  `APPROVED`, `PAYING`, `PAID`, `REJECTED`, `FAILED` («To‘lov o‘tmadi» tabi).
- «Tasdiqlash» yopiq: o‘zi birinchi tasdiqni bergan (`approvals[].approvedBy === me`), JShShIR tasdiqlanmagan, balans
  yetmaydi (§2 `available` kelsa). Sabab tugma ostida yoziladi.
- «To‘landi» yopiq: JShShIR tasdiqlanmagan (qabul mezoni), balans yetmaydi, avtomatik to‘lov (`autoPayout`).
- Ommaviy tasdiq faqat bitta tasdiq yetadigan (≤ 5 mln), JShShIR tasdiqlangan so‘rovlarga.
- Muddat: so‘rovdan 24 soat (ochiq holatlar) — oshsa qator qizil va ro‘yxat tepasida, «Muddati o‘tgan» ogohlantirishi.
- JShShIR sahifasi: ADMIN o‘qiydi (tugmalar, «To‘liq ko‘rsatish», hujjat yo‘q; «Ko‘rish uchun» izohi), 24 soatdan eski
  ariza «Muddati o‘tgan».

## 2. Taklif — `WithdrawalDto` ga maydonlar

| Maydon | Tip | Nima uchun |
|---|---|---|
| `affiliateName` | string | Ro‘yxat, panel, toast «To‘landi — Sherzod A.». Kelmasa — JShShIR arizasidagi ism, u ham yo‘q — «Sotuvchi #42» |
| `selfEmployedStatus` | `PENDING`\|`VERIFIED`\|`REJECTED`\|`REVOKED`\|`NONE` | «JShShIR tasdiqlanmagan» qatori, tasdiq/«To‘landi» bloki. Kelmasa — oxirgi 500 ariza ichidan |
| `available` | number | «Balans yetarli · mavjud 1 240 000 so‘m». Kelmasa — JShShIR arizasi paneli (`GET self-employed/{id}`), u ham yo‘q — «—» va balans tekshiruvi backendga qoladi |
| `affiliateCardMask`, `cardSystem` | string, `UZCARD`\|`HUMO` | «Karta» ustuni tasdiqdan oldin ham (`cardMask` faqat kartaga yuborilgach to‘ladi) |
| `paidByName` | string | «To‘landi · Kamola N., 14:05» (`paidBy` — ID) |
| `rejectedAt`, `rejectedBy`, `rejectedByName` | ISO, string, string | Rad qatori vaqti va «Oxirgi amallar» dagi «rad etdi» yozuvi. Kelmasa — rad etilganlar «Oxirgi amallar» da chiqmaydi |
| `approvals[].approvedByName`, `approvals[].approvedByRole` | string | «Birinchi tasdiq — Kamola N. (moliya)». FINANCE `/admin/users` ni o‘qiy olmaydi; kelmasa — o‘zi bo‘lsa ismi, aks holda «Xodim #ID» |

## 3. Taklif — ro‘yxat filtrlari

`GET /admin/finance/withdrawals?search&from&to`: `search` — sotuvchi ismi yoki karta raqamining oxirgi 4 raqami;
`from`/`to` — so‘rov kuni (Toshkent, `YYYY-MM-DD`, ikkalasi ham kiradi). Backend 400 qaytarsa — frontend parametrlarsiz
eng yangi 100 ta so‘rovni oladi va shu ichida o‘zi filtrlaydi (ro‘yxat ostida «filtr shu sahifada qo‘llandi» izohi).

## 4. Taklif — «To‘lov o‘tmadi» qo‘lda

`POST /admin/finance/withdrawals/{id}/failed {reason}` — qo‘lda to‘lanadigan (`payoutMode=MANUAL`/`null`) tasdiqlangan
so‘rov: bank pulni qaytardi. Holat `FAILED`, `failReason`, `failedAt`, summa sotuvchining «mavjud» balansiga qaytadi,
audit `finance.withdrawal.failed`. FINANCE, SUPERADMIN. Hozir 404 — dialog yopiladi, ogohlantirish «Bu amal backendda hali
yo‘q — kerak bo‘lsa so‘rovni rad eting». `contract/pending-endpoints.json` da.

## 5. Taklif — audit va «Oxirgi amallar»

Backend `dev` (be908a7) da auditga faqat `payout-result` yoziladi; `approve`, `reject`, `paid` yozilmaydi, `GET /admin/audit`
esa faqat ADMIN/SUPERADMIN. Taklif: uchala amalni ham `identity.audit.log` ga yozish (`withdrawal.approve`,
`withdrawal.reject {reason}`, `withdrawal.paid`, §4 `withdrawal.failed`) va FINANCE ga shu yozuvlarni o‘qish
(`GET /admin/audit?entity=withdrawal` yoki `GET /admin/finance/withdrawals/events?limit`). Hozir «Oxirgi amallar» so‘rov
maydonlaridan yig‘iladi (tasdiqlar, `payoutSentAt`, `paidAt`, `failedAt`, §2 `rejectedAt`), reyestr ⋯ menyusidagi
«Audit yozuvlari» — yopiq (izoh bilan).

## 6. Taklif — JShShIR arizasi

- `counts.NOT_SUBMITTED` — JShShIR kiritmagan sotuvchilar: «12 sotuvchi JShShIR kiritmagan — ular pul yecha olmaydi».
  Kelmasa — qator chiqmaydi.
- Ro‘yxat qatoriga `available` — navbatda «mavjud 130 000 so‘m to‘lov kutmoqda».
- `checkedByName` (ro‘yxat va panel) — «Tekshirdi: Kamola N.» (`checkedBy` — ID).
- `documentUploadedAt` (panel) — «Hujjat yuklandi 13.01, 18:40». Kelmasa — ariza yuborilgan vaqt.

## 7. Qamrovdan tashqari

- **CSV eksport** («To‘lashga tayyor» reyestri) — kartadan olib tashlandi, tugma yo‘q.
- JShShIR maqomini bekor qilish (`POST self-employed/{id}/revoke`) va sotuvchiga qo‘lda belgi (`PUT … self-employed`) —
  dizaynda yo‘q, qurilmadi.
- Provayder kartasi (M2, avtomatik to‘lov sozlamasi) — alohida karta.
