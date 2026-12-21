# FE-45: taqiqlangan tovarlar, reklama qoidalari, qora ro'yxat — API (BE-64) va qolgan taklif

**Holat (backend dev `b0e9ab7`):** BE-64 qilingan — taqiqlangan ro'yxat, moderatsiya tekshiruv bandlari, tasdiqdagi
`checklist`, mahsulotdagi `banned` belgisi, sotuvchi `GET /affiliate/ad-rules`, qora ro'yxat va undan chiqarish.
Frontend shularga moslandi (§1–§6). Bu hujjatda — backend bermaydigan, dizayn talab qiladigan qismlar (§7, taklif).
Eski backend (yo'l yo'q, 404 «Cannot GET …») — sahifa qulamaydi: «server hali bermaydi» holati, qo'shish va tasdiqlash yopiq.

Rollar: admin endpointlari — `ADMIN`, `SUPERADMIN` (boshqa rol — 403); `GET /affiliate/ad-rules` — `AFFILIATE`.
Ruxsat etilmagan maydon yoki parametr — 400 `VALIDATION_ERROR` «property X should not exist» (`forbidNonWhitelisted`):
frontend backend qabul qilmaydigan maydonni **yubormaydi**.

Dizayn: Panel 1 — `admin-taqiqlangan` (+ `.planshet`, `.mobil`, `.holatlar`), `sotuvchi-reklama-qoidalari`,
`admin-moderatsiya` (tekshiruv bandlari), firibgarlik markazi taxtalari. «Qora ro'yxat» (№175 `admin-qora-royxat`)
chizilmagan — firibgarlik markazi naqshida.

Mock — `src/mocks/handlers/moderationLists.ts` (+ `admin.ts` tasdiq, `leadOrders.ts` lid qabuli) — backend bilan bir xil
(status kodlari, xabarlar, `errorCode`, DTO, audit `action`/`entityType`/`meta`).

## 1. Taqiqlangan tovarlar — `/admin/moderation/banned`

| Amal | Yo'l | Frontend |
|---|---|---|
| Ro'yxat | `GET /admin/moderation/banned` (faqat `includeDeleted`) | `getBannedItems` — faol yozuvlar (`isDeleted ASC, name ASC`) |
| Qo'shish | `POST` `{ name, reason, sourceDocument, categoryId? }` | «Tovar turi», «Sabab», «Asos», «Toifa» |
| Tahrir | `PATCH /{id}` — qisman | faqat o'zgargan maydonlar (`bannedChanges`) |
| O'chirish | `DELETE /{id}` — tanasiz, yumshoq | `deleteBannedItem(id)` |

Xatolar ekranda server matni bilan: 409 `«…» ro‘yxatda allaqachon bor`, `Bu toifa allaqachon taqiqlangan: «…»`,
`O‘chirilgan yozuvni tahrirlab bo‘lmaydi`, `Yozuv allaqachon o‘chirilgan`; 400 `Toifa topilmadi`; 404
`Taqiqlangan ro‘yxat yozuvi topilmadi`. Audit: `moderation.banned.create|update|delete`, `entityType=BannedItem`.

«Qo‘shgan» ustuni — audit `moderation.banned.create` yozuvidan (`actorName`, `entityId`); yozuvda `createdBy` yo'q (§7.4).

## 2. Tekshiruv bandlari («Reklama qoidalari») — `/admin/moderation/checklist`

