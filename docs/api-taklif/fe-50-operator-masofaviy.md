# FE-50: operatorning masofaviy ish joyi (telefon va planshet) va admin «Masofadan ishlash» ruxsati — API

**Holat (2026-12-22):** frontend backend **BE-78** ga ulandi (backend dev 1c296dd, `docs/BE-78-MASOFAVIY-RUXSAT.md`).
Avvalgi taklif (`PATCH /admin/users/{id}/remote-work`, `remoteWork` maydoni, `X-Client-Device` sarlavhasi, «Suhbatdan
keyin» rejimi) o'rniga backenddagi shakl ishlatiladi. §1–§3 — backendda **bor**, frontend aynan shuni ishlatadi; §4 —
backendda hali **yo'q** (taklif), frontend ularsiz ham ishlaydi.

Mock (backend bilan bir xil): `src/mocks/remoteWork.ts` (ruxsat, `isRemoteClient`), `src/mocks/handlers/auth.ts` (har yopiq
yo'lda 403, kirish va refresh 403), `src/mocks/handlers/staff.ts` (`GET/PUT /admin/operators/{id}/remote-access`, audit,
rol o'zgarsa o'chadi), `src/mocks/handlers/operator.ts` (409 `OPERATOR_MOBILE_MISSING`, bronlarni qaytarish).

Dizayn: Panel 1 — `operator-masofaviy` (+ `.holatlar`, `.planshet`, `.mobil`), `admin-operator-ruxsat` (+ `.holatlar`,
`.planshet`, `.mobil`), DZ-11.

## 1. Ruxsat — `GET/PUT /admin/operators/{id}/remote-access` (bor)

- Rollar: ADMIN, SUPERADMIN (boshqasi — 403 `FORBIDDEN`). Javob `OperatorRemoteAccessDto`
  `{operatorId, allowed, mobileReady, releasedBookings}`; `mobileReady` — «Qo‘ng‘iroq telefoni» MOBILE turida.
- `PUT` tanasi `SetOperatorRemoteAccessDto` — faqat `{allowed: boolean}` (boshqa maydon — 400 «property X should not exist»;
  avval ortiqcha maydonlar, keyin «allowed must be a boolean value»). Operator emas — 400 «Masofadan ishlash ruxsati faqat
  operatorga beriladi» (GET da ham), topilmasa — 404, `id` raqam emas — 400.
