# FE-48: Narx siyosati darajalari — kategoriya va mahsulot darajasi — API taklifi

**Holat:** ekran mavjud backend API sini ishlatadi (BE-09 narx sozlamasi qatlamlari, BE-27 audit). Kartadagi qolgan
imkoniyatlar uchun backendda API yo'q — quyida taklif. Taklif endpointi 404 qaytarsa yoki maydon kelmasa, ekran
ishlashda davom etadi (har bandning «hozir» qismi).

Frontend — `src/features/priceLevels/*` (API, qoidalar), sahifa `src/pages/AdminSettingsPage/platform/priceLevels/*`
(`/admin/settings/price-levels`), mahsulot kartasi `src/pages/AdminProductDetailPage/components/ProductLevelCard.tsx`.
Mock — `src/mocks/handlers/priceLevels.ts`, holat `src/mocks/policyLayers.ts`. Sukut bo'yicha mock — backend b0e9ab7
(2026-12-20): izoh majburiy, mahsulot qatlami 404, `scheduled` yo'q, `effectiveFrom` → 400 «should not exist».
Cookie `mockSettingsApi=taklif` — quyidagi takliflar (1–2-band) bilan.

Dizayn: №171 `admin-narx-darajalar` chizilmagan (DZ-13) — ekran `admin-yetkazish` (№170) «Kategoriya va mahsulot»
bloki, tahrir paneli va audit kartasi naqshidan qurilgan.

## 0. Ishlatilgan mavjud endpointlar (backend tekshirilgan, real backendda sinab ko'rilgan)

