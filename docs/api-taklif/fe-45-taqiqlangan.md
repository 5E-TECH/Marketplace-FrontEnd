# FE-45: taqiqlangan tovarlar, reklama qoidalari, qora ro'yxat — API (BE-25, BE-64) va qolgan taklif

**Holat (backend dev `0d2c3b2`):** BE-25 bo'lagi (`docs/BE-25-FE45-MODERATSIYA.md`) frontend shaklidagi yo'llarni berdi —
`/admin/moderation/banned-goods` va `/admin/moderation/ad-rules`: har o'zgarishda sabab, «Qamrov va misollar» (`scope`),
«Qayerda tekshiriladi» (`places`), «Qo‘shgan» (`createdBy`, `createdByName`). Ma'lumot BE-64 jadvallarining o'zi
(`catalog.banned_item`, `catalog.moderation_check_item`). Frontend shu yo'llarga o'tdi (§1–§2, §6); eski BE-64 yo'llari
(`/admin/moderation/banned`, `/admin/moderation/checklist`) frontendda ishlatilmaydi (backendda qoladi), mocki olib tashlandi.
BE-64 dan qolganlar: tasdiqdagi `checklist`, mahsulotdagi `banned` belgisi, sotuvchi `GET /affiliate/ad-rules`, qora ro'yxat
(§3–§5). Backend hali bermaydigan qismlar — §7 (taklif).
Eski backend (yo'l yo'q, 404 «Cannot GET …») — sahifa qulamaydi: «server hali bermaydi» holati, qo'shish va tasdiqlash yopiq.

Rollar: admin endpointlari — `ADMIN`, `SUPERADMIN` (boshqa rol — 403); `GET /affiliate/ad-rules` — `AFFILIATE`.
Ruxsat etilmagan maydon yoki parametr — 400 `VALIDATION_ERROR` «property X should not exist» (`forbidNonWhitelisted`):
frontend backend qabul qilmaydigan maydonni **yubormaydi** (`contractAssertions.ts`: `BannedGoodsDto`, `AdRuleDto`,
Create/Update DTO lar, `ModerationChangeReasonDto`, `ModerationListDeletedDto`).

Dizayn: Panel 1 — `admin-taqiqlangan` (+ `.planshet`, `.mobil`, `.holatlar`), `sotuvchi-reklama-qoidalari`,
`admin-moderatsiya` (tekshiruv bandlari), firibgarlik markazi taxtalari. «Qora ro'yxat» (№175 `admin-qora-royxat`)
chizilmagan — firibgarlik markazi naqshida.

Mock — `src/mocks/handlers/moderationLists.ts` (+ `admin.ts` tasdiq, `leadOrders.ts` lid qabuli) — backend bilan bir xil
(status kodlari, xabarlar, `errorCode`, DTO, audit `action`/`entityType`/`meta`).

## 1. Taqiqlangan tovarlar — `/admin/moderation/banned-goods` (BE-25)

| Amal | Yo'l | Frontend |
|---|---|---|
| Ro'yxat | `GET` → `{ items: BannedGoodsDto[] }`, faol yozuvlar, `createdAt` bo'yicha | `getBannedItems` |
| Qo'shish | `POST` `{ name ≤200, scope? ≤500, basis ≤300, categoryId?, reason ≤500 }` → 201 | «Tovar turi», «Qamrov va misollar», «Asos», «Toifa», «Sabab» |
| Tahrir | `PATCH /{id}` `{ name?, scope?, basis?, categoryId?, reason }` | faqat o'zgargan maydonlar (`bannedChanges`) + «O‘zgartirish sababi» |
| O'chirish | `DELETE /{id}` tanasi `{ reason }` → `{ deleted: true }`, yumshoq | «Bandni o‘chirasizmi?» oynasidagi sabab |

`BannedGoodsDto`: `id, name, scope, basis, categoryId, categoryName, createdAt, createdBy, createdByName, updatedAt`.
Jadvalda: nom ostida «Qamrov va misollar» (`scope`) va toifa; «Asos» — `basis`; «Qo‘shgan» — `createdByName` va `createdAt`
(ism yo'q bo'lsa — «—»). Qo'shishdagi `reason` — yozuvning «nega taqiqlangan» sababi (auditda, sotuvchi qoidalarida va
mahsulotdagi `banned` belgisida); tahrir va o'chirishdagi `reason` — faqat auditga (yozuv sababi o'zgarmaydi).

Xatolar ekranda server matni bilan: 409 `«…» ro‘yxatda allaqachon bor`, `Bu toifa allaqachon taqiqlangan: «…»`,
`O‘chirilgan yozuvni tahrirlab bo‘lmaydi`, `Yozuv allaqachon o‘chirilgan`; 404 `Toifa topilmadi` (BE-64 da 400 edi),
`Taqiqlangan ro‘yxat yozuvi topilmadi`; 400 `reason sabab majburiy`, `name nomi majburiy`, `basis asos majburiy`.

## 2. Reklama qoidalari — `/admin/moderation/ad-rules` (BE-25)

