# FE-69: qurilmaga bog'lash — «boshqa qurilmada faol» va admin «Qurilmani ajratish» — API taklifi

**Holat (2026-12-23):** backend dev 22a9115 da **yo'q** (BE-94 hali qilinmagan). Hozir: bitta hisob bir vaqtda bir nechta
qurilmada ishlaydi — ikkinchi kirish birinchisini tugatmaydi (`auth.service.login` boshqa sessiyalarga tegmaydi). Bor
narsalar: BE-25 sessiya oilalari (`identity.auth_session.family_id`, `ended_at`, access tokendagi `sid`; admin
`DELETE /admin/users/{id}/sessions/{sessionId}` — shu qurilmaning keyingi so'rovi 401 «Token bekor qilingan, qayta tizimga
kiring», kodsiz) va BE-78 masofadan ishlash ruxsati (`remote_allowed`, `X-Client-Platform: mobile`). BE-78 hujjati
«Qurilmani mustahkam bog‘lash («bitta hisob — bitta qurilma», TEL-10) — BE-94» deydi va sarlavha nomini saqlashni so'raydi.

TZ: TEL-10 «Uydan ishlaydigan operatorlar: faqat ilova yoki brauzer orqali, qurilmaga bog‘lash — Bitta hisob bir vaqtda
bitta qurilmada ishlaydi» (2-bosqich).

Dizayn: Panel 1 — `umumiy-sessiya.holatlar` «11 · Boshqa qurilmada kirildi» (karkassiz sahifa, «Chiqish» va «Shu qurilmada
davom etish (ikkinchisini chiqaradi)»), `admin-operatorlar-jamoasi.holatlar` «Qurilma bog‘langan», «Qurilmani ajratish»
(oyna va telefonda pastdan varaq), «Qurilma ajratildi» xabari.

Frontend: `src/shared/lib/deviceId.ts` (ID), `src/shared/api/httpClient.ts` (sarlavha), `src/features/auth/lib/boundDevice.ts`
(401 o'qish), `src/features/auth/ui/SessionReplaced/SessionReplacedScreen.tsx`, `src/features/staff/ui/UnbindDeviceDialog.tsx`,
`src/pages/AdminUsersPage/components/OperatorsTab.tsx`. Mock (shu taklif bo'yicha): `src/mocks/deviceBinding.ts`,
`src/mocks/handlers/auth.ts`, `src/mocks/handlers/staff.ts`.

## 1. Qurilma ID si — `X-Device-Id`

- Frontend har so'rovga (kirish, 2FA, refresh ham) `X-Device-Id: <UUID v4>` qo'yadi. ID brauzerda bir marta yaratiladi va
  `localStorage` (`elchi_device_id`) da turadi — tablar va qayta ochishda bir xil; boshqa brauzer yoki inkognito — boshqa
  qurilma. Mobil ilova o'z ID sini (o'rnatishda yaratilgan UUID) va qo'shimcha `X-Device-Model` («Samsung Galaxy A54») ni
  yuboradi; `X-Client-Platform: mobile` (BE-78) o'zgarmaydi.
- Server ID ni faqat **kirishda** (parol, SMS kod, 2FA) va **refreshda** o'qiydi va sessiya oilasiga yozadi
  (`auth_session.device_id`, ilovada `device_model`). Boshqa so'rovlarda tekshiruv `sid` orqali (BE-25 dagidek) — sarlavha
  har so'rovda shart emas (fayl yuklash, `<audio src>` kabi sarlavhasiz so'rovlar buzilmaydi).
- UUID bo'lmagan yoki yo'q sarlavha — 400 emas: bunday kirish bog'lanmaydi (eski mijoz ishlayveradi), lekin bog'langan
  operator sarlavhasiz kirsa — §2 dagi kabi «yangi qurilma» hisoblanadi [savol 4].
- CORS: gateway `enableCors` da `allowedHeaders` berilmagan — so'rov sarlavhalari qaytariladi, yangi sarlavha uchun sozlash
  kerak emas. Bilmagan server sarlavhani e'tiborsiz qoldiradi (hozirgi backendda tekshirildi).

## 2. Kimga va qanday ishlaydi — «yumshoq almashtirish»

