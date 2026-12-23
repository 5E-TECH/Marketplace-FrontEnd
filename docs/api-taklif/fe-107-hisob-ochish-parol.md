# FE-107: sotuvchi va optovik hisobini admin ochadi, kirish — telefon va parol (SMS kod o‘chiq) — API taklifi

**Holat:** backend kartasi **BE-140** (Backend ro‘yxati, muddat 2026-12-26) hali qilinmagan — backend dev 22a9115 da
`SMS_LOGIN` sozlamasi, `GET /auth/login-options`, `POST /admin/team` da sotuvchi va optovik roli yo‘q; branch va PR ham
yo‘q. Frontend shu hujjat bo‘yicha qurildi (mock — `src/mocks/handlers/{auth,sellerAuth,staff,wholesalers}.ts`), real
server bermagan joyda sahifa yiqilmaydi (§7).

Ega qarori (MVP, 2026-12-23): hamma login va parol bilan kiradi, hisobni admin ochadi; SMS provayder ulanmaguncha
`SMS_LOGIN` o‘chiq (`mvp-plan/tasks_dev.py`: «MVP settings `SMS_LOGIN` o‘chiq»).

## 0. Bugun real backendda (dev 22a9115, lokal tekshiruv 2026-12-23)

| So‘rov | Javob |
|---|---|
| `POST /admin/team {role: 'AFFILIATE'}` | 400 `VALIDATION_ERROR` — «role must be one of the following values: OPERATOR_LEAD, SUPERVISOR, WAREHOUSE, FINANCE, ADMIN, SUPERADMIN» |
| `POST /admin/team {…, wholesalerId}` | 400 — «property wholesalerId should not exist» |
| `GET /auth/login-options` | 404 «Cannot GET /api/v1/auth/login-options» |
| `POST /admin/team` (xodim) → `PATCH /admin/users/:id/role {role: 'AFFILIATE'}` | 201 + `temporaryPassword` → 200 (rolni istalganiga o‘zgartirsa bo‘ladi) |
| `POST /auth/login` shu telefon va vaqtinchalik parol | 201 `accessToken` — **parol bilan kirish rolga bog‘liq emas**, sotuvchi ham kiradi |
| `GET /affiliate/profile` (yangi sotuvchi) | `pendingAgreements: [affiliate-offer 1.0, personal-data-consent 1.0]` — oferta oynasi birinchi kirishda chiqadi |
| `POST /admin/wholesalers/:id/owner {phone, name}` (shu telefon, rol WHOLESALER) | 201 — mavjud WHOLESALER foydalanuvchisi kabinet egasi bo‘ladi |
| `POST /admin/users/:id/password/reset` (sotuvchi) | 409 «Sotuvchi va optovik SMS kod bilan kiradi — parol tiklanmaydi» |
| `POST /auth/otp/send {purpose: 'LOGIN'}` | 200 — SMS yo‘li ochiq |
| `/auth/me` | `mustChangePassword` maydoni yo‘q |

Ya’ni ikki bosqichli aylanma yo‘l (xodim ochish → rolni almashtirish → optovikka egasini bog‘lash) bugun ishlaydi, lekin
u panelda emas va audit yozuvi «xodim qo‘shildi» bo‘lib qoladi. Kartadagi oqim uchun quyidagilar kerak.

## 1. `GET /api/v1/auth/login-options` — kirish sozlamalari (yangi, ochiq yo‘l)

```jsonc
// 200, @Public, token kerak emas
{ "smsLogin": false }
```

- `smsLogin` — BE-140 `SMS_LOGIN` sozlamasi (sukut `true`). `false` — sotuvchi va optovik `POST /auth/login` bilan
  kiradi, SMS kod va SMS ro‘yxat yo‘llari yopiq (§4).
- Frontend: kirish sahifasi, ro‘yxat sahifalari, «Sessiya tugadi» oynasi va admin «Foydalanuvchilar» shu javobga
  qaraydi. Javob kelmasa (404, tarmoq) — build bayrog‘i `VITE_SMS_LOGIN` (bo‘sh — yoqiq, `false` — o‘chiq).
- Kesh: frontend 5 daqiqa saqlaydi; sozlama o‘zgarsa ochiq sahifa §4 dagi `SMS_LOGIN_DISABLED` javobidan ham biladi.