`GET` — faol bandlar (`sortOrder, id`); `POST { title, description?, scope: ALL|BAD, sortOrder? }`; `PATCH /{id}`;
`DELETE /{id}`. Tizim bandi (`code = NOT_MEDICINE`) — o'chirilmaydi (409 `Tizim bandini o‘chirib bo‘lmaydi (BAD
mahsulotda majburiy)`), doirasi o'zgarmaydi (409 `Tizim bandining doirasini o‘zgartirib bo‘lmaydi`): ekranda o'chirish
o'rnida qulf, «Faqat BAD» belgisi o'chiq. Audit: `moderation.checklist.*`, `entityType=ModerationCheckItem`.

## 3. Moderatsiya: tasdiqdagi `checklist` va `banned` belgisi

- `POST /admin/products/{id}/approve` tanasi `ApproveProductDto { checklist: string[] }` — **majburiy** (FE-12 tasdiqi ham
  shu tanaga o'tdi). Frontend belgilangan, mahsulotga qo'llanadigan server bandlari ID larini yuboradi (`approvedChecklist`):
  `ALL` bandlar va BAD mahsulotda (o'z `isBad` yoki `badByCategory`) `BAD` bandlar. Sahifa bandlari (taqiq, sertifikat,
  muddat) yuborilmaydi. Backend to'liqligini o'zi ham tekshiradi: `Tekshiruv ro‘yxati to‘liq emas: «…» belgilanmagan`,
  `BAD mahsulotda «Dori vositasi emas» bandi majburiy — …`, `Tekshiruv bandi topilmadi yoki o‘chirilgan — ro‘yxatni yangilang`.
- Tekshiruv bandlari yuklanmasa (xato yoki eski backend) — tasdiqlash yopiq, sababi yozilgan.
- Mahsulot ro'yxati va kartasida `banned: { id, name, reason, categoryId } | null` (eng yaqin taqiqlangan ota toifa) —
  ogohlantirish va qizil «Taqiqlangan tovarlar ro‘yxatida yo‘q» bandi (TC4).

## 4. Sotuvchi «Reklama qoidalari» — `GET /affiliate/ad-rules`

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

«Audit — ro‘yxat o‘zgarishlari»: `entityType=BannedItem` va `entityType=ModerationCheckItem` (2 so'rov, 50 tadan);
qora ro'yxat — `action=lead.blacklist.release`. «Sabab» ustuni: qo'shishda `meta.reason`, tahrirda
`meta.changes.reason`, chiqarishda `meta.reason`; o'chirishda sabab yo'q (§7.1).

## 7. Taklif — backend bermaydigan, dizayn talab qiladigan qismlar

1. **O'chirish sababi** (`admin-taqiqlangan.holatlar` 3.2 «Sabab (majburiy)»): `DELETE /admin/moderation/banned/{id}` va
   `…/checklist/{id}` tanasida `{ reason }` (3–500) va auditda `meta.reason`. Hozir oynada sabab majburiy, lekin yuborilmaydi
   — oynada «Sabab hozircha auditga yozilmaydi» izohi.
2. **O'zgartirish sababi** (inline tahrir «O‘zgartirish sababi»): `PATCH` da yozuvning `reason` idan alohida
   `changeReason` (auditga). Hozir «Sabab» maydoni — yozuvning o'z sababi (taqiq nima uchun), tahrirda to'ldirilgan.
3. **«Qamrov va misollar»** (`examples`, ≤ 500): `BannedItemDto` va Create/Update DTO da. Hozir maydon o'chiq, izoh bilan.
4. **«Qayerda tekshiriladi»** (Mahsulot / Kreativ / Landing) tekshiruv bandida (`places[]`); kreativ va landing
   moderatsiyasida ham shu bandlar. Hozir hamma band «Mahsulot» da, izoh bilan.
5. **Tekshiruv bandi sababi** (qo'shish/tahrir/o'chirish — auditda `meta.reason`).
6. **Taqiqlangan toifadagi mahsulotni tasdiqlash** — backend to'xtatmaydi (faqat `banned` belgisi). Frontend tasdiqlashni
   yopadi (taxta: «bu turdagi tovar moderatsiyadan o‘tmaydi»). Taklif: `approve` da `product.banned` bo'lsa 409
   `Mahsulot toifasi taqiqlangan ro‘yxatda: «…»` — ega qarori kerak.
7. **Qora ro'yxat**: qo'lda qo'shish (telefon, IP, qurilma), muddat, manba/holat filtrlari, raqam oxiri yoki ism bo'yicha
   qidiruv — №175 chizilmagan, FE-45 dagi oldingi taklif (§3) olib tashlandi; kerak bo'lsa alohida karta.
8. **`createdBy` / `createdByName`** `BannedItemDto` da — «Qo‘shgan» ustuni auditning 50 ta oxirgi yozuviga bog'liq
   bo'lmasin (eski yozuvda «—»).
