# FE-65: operator interfeysi rus tilida va offerda rus skripti — API taklifi

**Holat:** kerakli endpointlarning hammasi backendda **bor** (BE-90, dev b0e9ab7). Yangi endpoint so'ralmaydi
(`contract/pending-endpoints.json` o'zgarmadi). Quyida — frontend ishlatgan shakl va backend uchun takliflar.

## 0. Ishlatilgan (bor) endpointlar

| Amal | Yo'l | Frontend |
|---|---|---|
| Profil tili | `GET /auth/me`, login javobi → `user.language` (`uz`/`ru`) | kirgach interfeys shu tilda ochiladi (manba — server) |
| Tilni saqlash | `PATCH /auth/profile {language}` | profil «Til» bo'limi va tez tugmalar (TopBar, menyu); `en` yuborilmaydi |
| Admin o'zgartiradi | `PATCH /admin/users/{id}/language` | mockda bor; admin UI yo'q — dizayn (admin-foydalanuvchi-karta) da qator yo'q |
| Offer skripti | `GET/PUT /admin/offer-content/{productId}` → `callScriptRu`, `bothScriptsRequired` | «Skript tili»: O‘zbekcha / Ruscha; faqat o'zgargan til yuboriladi |
| Lid kartasi | `GET /operator/leads/{id}`, `GET /admin/leads/{id}` → `callScript`, `callScriptLanguage`, `operatorLanguage` | `callScriptLanguage ≠ operatorLanguage` — «ruscha skript yo‘q, o‘zbekchasi ko‘rsatildi» izohi |

`language` kelmasa (eski backend) — til faqat brauzerda saqlanadi, `PATCH /auth/profile` ga `language` **yuborilmaydi**
(`forbidNonWhitelisted` 400 bermasin).

## 1. Server matnlari (xatolar, izohlar) rus tilida

Backend `message` hozir faqat o'zbekcha. Frontend vaqtincha: interfeys `ru`/`en` bo'lsa, ma'nosi kodning o'zida turgan
xatolarda (`LEAD_QUEUE_EMPTY`, `OPERATOR_OFFLINE`, `BOOKING_LIMIT_REACHED`, `CALL_*`, `INTERNAL_ERROR`…) o'z tarjimasini
ko'rsatadi; umumiy kodlarda (`VALIDATION_ERROR`, `BUSINESS_RULE_VIOLATION`, `CONFLICT`, `INVALID_STATE`, `NOT_FOUND`)
sabab server matnida — u o'zbekcha qoladi.

Xuddi shunday server matnlari ruscha interfeysda ham o'zbekcha ko'rinadi (real tekshiruvda topildi):
- lid tarixi izohlari — «Operator oldi (bron 10 daqiqa)» (`apps/lead-service/src/lead-queue.service.ts`), «Sotuvchi
  sahifasidan ariza — …» (`lead-intake.service.ts`) — operator lid kartasidagi «История лида»;
- buyurtma holati izohi `statusDetail` (`waveText` — «ertangi to‘lqin», «… aktida»;
  `apps/checkout-service/src/admin-orders.service.ts` `detail()`) — «Мои заказы».

**Taklif:** `message`, tarix izohi va `statusDetail` ni foydalanuvchi profil tilida (`identity.users.language`)
qaytarish; kirishdan oldingi sahifalar uchun — `Accept-Language` sarlavhasi (frontend uni qo'shadi). `statusDetail`
o'rniga tuzilgan maydonlar ham bo'ladi (`pickDate`, `actCode` — frontend o'zi tarjima qiladi). Shunda rus tilidagi
operator validatsiya, biznes qoidasi xatolari, lid tarixi va holat izohlarini ham ruscha ko'radi.

## 2. OPR-10 xatosi: alohida kod

`PUT /admin/offer-content/{productId}` (bayroq `OFFER_SCRIPTS_REQUIRED` yoqilgan, faol offer, skript bo'sh) — 400
`VALIDATION_ERROR` va matn «Faol offerda o‘zbek va rus suhbat skripti majburiy (OPR-10): … skripti kiritilmagan». Matnda
ichki belgi («OPR-10») bor va u faqat o'zbekcha. Frontend hozir `bothScriptsRequired` va bo'sh tilga qarab o'z matnini
ko'rsatadi va bo'sh tilni ochadi.

**Taklif:** alohida kod va bo'sh tillar ro'yxati — matnni solishtirmasdan aniqlash uchun:

```
400 { errorCode: 'OFFER_SCRIPTS_REQUIRED', message: '…', details: { missing: ['ru'] } }
```

## 3. BE-90 ochiq savollari — frontend tomonidan

1. **OPR-10 qachon yoqiladi** — ega qaroriga bog'liq; frontend ikkala holatga tayyor (`bothScriptsRequired`).
2. **Til faqat operatorgami** — frontend hamma rol uchun profil tilini ishlatadi (interfeys tili); skript faqat
   operatorga ta'sir qiladi.
3. **Nazoratchi/admin kartasida ikkala skript** — hozir lid operatori tilidagi bitta skript ko'rinadi (`AdminLeadCardDto`).
   Ikkalasi kerak bo'lsa — `callScriptRu` ni ham qaytarish taklifi (dizayn kerak).
4. **Rus operatoriga o'zbekcha zaxira** — frontend izoh bilan ko'rsatadi: «Русский скрипт для этого оффера ещё не
   написан — показан узбекский.»