- Bog'lanadi: `OPERATOR_LEAD` va `remote_allowed = true` (uydan ishlovchi operator; BE-78) [savol 1]. Ofisdagi operator,
  nazoratchi va boshqa rollar bog'lanmaydi — avvalgidek.
- Bog'lanmagan operator kirsa — shu qurilma bog'lanadi (`boundAt`).
- Boshqa qurilmadan to'g'ri parol bilan kirsa — **yangi qurilma bog'lanadi**, eski qurilmaning hamma oilalari tugaydi
  (`ended_at`, `end_reason = 'DEVICE_REPLACED'`, `replaced_by` — yangi qurilma). Audit `user.device.replace` (§6).
  Dizayndagi «Shu qurilmada davom etish (ikkinchisini chiqaradi)» shu qoidani talab qiladi: eski qurilmada parolni qayta
  kiritish uni yana bog'laydi va ikkinchisini chiqaradi.
- Eski qurilmaning keyingi so'rovi (`sid` tugagan, sababi `DEVICE_REPLACED`) **va** refreshi — 401:

```json
{
  "statusCode": 401,
  "errorCode": "SESSION_REPLACED",
  "message": "Hisobingizga boshqa qurilmadan kirildi",
  "replacedBy": { "client": "WEB", "model": null, "browser": "Chrome", "os": "Windows", "at": "2026-12-23T09:41:00.000Z" }
}
```

  `client` — `APP` (ilova; `model` bor) yoki `WEB` (brauzer va tizim User-Agent dan, BE-25 sessiyalaridagidek; aniqlanmasa
  `null`). IP berilmaydi. Refreshda refresh cookie o'chiriladi.
- Frontend: 401 `SESSION_REPLACED` — «Sessiya tugadi» oynasi o'rniga «Hisobingizga boshqa qurilmadan kirildi» sahifasi
  (hisob, yangi kirish qurilmasi va vaqti, operatorda «Bronlar — 10 daqiqada navbatga qaytadi», «Bu siz bo‘lmasangiz»
  eslatmasi). «Chiqish» — kirish sahifasi; «Shu qurilmada davom etish» — parol oynasi (qayta kirish = §2 qayta bog'lash).
  Kod kelmasa (hozirgi backend) — oddiy «Sessiya tugadi».
- Bronlar (BE-78 dagidek): almashtirilgan qurilmadagi suhbatsiz bronlar 10 daqiqada natija kiritilmasa navbatga qaytadi
  (dizayn matni) [savol 6].

## 3. `GET /api/v1/admin/operators/devices` — bog'langan operatorlar

- Rollar: ADMIN, SUPERADMIN (boshqasi — 403 `FORBIDDEN` «Bu amal uchun ruxsat yetarli emas»).
- Javob — massiv (BE-13 `queue-summary` kabi), o'chirilmagan operatorlar:

```json
[{ "operatorId": "62", "client": "APP", "model": "Samsung Galaxy A54", "browser": null, "os": "Android",
   "boundAt": "2026-12-14T09:12:00.000Z", "lastSeenAt": "2026-12-23T09:30:00.000Z" }]
```

  `lastSeenAt` — oilaning oxirgi refreshi (BE-25 `lastSeenAt`). Bitta so'rov — «Operatorlar jamoasi» jadvali uchun (har
  operatorga alohida so'rov emas).
- Frontend: jadval ostida har bog'langan operator qatori — «Feruza Y. — Samsung Galaxy A54 · Android ilova», «bog‘langan
  14.12.2026 · oxirgi faollik bugun, 14:30 · bitta hisob — bitta qurilma», «Qurilmani ajratish». 404 (hozirgi server) —
  jadval o'zgarmaydi, ostida «Qurilmaga bog‘lashni server hali bermaydi …» izohi, qayta so'ralmaydi.

## 4. `DELETE /api/v1/admin/operators/{id}/device` — «Qurilmani ajratish»

- Rollar: ADMIN, SUPERADMIN. Tana `UnbindOperatorDeviceDto` (`ValidationPipe`, `forbidNonWhitelisted`):
  `reason` — `@IsString() @Transform(trim) @MinLength(3) @MaxLength(500)`. Xatolar class-validator matnida:
  «property X should not exist», «reason must be a string», «reason must be longer than or equal to 3 characters»,
  «reason must be shorter than or equal to 500 characters» (`message` massiv, `details: [{field, error}]`).
- Tartib: DTO (400) → foydalanuvchi (404 `NOT_FOUND` «Foydalanuvchi topilmadi») → faqat operator (400 «Qurilmaga faqat
  operator bog‘lanadi»).
- Bog'langan bo'lsa: bog'lash o'chadi, shu qurilmaning hamma oilalari tugaydi (`end_reason = 'DEVICE_UNBOUND'`) →
  `200 {operatorId, unbound: true, sessionsEnded}`. Ochiq qurilmaning keyingi so'rovi — oddiy 401 «Token bekor qilingan,
  qayta tizimga kiring» (BE-25 bilan bir xil; frontendda «Sessiya tugadi»). Operator keyingi kirgan qurilmasi bog'lanadi.
- Bog'lanmagan bo'lsa: `200 {operatorId, unbound: false, sessionsEnded: 0}`, audit yozilmaydi (BE-15 telefon
  `deleted: false` kabi). Frontend: «… hech qaysi qurilmaga bog‘lanmagan» xabari, ro'yxat yangilanadi.
- Bronlar — §2 dagidek (10 daqiqa).

## 5. Boshqa qoidalar

- Masofadan ishlash ruxsati olinganda (`PUT …/remote-access {allowed:false}`) bog'lash ham o'chadi (sessiyalar BE-78 bo'yicha
  baribir tugaydi); qayta berilgach operator kirgan qurilma bog'lanadi.
- Rol almashsa yoki hisob o'chirilsa — bog'lash o'chadi. Blok bog'lashni o'zgartirmaydi (sessiyalar blokda baribir tugaydi).
- Admin BE-25 bilan bitta sessiyani tugatsa — bog'lash qoladi (operator shu qurilmadan qayta kiradi).

## 6. Audit (`identity.activity_log`, `entityType: User`)

| Amal | Kim | meta |
|---|---|---|
| `user.device.unbind` | admin | `{device: {client, model, browser, os}, reason, sessionsEnded, ip}` |
| `user.device.replace` | operatorning o'zi | `{device: <yangi>, previous: <eski>, ip}` |

Xodim kartasidagi «Oxirgi amallari»: «Qurilma ajratildi · Temur K.» / «Samsung Galaxy A54 · Android ilova · Telefoni
almashdi»; «Boshqa qurilmadan kirdi · Dilnoza R.» / «Chrome · Windows».

## 7. Dizayn bilan farqlar (frontend qarori)

- Kartada «Uzish», dizaynda «Qurilmani ajratish» — dizayn matni olindi.
- Dizayndagi «2-bosqich» belgisi va «2-bosqich · uydan ishlovchi operator» — ichki belgi, UI da yo'q («Uydan ishlovchi
  operator»).
