# FE-29: operator — ko'p tovarli buyurtma va qo'shimcha taklif (upsell) — API va taklif

**Holat:** frontend BE-34 (saytdagi savatdan ko'p tovarli lid) va BE-45 (qo'shimcha taklif, EQ-14 «M2» qarori) ga
ulangan — endpointlar backend `dev` da, kontraktda bor. Summa faqat serverdan: forma, panel va oyna jamini hisoblamaydi.
Mock — `src/mocks/handlers/operator.ts` (posilka yetkazishi backend `catalog` `combinedDelivery` dagidek). Quyida:
ishlatilgan endpointlar (§0) va backendda **yo'q**, ekran kutayotgan endpoint va maydonlar — taklif (§1–§5). Taklif
kelmasa (404/405 yoki maydon yo'q), ekran ishlayveradi — har bandda nima bo'lishi yozilgan.

Dizayn (Panel 1): `operator-upsell` (+ `.planshet`, `.mobil`, `.holatlar` 14 kadr), `operator-lid-kartasi` 12-kadr
(«Sayt · savat»), `operator-buyurtma-formasi` 20-kadr. TZ: 6.3 OPR-4, 5-bo'lim 12-qoida, 6.5 BUY-4, BUY-5; SAYT-1, SAYT-2.

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Lid kartasi | `GET /operator/leads/{id}` | `items` (2+ qatorda), `price` — butun posilka (`deliveryOptions`, `deliveryFormula` — `null`) |
| Summa | `POST /operator/leads/{id}/quote {quantity, whereDeliver}` | ko'p tovarli lidda `quantity` — faqat **birinchi** qator soni |
| Qo'shimcha taklif | `GET /operator/leads/{id}/upsell` | `pair` (juftlik, `unavailableReason`), `window` (12-qoida yoqilgan bo'lsa), `lines`, `declinedAt` |
| Qo'shish | `POST /operator/leads/{id}/items {productId, quantity}` | narx yuborilmaydi; javob — karta. 400 qoldiq / narx / oyna, 409 lidda bor, 503 katalog |
| Olib tashlash | `DELETE /operator/leads/{id}/items/{itemId}` | faqat `upsell` qator; javob — karta |
| «Mijoz olmadi» | `POST /operator/leads/{id}/upsell/decline` | lid tarixiga; javob — taklif (`declinedAt`) |
| Natija | `POST /operator/leads/{id}/result {outcome: CONFIRMED, quantity}` | qo'shimcha tovar sotuvda emas / qoldig'i yetmaydi / narxi o'zgargan — 409 `CONFLICT` (forma sababini ko'rsatadi) |
| Juftlik (admin) | `PUT /admin/products/{id}/upsell-pair {productId}` | ADMIN, SUPERADMIN; `productId: null` — olib tashlash. 400 o'zi bilan, 409 arxiv / rad etilgan / CPA o'chiq, 404 juftlik yoki mahsulot yo'q; javob — mahsulot (`upsellProductId`) |
| Juftlik tanlovi (admin) | `GET /admin/products?status=ACTIVE&cpaEnabled=true` | o'zi va backend rad etadiganlar chiqmaydi; narxi tasdiqlanmagan / qoldig'i 0 / bloklangan — sababi bilan yopiq |
| Operator bonusi (admin) | `GET /admin/operator-bonus` | `upsellBonus` — superadmin sozlamasi (ADMIN o'qiydi); 0 — «Kiritilmagan» |

12-qoida (09:00–18:00) egasi tomonidan rad etilgan — backendda `UPSELL_WINDOW` bo'sh, `window: null`. Ekran `window`
kelsa ishlaydi: o'ngda «faqat 09:00–18:00», oynadan tashqarida blok «Hozir 18:05 — qo'shimcha taklif 18:00 gacha».

## 1. Oynadagi «Buyurtma qayta hisoblanadi» — qo'shishdan oldin posilka summasi [taklif]

Dizayn (operator-upsell, .holatlar 8–10) operator **qo'shishdan oldin** mijozga yangi jamini aytishini talab qiladi:
3 kg dan oshsa — «Yetkazish qayta hisoblandi: 30 000 → 34 000». Hozirgi `quote` faqat lidning o'z qatorlari bilan
hisoblaydi; `POST …/items` esa lidni o'zgartiradi. `forbidNonWhitelisted` sababli `quote` tanasiga maydon qo'shib
bo'lmaydi — alohida endpoint:

```
POST /api/v1/operator/leads/{id}/items/quote
{ "productId": "502", "quantity": 1, "leadQuantity": 7, "whereDeliver": "CENTER" }
→ 200 LeadPriceDto (butun posilka, `parcelPrice` bilan bir xil) | null — hisoblab bo'lmadi
```

- `leadQuantity`, `whereDeliver` — formadagi hali saqlanmagan qiymatlar (birinchi qator soni va yetkazish turi).
- Lid o'zgarmaydi; `productId` lidda bo'lsa — o'sha qator soni `quantity` bilan almashtiriladi.
- Xatolar `POST …/items` dagidek (400 soni, 404 mahsulot, 503 katalog).

**Kelmasa (404/405):** jadvalda qatorlar, yetkazish va jami «—», izoh «Yangi jami tovar qo'shilgach pastdagi summada
chiqadi — uni server hisoblaydi». «Buyurtmaga qo'shish» ishlaydi; yangi summa kartaning `price` idan.

## 2. Birinchidan boshqa qator soni [taklif]

Saytdagi savat qatori yoki qo'shimcha tovar sonini operator formada o'zgartiradi (dizayn: har qatorda «Miqdor»).
Backendda faqat birinchi qator soni bor (`quote`/`result` `quantity`).

```
PATCH /api/v1/operator/leads/{id}/items/{itemId}
{ "quantity": 2 }
→ 200 LeadCardDto (yangilangan `items` va `price`)
```

- Faqat bronlagan operator, lid `BOOKED`; birinchi qator — 400 (u `quantity` orqali); qoldiq yetmasa — 400.
- Lid tarixiga: «Soni o'zgartirildi: Oshxona tarozisi × 1 → 2».

**Kelmasa (404/405):** birinchidan boshqa qatorlarning son tugmalari yopiladi, ostida «Bu tovar sonini hozircha
o'zgartirib bo'lmaydi». Qo'shimcha tovarni olib tashlab, boshqa son bilan qayta qo'shish mumkin.

## 3. Qator maydonlari: og'irlik va qoldiq (`LeadCardItemDto`) [taklif]

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `weightGrams` | qatordagi «Og'irlik 1.2 kg», izoh «Jami og'irlik: 0.3 kg + 1.2 kg = 1.5 kg» | birinchi qator — «Mahsulot ma'lumoti» `weightKg`, qo'shimcha — juftlik `weightGrams`; savat qatori — «—», izohda faqat jami (`price.weightGrams`) |
| `available` | qatordagi «Omborda mavjud», son qoldiqdan oshsa tasdiqlash yopiq | birinchi qator — «Mahsulot ma'lumoti» `available`, qo'shimcha — juftlik `stock`; savat qatori — «—» (server tasdiqda tekshiradi) |

## 4. Juftlik toifasi (`LeadUpsellOfferDto.category`) [taklif]

Oynadagi «Uy-ro'zg'or · qo'shimcha taklif» izohi (dizayn: «Uy-ro'zg'or · cross-sell»). **Kelmasa:** faqat
«qo'shimcha taklif».

## 5. Bron va rejalashtirilgan qo'ng'iroq qatori (`OperatorLeadListItemDto`) [taklif]

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `source` (`LANDING`/`SITE`/`API`) | saytdan kelgan ko'p tovarli lid — «Sayt · 2 ta mahsulot» (operator-lid-kartasi 12) | tovar nomi |
| `itemsCount` | qatorlar soni (2+ bo'lsa) | tovar nomi |

## 6. Backend tekshirishi kerak bo'lgan joylar

- Ko'p tovarli lid tasdiqlanganda `LeadResultAcceptedDto.stockAvailable` — faqat birinchi qator qoldig'i; boshqa
  qatorlar uchun «band qilindi» (qoldiqsiz) ko'rsatiladi.
- Ikki rejimli posilkada ko'rinadigan yetkazish — eng katta birlik tarifli «bepul emas» qatordan (`combinedDelivery`);
  `deliveryMode` — o'sha qatorniki. Forma rejim belgisini shundan oladi.