| Endpoint | Rol | Ekranda |
| --- | --- | --- |
| `GET /admin/pricing/policy` | ADMIN, SUPERADMIN | Global sukut (daraxtning birinchi qatori) |
| `GET /admin/pricing/policy/categories/{id}` | ADMIN, SUPERADMIN | Kategoriya qatlami (`null` — globaldan) |
| `PUT /admin/pricing/policy/categories/{id}` | SUPERADMIN | Kategoriya: ustama, rejim, markazgacha, eshikkacha, izoh |
| `PUT /admin/products/{id}/price-policy` | ADMIN, SUPERADMIN | Mahsulot: rejim, markazgacha, eshikkacha, izoh |
| `GET /admin/pricing/elchi-tariffs` | ADMIN, FINANCE, SUPERADMIN | Tarif chegarasi (mahsulotda — og'irligi bilan) |
| `GET /admin/audit?action=pricing.policy.update` | ADMIN, SUPERADMIN | Audit kartasi; mahsulot qatlami (3-band «hozir») |
| `GET /admin/products/{id}/pricing` | ADMIN, SUPERADMIN | Mahsulot kartasida mijoz ko'radigan yetkazish |
| `GET /affiliate/offers/{productId}` | sotuvchi | Sotuvchi sahifasidagi narx chegarasi (TC5) |
| `POST /operator/leads/{id}/quote` | OPERATOR | Operator ekranidagi yetkazish summasi (TC1) |

Backend qoidalari (ekranda ham shunday tekshiriladi, yakuniy tekshiruv — serverda, xabari o'zgarishsiz ko'rsatiladi):

- daraja yozgan summa Elchi tarifidan oshmaydi: kategoriya — bazaviy og'irlik (3 kg), mahsulot — o'z og'irligi
  (`Ko‘rinadigan yetkazish (markazgacha|eshikkacha) Elchi tarifidan (N) oshmaydi`, 400);
- `visibleAddress` yuborilsa va natijaviy rejim qisman bo'lsa — eshikkacha = markazgacha + eshik qo'shimchasi
  (`Eshikkacha ko‘rinadigan summa markazgacha + eshik qo‘shimchasi bo‘lishi kerak: N`, 400). Shu sabab «eshikkacha
  45 000» uchun shu darajada markazgacha 25 000 bo'ladi (sukut tarifda);
- ekran PUT ga faqat o'zgargan kalitlarni yuboradi (`null` — «Merosga qaytarish»); qisman rejimda markazgacha yoki
  rejim o'zgarsa va eshikkacha shu darajada yozilgan bo'lsa — u ham yuboriladi (server qoidani tekshirsin);
- `comment` — **majburiy** (BE-27 QA, b0e9ab7: `@IsString @MinLength(3) @MaxLength(500)`, trim): izohsiz — 400
  `["comment must be shorter than or equal to 500 characters", "comment must be longer than or equal to 3 characters",
  "comment must be a string"]`; faqat auditga yoziladi (`meta.comment`). Ekran: izohsiz «Saqlash» yopiq.

## 1. Mahsulot qatlamini o'qish (taklif)

Hozir mahsulot darajasini **yozish** bor (`PUT /admin/products/{id}/price-policy`), **o'qish** yo'q
(`GET /admin/pricing/policy/products/{id}` → 404 «Cannot GET»). Mahsulot narx hisobida (`GET …/pricing`) faqat
natijaviy qiymatlar va `params.deliveryModeSource` bor — summalar qayerdan kelgani ko'rinmaydi.

```
GET /admin/pricing/policy/products/{id}      (ADMIN, SUPERADMIN)
→ 200 { scope: "PRODUCT", scopeId, deliveryMode, visibleCenter, visibleAddress, …PARAM_KEYS: null,
        updatedBy, updatedAt, scheduled?: [...] }      — kategoriya GET bilan bir xil shakl (`policyView`)
→ 404 «Mahsulot topilmadi»
```

**Hozir (404):** ekran mahsulot qiymatlarini audit jurnalidan tiklaydi — shu mahsulotning so'nggi
`pricing.policy.update` yozuvidagi `meta.after` (backend `policyView`). Daraxtda — `GET /admin/audit?action=…` ning
oxirgi 100 ta yozuvi (eskirgan o'zgarish ko'rinmasligi mumkin — sahifada izoh bor), mahsulot kartasida —
`entityType=Product&entityId={id}` bo'yicha. Endpoint qo'shilsa — ekran o'zi shunga o'tadi (birinchi so'rov 200).

Ixtiyoriy: hamma qatlamlar bitta so'rovda (`GET /admin/pricing/policy/layers` → `{ items: policyView[] }`) —
hozir har kategoriya alohida so'raladi.

## 2. Kuchga kirish vaqti — kategoriya va mahsulot (taklif, FE-14 §1 kengaytmasi)

Kartada «tahrir — kuchga kirish vaqti va izoh bilan». Backend b0e9ab7 da rejalashtirish faqat global darajada
(`PUT /admin/pricing/policy` + `effectiveFrom`); kategoriya va mahsulot PUT darhol yozadi, `effectiveFrom` → 400
`property effectiveFrom should not exist`.

```
PUT /admin/pricing/policy/categories/{id}     + effectiveFrom?: string (ISO, kelajak)
PUT /admin/products/{id}/price-policy          + effectiveFrom?: string (ISO, kelajak)
GET …/categories/{id}, GET …/products/{id}     + scheduled: [{ values, effectiveFrom, changedBy, changedByName, comment, createdAt }]
POST /admin/pricing/policy/categories/{id}/scheduled/cancel   { effectiveFrom, comment }
POST /admin/products/{id}/price-policy/scheduled/cancel        { effectiveFrom, comment }
```

Audit: `meta.effectiveFrom` (FE-14 global bilan bir xil). O'tgan vaqt — 400. Kuchga kirgach — `updatedAt =
effectiveFrom`.

**Hozir:** javobda `scheduled` yo'q → «Belgilangan sana va vaqtdan» tanlovi yopiq, izoh: «Belgilangan vaqtga saqlash
serverda hali yo‘q — o‘zgarish darhol kuchga kiradi». Bekor qilish tugmasi ekranda hali yo'q (endpoint kelgach).

## 3. Mahsulot darajasida ustama chegarasi (taklif)

Karta sarlavhasi — «kategoriya va mahsulot darajasida ustama». Backend `ProductPricePolicyDto` faqat `deliveryMode`,
`visibleCenter`, `visibleAddress`, `comment` ni qabul qiladi (`markupCapPercent` → 400 `property markupCapPercent should
not exist`), `paramsFor` esa mahsulot qatlamidan ham `markupCapPercent` ni oladi (jadval ustuni bor).

Taklif: `ProductPricePolicyDto` ga `markupCapPercent` (0–100, 2 xona) — **faqat SUPERADMIN** (kategoriya va global
kabi pul parametri). **Hozir:** mahsulot tahririda ustama faqat o'qiladi («kategoriyadan» / «global sukutdan»).

## 4. Kategoriya yetkazish summasini ADMIN o'zgartirishi (savol)

Kartada «admin kategoriya va mahsulot darajasida o'zgartiradi»; backend `PUT …/categories/{id}` — faqat SUPERADMIN
(403 «Bu amal uchun ruxsat yetarli emas»). Ekran backendga amal qiladi: ADMIN kategoriya sozlamasini ko'radi
(«Kategoriya sozlamasini superadmin o‘zgartiradi»), mahsulot sozlamasini o'zgartiradi. ADMIN ham kategoriyada
yetkazishni o'zgartirishi kerak bo'lsa — `deliveryMode`, `visibleCenter`, `visibleAddress` uchun ADMIN ga ruxsat
(ustama — SUPERADMIN da qoladi).

## 5. Kategoriya mavjudligini tekshirish (kamchilik)

`GET /admin/pricing/policy/categories/{id}` mavjud bo'lmagan kategoriya uchun ham 200 (hamma maydon `null`), `PUT`
ham tekshirmaydi — mavjud bo'lmagan id ga qatlam yozilishi mumkin. Taklif: 404 «Kategoriya topilmadi».
Ekran faqat `GET /admin/categories` dagi kategoriyalarni ko'rsatadi.

## 6. Ichki kategoriya

`layersFor` faqat mahsulotning o'z kategoriyasini oladi — ota kategoriya qatlami ichki kategoriyaga o'tmaydi.
Ekran shunday ko'rsatadi (ichki kategoriya qiymati — o'zida yoki globaldan). Ota kategoriyadan meros kerak bo'lsa —
backend qarori.
