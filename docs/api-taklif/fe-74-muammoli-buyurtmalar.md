# FE-74: nazoratchi — «Muammoli buyurtmalar» — API va taklif

**Holat:** frontend BE-96 ga ulangan — uchta endpoint backend `dev` da, kontraktda bor (`contract/pending-endpoints.json`
ga hech narsa qo'shilmadi). Ro'yxat backendda har so'rovda hisoblanadi; frontend hech narsani o'zi hisoblamaydi.
Mock — `src/mocks/handlers/problemOrders.ts` (qoidalar va xato javoblari backend `problem-orders.service.ts`,
`ValidationPipe` va `ParseLeadIdPipe` dagidek). Quyida: ishlatilgan endpointlar (§0), joylashuv qarori (§1) va
backendda **yo'q**, ekran kutayotgan narsalar — taklif (§2–§6). Taklif kelmasa ekran ishlayveradi — har bandda yozilgan.

Dizayn: `nazoratchi-muammoli` (№124) taxtasi **chizilmagan**. Karkas-E 3.2.4: «keyin: tab «Muammoli» (Buyurtmalar)» —
faol band «Buyurtmalar», h1 «Buyurtmalar». `nazoratchi-buyurtmalar` (+ `.planshet`, `.mobil`, `.holatlar`) taxtalarida
holat tablari oxirida yopiq «2-bosqich · Muammoli» tabi bor — shu tab ochildi. Qator ko'rinishi — shu sahifadagi
«Mijoz so'rovlari» qatori (muammo | buyurtma | amallar). TZ: 6.5 BUY-7.

## 0. Ishlatilgan endpointlar (backendda bor)

| Amal | Yo'l | Izoh |
|---|---|---|
| Ro'yxat | `GET /supervisor/problem-orders?reason=&page=&limit=` | SUPERVISOR, ADMIN, SUPERADMIN; `limit` ≤ 100. `counts` — tab sonlari (sabab bo'yicha qatorlar, `orders` — buyurtmalar bir marta); `total` — tanlangan tab qatorlari. Eng eski muammo tepada |
| Tarix | `GET /supervisor/problem-orders/{orderId}/history` | «Hal qilindi» oynasida: oldingi yechimlar (kim, qachon, izoh, o'sha paytdagi holat) va signallar (operator belgisi, Elchi, yangi ariza) |
| «Hal qilindi» | `POST /supervisor/problem-orders/{orderId}/resolve {reason, note}` | izoh 3–1000 belgi (bo'shliqlarsiz); 400 izohsiz, 404 buyurtma yo'q, 409 `INVALID_STATE` — bu sabab bo'yicha ro'yxatda emas (boshqa nazoratchi hal qilgan) → toast «Allaqachon hal qilingan», ro'yxat yangilanadi |
| Kunlik bildirishnoma | `problem_orders_daily` (08:00 Toshkent, faqat SUPERVISOR) | bosilsa — `/supervisor/orders/problems` (`notificationPath.ts`). Backend `data.path` (`/supervisor/problem-orders`) ishlatilmaydi — §4 |

Qoidalar (backend): «3 kundan ortiq» — joriy holatga o'tgandan ≥ 4 × 24 soat (yakuniy SETTLED, CANCELLED, RETURNED_GRADED
hisoblanmaydi); «Hal qilindi» dan keyin sanoq shu holat uchun qaytadan. «Manzil noto'g'ri» (operator belgisi yoki Elchi
`DISTRICT_NOT_FOUND`) va «Mijoz qayta so'ragan» (yangi ariza) — faqat ochiq holatlarda (Tasdiqlandi … Yo'lda) va faqat
yangi signal kelsa qaytadi.

## 1. Joylashuv qarori

- «Muammoli» — nazoratchi «Buyurtmalar» sahifasidagi holat tablarining oxirgi tabi (sanog'i — `counts.orders`,
  muammo bo'lsa ogohlantirish rangida). Yo'l to'g'ridan-to'g'ri ochiladi: `/supervisor/orders/problems`, sabab —
  `?reason=STALE_STATUS|ADDRESS_INVALID|CUSTOMER_REASKED`, sahifa — `?page=&size=`. Menyu bandi qo'shilmadi (karkas).
- Tab ichida: jadval va filtrlar o'rnida sabab segmenti (Hammasi · 3 kundan ortiq · Manzil noto'g'ri · Qayta so'ragan,
  har biri soni bilan) va qatorlar. Mijoz so'rovlari bloki tepada qoladi.
