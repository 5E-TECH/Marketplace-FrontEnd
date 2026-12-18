# FE-45: taqiqlangan tovarlar, reklama qoidalari, qora ro'yxat — API taklifi

**Holat:** backend `dev` be908a7 da bu ro'yxatlar uchun endpoint **yo'q**. Frontend quyidagi taklif bilan ishlaydi;
mock — `src/mocks/handlers/moderationLists.ts` (taklif bilan aynan bir xil: yo'llar, maydonlar, xatolar, rollar, audit).
Real backendda bor va ishlatilgan: `GET /admin/audit` (BE-27), `GET /admin/fraud/actions` (LID-4 avtomatik qora ro'yxat).

Dizayn: Panel 1 — `admin-taqiqlangan` (+ `.planshet`, `.mobil`, `.holatlar`), `sotuvchi-reklama-qoidalari`,
`admin-moderatsiya` (tekshiruv bandlari), firibgarlik markazi taxtalari (`admin-firibgarlik*`). «Qora ro'yxat»
taxtasi (№175 `admin-qora-royxat`) chizilmagan — ekran firibgarlik markazi taxtalari naqshida qurildi.

Umumiy qoidalar (hamma endpoint):

- Rollar: **ADMIN, SUPERADMIN**. Boshqa rol — 403 `FORBIDDEN`, sessiyasiz — 401.
- Har o'zgarish (qo'shish, tahrir, o'chirish/chiqarish) **sabab bilan** (`reason`, 1–500 belgi). Sababsiz —
  `400 VALIDATION_ERROR`, `details: [{ field: 'reason', error: '…' }]`. Ekranda sababsiz «Saqlash» bosilmaydi.
- Har o'zgarish `audit_log` ga yoziladi (§4) — `GET /admin/audit?entityType=…` orqali ko'rinadi, o'chirilmaydi.
- Javob o'rami — mavjud `{ success, data }`.

## 1. Taqiqlangan tovarlar

| Amal | Yo'l | Javob |
|---|---|---|
| Ro'yxat | `GET /admin/moderation/banned-goods` | `{ items: BannedGoodsDto[] }` (tartib — `createdAt ASC`) |
| Qo'shish | `POST /admin/moderation/banned-goods` | 201 `BannedGoodsDto` |
| Tahrirlash | `PATCH /admin/moderation/banned-goods/{id}` | `BannedGoodsDto` |
| O'chirish | `DELETE /admin/moderation/banned-goods/{id}` — tana `{ reason }` | `{ deleted: true }` |

```
BannedGoodsDto {
  id: string
  name: string            — «Tamaki va elektron sigaretlar» (1–200, takrorlanmaydi — katta-kichik harfsiz)
  scope: string | null    — «Nimalar kiradi»: «Sigaret, vape va suyuqliklari» (≤ 500)
  basis: string           — «Asos»: «Reklama to‘g‘risidagi qonun, 18-modda» (1–300)
  categoryId: string | null   — toifa: shu toifa yoki uning ichki toifasidagi har yangi tovar moderatsiyada ogohlantiriladi
  categoryName: string | null
  createdAt: string, createdBy: string | null, createdByName: string | null, updatedAt: string | null
}
POST  { name, scope?, basis, categoryId?, reason }
PATCH { name?, scope?, basis?, categoryId?, reason }   — reason majburiy
```

Xatolar: 400 `VALIDATION_ERROR` (`name`, `basis`, `scope`, `reason` — `details[].field`), 404 `NOT_FOUND` (band yoki
`categoryId` topilmadi), 409 `CONFLICT` (shu nomli band bor).

Moderatsiyada: tovar toifasi (yoki uning ota toifasi) taqiqlangan bandning `categoryId` siga teng bo'lsa — «Taqiqlangan
toifa» ogohlantirishi va «Taqiqlangan tovar emas» bandi bloklanadi, «Tasdiqlash» yopiq qoladi. Hozircha bu frontendda
hisoblanadi; backend ham `PATCH /admin/products/{id}/moderation {action:'APPROVE'}` da shu tekshiruvni qilsa
(409 `BANNED_CATEGORY`) — xavfsizroq (ochiq savol 2).

**Kelmasa (404):** ro'yxat kartasida «Ro‘yxat serverda hali yo‘q», «Tovar qo‘shish» yopiq; moderatsiyada
«Taqiqlangan tovar emas» bandi qo'lda belgilanadi (avtomatik ogohlantirish yo'q).

## 2. Reklama qoidalari

| Amal | Yo'l | Javob |
|---|---|---|
| Ro'yxat | `GET /admin/moderation/ad-rules` | `{ items: AdRuleDto[] }` (tartib — `position ASC`) |
| Qo'shish | `POST /admin/moderation/ad-rules` | 201 `AdRuleDto` |
| Tahrirlash | `PATCH /admin/moderation/ad-rules/{id}` | `AdRuleDto` |
| O'chirish | `DELETE /admin/moderation/ad-rules/{id}` — tana `{ reason }` | `{ deleted: true }` |

```
AdRuleDto {
  id: string
  code: string | null      — tizim qoidalari: CURE, REVIEWS, DISCOUNT, NOT_MEDICINE (seed); qo'lda qo'shilgan — null
  title: string            — «Kasallikni davolash va’dasi yo‘q» (1–200)
  description: string | null   (≤ 500)
  places: ('PRODUCT' | 'CREATIVE' | 'LANDING')[]   — qayerda tekshiriladi (kamida bittasi)
  badOnly: boolean         — faqat BAD toifasidagi tovarlarga
  position: number
  createdAt: string, createdByName: string | null, updatedAt: string | null
}
POST  { title, description?, places, badOnly?, reason }
PATCH { title?, description?, places?, badOnly?, reason }
```

Seed — 4 tizim qoidasi (`code` bilan; matn — `admin-moderatsiya` dagi bandlar). Moderatsiyadagi tekshiruv ro'yxati:
taqiqlangan tovar bandi → `places` da `PRODUCT` bor qoidalar → sertifikat → `badOnly` qoidalar (BAD toifasida) →
yaroqlilik muddati (BAD). Hamma band belgilanmaguncha «Tasdiqlash» yopiq.

**Kelmasa (404):** 4 tizim qoidasi (frontenddagi nusxa) faqat o'qish uchun ko'rsatiladi, «Qoida qo'shish» yopiq,
izoh «Qoidalar ro‘yxati serverda hali yo‘q».

## 3. Qora ro'yxat (firibgarlik markazi)

| Amal | Yo'l | Javob |
|---|---|---|
| Ro'yxat | `GET /admin/fraud/blacklist?type=&source=&status=&search=&page=&limit=` | `{ items, total, page, limit, totalPages, counts }` |
| Qo'shish | `POST /admin/fraud/blacklist` | 201 `BlacklistEntryDto` |
| Chiqarish | `DELETE /admin/fraud/blacklist/{id}` — tana `{ reason }` | `{ removed: true }` |

```
BlacklistEntryDto {
  id: string
  type: 'PHONE' | 'IP' | 'DEVICE'
  value: string          — PHONE doim niqobli: «****4567» (to'liq raqam hech qachon qaytmaydi); IP / qurilma — to'liq
  source: 'AUTO' | 'MANUAL'   — AUTO: 2 marta rad etgan (LID-4, `fraud.onBlacklisted`); MANUAL: admin qo'shgan
  status: 'ACTIVE' | 'EXPIRED'
  reason: string         — AUTO da ichki matn bo'lishi mumkin; ekran AUTO uchun o'z matnini ko'rsatadi
  evidence: { rejections?: number, leadIds?: string[] }
  customerName: string | null
  createdAt: string, expiresAt: string | null   — null: muddatsiz
  addedBy: string | null, addedByName: string | null   — AUTO da null
}
counts { all, PHONE, IP, DEVICE, expired }   — all/PHONE/IP/DEVICE — faol yozuvlar
POST { type, value, reason, expiresAt? }
  value: PHONE — «+998XXXXXXXXX» (O'zbekiston operator kodi), IP — IPv4/IPv6, DEVICE — [A-Za-z0-9_.:-]{4,128}
  expiresAt: kelajakdagi ISO sana yoki null (ekranda: muddatsiz, 30, 90, 180 kun)
```

Filtrlar: `type`, `source` (AUTO|MANUAL), `status` (ACTIVE|EXPIRED), `search` — telefonning oxirgi 4 raqami, mijoz
ismi, IP yoki qurilma. Chiqarilgan yozuv ro'yxatda ko'rinmaydi (audit va lid tarixida qoladi).

Xatolar: 400 `VALIDATION_ERROR` (`type`, `value`, `reason`, `expiresAt`), 404 `NOT_FOUND`, 409 `CONFLICT` (shu qiymat
faol yozuvda bor).

Qabul (`POST /leads`) semantikasi:

| Holat | Yangi lid |
|---|---|
| AUTO faol (2 marta rad) | navbatga tushadi + belgi (hozirgi backend: faqat `blacklistRejections`) |
| MANUAL faol (telefon, IP yoki qurilma mos) | «Tekshiruvda» — navbatga tushmaydi, admin ko'rib chiqadi |
| chiqarilgan yoki muddati o'tgan | odatdagidek navbatga tushadi |

Hozirgi backend: `lead.fraud_action` faqat qo'shiladi (append-only) — chiqarish uchun `fraud_action` ga
`removedAt/removedBy/removeReason` yoki alohida `blacklist_entry` jadvali kerak.

**Kelmasa (404):** ro'yxat `GET /admin/fraud/actions` dagi `action = BLACKLIST`, `targetType = PHONE` choralaridan
yig'iladi (faqat AUTO, faqat o'qish): «Qo‘shish» va «Chiqarish» yopiq, izoh «Server qora ro‘yxatni hali to‘liq
bermaydi». Raqam serverdan niqobli keladi (`****4567`).