| Amal | Yo'l | Frontend |
|---|---|---|
| Ro'yxat | `GET` → `{ items: AdRuleDto[] }`, faol qoidalar, `position` bo'yicha | `getCheckItems` (sahifa va moderatsiya bitta keshdan) |
| Qo'shish | `POST` `{ title ≤200, description? ≤500, places (1–3), badOnly?, reason }` → 201, ro'yxat oxiriga | «Qoida», «Izoh», «Qayerda tekshiriladi», «Faqat BAD», «Sabab» |
| Tahrir | `PATCH /{id}` `{ title?, description?, places?, badOnly?, reason }` | o'zgargan maydonlar (`checkChanges`) + «O‘zgartirish sababi» |
| O'chirish | `DELETE /{id}` tanasi `{ reason }` → `{ deleted: true }` | sabab oynada majburiy |

`AdRuleDto`: `id, code, title, description, places, badOnly, position, createdAt, createdByName, updatedAt`. Yangi qoida
sukutda «Mahsulot» da (`[PRODUCT]`, backend sukuti ham shu). Tizim qoidasi (`code = NOT_MEDICINE`): o'chirilmaydi (409
`Tizim bandini o‘chirib bo‘lmaydi (BAD mahsulotda majburiy)`), `badOnly` o'zgarmaydi (409 `Tizim bandining doirasini
o‘zgartirib bo‘lmaydi`), `places` dan `PRODUCT` olinmaydi (409 `Tizim bandi mahsulot tasdig‘ida majburiy — PRODUCT ni olib
tashlab bo‘lmaydi`): ekranda o'chirish o'rnida qulf, «Faqat BAD» va «Mahsulot» belgilari o'chiq, «Kreativ», «Landing»
qo'shsa bo'ladi. Boshqa xatolar: 404 `Tekshiruv bandi topilmadi`, 409 `O‘chirilgan bandni tahrirlab bo‘lmaydi`,
`Band allaqachon o‘chirilgan`.

## 3. Moderatsiya: tasdiqdagi `checklist` va `banned` belgisi

- `POST /admin/products/{id}/approve` tanasi `ApproveProductDto { checklist: string[] }` — **majburiy** (FE-12 tasdiqi ham
  shu tanaga o'tdi). Bandlar — `GET /admin/moderation/ad-rules` qoidalari (ID lar BE-64 `checklist` niki bilan bir xil),
  faqat `places` da `PRODUCT` borlari (BE-25: tasdiqda faqat ular majburiy; kreativ va landing qoidalari tushmaydi).
  Frontend belgilangan, mahsulotga qo'llanadigan qoidalar ID larini yuboradi (`approvedChecklist`): umumiy qoidalar va BAD
  mahsulotda (o'z `isBad` yoki `badByCategory`) `badOnly` qoidalar. Sahifa bandlari (taqiq, sertifikat, muddat)
  yuborilmaydi. Backend to'liqligini o'zi ham tekshiradi: `Tekshiruv ro‘yxati to‘liq emas: «…» belgilanmagan`,
  `BAD mahsulotda «Dori vositasi emas» bandi majburiy — …`, `Tekshiruv bandi topilmadi yoki o‘chirilgan — ro‘yxatni yangilang`.
- Qoidalar yuklanmasa (xato yoki eski backend) — tasdiqlash yopiq, sababi yozilgan.
- Mahsulot ro'yxati va kartasida `banned: { id, name, reason, categoryId } | null` (eng yaqin taqiqlangan ota toifa) —
  ogohlantirish va qizil «Taqiqlangan tovarlar ro‘yxatida yo‘q» bandi (TC4).

## 4. Sotuvchi «Reklama qoidalari» — `GET /affiliate/ad-rules` (BE-64, o'zgarmadi)

`{ checklist: [{ title, description, scope }], banned: [{ name, reason, sourceDocument, categoryName }], updatedAt }`.
Sahifa matni oferta asosida (taxtadagidek); «Taqiqlangan tovarlar» blokida — server ro'yxati (TC3); «Reklamani
joylashdan oldin» ro'yxatiga sahifada yo'q server bandlari qo'shiladi (`extraSellerChecks`).

## 5. Qora ro'yxat — `GET /admin/fraud/blacklist`, `POST /admin/fraud/blacklist/{leadId}/release`

- Ro'yxat: oxirgi chiqarishdan keyin ≥ `blacklist_rejections` (sukut 2) marta rad etgan raqamlar; so'rov faqat `page`,
  `limit` (≤ 100), `phone` (`+998XXXXXXXXX`, aniq). Qator `{ leadId, phoneMasked: '****4567', customerName, rejections,
  rejectedLeadIds, lastRejectedAt }` — ekranda «+998 ** *** 45 67» (kriteriy 3). Qidiruv — faqat to'liq raqam; chala
  raqamda izoh, so'rov yuborilmaydi.
- Chiqarish: `{ reason }` 3–500 belgi → `BlacklistReleaseDto`; 409 `Raqam qora ro‘yxatda emas (hisobdagi rad etishlar:
  N)`, 404 `Lid topilmadi`. Audit `lead.blacklist.release`, `entityType=Lead`, `entityId=leadId`, `meta.phone` niqobli.
- Qabul: qora ro'yxatdagi raqamdan lid **navbatga tushadi** (NEW), tarixida «Qora ro‘yxat: …» belgisi, kartada
  `blacklistRejections`. Chiqarilgandan keyingi lid — belgisiz (TC5). Admin lid kartasi bu izohni ichki belgilarsiz
  ko'rsatadi («Qora ro‘yxat belgisi · Bu raqam N marta rad etgan»).
- Chiqarishda backend tanlangan lid tarixiga `field: 'blacklist_release'` izohini yozadi («Qora ro‘yxatdan qo‘lda
  chiqarildi (N marta rad etgan): sabab») — admin lid kartasida «Qora ro‘yxatdan chiqarildi · N ta rad etish hisobdan
  olindi · «sabab»».

## 6. Audit — `GET /admin/audit`

«Audit — ro‘yxat o‘zgarishlari»: `entityType=ModerationList` (BE-25: `moderation.banned.create|update|delete`,
`moderation.adRule.create|update|delete`, `meta`: nom yoki sarlavha, `reason`, tahrirda `before`/`after`) va oldingi BE-64
yozuvlari — `entityType=BannedItem`, `ModerationCheckItem` (tarix o'chmaydi). 3 so'rov, 50 tadan, vaqt bo'yicha
birlashtiriladi. Qora ro'yxat — `action=lead.blacklist.release`. «Sabab» ustuni: `meta.reason` (BE-25 da har amalda,
chiqarishda ham); eski BE-64 tahririda — `meta.changes.reason`, eski o'chirishda — «—».

## 7. Taklif — holati

### Backendga o'tdi (BE-25, dev `0d2c3b2`) — frontendda yoqildi

| № | Talab | Endi |
|---|---|---|
| 7.1 | O'chirish sababi (holatlar 3.2) | `DELETE …/banned-goods/{id}`, `…/ad-rules/{id}` tanasida `{ reason }` (1–500), audit `meta.reason`. Oynadagi «auditga yozilmaydi» izohi olib tashlandi |
| 7.2 | O'zgartirish sababi (inline tahrir, telefon varag'i) | `PATCH` da majburiy `reason` — faqat auditga. Maydon «O‘zgartirish sababi», tahrirda bo'sh ochiladi |
| 7.3 | «Qamrov va misollar» | `scope` (≤ 500) — DTO va Create/Update da. Maydon yoqildi, jadvalda nom ostida |
| 7.4 | «Qayerda tekshiriladi» (Mahsulot / Kreativ / Landing) | `places[]` — qoida oynasida belgilanadi, jadvalda belgilar. Mahsulot tasdig'ida faqat `PRODUCT` qoidalari |
| 7.5 | Tekshiruv bandi (reklama qoidasi) sababi | qo'shish, tahrir, o'chirishda `reason` majburiy, auditda |
| 7.8 | `createdBy` / `createdByName` | `BannedGoodsDto` da ikkalasi — «Qo‘shgan» ustuni auditdan emas, yozuvdan |

### Qoldi (taklif)

6. **Taqiqlangan toifadagi mahsulotni tasdiqlash** — backend to'xtatmaydi (faqat `banned` belgisi). Frontend tasdiqlashni
   yopadi (taxta: «bu turdagi tovar moderatsiyadan o‘tmaydi»). Taklif: `approve` da `product.banned` bo'lsa 409
   `Mahsulot toifasi taqiqlangan ro‘yxatda: «…»` — ega qarori kerak.
7. **Qora ro'yxat**: qo'lda qo'shish (telefon, IP, qurilma), muddat, manba/holat filtrlari, raqam oxiri yoki ism bo'yicha
   qidiruv — №175 chizilmagan. BE-25 ham olmadi (`POST /admin/fraud/blacklist`, `DELETE …/{id}`, yangi `GET` shakli):
   qo'lda qo'shilgan yozuv lid qabulini o'zgartiradi — ega qarori kutilmoqda (FE-45 ochiq savol 1, 45-qaror); kerak bo'lsa
   alohida karta.
9. **Taqiq sababini o'zgartirish** (BE-25 `[taklif]` qarori): `PATCH` dagi `reason` faqat auditga, yozuvning «nega
   taqiqlangan» sababi qo'shilgandan keyin o'zgarmaydi va `BannedGoodsDto` da qaytmaydi (admin ro'yxatida ko'rinmaydi,
   faqat sotuvchi qoidalarida va mahsulot ogohlantirishida). Kerak bo'lsa: `BannedGoodsDto.banReason` va `PATCH` da
   alohida `banReason` — ega qarori.
10. **Kreativ va landing moderatsiyasida qoidalar** — `places` saqlanadi, lekin kreativ va sotuvchi sahifasi
    moderatsiyasida tekshiruv ro'yxati yo'q (backend ham faqat mahsulot tasdig'ida talab qiladi). Ekranda izoh: «kreativ va
    landing belgisi hozircha faqat saqlanadi». Alohida karta.