- Dizayn faqat ilovani chizgan; brauzerda ishlovchi uydagi operator uchun ikon — monitor, matn «Shu brauzerdagi panel
  darhol chiqadi», xabar «Brauzerdagi panel chiqdi …».
- «Ish joyi» ustuni (dizaynda «Mobil ilova / [model] · Android») — FE-105 dagi telefon bo'yicha qoladi; qurilma qatori
  jadval ostida (dizayndagidek).

## 8. Ochiq savollar

1. Bog'lash faqat uydan ishlovchi (`remote_allowed`) operatorgami yoki hamma operatorgami (ofisdagi kompyuter ham)?
2. Qat'iy variant kerakmi: ikkinchi qurilmadan kirish **rad etilsin** (409 `DEVICE_BOUND_ELSEWHERE`, admin ajratmaguncha)?
   Dizayn «Shu qurilmada davom etish» bilan yumshoq variantni chizgan; p-u1 12-savol hali ochiq.
3. Nazoratchi o'z jamoasi operatorining qurilmasini ajrata oladimi (hozir faqat ADMIN, SUPERADMIN)?
4. Bog'langan operator `X-Device-Id` siz kirsa (eski ilova) — rad etilsinmi yoki yangi qurilma deb bog'lansinmi?
5. Bitta operator uchun `GET /admin/operators/{id}/device` (xodim kartasi) kerakmi — hozir frontend ro'yxatdan oladi.
6. Almashtirishda bronlar darhol qaytsinmi yoki 10 daqiqa kutilsinmi (operator «Shu qurilmada davom etish» qilishi mumkin)?
