# FE-62: Admin «Ommaviy xabarlar» va sotuvchi «E’lonlar» — API va taklif

**Holat:** ikkala ekran backend `dev` b0e9ab7 dagi BE-87 (ADM-7) endpointlari bilan ishlaydi (§1) — yangi endpoint
kerak emas. Taklif — faqat qulaylik uchun query va maydonlar (§3–§5); kelmasa ekran buzilmaydi.

Mock — `src/mocks/handlers/broadcasts.ts` (rollar, tekshiruv, token, 409, fondagi yuborish) va
`src/mocks/handlers/common.ts` `pushMockBroadcastNotification` (sotuvchiga kabinet e’loni). Frontend —
`src/features/broadcasts/*`, `src/pages/AdminBroadcastsPage/*`, `src/features/notifications/ui/NotificationPanel/
AnnouncementsList.tsx` (sotuvchi «E’lonlar»).

Dizayn: `admin-ommaviy-xabarlar` (№186) va `sotuvchi-elonlar` (№91) taxtalari hali chizilmagan — karkas-E izohi
bo‘yicha: admin — «Sotuvchilar» bo‘limida «Ommaviy xabarlar» tabi (`/admin/sellers/broadcasts`), sotuvchi —
bildirishnomalar panelida «E’lonlar» tabi. Ko‘rinish — `admin-sotuvchilar` va `umumiy-bildirishnomalar` uslubida.

## 1. Ishlatilgan endpointlar (bor)

| Endpoint | Rol | Ekranda |
|---|---|---|
| `POST /admin/broadcast/preview` | SUPERADMIN | «Ko‘rib chiqish»: segmentdagi sotuvchilar soni (`recipientsCount`), `previewToken`, `smsAvailable`, `smsDeferredUntil` |
| `POST /admin/broadcast` | SUPERADMIN | tasdiq oynasidan keyin yuborish (202). 409 — forma «qayta ko‘rib chiqing» holatiga qaytadi; `idempotent: true` — «allaqachon yuborilgan» |
| `GET /admin/broadcasts?page&limit` | ADMIN, SUPERADMIN | tarix: holat (QUEUED, SENDING, DONE, FAILED), `sentCount / recipientsCount`, xato matni. Yuborilayotgani bo‘lsa — har 5 s, aks holda 60 s |
| `GET /admin/categories` | ADMIN, SUPERADMIN | segment oynasidagi kategoriya ro‘yxati (ichki kategoriyalari bilan) |
| `GET /admin/products?status=ACTIVE&blocked=false&cpaEnabled=true` | ADMIN, SUPERADMIN | offer tanlovi — faqat sotuvchilarga ochiq offerlar (backend `cpaAvailable` bilan bir xil shart) |
| `GET /notifications?page&limit=100` | sotuvchi | «E’lonlar» tabi: `type === 'broadcast'` xabarlari (§3), «Oldingi xabarlarni ko‘rish» bilan |
| `PATCH /notifications/{id}/read` | sotuvchi | e’lon bosilganda o‘qilgan |
| `POST /affiliate/streams` `{ productId }` | AFFILIATE | e’londagi «Sahifa yaratish» (FE-05 oqimi) → «Sahifani sozlash» `/affiliate/pages/{id}`. 409 — offer yopiq yoki qoldiq yo‘q, 404 — offer topilmadi |

ADMIN tarixni ko‘radi, yuborish formasi faqat SUPERADMIN ga (backend `@Roles(SUPERADMIN)`). Boshqa rollar uchun sahifa
yopiq (403 sahifasi).

Segment (`SellerSegmentDto`, shartlar VA bilan): `activeDays` 1–90, `categoryId` (ichki kategoriyalari bilan),
`quality` OK / LOW / NOT_RATED, `registeredFrom` / `registeredTo` (Toshkent kuni, `from ≤ to`). Hech biri
tanlanmasa — barcha faol, bloklanmagan sotuvchilar. Frontend sana va kunlarni yuborishdan oldin tekshiradi; server
xatosi (400, 404 kategoriya, 50 000 dan ko‘p qabul qiluvchi) «Ko‘rib chiqish» kartasida matni bilan chiqadi.

Kanallar: kabinet doim; SMS va email ixtiyoriy. Real SMS yubormaslik uchun: `smsAvailable: false` bo‘lsa ogohlantirish,
tungi vaqtda (`smsDeferredUntil`) — SMS ertasi 09:00 da ketishi yoziladi.

Bildirishnoma qo‘ng‘iroqchada: `type: 'broadcast'` — sarlavha va matn xabarniki; offerli bo‘lsa «Yangi offer» belgisi.
«Hammasi» tabida bosilsa — «E’lonlar» tabi shu e’longa ochiladi (alohida sahifa yo‘q).

## 2. Hujjat va kod farqi

BE-87 hujjati va Swagger izohida «Sahifa yaratish» — `POST /affiliate/streams { offerId }`; backend DTO
(`CreateAffiliateStreamDto`) maydoni — `productId` (`offerId` yuborilsa 400 — notanish maydon). Frontend `productId`
yuboradi (`data.offerId` qiymati = mahsulot ID si). Hujjat matnini tuzatish taklif qilinadi.

## 3. Taklif: `GET /notifications` da tur filtri

Hozir `GET /notifications` faqat `page`, `limit` (≤ 100), `unreadOnly` qabul qiladi (boshqa query — 400). «E’lonlar»
tabi 100 talik sahifalarni olib `type === 'broadcast'` ni ajratadi; e’lonlar ko‘p boshqa xabarlar orasida qolsa —
«Oldingi xabarlarni ko‘rish» tugmasi. Taklif:

```
GET /notifications?type=broadcast&page=1&limit=20
→ { items, total, page, limit, totalPages, unreadCount }   // unreadCount — shu tur bo‘yicha
```

`type` — ixtiyoriy, bitta qiymat (yoki vergul bilan bir nechta). Kelsa frontend so‘rovni shunga almashtiradi va tab
soni (`unreadCount`) aniq bo‘ladi. Backend qo‘shmaguncha frontend `type` ni **yubormaydi** (400 bo‘ladi).

## 4. Taklif: aksiya muddati

`sotuvchi-elonlar` holatlarida «aksiya muddati» bor, BE-87 da maydon yo‘q. Ekranda hozir ko‘rsatilmaydi (soxta
sana chiqarilmaydi). Taklif — ixtiyoriy maydon:

```
POST /admin/broadcast/preview, POST /admin/broadcast:  "promoEndsAt": "2026-12-31"   // Toshkent kuni, bugundan keyin
BroadcastDto, BroadcastPreviewResultDto:              "promoEndsAt": "2026-12-31" | null
notification.data (type: broadcast):                  "promoEndsAt": "2026-12-31"
```

Kelsa: admin formasida «Aksiya tugashi» sanasi, sotuvchi e’lonida «{sana} gacha» belgisi, muddati o‘tganida —
«Aksiya tugadi» (kulrang). Token hisobiga ham qo‘shiladi.

## 5. Taklif: email kanali holati

Preview SMS uchun `smsAvailable` beradi, email uchun yo‘q. Email provayderi ulanmagan muhitda admin email tanlasa,
xabar faqat kabinetga ketadi va buni bilmaydi. Taklif — `emailAvailable: boolean` (SMS bilan bir xil ma’noda); kelsa
«Email hozir o‘chiq» ogohlantirishi chiqadi.
