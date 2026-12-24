# FE-55: Admin «Sayt kontenti» — bannerlar va to‘plamlar — API va taklif

**Holat:** ekran faqat bor endpointlar bilan ishlaydi — yangi endpoint kerak emas, `contract/pending-endpoints.json` ga
hech narsa qo‘shilmadi. Bannerlar — C6.9 (`admin/content/banners`, hamma backendda bor). To‘plamlar — BE-136
(`admin/content/collections`, backend `dev` 013fd77, PR #219). Frontend kontrakti backend `dev` 650ad5d ga sinxron
(`contract/openapi.json` — backend `docs/openapi.json` bilan bir xil). Taklif (§3) — faqat server tomonidagi qoidalar va
kesh sarlavhalari; kelmasa ekran buzilmaydi.

Mock — `src/mocks/handlers/siteContent.ts` (rollar, ValidationPipe xabarlari, media manzili, davr, chegaralar, 404, ochiq
yo‘llar). Frontend — `src/features/siteContent/*`, `src/pages/AdminSiteContentPage/*`.

Dizayn: `admin-sayt-kontenti` (№185) taxtasi chizilmagan. Karkas-E: «Katalog → Sayt kontenti» (`layout-template`),
«Qoldiq» dan keyin; holatlar sahifalar ro‘yxatidan (bo‘sh, faol, rejalashtirilgan, muddati o‘tgan; oyna «banner
qo‘shish»). Ko‘rinish — eng yaqin E admin sahifasi «Akademiya» (`AdminAcademyPage`) va «Sahifalar» ro‘yxati naqshida.

## 1. Ishlatilgan endpointlar (bor)

| Endpoint | Rol | Ekranda |
|---|---|---|
| `GET /admin/content/banners` | ADMIN, SUPERADMIN | ro‘yxat (`sortOrder`, `id` tartibida), holat kartalari va filtr. Holat sahifa soati bilan hisoblanadi (`isActive` + `startsAt`/`endsAt`, backend `visible()` chegaralari) — muddat tugashi bilan sahifa yangilanmasdan «Muddati o‘tgan» |
| `POST /admin/content/banners/image` | ADMIN, SUPERADMIN | rasm yuklash (`multipart`, `file`): JPEG/PNG/WEBP, 5 MB — frontend ham shu qoidani oldindan tekshiradi. Javob `url` → `imageUrl` |
| `POST /admin/content/banners` | ADMIN, SUPERADMIN | «Banner qo‘shish»: `title`, `imageUrl`, `linkUrl`, `isActive`, `startsAt`, `endsAt`, `sortOrder` = eng kattasi + 1 (ro‘yxat oxiriga) |
| `PATCH /admin/content/banners/:id` | ADMIN, SUPERADMIN | tahrir — faqat o‘zgargan maydonlar; `linkUrl: null` havolani, `startsAt/endsAt: null` muddatni olib tashlaydi. Davr daqiqa aniqligida solishtiriladi (forma soniyani ko‘rsatmaydi) |
| `PATCH /admin/content/banners/order` | ADMIN, SUPERADMIN | «yuqoriga / pastga» — butun ro‘yxat `sortOrder = 1…n` bilan; javob (yangi ro‘yxat) keshga darhol yoziladi |
| `DELETE /admin/content/banners/:id` | ADMIN, SUPERADMIN | tasdiq oynasidan keyin |
| `GET /admin/content/collections` | ADMIN, SUPERADMIN | to‘plamlar: `products[].onSite`, `isVisible` → «Saytda» / «Saytda chiqmaydi» (sotuvdagi mahsuloti yo‘q) / «O‘chirilgan». 404 «Cannot GET» (BE-136 siz backend) — «To‘plamlarni server hali bermaydi», soxta ma’lumotsiz |
| `POST`, `PATCH :id`, `PATCH order`, `DELETE :id` `/admin/content/collections` | ADMIN, SUPERADMIN | nom (120), mahsulotlar (50 tagacha, tartibda; tahrirda tarkib yoki tartib o‘zgarsa `productIds` to‘liq), «Saytda ko‘rsatish», tartib |
| `GET /admin/products?tab=ALL&search=&limit=20` | ADMIN, SUPERADMIN | to‘plamga mahsulot qidirish (BE-136 hujjati shuni aytadi). Sotuvda bo‘lmagani belgilanadi («Saytda chiqmaydi — sotuvda emas»), lekin qo‘shiladi — backend uni saqlaydi |

Xatolar (server matni oynada chiqadi): `Rasm admin paneldagi "Rasm yuklash" orqali yuklangan bo‘lishi kerak`, `Tugash
vaqti boshlanish vaqtidan keyin bo‘lishi kerak`, `Bannerlar soni 100 tadan oshmasligi kerak — …`, `Banner topilmadi`,
`To‘plamlar soni 50 tadan oshmasligi kerak — …`, `Mahsulot topilmadi: …`, `To‘plam topilmadi`, `Bir mahsulot ikki marta
berilgan`, fayl xizmati 504 `Mikroservis belgilangan vaqtda javob bermadi`.

## 2. Sayt (bosh sahifa) qaysi yo‘ldan oladi

| Yo‘l | Nima | Kesh (hozir) | Tavsiya |
|---|---|---|---|
| `GET /storefront/banners` | `[{id, title, imageUrl, linkUrl, sortOrder}]` — `isActive` va davr ichidagilar, 12 tagacha | backend keshlamaydi; storefront `cache: "no-store"` | shunday qolsin: muddati tugagan banner keyingi ochilishda yo‘qoladi |
| `GET /storefront/collections` | `[{id, title, products: StorefrontProductDto[] (12 tagacha), total}]` — faqat faol va sotuvdagi mahsuloti bor, 10 tagacha | catalog-service xotirasida 30 s | sayt `next: { revalidate: 30 }` bilan olsin (katalog so‘rovlari kabi) → admin o‘zgarishi ≤ 60 s da |
| `GET /storefront/products?collectionId=<id>` | «Hammasini ko‘rish» — katalog filtrlari, saralash, sahifalash bilan | katalog kabi (30 s) | — |

Admin ekranidagi izoh shu qiymatlardan: bannerlar — «O‘zgarish saytda darhol ko‘rinadi», to‘plamlar — «O‘zgarish saytda
1 daqiqa ichida ko‘rinadi» (`SITE_CACHE_SECONDS` — `siteContentRules.ts`). Sayt keshi o‘zgarsa — shu konstanta ham.

## 3. Taklif (BE-136 da yo‘q)

1. **Matn qoidasi serverda.** TZ 7–8 va content-spec 0.4: chegirma va’dasi («−50%», «chegirma», eski narx) va
   shoshiltirish (taymer, «faqat bugun», «N dona qoldi», «N kishi ko‘ryapti») taqiqlangan. Hozir faqat admin formasi
   tekshiradi (`forbiddenBannerText`, uch tilda). Backend `title` ni qabul qiladi — API orqali yoki eski panel bilan
   yozilgan banner saytga chiqadi. Taklif: `CreateBannerDto` / `UpdateBannerDto` / `CreateCollectionDto` `title` ga
   shu qoida (400 `VALIDATION_ERROR`, xabar matnda topilgan bo‘lak bilan). Admin ro‘yxati bunday eski bannerni qizil
   izoh bilan ko‘rsatadi («Matnda chegirma yoki shoshiltirish bor — tahrirlang»).
2. **DTO namunasi.** `banner.dto.ts` `@ApiProperty({ example: '50% chegirma' })` — Swagger aynan taqiqlangan matnni
   namuna qilib ko‘rsatadi. Taklif: `example: 'Oshxona uchun yangi tovarlar'`.
3. **Kesh sarlavhasi.** Ochiq yo‘llar `Cache-Control` bermaydi. Taklif: `GET /storefront/banners` —
   `Cache-Control: no-store`; `GET /storefront/collections` — `Cache-Control: public, max-age=30` (xotiradagi kesh bilan
   bir xil). Shunda CDN yoki proksi qo‘yilsa, muddat oshib ketmaydi.
4. **Saytga sig‘magan faol banner.** `isVisible` 12 tadan keyingi faol bannerni ham `true` beradi, holbuki sayt uni
   ko‘rsatmaydi. Frontend buni o‘zi hisoblaydi («Saytda chiqmaydi: birinchi 12 ta faol banner ko‘rinadi»). Taklif
   (ixtiyoriy): `isVisible` limitni ham hisobga olsin yoki alohida `onStorefront`. To‘plamlarda ham shu (10 ta).
5. **To‘plam davri** — BE-136 da yo‘q (hujjatda «taklif»); karta to‘plamga davr so‘ramaydi, ekranda yo‘q.

## 4. Mahalliy muhit

Rasm yuklash MinIO ga bog‘liq. Mahalliy backendda MinIO ishlamasa `POST /admin/content/banners/image` fayl xizmatidan
javob ololmaydi — oyna server matnini ko‘rsatadi, oldingi rasm saqlanadi. Real tekshiruvda banner API orqali
`MINIO_PUBLIC_URL/marketplace-media/banners/…` manzili bilan yaratildi (backend faqat manzil prefiksini tekshiradi).
