# FE-107: sotuvchi va optovik hisobini admin ochadi, kirish — telefon va parol (SMS kod o‘chiq)

**Holat (2026-12-24):** backend **BE-140** dev ga qo‘shildi (efe8142, hujjat — backend `docs/BE-140-PAROL-BILAN-KIRISH.md`).
Frontend shu API ga moslandi: kontrakt `contract/openapi.json` efe8142 dan, mock (`src/mocks/handlers/{auth,sellerAuth,
staff,wholesalers,wholesalerProfile}.ts`, `src/mocks/passwordLogin.ts`) backend bilan bir xil yo‘l, shakl, status va
xato kodlari. `contract/pending-endpoints.json` da FE-107 qatori qolmadi. Taklif bo‘lib qolganlari — §7.

Ega qarori (MVP, 2026-12-23): hamma login va parol bilan kiradi, hisobni admin ochadi; SMS provayder ulanmaguncha
`SMS_LOGIN=off`.

## 1. Rejim — `SMS_LOGIN` va `GET /api/v1/auth/login-methods`

- Backend env `SMS_LOGIN=on|off|true|false` (sukut — yoqiq), faqat identity-service o‘qiydi.
- `GET /auth/login-methods` — ochiq yo‘l (`@Public`), javob `{ data: { smsLogin: boolean } }`.
- Frontend (`features/auth/api/loginMethods.ts`): kirish va ro‘yxat sahifalari, «Sessiya tugadi» oynasi va admin
  «Foydalanuvchilar» shu javobga qaraydi, kesh 5 daqiqa. Javob kelmasa (404, tarmoq) — build bayrog‘i `VITE_SMS_LOGIN`
  (bo‘sh — yoqiq, `false` — o‘chiq); dev va e2e da `localStorage['elchi.dev.smsLogin']`. Ochiq sahifa rejim o‘zgarganini
  `SMS_LOGIN_DISABLED` / `SMS_LOGIN_ENABLED` javobidan ham biladi (keshdagi qiymat yangilanadi).

## 2. `POST /api/v1/admin/users` — sotuvchi yoki optovik hisobini ochish

Faqat **SUPERADMIN**, faqat SMS o‘chiq rejimda. Tana `OpenUserAccountDto`:

```jsonc
{ "role": "AFFILIATE", "phone": "+998901234567", "name": "Dilshod Rahimov" }          // ism 1–100
{ "role": "WHOLESALER", "phone": "+998901234568", "name": "Gulnora Rahimova", "wholesalerId": "8" }
```

Javob 201 (`OpenUserAccountResultDto`, konvertda):

```jsonc
{ "id": "57", "role": "WHOLESALER", "name": "Gulnora Rahimova", "phone": "+998901234568", "createdAt": "…",
  "temporaryPassword": "q3V…", "mustChangePassword": true,
  "wholesaler": { "id": "8", "name": "Namuna Farm MChJ", "status": "ACTIVE" } }   // sotuvchida null
```

| Holat | Javob |
|---|---|
| SUPERADMIN emas | 403 `FORBIDDEN` |
| DTO xato (rol, telefon, ism, optovikda `wholesalerId` yo‘q) | 400 `VALIDATION_ERROR`, `details[field]` |
| Sotuvchida `wholesalerId` | 400 `details[wholesalerId]` «wholesalerId faqat optovik hisobi uchun» |
| Optovik topilmadi | 404 «Optovik topilmadi» |
| Optovikning kabinet egasi bor | 409 `CONFLICT` «Optovikning kabinet egasi allaqachon bor — parolni uning kartasidan tiklang» |
| SMS kod yoqiq | 409 `SMS_LOGIN_ENABLED` «Sotuvchi va optovik SMS kod bilan kiradi — parol ishlatilmaydi» |
| Raqam O‘zbekiston mobil operatoriniki emas | 400 `PHONE_OPERATOR_INVALID`, `details[phone]` |
| Sotuvchi ofertasi yoki rozilik e’lon qilinmagan | 409 `OFFER_NOT_ACCEPTED` «… hali e’lon qilinmagan — avval e’lon qiling» |
| Raqam band | 409 `PHONE_ALREADY_REGISTERED` («Bu raqam allaqachon ro‘yxatdan o‘tgan» / «Bu raqamga hisob allaqachon ochilgan — parolni foydalanuvchi kartasidan tiklang» / «Bu raqam boshqa foydalanuvchiga tegishli») |

