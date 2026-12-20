# FE-50: operatorning masofaviy ish joyi (telefon va planshet) va admin «Masofadan ishlash» ruxsati — API taklifi

**Holat:** backendda (dev be908a7) ruxsat belgisi, uni yoqish/o'chirish va qurilma bo'yicha cheklov **yo'q**. Frontend
quyidagi shaklni kutadi. Mock — `src/mocks/remoteWork.ts` (ruxsat holati), `src/mocks/handlers/operator.ts` (qurilma
tekshiruvi, «Suhbatdan keyin» / «Hozir» yopilishi, audit `user.remote_work.close`), `src/mocks/handlers/staff.ts`
(`PATCH /admin/users/{id}/remote-work`, `remoteWork` maydoni, blokda o'chirish). Cookie `mockRemoteWork=absent` —
hozirgi backendni takrorlaydi (maydon yo'q, PATCH → 404).

**Maydon kelmasa** (hozirgi backend): telefon va planshetda ish joyi **ochilmaydi** — «Faqat kompyuterda» (xavfsiz sukut:
backend ruxsat bermagan narsani frontend o'zi ochmaydi). Admin kartasida «Masofadan ishlash» bo'limi «holati hozircha
ko‘rinmaydi», «Ruxsat berish» tugmasi o'chiq. Kompyuterdagi ish joyi o'zgarmaydi.

Dizayn: Panel 1 — `operator-masofaviy` (+ `.holatlar`, `.planshet`, `.mobil`), `admin-operator-ruxsat` (+ `.holatlar`,
`.planshet`, `.mobil`), DZ-11.

## 0. Ishlatilgan (bor) endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Holat, bronlar, qo'ng'iroq bormi | `GET/PUT /operator/state` | §1 — `remoteWork` qo'shiladi |
| Keyingi lid | `POST /operator/leads/next` | §3 — telefondan 409 `REMOTE_WORK_ENDING` / `OPERATOR_PHONE_MISSING` |
| Lid kartasi | `GET /operator/leads/{id}` → `phoneMasked` | backendda allaqachon `****4567` — oxirgi **4** raqam (`apps/lead-service/src/lead-card.service.ts:62 maskPhone`); to'liq raqam operatorga kelmaydi |
| Qo'ng'iroq | `POST /operator/leads/{id}/call`, `GET /operator/calls/{id}`, `POST /operator/calls/{id}/hangup` | MOBILE raqamli operatorda provayder avval operator telefoniga qiladi (`APP_BRIDGE`), keyin mijozga ulaydi |
| Natija, buyurtma | `POST /operator/leads/{id}/result`, `/quote`, `/items` | o'zgarmaydi |
| Operator telefoni | `GET/PUT /admin/operators/{id}/phone` (BE-15, FE-105) | `kind: MOBILE` raqami — masofadan qo'ng'iroq keladigan raqam (`callPhone`) |
| Xodimlar, karta | `GET /admin/users`, `GET /admin/users/{id}` | §1 — `remoteWork` qo'shiladi |

## 1. `RemoteWorkDto` — `GET/PUT /operator/state` va `AdminUserDto.remoteWork`

```
RemoteWorkDto {
  allowed: boolean                       — ruxsat yoqilgan («Suhbatdan keyin o‘chadi» kutilayotganda ham true)
  pending: { at, by: Actor, comment|null } | null   — «Suhbatdan keyin» o'chirilgan, hali yopilmagan
  grantedAt: ISO|null,  grantedBy: Actor|null       — oxirgi yoqish
  revokedAt: ISO|null,  revokedBy: Actor|null       — oxirgi o'chirish
  revokeMode: 'AFTER_CALL'|'NOW'|null
  closedAt: ISO|null                     — telefondagi ish joyi haqiqatan yopilgan payt
  lastRemoteAt: ISO|null                 — oxirgi marta telefon yoki planshetdan so'rov
  callPhone: string|null                 — masofadan qo'ng'iroq keladigan raqam = operatorning MOBILE telefoni
                                           (BE-15 operator_phone, kind=MOBILE); EXTENSION yoki yo'q bo'lsa — null
}
Actor { id, name, role }
```

- `GET /operator/state` va `PUT /operator/state` javobida — `remoteWork: RemoteWorkDto` (faqat OPERATOR_LEAD).
- `GET /admin/users`, `GET /admin/users/{id}` — operator qatorida `remoteWork: RemoteWorkDto & { activity }`, boshqa
  rollarda maydon yo'q. `activity` — oxirgi 2 daqiqada telefon/planshetdan so'rov bo'lgan bo'lsa (admin «Hozir» qatori):

```
activity: {
  device: 'PHONE'|'TABLET', seenAt: ISO, state: 'ONLINE'|'BREAK'|'OFFLINE',
  bookings: number, maxBookings: number,
  lead: { id, customerName, bookedUntil|null } | null,     — joriy bron (eng yaqin muddatli) yoki qo'ng'iroqdagi lid
  call: { requestedAt, answeredAt|null } | null,           — tugamagan qo'ng'iroq
  callbacksToday: ISO[]                                    — bugungi rejalashtirilgan qo'ng'iroqlar
} | null
```

Ro'yxatdagi «Ish joyi» filtri (Faqat kompyuter / Masofadan ishlaydi) va qatordagi «masofadan» belgisi — shu maydondan,
brauzerda (xodimlar soni kichik). Server filtri kerak emas.

## 2. Yoqish va o'chirish — `PATCH /admin/users/{id}/remote-work`

Rollar: **ADMIN, SUPERADMIN** (boshqasi — 403 `FORBIDDEN`).

```
Yoqish:     { allowed: true }
O'chirish:  { allowed: false, mode: 'AFTER_CALL'|'NOW', comment?: string (≤ 500) }
→ 200 AdminUserDto (yangilangan `remoteWork` bilan)
```

Tekshiruv tartibi (ValidationPipe `whitelist + forbidNonWhitelisted`):

| Holat | Javob |
|---|---|
| Noma'lum kalit | 400 `VALIDATION_ERROR` «property X should not exist» |
| `allowed` boolean emas | 400 `VALIDATION_ERROR` |
| `allowed: true` bilan `mode`/`comment` | 400 `VALIDATION_ERROR` |
| `allowed: false` va `mode` noto'g'ri | 400 `VALIDATION_ERROR` «mode must be one of the following values: AFTER_CALL, NOW» |
| `comment` > 500 | 400 `VALIDATION_ERROR` |
| Foydalanuvchi yo'q | 404 `NOT_FOUND` |
| Operator emas | 409 `REMOTE_WORK_NOT_OPERATOR` |
| Bloklanganga yoqish | 409 `REMOTE_WORK_USER_BLOCKED` |

- Allaqachon yoqilgan (kutilayotgan o'chirish yo'q) — yoqish o'zgarishsiz 200, audit yo'q.
- «Suhbatdan keyin» kutilayotganda yoqish — **kutishni bekor qiladi** (kartadagi «Bekor qilish»), audit `grant`.
- Allaqachon o'chiq — o'chirish o'zgarishsiz 200. Kutilayotganda yana `AFTER_CALL` — o'zgarishsiz; `NOW` — darhol yopadi
  («Hozir yopish»).

## 3. Qurilma: `X-Client-Device` sarlavhasi va tekshiruv

Frontend `/operator/*` so'rovlarida `X-Client-Device: PHONE|TABLET|DESKTOP` yuboradi (telefon — ekran < 768 px;
planshet — < 1280 px va sensorli ekran; qolgani — kompyuter). Backend hozir sarlavhani e'tiborsiz qoldiradi.

Taklif: OPERATOR_LEAD so'rovi `PHONE`/`TABLET` bilan kelsa va `remoteWork.allowed = false` bo'lsa:

- **403 `REMOTE_WORK_REQUIRED`** — ish amallari: `POST /operator/leads/next`, `GET /operator/leads/{id}` (+ `/product`,
  `/upsell`), `/result`, `/quote`, `/items`, `/upsell/decline`, `/call`, `/operator/calls/*`, `/operator/orders/*`.
- **ruxsatsiz ham ochiq** (o'qish — «Ish joyi faqat kompyuterda» sahifasi uchun): `GET /operator/state`,
  `GET /operator/queue-summary`, `GET /operator/leads` (bronlar, bugungi qo'ng'iroqlar), `GET /operator/attempts`,
  `GET /operator/stats`.
- `POST /operator/leads/next` telefondan: kutilayotgan o'chirish bo'lsa — **409 `REMOTE_WORK_ENDING`**; MOBILE raqam
  biriktirilmagan bo'lsa — **409 `OPERATOR_PHONE_MISSING`** (kod backendda bor: `libs/common/src/dto/lead-telephony.dto.ts:88`).
- Ruxsat bilan kelgan telefon/planshet so'rovi `lastRemoteAt` va `activity` ni yangilaydi.

Sarlavha — qulaylik, xavfsizlik chegarasi emas (brauzer uni o'zgartira oladi). Qat'iy cheklov kerak bo'lsa — login
paytida qurilma (§7).

## 4. «Suhbatdan keyin» va «Hozir» — ochiq sessiyaga qanday yetadi

- **`AFTER_CALL`**: bron yoki tugamagan qo'ng'iroq bo'lsa — `pending` yoziladi, `allowed` hali `true`; yangi lid
  berilmaydi (409 `REMOTE_WORK_ENDING`). Oxirgi bron natijasi saqlanganda yoki bron muddati o'tganda — `allowed: false`,
  `closedAt`, holat «Oflayn» (telefonda), audit `user.remote_work.close {mode: AFTER_CALL, leadId}`. Bron bo'lmasa — darhol
  yopiladi.
- **`NOW`**: tugamagan qo'ng'iroq provayderda uziladi, bronlar natijasiz navbat boshiga qaytadi, holat «Oflayn», audit
  `close {mode: NOW, leadId}`. Urinish **yozilmaydi** (natija yo'q). Dizayn «urinish ‘uzildi’ deb yoziladi» deydi —
  backend qaroriga qoldirildi; frontend ikkalasida ham ishlaydi.
- **Yetkazish**: SSE yo'q. Frontend telefon/planshetda `GET /operator/state` ni har 10 soniyada so'raydi (kompyuterda — 30; ruxsat
  berilganda ham «Faqat kompyuterda» sahifasi shu bilan ochiladi),
  qo'ng'iroq davomida `GET /operator/calls/{id}` — har 1 soniyada. Ish amallaridagi 403 `REMOTE_WORK_REQUIRED` va 409
  `REMOTE_WORK_ENDING` holatni darhol qayta so'ratadi — sahifa ~1 soniyada yopiladi. Kelajakda: SSE hodisasi
  `operator.remote_work.changed` (bildirishnomalar kanalida).

## 5. Audit (`admin-audit`, «Xodim hisobi»)

| Amal | Kim | `meta` |
|---|---|---|
| `user.remote_work.grant` | admin | `{ before: {allowed, pending}, after: {allowed: true} }` |
| `user.remote_work.revoke` | admin | `{ before: {allowed: true}, after: {allowed: false}, mode, comment? , reason?: 'USER_BLOCKED' }` |
| `user.remote_work.close` | Tizim | `{ mode, leadId|null }` — telefondagi ish joyi haqiqatan yopilgan payt |

Kartadagi «Oxirgi amallari»: «Masofadan ishlash: o‘chiq → yoqilgan», «Masofadan ishlash: yoqilgan → o‘chiq · «Suhbatdan
keyin»; izoh yo‘q», «Telefondagi ish joyi yopildi · L-1284 natijasi saqlangach».

## 6. Mijoz raqami

`phoneMasked` allaqachon `****` + oxirgi 4 raqam — o'zgarish kerak emas. Frontend masofaviy rejimda raqamni nusxalab
bo'lmaydigan qiladi (`user-select: none`, `copy`/`cut`/`contextmenu` bloklanadi); to'liq raqam DOM ga tushmaydi.

## 7. Kirish, rollar, blok

- Yangi operatorda sukut — `allowed: false`.
- Ko'radi va o'zgartiradi: ADMIN, SUPERADMIN (bo'lim boshqa rollarga ko'rinmaydi).
- **Blok**: `POST /admin/users/{id}/block` operatorda ruxsat yoqilgan bo'lsa — `revoke {mode: NOW, reason: USER_BLOCKED}`
  va `close`. Blokdan chiqarilganda ruxsat **o'chiq qoladi**.
- Login paytida qurilma tekshiruvi (ixtiyoriy, qat'iyroq): `POST /auth/login` da `device` → sessiyaga yoziladi, §3 tekshiruvi
  sarlavha o'rniga sessiyadagi qurilmadan.

## 8. Dizayndan farqlar (frontend qarori)

- «Qo‘ng‘iroq keladi» raqami — dizaynda «kirish raqami»; backendda operatorga bitta qo'ng'iroq telefoni (BE-15
  `operator_phone`) bor, shuning uchun `callPhone` = MOBILE turdagi shu raqam. Kirish raqamidan boshqa raqamni SMS kod
  bilan tasdiqlash — keyinroq.
- «Ish joyi» filtri ochilgan ro'yxatda sonlar (20 / 12 / 1) — standart `select` da sonsiz.