`contract/pending-endpoints.json` da shu qator bor; backend qo‘shgach o‘chiriladi.

## 2. `POST /api/v1/admin/team` — sotuvchi va optovik roli (kengaytma, faqat maydonlar)

Faqat **SUPERADMIN**. Tana (`CreateAdminTeamMemberDto` ga qo‘shimcha):

```jsonc
{
  "name": "Dilshod Rahimov",            // 1–255
  "phone": "+998901234567",             // /^\+998\d{9}$/
  "role": "AFFILIATE",                  // TEAM_ROLES + AFFILIATE | WHOLESALER
  "password": "…",                      // ixtiyoriy, 8–128; bo‘lmasa server yaratadi
  "wholesalerId": "8"                   // faqat WHOLESALER da va majburiy: katalogdagi optovik (catalog.shop)
}
```

Javob — hozirgi qisqa ko‘rinish + vaqtinchalik parol (faqat shu javobda, SMS yuborilmaydi):

```jsonc
// 201
{ "id": "57", "name": "Dilshod Rahimov", "phone": "+998901234567", "email": null, "role": "WHOLESALER",
  "isActive": true, "isBlocked": false, "createdAt": "…", "updatedAt": "…",
  "temporaryPassword": "q3V…", "wholesalerId": "8" }
```

Qoidalar va xatolar (frontend mock aynan shunday):

| Holat | Javob |
|---|---|
| SUPERADMIN emas | 403 `FORBIDDEN` |
| `role: WHOLESALER`, `wholesalerId` yo‘q | 400 `VALIDATION_ERROR`, `details: [{field: 'wholesalerId', …}]` |
| `wholesalerId` AFFILIATE da yoki boshqa ortiqcha maydon | 400 «property X should not exist» (`forbidNonWhitelisted`) |
| Optovik topilmadi yoki `REJECTED` | 404 `NOT_FOUND` «Optovik topilmadi» |
| Optovikning kabinet egasi bor | 409 `CONFLICT` «Optovikning kabinet egasi allaqachon bor» |
| Telefon band | 409 `CONFLICT` «Bu telefon allaqachon ro‘yxatdan o‘tgan» (taklif fe-15 §4: `existingUser {id, name}`) |
| `SMS_LOGIN` yoqiq | 409 `CONFLICT` «SMS kod bilan kirish yoqiq — sotuvchi va optovik o‘zi ro‘yxatdan o‘tadi» |

- Optovik: foydalanuvchi yaratiladi va `catalog.shop.owner_user_id` bog‘lanadi — `POST /admin/wholesalers/:id/owner`
  bilan bir xil yozuv (bitta tranzaksiya yoki saga; yarmi qolmasin).
- Audit: `admin.team.create` (`after` da `role`, optovikda `wholesalerId`) va optovikda `wholesaler.owner.link`.
- Sotuvchi va optovik hisobida `mustChangePassword = true` (§3).

Frontend: «Foydalanuvchilar» → «Yangi hisob» (superadmin, SMS o‘chiq) — rol kartalarida «Sotuvchi», «Optovik»,
optovikka katalogdan tanlov (kabinet egasi borlari yopiq). Parol oynada bir marta ko‘rsatiladi, nusxalash tugmasi bilan;
React Query mutatsiya keshida (`gcTime: 0` + `reset()`), `localStorage`/`sessionStorage` da va konsolda yo‘q, oyna
yopilgach yo‘qoladi. Admin (ADMIN) bu rollarni ko‘rmaydi.

## 3. `/auth/me` — `mustChangePassword` (taklif, maydon)

```jsonc
{ "id": "57", "role": "AFFILIATE", …, "mustChangePassword": true }
```

- `true` — hisob vaqtinchalik parol bilan ochilgan (yoki admin parolni tiklagan) va egasi hali o‘z parolini qo‘ymagan.
- `PATCH /auth/profile {password}` muvaffaqiyatli bo‘lsa `false` (hozirgidek `authVersion + 1`, hamma sessiya yopiladi).
- Frontend: kabinet ustida yopilmaydigan «Yangi parol o‘rnating» oynasi (8–128 belgi, takror); sotuvchida oferta
  oynasidan keyin. Saqlangach «Parol yangilandi, qayta tizimga kiring» bilan kirish sahifasiga. Maydon kelmasa — qadam
  o‘tkazib yuboriladi (bugungi holat).
