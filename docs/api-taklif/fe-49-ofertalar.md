# FE-49: Ofertalar va shartnomalar — versiya e'lon qilish — API taklifi

**Holat:** ekran mavjud backend API sini ishlatadi (BE-06 / BE-25 legal hujjatlar, BE-27 audit, sotuvchi profili
`pendingAgreements`). Kartadagi qolgan imkoniyatlar uchun backendda API yo'q — quyida taklif. Taklif endpointi 404
qaytarsa yoki maydon kelmasa, ekran ishlashda davom etadi (har bandning «hozir» qismi) va buni sahifada halol yozadi.

Frontend — `src/features/legalDocuments/*` (API, qoidalar, qoralama), sahifalar `src/pages/AdminSettingsPage/legal/*`
(`/admin/settings/offers` — ADMIN va SUPERADMIN ko'radi; `/admin/settings/offers/{type}/new` — faqat SUPERADMIN),
sotuvchining qayta qabul oynasi `src/features/sellerProfile/ui/PendingAgreementsDialog.tsx` (kabinet qobig'ida).
Mock — `src/mocks/handlers/legalDocuments.ts`, holat `src/mocks/legalStore.ts`. Cookie `mockLegalApi=real` — faqat
hozirgi backend (versiyalar va jurnal 404, auditda `meta.fromVersion` yo'q).

Dizayn: `superadmin-ofertalar{,.planshet,.mobil,.holatlar}` (№200), `umumiy-oferta-qayta{,.planshet,.mobil,.holatlar}`.

## 0. Ishlatilgan mavjud endpointlar (backend be908a7 tekshirilgan, real backendda sinab ko'rilgan)

| Endpoint | Rol | Ekranda |
| --- | --- | --- |
| `GET /legal/documents/{type}` | kirishsiz | Joriy versiya, xulosa, bo'limlar; sotuvchi ro'yxati va kabineti |
| `GET /legal/documents/{type}/pdf` | kirishsiz | Joriy versiya PDF i |
| `PUT /admin/legal/documents/{type}` | SUPERADMIN (ADMIN — 403) | «E’lon qilish»: versiya, `effectiveAt`, xulosa, bo'limlar |
| `GET /admin/audit?action=legal.document.publish&entityType=LegalDocument` | ADMIN, SUPERADMIN | E'lonlar tarixi, kim e'lon qilgani, «Audit» oynasi |
| `GET /affiliate/profile` → `pendingAgreements` | AFFILIATE | Kirishda qayta qabul oynasi |
| `POST /affiliate/agreements` | AFFILIATE | Oynada «Qabul qilish» (`{ type, version }`) |

Backend qoidalari (ekranda ham shunday tekshiriladi, yakuniy tekshiruv — serverda, xabari o'zgarishsiz ko'rsatiladi):

- versiya `^\d{1,3}(\.\d{1,3}){0,2}$` (`Versiya: 1.0, 1.1, 2.0.1 kabi`); bor versiya — 409 `Bu versiya allaqachon e’lon qilingan`;
- `effectiveAt` — ISO vaqt, ixtiyoriy; kelajakdagi vaqt — shu paytgacha `GET` eski versiyani qaytaradi (sahifada
  «E’lon qilinadi»), PUT javobi ham hali eski joriy versiya;
- xulosa ≤ 20 qator (`term` ≤ 100, `text` ≤ 1000), bo'limlar ≤ 100 (`id` ≤ 40, `title` ≤ 300, `body` ≤ 50 000);
  ortiqcha maydon — 400 `property X should not exist`;
- matn PDF ga bo'limlardan yig'iladi (frontend matn yozmaydi — superadmin kiritadi, matn yuristniki).

## 1. Versiyalar ro'yxati (taklif)

Hozir faqat joriy versiya o'qiladi. Eski versiyalar matni (solishtirish, «Matnni ko'rish») va boshlang'ich (seed)
versiya qayerdan kelgani ko'rinmaydi.

```
GET /admin/legal/documents/{type}/versions      (ADMIN, SUPERADMIN)
→ 200 { items: [{ version, effectiveAt, createdAt, createdBy: { id, name } | null, acceptedCount,
                  summary: [{ term, text }], sections: [{ id, title, body }] }] }   — yangisi birinchi
→ 400 «Validation failed (enum string is expected)»
```

**Hozir (404):** «Versiyalar» jadvali audit yozuvlari (`legal.document.publish`) va joriy hujjatdan yig'iladi:
e'lon qilingan versiyalar, kim va qachon, kuchga kirish vaqti, «E’lon qilinadi» holati. Eski versiyalar matni yo'q —
solishtirish va «Matnni ko'rish» faqat joriy versiyada; auditdan oldingi (seed) versiya birinchi e'londan keyin
jadvaldan tushadi — sahifada izoh bor.

## 2. Qabul jurnali va sonlar (taklif)

Backend `identity.user_agreement` ga qabullarni yozadi, lekin admin uchun o'qish endpointi yo'q. Sahifada
«Qabul qilganlar», «Qayta qabul kerak» sonlari, jurnal va CSV shu endpointlarga bog'liq.

```
GET /admin/legal/documents/{type}/acceptances?status=CURRENT|REACCEPT|BLOCKED&q=&page=1&limit=10   (ADMIN, SUPERADMIN)
→ 200 { items: [{ userId, name, role: "AFFILIATE"|"WHOLESALER", version, acceptedAt,
                  source: "REGISTRATION"|"CABINET", status: "CURRENT"|"REACCEPT"|"BLOCKED",
                  previous: { version, acceptedAt } | null }],
        total, page, limit, totalPages,
        counts: { all, current, reaccept, blocked },        — filtrsiz, hamma qatorlar bo'yicha
        last: { name, acceptedAt } | null }                 — joriy versiyani oxirgi qabul qilgan
→ 400 page / limit (1–100) xato

GET /admin/legal/documents/{type}/acceptances/export?status=…   → text/csv (UTF-8 BOM, `;`)
```

Qator — foydalanuvchining shu turdagi **so'nggi** qabuli. `status`: joriy versiya qabul qilingan — `CURRENT`, eski —
`REACCEPT`, foydalanuvchi bloklangan — `BLOCKED`. `wholesaler-contract` uchun — optovik profilidagi
`contractVersion` (imzolangan versiya).

**Hozir (404):** sonlar o'rnida izoh «Qabul jurnali hozircha ko‘rinmaydi», jurnal kartasi halol bo'sh holatda,
e'lon tasdig'ida «kimga ta'sir qiladi» — umumiy matn (son yo'q).

## 3. Auditda oldingi versiya — `meta.fromVersion` (taklif)

`legal.document.publish` meta: `{ effectiveAt, ip }` — e'lon paytidagi joriy versiya yozilmaydi. Taklif: PUT
`meta.fromVersion` ni (e'londan oldin `currentDocument(type).version`) yozsin.

**Hozir:** «Audit» oynasida «eski → yangi» shu turdagi oldingi audit yozuvidan olinadi (haqiqiy ma'lumot); birinchi
e'londa oldingi versiya — e'lon oynasida va xabarda (publish oldidan o'qilgan joriy versiya).

## 4. Qoralama va oldindan ko'rish (taklif)

- Server qoralamasi: `PUT /admin/legal/documents/{type}/draft`, `GET …/draft`, `DELETE …/draft` — hozir qoralama
  brauzerda saqlanadi (`localStorage`, boshqa qurilmada ko'rinmaydi).
- Qoralama PDF i: `POST /admin/legal/documents/{type}/preview-pdf` (tana — PUT bilan bir xil) → `application/pdf`.
  Hozir «Oldindan ko'rish» matnni sahifada ko'rsatadi (sotuvchi ko'radigan oyna), PDF — e'londan keyin.
- Xulosa qatoriga `kind: "NEW" | "CHANGED" | "REMOVED"` — hozir frontend oldingi versiya xulosasi bilan
  solishtirib hisoblaydi (sotuvchi oynasida belgi ko'rsatilmaydi: sotuvchi oldingi matnni ololmaydi).

## 5. Qayta qabul talabi (taklif)

Backend `pendingAgreements` ni profilda qaytaradi, lekin qabul qilinmaguncha kabinetni cheklamaydi va rad etish
yo'q. Dizayndagi «Qabul qilmaguningizcha faqat Bosh sahifa va Profil ochiladi» va «Rad etish» — taklif:

- himoyalangan sotuvchi endpointlarida `pendingAgreements` bo'lsa 403 `AGREEMENT_REQUIRED` (Bosh sahifa, profil,
  `POST /affiliate/agreements` dan tashqari);
- `POST /affiliate/agreements/{type}/reject` — rad etish (audit `legal.agreement.reject`), oqibatlari — EQ-10.

**Hozir:** oyna har kirishda chiqadi, «Keyinroq» — shu kirishda yopiladi; cheklash va rad etish va'da qilinmaydi.

## 6. Swagger: `pendingAgreements` turi (tuzatish)

`AffiliateProfileDto.pendingAgreements` OpenAPI da `string[]`, backend esa `[{ type, version }]` qaytaradi
(affiliate-auth.service.ts `profile`). Frontend obyektni o'qiydi (`withPending`), satrlarni tashlab yuboradi.
Swagger dekoratorini tuzatish kerak.

## 7. Mijoz hujjatlari turlari (taklif)

`LegalDocumentType` da mijoz ofertasi, SMS roziligi va maxfiylik siyosati yo'q — storefront ularni statik
ko'rsatadi (SF-07). Sahifada ular «saytda» holatida, e'lon qilib bo'lmaydi. Taklif: `customer-offer`,
`customer-consent`, `privacy-policy` turlari (shu PUT/GET bilan); reklama roziligi — 2-bosqich.