## 4. Audit (mavjud `GET /admin/audit`)

| `entityType` | `action` | `meta` |
|---|---|---|
| `ModerationList` | `moderation.banned.create` / `.update` / `.delete` | `{ name, categoryId?, reason, before?, after? }` |
| `ModerationList` | `moderation.adRule.create` / `.update` / `.delete` | `{ title, reason, before?, after? }` |
| `Blacklist` | `fraud.blacklist.add` / `fraud.blacklist.remove` | `{ type, value (PHONE niqobli), reason, expiresAt? }` |

Ekran: «Audit — ro‘yxat o‘zgarishlari» kartasi `GET /admin/audit?entityType=ModerationList|Blacklist&page=1&limit=50`
(real backendda endpoint bor; yozuvlar yangi endpointlar qo'shilgach paydo bo'ladi). Audit `meta.value` da telefon to'liq
yozilmasin — ekran baribir oxirgi 4 raqamni ko'rsatadi.

## 5. Ochiq savollar

1. Qora ro'yxat sababi va muddati — yurist (45-qaror) bilan kelishilsin: MANUAL yozuv uchun muddat chegarasi, AUTO yozuv
   muddati (hozir muddatsiz).
2. Taqiqlangan toifadagi tovarni backend ham tasdiqlashdan to'xtatsinmi (409 `BANNED_CATEGORY`)?
3. Sotuvchi «Reklama qoidalari» sahifasi hozir dizayndagi matn bilan; admin qo'shgan qoidalar sotuvchiga ham ko'rinsin desa —
   o'qish uchun `GET /affiliate/ad-rules` (shu `AdRuleDto`, faqat `title`, `description`, `places`, `badOnly`).