- Ixtiyoriy (server tomoni): `mustChangePassword` da `PATCH /auth/profile` dan boshqa yozuv so‘rovlarini 403
  `PASSWORD_CHANGE_REQUIRED` bilan to‘xtatish — frontend oynasi baribir yopilmaydi.

## 4. SMS yo‘llari yopiq — `SMS_LOGIN_DISABLED` (taklif, xato kodi)

`SMS_LOGIN = false` bo‘lsa:

| Yo‘l | Javob |
|---|---|
| `POST /auth/otp/send` (`LOGIN`, `REGISTER`) | 403 `SMS_LOGIN_DISABLED` «SMS kod bilan kirish o‘chirilgan — telefon va parol bilan kiring» |
| `POST /auth/otp/verify` | 403 `SMS_LOGIN_DISABLED` |
| `POST /auth/register/affiliate`, `POST /auth/register/wholesaler`, `POST /auth/register/operator` | 403 `SMS_LOGIN_DISABLED` |

Frontend: SMS shaklida shu kod kelsa sahifa darhol parol shakliga o‘tadi (raqam saqlanadi, «SMS kod bilan kirish
o‘chirilgan» bloki); xato matni `apiError.code.SMS_LOGIN_DISABLED` (uz/ru/en). Ro‘yxat sahifalari (`/register`,
`/register/wholesaler`, `/register/operator`) kirmagan foydalanuvchiga «Ro‘yxatdan o‘tish yopiq» va kirish sahifasiga yo‘l
ko‘rsatadi.

## 5. Parol tiklash — sotuvchi va optovik (SMS o‘chiq rejimda)

`POST /admin/users/:id/password/reset` bugun sotuvchi va optovikka 409 qaytaradi. `SMS_LOGIN = false` bo‘lsa ruxsat
berilsin (BE-140 kartasidagidek): vaqtinchalik parol javobda bir marta, eski sessiyalar yopiladi, `mustChangePassword =
true`. `SMS_LOGIN = true` da hozirgi 409 qoladi. Frontend karta tugmasi bor (FE-15) — bu kartada o‘zgarmadi.

## 6. `SMS_LOGIN = true` (sukut) — hozirgi xatti-harakat

- Sotuvchi va optovik o‘zi ro‘yxatdan o‘tadi va SMS kod bilan kiradi; `POST /admin/team` da bu rollar 409 (§2).
- BE-140 TC4: sotuvchi parol bilan kira olmasin — bugun `POST /auth/login` rolga qaramaydi; backend qo‘shsa frontend
  o‘zgarmaydi (SMS yoqiq rejimda sotuvchi parol shaklini ko‘rmaydi).

## 7. Server hali bermasa (frontend)

| Yo‘q narsa | Ekran |
|---|---|
| `GET /auth/login-options` (404) | build bayrog‘i `VITE_SMS_LOGIN`; dev va e2e da `localStorage['elchi.dev.smsLogin']` — `on` yoki `off` |
| `POST /admin/team` sotuvchi/optovik (400 `role` / `wholesalerId`) | «Hisob ochilmadi — server sotuvchi va optovik hisobini paneldan ochishni hali qo‘llamaydi. Hech narsa saqlanmadi» |
| `mustChangePassword` | yangi parol oynasi chiqmaydi |
| `SMS_LOGIN_DISABLED` | SMS shakli o‘z xatosini ko‘rsatadi (rejim build bayrog‘idan) |

## 8. Ochiq savollar

1. YaTT operator (FE-57) SMS kod bilan kiradi — `SMS_LOGIN = false` da ular qanday kiradi? (M3 — MVP da yo‘q; hozir
   frontend ro‘yxat sahifasini yopadi, kirish shakli sotuvchi bilan bir xil — telefon va parol.)
2. Hisob ochilganda sotuvchiga SMS yoki boshqa kanal bilan xabar ketadimi? (SMS o‘chiq — hozir parolni admin o‘zi beradi.)
3. `mustChangePassword` xodimlarga ham (`POST /admin/team`, parol tiklash) qo‘llansinmi? Frontend har rol uchun tayyor.