- Audit: `user.account.open` (`meta: {role, phoneLast4, wholesalerId?}`), optovikda oldin `wholesaler.owner.link`.
- Frontend: «Foydalanuvchilar» → «Yangi hisob» (superadmin, SMS o‘chiq) — «Sotuvchi», «Optovik» rol kartalari, optovikka
  katalogdan tanlov (kabinet egasi borlari yopiq). Parol oynada bir marta ko‘rsatiladi (nusxalash tugmasi bilan), React
  Query mutatsiya keshida (`gcTime: 0` + `reset()`), `localStorage`/`sessionStorage` va konsolda yo‘q. Xatolar: band raqam
  — telefon maydonida «Bu raqam bilan hisob bor… «Parolni tiklash»», operator — «raqam noto‘g‘ri», optovik 404/409 —
  ro‘yxat yangilanadi va maydonda izoh, `SMS_LOGIN_ENABLED` — rejim keshi yangilanadi (rollar yashirinadi),
  `OFFER_NOT_ACCEPTED` — «avval «Ofertalar va shartnomalar» bo‘limida e’lon qiling». ADMIN bu rollarni ko‘rmaydi.
- `POST /admin/team` sotuvchi va optovik rolini olmaydi (400) — frontend u yerga yubormaydi.
- BE-140 gacha bo‘lgan server (`POST /admin/users` yo‘q, 404 «Cannot POST …») — «Hisob ochilmadi — server … hali
  qo‘llamaydi. Hech narsa saqlanmadi».

## 3. Birinchi kirish — `mustChangePassword` va hisob qadamlari (gateway `CurrentRoleGuard`)

- `POST /auth/login` (xom javob, konvertsiz) `{accessToken, mustChangePassword?: true}`; `/auth/me` (`CurrentUserDto`)
  va `AdminUserDto` da `mustChangePassword: boolean` — faqat SMS o‘chiq rejimda `true` bo‘ladi.
- Vaqtinchalik parol almashtirilmaguncha hamma yopiq yo‘l 403 `PASSWORD_CHANGE_REQUIRED` «Avval vaqtinchalik parolni
  almashtiring»; ochiq — `GET /auth/me`, `POST /auth/password/change`, `POST /auth/logout` va `@Public` yo‘llar.
- Keyin sotuvchi (SMS o‘chiq rejimda yoki admin ochgan hisob) ofertani hech qabul qilmagan bo‘lsa — 403
  `OFFER_NOT_ACCEPTED` «Avval sotuvchi ofertasi va rozilikni qabul qiling»; ochiq — yuqoridagilar va `GET
  /affiliate/profile`, `POST /affiliate/agreements`. Tartib: avval parol, keyin oferta.
- Frontend: `ProtectedRoute` `mustChangePassword` da kabinet o‘rniga yopilmaydigan «Yangi parol o‘rnating» oynasini
  ko‘rsatadi (optovikda shartnoma sahifasidan ham oldin). Sotuvchida keyin oferta oynasi — birinchi qabulda «Keyinroq»
  yo‘q, «Chiqish» bor; oxirgi hujjat qabul qilingach so‘rovlar qayta yuklanadi.

## 4. `POST /api/v1/auth/password/change` — o‘z parolini almashtirish (AFFILIATE, WHOLESALER)

Tana `ChangePasswordDto` `{currentPassword: 1–255, newPassword: 8–72 (≤72 bayt UTF-8)}`. Javob 200 xom `{accessToken}` +
yangi sessiya cookie: boshqa sessiyalar yopiladi, shu qurilma davom etadi. Audit `user.password.change`.

