# FE-68: nazoratchi «Telefoniya hisoboti» va Sozlamalar → «Telefoniya» — API taklifi

**Holat:** asosiy endpointlarning hammasi backendda **bor** (BE-93 «Raqamlar to‘plami», BE-52 «Yozuv saqlash muddati»;
backend dev 22a9115). Yangi endpoint so'ralmaydi (`contract/pending-endpoints.json` da yangi qator yo'q). Taklif —
hisobot javobiga **ikki maydon** (§1) va almashtirish uchun ixtiyoriy savol (§2). Real server bu maydonlarni bermasa
ekran ishlaydi: hisobotda raqam holati ustuni o'rnida «server hali bermaydi» izohi chiqadi.

Contract: BE-93 yo'llari (`/calls/report`, `/admin/phone-numbers`, `/admin/phone-numbers/{id}`,
`/admin/settings/phone-numbers`) va sxemalari dev dagi `contract/openapi.json` da bor (backend dev 5b740fc bilan
sinxron) — bu kartada contract o'zgarmadi.

## 0. Ishlatilgan (bor) endpointlar

| Amal | Yo'l | Rol | Frontend |
|---|---|---|---|
| Hisobot | `GET /calls/report?from&to&groupBy` | SUPERVISOR, ADMIN, SUPERADMIN | `/supervisor/telephony`: davr (sukut 7 kun), kesim NUMBER / DAY / OPERATOR / CHANNEL, KPI `totals` dan |
| Raqamlar | `GET /admin/phone-numbers?replaced=true` | ADMIN, SUPERADMIN | `/admin/settings/telephony` «Chiquvchi raqamlar»; «Almashtirilganlari ham» belgisi |
| Qo'shish | `POST /admin/phone-numbers {number, provider?}` | ADMIN, SUPERADMIN | «Raqam qo‘shish»; 409 `PHONE_NUMBER_EXISTS` |
| Holat / spam | `PATCH /admin/phone-numbers/{id} {status?, spam?, reason?}` | ADMIN, SUPERADMIN | qator menyusi: spam belgilash (sabab 3–300) / olish, o'chirib qo'yish / yoqish; 409 `PHONE_NUMBER_REPLACED`, `PHONE_NUMBER_REPLACING` |
| Olib tashlash | `DELETE /admin/phone-numbers/{id}` | ADMIN, SUPERADMIN | «To‘plamdan olib tashlash» |
| Tekshiruv sozlamasi | `GET / PUT /admin/settings/phone-numbers` | o'qish ADMIN, SUPERADMIN; PUT faqat SUPERADMIN | «Javob foizi tekshiruvi»: admin — «Faqat superadmin o‘zgartiradi» qulfi |
| Saqlash muddati | `GET / PUT /calls/recording-retention {retentionDays}` | o'qish ADMIN, SUPERADMIN; PUT faqat SUPERADMIN | «Yozuv saqlash muddati», 1–3650 kun, tasdiq oynasi |
| Tarix | `GET /admin/audit?entityType=PhoneNumber`, `?entityType=Call&entityId=retention` | ADMIN, SUPERADMIN | «O‘zgarishlar tarixi» — oxirgi 10 ta yozuv, yangisi tepada |

## 1. Hisobotda raqam holati va chegara (taklif — maydonlar)

**Muammo.** Karta holatlari: «javob foizi tushgan raqam» va «almashtirilgan raqam». Nazoratchi `GET /calls/report` ni
oladi, lekin `GET /admin/settings/phone-numbers` va `GET /admin/phone-numbers` unga **403** — u na chegarani, na raqam
spam yoki almashtirilganini bila oladi. Frontend chegarani o'zi «taxmin» qilmaydi (sukut 30/7/50 ni yozib qo'yish —
soxta ma'lumot bo'lardi).