- Admin «Buyurtmalar» da tab hali yopiq («2-bosqich · Muammoli») — kartada faqat nazoratchi. Endpoint ADMIN ga ham
  ochiq; adminga ochish — egasi qarori (§5).

## 2. Nazoratchi buyurtma manzilini tuzatishi [taklif — FE-26 dan ochiq]

Backendda nazoratchi buyurtma manzilini o'zgartiradigan endpoint yo'q. `PATCH /admin/orders/{id}/address` — FE-26
taklifi (`contract/pending-endpoints.json` da allaqachon bor). `PATCH /operator/leads/{id}/address` — lid manzili,
buyurtmaniki emas. Shuning uchun «Manzilni tuzatish» — buyurtma kartasiga havola: kartada nazoratchi uchun
«Manzilni o'zgartirish» oynasi bor (Elchi'ga topshirilgunga qadar), endpoint kelguncha u 404/405 da xato beradi.
Manzil tuzatilgach, qator o'zi ketmaydi — «Hal qilindi» bilan yopiladi (backend Elchi posilkasini qayta yaratmaguncha
`DISTRICT_NOT_FOUND` signali ham qoladi).

**Taklif:** `PATCH /admin/orders/{id}/address` (SUPERVISOR, ADMIN; FE-26 dagi tana) muvaffaqiyatida «Manzil
noto'g'ri» signallarini avtomatik «hal qilingan» deb yozish (izoh — «Manzil tuzatildi: …»).

## 3. Ro'yxatda operator ismi [taklif]

Qatorda faqat `confirmedById` bor — ism yo'q (tarixda `actorName` bor). Ekran ismni ko'rsatmaydi (ID ko'rsatilmaydi).
**Taklif:** `ProblemOrderDto.confirmedByName: string | null` va `signal.actorName` — tarixdagidek `UserNamesClient`
orqali. Kelsa — buyurtma ustunida «tasdiqladi Dilnoza R.» va «Operator belgisi (Dilnoza R.)».

## 4. Bildirishnoma matni va yo'li [taklif]

`problem_orders_daily` matnida «Ro‘yxat: Nazoratchi → Muammoli buyurtmalar», `data.path` — `/supervisor/problem-orders`.
Frontendda bu «Buyurtmalar» → «Muammoli» tabi (`/supervisor/orders/problems`). Frontend yo'lni turdan oladi, `path`
ishlatilmaydi. **Taklif:** matnni «Ro‘yxat: Buyurtmalar → Muammoli» ga, `path` ni `/supervisor/orders/problems` ga
almashtirish.

## 5. Ochiq savollar (egasi uchun)

1. Admin «Buyurtmalar» da «Muammoli» tabini ochish kerakmi (endpoint ADMIN ga ochiq; karkasda faqat nazoratchi)?
2. Operator «manzil noto'g'ri» belgisi (`POST /operator/orders/{id}/address-problem {note}`) — frontendda tugma yo'q
   (BE-96 ochiq savol 3; operator ekranlari kartada yo'q). Hozir belgi faqat API orqali qo'yiladi.
3. Bitta buyurtma bir nechta sabab bilan bir nechta qatorda chiqadi (backend shunday beradi); «Hammasi» soni —
   qatorlar, «Muammoli» tab soni — buyurtmalar. Shu farq ma'qulmi?

## 6. Mock va testlar

- Mock: `src/mocks/handlers/problemOrders.ts` — namuna: L-1245 (operator belgisi), L-1190 (qayta so'radi), L-1235 (ikki
  marta qayta so'radi), L-1017 (12 kundan beri «Yetkazildi», 5 kun oldin bir marta hal qilingan). Buyurtma kartasi
  backend kabi raqamli ID bilan ham ochiladi (`findMockOrder`).
- e2e: `tests/e2e/fe74-tc.spec.ts` (TC1–TC4, rollar, bo'sh va xato holatlari, bildirishnoma).