| Holat | Javob |
|---|---|
| Hozirgi parol noto‘g‘ri | 400 `details[currentPassword]` «Hozirgi parol noto‘g‘ri» |
| Yangi parol hozirgisi bilan bir xil | 400 `details[newPassword]` «Yangi parol hozirgisidan boshqa bo‘lsin» |
| 10 ta xato | 429 `RATE_LIMITED`, `retryAfterSeconds` + `Retry-After` (15 daqiqa) |
| SMS kod yoqiq | 409 `SMS_LOGIN_ENABLED` |
| Parol yoki holat shu orada o‘zgardi | 409 `CONFLICT` «… qayta kiring» |

Frontend oynasi: «Vaqtinchalik parol», «Yangi parol» (8 belgidan, ≤72 bayt, vaqtinchalikdan boshqa), «Takrorlang»;
server maydon xatolari shu maydonlarga yoziladi; saqlangach «Parol saqlandi», sessiya davom etadi (yangi token).
`PATCH /auth/profile {password}` sotuvchi va optovikka SMS o‘chiq rejimda 400 `details[password]` — frontend u yerga
yubormaydi.

## 5. Kirish urinishlari va SMS yo‘llari

- SMS o‘chiq: raqam bo‘yicha 10 ta xato parol → 15 daqiqa 429 `RATE_LIMITED` (xodim to‘g‘ri parol bilan blokda ham
  kiradi). Kirish sahifasi 429 ni mavjud ogohlantirish bloki bilan ko‘rsatadi.
- SMS yoqiq: SMS o‘chiq davrida berilgan parol bilan sotuvchi/optovik kira olmaydi (401).
- SMS o‘chiq rejimda 409 `SMS_LOGIN_DISABLED`: `POST /auth/otp/send`, `/auth/otp/verify`, `/auth/register/affiliate`,
  `/auth/register/wholesaler` («SMS kod vaqtincha o‘chiq — telefon va parol bilan kiring. Hisob va parolni administrator
  beradi»), parolni tiklash («… parolni administrator tiklaydi»), optovik bank hisobi va kirish raqamini almashtirish
  (o‘z matnlari). Frontend: SMS shaklida shu kod kelsa darhol parol shakliga o‘tadi (raqam saqlanadi); ro‘yxat sahifalari
  «Ro‘yxatdan o‘tish yopiq»; xato matni `apiError.code.SMS_LOGIN_DISABLED` (uz/ru/en).

## 6. Parol tiklash — `POST /admin/users/:id/password/reset`

Sotuvchi va optovik: SMS yoqiq — 409 `CONFLICT` «Sotuvchi va optovik SMS kod bilan kiradi — parol tiklanmaydi»; SMS
o‘chiq — vaqtinchalik parol javobda, `mustChangePassword = true`, urinishlar bloki olinadi. Hali ochilmagan hisobga
(kabinetga kirilmagan) birinchi parol — faqat superadmin, aks holda 403 «Bu hisob hali ochilmagan…». Frontend karta
tugmasi (FE-15) o‘zgarmadi.

## 7. Hali taklif (backendda yo‘q)

| Narsa | Frontend |
|---|---|
| Band raqamda kimniki (`existingUser {id, name}`, taklif fe-15 §4) | `POST /admin/users` bermaydi — umumiy «Bu raqam bilan hisob bor…» matni |
| `POST /auth/register/operator` (YaTT operator, FE-57, M3) | backendda yo‘l yo‘q; SMS o‘chiq rejimda frontend sahifani yopadi |

## 8. Ochiq savollar (ega)

1. YaTT operator (FE-57) SMS kod bilan kiradi — SMS o‘chiq rejimda ular qanday kiradi? (M3 — MVP da yo‘q.)
2. Hisob ochilganda sotuvchiga xabar boradimi? (SMS o‘chiq — hozir parolni admin o‘zi beradi.)
3. `mustChangePassword` xodimlarga ham qo‘llansinmi? BE-140 da faqat sotuvchi va optovik; frontend oynasi har rolga tayyor.