**Taklif.** `CallReportDto` ga (faqat `groupBy=NUMBER` da to'ldiriladi):

```jsonc
{
  "from": "2026-12-17", "to": "2026-12-23", "groupBy": "NUMBER",
  "totals": { /* CallStatsDto */ },
  // kunlik tekshiruv chegarasi (lead.phone_number_setting)
  "numberCheck": { "minAnswerPercent": 30, "windowDays": 7, "minCalls": 50 },
  "rows": [
    {
      "key": "+998712000002", "label": "+998712000002", /* ...CallStatsDto */
      // raqamning to'plamdagi holati; to'plamda hech qachon bo'lmagan raqam (TELEPHONY_CALLER_ID, provayder tanlagan) — null
      "numberState": {
        "status": "ACTIVE",            // ACTIVE | INACTIVE | REPLACED
        "deleted": false,              // deleted_at IS NOT NULL
        "spam": { "source": "AUTO", "at": "2026-12-21T23:40:00.000Z" },   // yoki null
        "replacedBy": null             // REPLACED bo'lsa — yangi raqam
      }
    }
  ]
}
```

Manba: `lead.phone_number` (`deleted_at` li qatorlar ham — eski raqam qo'ng'iroqlari hisobotda qoladi) va
`lead.phone_number_setting`. Bir xil `number` bo'yicha bir nechta qator bo'lsa (olib tashlangan, keyin qayta qo'shilgan) —
eng yangisi (`deleted_at IS NULL` birinchi, keyin `created_at DESC`).

**Frontend qanday ishlatadi.**
- `numberState` → holat ustuni: «Spam», «Almashtirilgan → +998 …», «O‘chiq», «Olib tashlangan».
- `numberCheck` → «Chegaradan past» belgisi va javob foizi qizil: `reached >= minCalls && answered × 100 <
  minAnswerPercent × reached` (backend `PhoneNumberCheckService.judge` aynan). Diqqat: hisobot davri tanlangan davr,
  kunlik tekshiruv esa `windowDays` — belgi «shu davrda chegaradan past» ma'nosida, izohi jadval ostida.
- Ikkala maydon kelmasa (hozirgi real server) — holat ustuni ham, belgi ham chiqmaydi; jadval ostida «Raqam holati
  (spam, almashtirilgan) va javob foizi chegarasi bu hisobotda ko‘rinmaydi — server bu ma’lumotni hali bermaydi».

## 2. Almashtirish — ochiq savol

Hozir «Almashtirish» oynasi ikki **bor** so'rovni ketma-ket yuboradi: `POST /admin/phone-numbers` (yangi raqam), keyin
`DELETE /admin/phone-numbers/{old}`. Ikkinchisi o'tmasa — yangi raqam qoladi, oynada «Yangi raqam qo‘shildi, eskisi olib
tashlanmadi» va server sababi chiqadi. Natija: eski raqam `deleted_at` bilan, `status` REPLACED **emas**, `replacedBy`
yo'q — tarixda «Raqam qo‘shildi» va «Raqam olib tashlandi» bo'lib ko'rinadi.

Agar qo'lda almashtirish ham «Almashtirilgan → yangi raqam» bo'lib ko'rinishi kerak bo'lsa — atomar
`POST /admin/phone-numbers/{id}/replace {number, provider?}` (eski qator `status=REPLACED`, `replaced_by_id`, audit
`telephony.number.replaced` `actorId` bilan) qo'shish mumkin. Bu so'rov **majburiy emas** — hozirgi oqim ishlaydi.

## 3. Xatolar (frontend ko'rsatadi)

| Kod | Qachon | Matn (uz) |
|---|---|---|
| `PHONE_NUMBER_EXISTS` 409 | raqam to'plamda bor | «Bu raqam to‘plamda bor.» (server matni) |
| `PHONE_NUMBER_REPLACED` 409 | almashtirilgan raqamni o'zgartirish | «Almashtirilgan raqam o‘zgartirilmaydi» — UI da REPLACED qatorida menyu yo'q |
| `PHONE_NUMBER_REPLACING` 409 | kunlik tekshiruv hozir almashtirmoqda | «Raqam hozir almashtirilmoqda — birozdan keyin qayta urinib ko‘ring.» |
| `FORBIDDEN` 403 | admin `PUT /admin/settings/phone-numbers` yoki `PUT /calls/recording-retention` | UI da tugma yo'q, qulf; server ham rad etadi |