- `false`: `remote_allowed=false`, `auth_version`+1, **hamma** refresh sessiyasi bekor (kompyuter ham) — ochiq telefonning
  keyingi so'rovi 401 → frontendda «Sessiya tugadi» oynasi. Suhbatsiz bronlar natijasiz navbatga qaytadi
  (`releasedBookings`, tarixda `REMOTE_REVOKED`), suhbatdagi lid operatorda qoladi, rejalashtirilganlar tegmaydi, holat —
  «Oflayn». Qaytarish har `false` da (qiymat o'zgarmasa ham).
- Bir xil qiymat — audit yozilmaydi, sessiya tegmaydi. Rol o'zgarsa ruxsat o'chadi. Blok ruxsatni **o'zgartirmaydi**
  (frontend bloklangan xodimga «Ruxsat berish» ni o'chiq ko'rsatadi — dizayn qarori; backend beradi).
- Audit: `user.remote-access.update`, `entityType: User`, meta `{from, to, sessionsEnded, ip}` — xodim kartasidagi «Oxirgi
  amallari»: «Masofadan ishlash: o‘chiq → yoqilgan» / «yoqilgan → o‘chiq · hamma sessiyalar tugadi».

## 2. Qurilma va tekshiruv (bor)

- So'rov masofaviy (`isRemoteClient`): `X-Client-Platform: mobile` **yoki** telefon/planshet User-Agent
  (`iPhone|iPad|iPod|Android|Mobile`). Frontend sarlavhani `/operator/*` so'rovlariga ekran telefon yoki sensorli planshet
  bo'lsa qo'shadi (`src/shared/api/httpClient.ts`) — kompyuter brauzerida tor oyna ham masofaviy hisoblanadi. YaTT ariza
  va kabineti (FE-57: `/operator/independent/*`, `/operator/earnings*`, `/operator/withdrawals*`) ish joyi emas — ularga
  sarlavha qo'yilmaydi.
- Ruxsatsiz OPERATOR_LEAD ning har yopiq so'rovi — 403 `REMOTE_ACCESS_DENIED` «Telefon yoki planshetdan ishlashga ruxsat
  yo‘q. Kompyuterdan kiring yoki adminga murojaat qiling» (`/operator/state`, `/auth/me`, bildirishnomalar …). Kirish,
  refresh, SMS kod va 2FA ham 403 — sessiya ochilmaydi (frontend kirish sahifasida «Ish joyi faqat kompyuterda»).
- Ruxsatli masofaviy operatorda MOBILE telefon bo'lmasa `POST /operator/leads/next` va `POST /operator/leads/{id}/call` —
  409 `OPERATOR_MOBILE_MISSING` (frontend: «Qo‘ng‘iroq ulanmagan» kartasi, «Keyingi lid» 1 daqiqa o'chiq).
- Nazoratchi, admin va boshqa rollar tekshirilmaydi.

## 3. Operator ish joyi (bor endpointlar)

| Amal | Yo'l | Izoh |
|---|---|---|
| Holat, bronlar, qo'ng'iroq bormi | `GET/PUT /operator/state` | ruxsat maydoni yo'q — telefondan javob keldi = ruxsat bor, 403 = yo'q |
| Keyingi lid | `POST /operator/leads/next` | §2 — 409 `OPERATOR_MOBILE_MISSING` |
| Lid kartasi | `GET /operator/leads/{id}` → `phoneMasked` | `****4567` — oxirgi 4 raqam; frontend nusxalashni bloklaydi |
| Qo'ng'iroq | `POST /operator/leads/{id}/call`, `GET /operator/calls/{id}`, `POST /operator/calls/{id}/hangup` | MOBILE raqamli operatorda `APP_BRIDGE`: avval operator telefoni, keyin mijoz |
| Natija, buyurtma | `POST /operator/leads/{id}/result`, `/quote`, `/items` | o'zgarmaydi |
| Operator telefoni | `GET/PUT /admin/operators/{id}/phone` (BE-15) | kartadagi «Qo‘ng‘iroq» qatori — MOBILE raqam |
| Xodimlar ro'yxati | `GET /admin/users` | qator (entity) `remoteAllowed` ni beradi — «Ish joyi» filtri va «masofadan» belgisi |

## 4. Backendda hali yo'q (taklif) — frontend nima qiladi

| Taklif | Nega kerak | Hozir frontendda |
|---|---|---|
| `remoteAllowed` ni `AdminUserDto` (va `CurrentUserDto`) da hujjatlash | maydon javobda bor, OpenAPI da yo'q — kontrakt kafolati yo'q | o'qiladi; kelmasa filtr va belgi yashiriladi |
| «Suhbatdan keyin» o'chirish (`mode: AFTER_CALL`) | dizayn sukuti: suhbat tugagach yopiladi | oynada ko'rinadi, tanlab bo'lmaydi («hozircha yo‘q»); faqat «Hozir» |
| O'chirish izohi (`comment`) auditga | dizayn: «Izoh — ixtiyoriy» | maydon o'chiq, izohi bilan |
| Faqat telefon sessiyasini tugatish (BE-94: platforma sessiyada) | hozir kompyuterdagi sessiya ham tugaydi | oynada «Hamma sessiyalar tugaydi — kompyuterda ham qayta kirish kerak» |
| Operatorga kim va qachon yoqqani (`grantedBy/At`) | 2-kadr «Nodira K. bugun 14:38 da yoqdi» | umumiy matn «Admin masofadan ishlashni yoqdi» |
| Kartadagi «Hozir» (telefonda / suhbatda / lid), «Yoqilgan», «Oxirgi o‘zgarish» qatorlari | admin kim telefonda ishlayotganini ko'radi | qatorlar ko'rsatilmaydi; «Audit jurnali» havolasi |
| Ruxsat olinganini darhol bildirish (SSE/WebSocket) | ochiq telefon keyingi so'rovgacha bilmaydi | holat har 10 soniyada so'raladi → 401 → «Sessiya tugadi» |
| «Ish joyi yopildi» (TC4) sahifasi | dizayn: oxirgi lid va «Rejalashtirilgan» | «Sessiya tugadi»; qayta kirish — «Ish joyi faqat kompyuterda» |
| YaTT operator (FE-57, `operatorKind: INDEPENDENT`) ariza holati va kabinetini telefonda ochish | BE-78 har OPERATOR_LEAD ni telefonda kirishdan to'sadi — FE-57 telefon taxtalari (ariza holati, kabinet) ruxsatsiz ochilmaydi | kirish sahifasida «Ish joyi faqat kompyuterda»; backend qarori kerak (ariza/kabinet yo'llarini yoki YaTT ni ozod qilish) |

## 5. Dizayndan farqlar (frontend qarori)

- «Qo‘ng‘iroq keladi» raqami — dizaynda «kirish raqami»; backendda operatorga bitta qo'ng'iroq telefoni (BE-15) — MOBILE
  turdagi shu raqam ko'rsatiladi.
- Ruxsatsiz operatorga server telefondan holatni ham bermaydi — «Faqat kompyuterda» sahifasida «Holat va bronlar» bloki
  ko'rsatilmaydi (soxta «Oflayn 0/3» yo'q).
- «Ish joyi» filtri ochilgan ro'yxatda sonlar (20 / 12 / 1) — standart `select` da sonsiz.
