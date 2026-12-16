# Audit tuzatishi (N5): «Faol sessiyalar» — API taklifi

**Holat:** taklif. Endpoint bor (`GET /api/v1/auth/sessions`, `DELETE /api/v1/auth/sessions/{id}`), lekin
javobida joriy sessiyani va qurilmani aniqlab bo‘lmaydi.

Endpoint o‘zi mavjud, shuning uchun `contract/pending-endpoints.json` ga qo‘shilmagan. Faqat javob maydonlari
yetishmaydi.

## Hozirgi holat (backend `be908a7`)

`GET /auth/sessions` har qatorga quyidagini qaytaradi:

```json
{ "id": "…", "createdAt": "…", "expiresAt": "…", "current": false, "active": true }
```

Kamchiliklar:

- `current` doim `false`. Access token’da faqat `sub, role, authVersion, mfa` bor. Sessiya raqami (`jti`) faqat
  refresh token’da, u esa HttpOnly cookie’da. Shuning uchun frontend qaysi qator «shu qurilma» ekanini o‘zi
  bilolmaydi.
- `userAgent`, `ipAddress` va `lastUsedAt` yo‘q. Ro‘yxatda qurilma nomi o‘rniga faqat kirish vaqti chiqadi.
- Bekor qilingan va muddati o‘tgan sessiyalar ham ro‘yxatga tushadi (`active: false`).

## Frontend hozir nima qiladi

- Faqat `active !== false` va `revokedAt`siz, muddati o‘tmagan qatorlarni ko‘rsatadi.
- `current: true` bo‘lmasa, hech bir qatorni «Joriy qurilma» deb belgilamaydi. Hamma qatorda «Yopish» tugmasi
  turadi, ro‘yxat ustida esa izoh chiqadi: joriy qurilma aniqlanmadi.
- Qurilma nomi `userAgent` dan yasaladi («Chrome · Windows»). Maydon bo‘lmasa yoki brauzer tanilmasa, nom
  o‘rniga «16.12.2026, 17:01 dagi kirish» chiqadi. Xom User-Agent satri hech qachon ko‘rsatilmaydi.

## Taklif

1. `current` ni to‘g‘ri hisoblash. So‘rovdagi refresh cookie’ning `jti` si (yoki sessiya raqami) qator `id` si
   bilan solishtiriladi. Muqobil yo‘l: access token’ga `sid` (sessiya raqami) qo‘shib, shu bilan solishtirish.
2. Qatorga qo‘shimcha maydonlar:

   ```json
   {
     "id": "…",
     "createdAt": "2026-12-16T12:01:00Z",
     "expiresAt": "2026-12-23T12:01:00Z",
     "lastUsedAt": "2026-12-16T14:20:00Z",
     "userAgent": "Mozilla/5.0 (…) Chrome/131.0 Safari/537.36",
     "ipAddress": "185.139.137.10",
     "current": true,
     "active": true
   }
   ```

   - `lastUsedAt` — refresh oxirgi marta ishlatilgan vaqt.
   - `userAgent`, `ipAddress` — kirish (yoki oxirgi refresh) paytidagi qiymat.
3. Ixtiyoriy: `?active=true` filtri yoki bekor qilingan sessiyalarni javobga umuman qo‘shmaslik.

Maydonlar qo‘shilsa, frontend o‘zgarishsiz ishlaydi: `parseSessions` (`src/features/auth/api/authApi.ts`)
`current`, `userAgent`, `ipAddress` va `lastUsedAt` ni allaqachon o‘qiydi.
