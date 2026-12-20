# FE-35: admin «Sotuvchilar», sotuvchi kartasi va «Sahifalar» — API (BE-55) va qolgan taklif

**Holat (backend dev `b0e9ab7`):** BE-55 qilingan — `GET /admin/sellers`, `GET /admin/sellers/{id}`, `GET /admin/streams`,
`POST /admin/streams/{id}/stop`, `POST /admin/streams/{id}/resume`; bloklash tanasi `AdminUserBlockDto { reason? }`.
Frontend shularga moslandi (§1–§3, §7, §8). Bu hujjatda — backend bermaydigan, dizayn talab qiladigan qismlar (taklif,
§2.1, §3.1, §4–§6, §7.1, §9). Eski backend (yo'l yo'q, 404 «Cannot GET») — frontend mavjud endpointlardan yig'adi (§11).

Rollar: hamma endpoint — `ADMIN`, `SUPERADMIN` (boshqa rol — 403 `FORBIDDEN`). So'rovda ruxsat etilmagan parametr yoki
maydon — 400 `VALIDATION_ERROR` «property X should not exist» (`forbidNonWhitelisted`): frontend backend qabul
qilmaydigan parametrni **yubormaydi**.

Dizayn: `admin-sotuvchilar` (№150: ro'yxat, planshet, mobil, holatlar), `admin-sotuvchi-karta` (№151: karta,
planshet, mobil, holatlar va 7 ta tasdiq oynasi). `admin-sahifalar` (№153) chizilmagan (DZ-13) — «Sahifalar» bo'limi
mavjud taxtalar naqshidan (ro'yxat sahifasi + kartadagi «Sahifalar» bloki) №153 mazmuni bilan qurilgan.

Mock — `src/mocks/handlers/adminSellers.ts` + `src/mocks/fixtures/adminSellers.ts` — backend bilan bir xil (status
kodlari, xabarlar, `errorCode`, DTO). Frontend — `src/features/adminSellers/*`, sahifalar `src/pages/AdminSellersPage/*`,
`src/pages/AdminSellerPage/*`, `src/pages/AdminSellerPagesPage/*`.

## 1. Ishlatilgan endpointlar

| Endpoint | Holat | Ekranda |
|---|---|---|
| `GET /admin/sellers?search&status&productId&from&to&page&limit` | bor (BE-55) | ro'yxat, holat kartalari (`limit=1` so'rovlari), qidiruv |
| `GET /admin/sellers/{id}` | bor (BE-55) | karta: holat, blok, oferta, JShShIR, balans (sotuvchi kabinetidagi bilan bir xil), sahifalar (100 tagacha) |
| `GET /admin/streams?affiliateId&productId&status&code&page&limit` | bor (BE-55) | «Sahifalar» bo'limi, holat kartalari (`limit=1` so'rovlari) |
| `POST /admin/streams/{id}/stop`, `…/resume` | bor (BE-55) | «Sahifani to'xtatish», «Sahifani yoqish» (firibgarlik qarori — `overrideFraud`) |
| `POST /admin/users/{id}/block` `{ reason? }`, `…/unblock` (tanasiz) | bor (BE-05, BE-55) | «Bloklash», «Blokdan chiqarish» |
| `POST /admin/users/{id}/impersonate` | bor (faqat SUPERADMIN) | karta sarlavhasidagi «Nomidan ko'rish» |
| `GET /admin/metrics?from&to&groupBy=AFFILIATE` | bor (BE-46) | kartadagi «Natija» — FE-22 «Hisobot: sotuvchi» bilan bir manba |
| `GET /admin/finance/self-employed` | bor (BE-22) | navbat banneri |
| `GET /admin/finance/withdrawals?affiliateId` | bor | kartadagi «Pul yechish» qatori |
| `GET /admin/fraud/actions?affiliateId` | bor (BE-35) | kartadagi «Choralar» |
| `POST /admin/fraud/incidents` + `POST /admin/fraud/incidents/{id}/decision` (`WARN`) | bor (BE-35) | «Ogohlantirish» (§10) |
| `GET /admin/leads?affiliateId&from&to` | bor | kartadagi «Lidlar» (mijoz raqami niqoblangan) |
| `GET /admin/audit?entityType=User&entityId` | bor | kartadagi «Audit jurnalidan» |
| `GET /admin/sellers/{id}/ledger` | **taklif** (§4) | «Balans» → oxirgi yozuvlar |
| `POST /admin/sellers/{id}/fee-hold`, `…/fee-hold/release` | **taklif** (§5) | «Haqni ushlab turish», «Haqni qo'yib yuborish» |
| `GET /admin/sellers/{id}/api-keys`, `POST …/api-keys/{keyId}/revoke` | **taklif** (§6) | «Lid API kalitlari va postback», «Kalitni bekor qilish» |

## 2. `GET /admin/sellers` — sotuvchilar ro'yxati (BE-55)

Parametrlar: `search` (≤ 100: ism qismi, telefon raqamlari ≥ 4 ta, ID `U-123`/`123`, aniq 6 belgili sahifa kodi),
`status` (`ACTIVE | WARNING | HOLD | BLOCKED`), `productId` (shu mahsulotda sahifasi bor sotuvchilar — ko'rsatkichlar
mahsulot bo'yicha **emas**), `from`+`to` (birga; ≤ 92 kun; sukut — bugun va oldingi 29 kun), `page`, `limit` (1–100,
sukut 20). Tartib — ro'yxatdan o'tgan sanasi bo'yicha, yangisi oldin. Javob: `{ items, total, page, limit, totalPages,
period, unavailable }`; qator — `AdminSellerDto` (telefon faqat `phoneMasked: "****2233"`, `stats` — BE-46 qatori,
`affiliateIncome` va `epc` — `null`; `quality`; `balance { hold, available, reserved, withdrawable }`).

Frontend: ro'yxat 100 tagacha bo'lsa (bitta `limit=100` so'rovi) — holat sonlari, JShShIR filtri va tarkibi, saralash
va sahifalash brauzerda (sonlar serverdagi bilan bir xil). 100 tadan ko'p bo'lsa — server sahifalashi va holat filtri;
holat sonlari — har holat bo'yicha `limit=1` so'rovining `total` i; saralash va JShShIR filtri qo'llanmaydi, ro'yxat
ostida izoh chiqadi.

### 2.1. Taklif — ro'yxatga qo'shimcha

| Parametr / maydon | Izoh |
|---|---|
| `sort=leads \| validRate \| approveRate \| saleRate \| balance` | dizayn: «Lidlar — ko'pi tepada», foizlar — pasti tepada (`null` oxirida); hozir 400 |
| `selfEmployed=VERIFIED \| NOT_VERIFIED` | JShShIR filtri; hozir 400 |
| `counts { ALL, ACTIVE, WARNING, HOLD, BLOCKED }` | holat kartalari — hozir 4 ta qo'shimcha `limit=1` so'rov |
| `notVerified { NONE, PENDING, REJECTED }` | «kiritilmagan 24 · tekshiruvda 4 · rad etilgan 1» — 100 tadan ko'p sotuvchida chiqmaydi |
| telefon niqobi `+998 97 *** 22 86` (operator kodi bilan) | dizayn shakli; hozir faqat oxirgi 4 raqam — ekranda `+998 ** *** 22 86` |

## 3. `GET /admin/sellers/{id}` — sotuvchi kartasi (BE-55)

Javob: `{ seller (AdminSellerDto), period, balance (AffiliateBalanceDto — sotuvchi kabinetidagi bilan bir xil), streams
(100 tagacha, yangisi oldin), streamsTotal, withdrawals (10), measures (20), blocks (bloklash/blokdan chiqarish tarixi,
20), selfEmployed { status, pinflLast4, activity, submittedAt, checkedAt, reason, comment, documentName }, unavailable }`.
Javob bermagan manba bloki `null` (sahifalar — bo'sh ro'yxat) va nomi `unavailable` da — frontend blokni joyida «…yuklanmadi»
izohi bilan qoldiradi. Topilmasa — 404 `NOT_FOUND` «Sotuvchi topilmadi»; ID son emas — 400 «id musbat son bo‘lishi kerak».

### 3.1. Taklif — kartaga qo'shimcha

| Maydon | Izoh |
|---|---|
| `payoutCard { mask, system, addedAt }` | «Profil va hujjatlar» → «To'lov kartasi»; hozir «server tomonidan hali berilmaydi» |
| `phoneVerifiedAt` | «Telefon» ostidagi «tasdiqlangan sana»; hozir «SMS bilan tasdiqlangan» |
| `sanction.by`, `sanction.reason`, `sanction.until` | «Haqi ushlangan» banneri; hozir `measures` dagi shu turdagi oxirgi qarordan |
| `measures[].actorName` | «Choralar» blokida kim; hozir ID dan ism alohida so'raladi |

## 4. `GET /admin/sellers/{id}/ledger?page&limit` — balans yozuvlari

```jsonc
200 { "items": [{ "id": "…", "kind": "DELIVERED",        // DELIVERED | REVERSAL | WITHDRAWAL | TRANSFER
                  "leadId": "1276", "amount": 32500,      // manfiy — yechish yoki teskari yozuv
                  "column": "HOLD",                       // HOLD | AVAILABLE | REVERSED | PAID
                  "streamCode": "k7m2qa", "markup": 0, "at": "…" }],
      "total": 7, "page": 1, "limit": 3 }
```

Kartada oxirgi 3 ta, «Hamma N yozuv» — 50 tagacha.

## 5. Haqni ushlab turish va qo'yib yuborish (jazo zinasining 2-qadami)

Backendda faqat lid bo'yicha `HOLD_FEE` bor (hodisa qarori, `leadId` majburiy) — sotuvchi bo'yicha muddatli ushlash yo'q.

```
POST /admin/sellers/{id}/fee-hold   { "rule": "QUALITY", "days": 14, "reason": "…" }
→ 201 (§3 karta)
400 VALIDATION_ERROR — rule noma'lum; days butun son emas yoki 1..30 dan tashqari; reason bo'sh
409 SELLER_BLOCKED — sotuvchi bloklangan
409 FEE_ALREADY_HELD — haq allaqachon ushlab turilgan

POST /admin/sellers/{id}/fee-hold/release   { "reason": "…" }
→ 200 (§3 karta)
400 — reason bo'sh; 409 FEE_NOT_HELD — haq ushlab turilmagan
```

Ta'sir: muddat davomida yetkazilgan buyurtmalar haqi «ushlab turilgan»da qoladi; qo'yib yuborilganda «mavjud»ga o'tadi.
Choralar tarixiga `HOLD_FEE` / `RELEASE_FEE` (`targetType: AFFILIATE`), auditga `seller.fee.hold` /
`seller.fee.release` (`meta: { reason, rule, days }`).

## 6. Lid API kalitlari va yuborish jurnali

```jsonc
GET /admin/sellers/{id}/api-keys
200 { "items": [{ "id": "42", "name": "Asosiy landing", "last4": "hJ2s", "createdAt": "…", "revokedAt": null }],
      "journal": { "streamCode": "k7m2qa", "at": "…", "postback": 18, "capi": 12,
                   "lastError": { "at": "…", "leadId": "1271", "attempts": "5/5", "status": 500 } } }   // journal — integratsiya yo'q bo'lsa null

POST /admin/sellers/{id}/api-keys/{keyId}/revoke   { "reason": "…" }
→ 200 kalit (revokedAt bilan)
400 — reason bo'sh; 404 — kalit shu sotuvchiniki emas; 409 API_KEY_REVOKED — allaqachon bekor qilingan
```

Kalit hech qachon to'liq qaytmaydi. Auditga `seller.api-key.revoke` (`meta: { reason, key }`).

## 7. `GET /admin/streams` — sahifalar (BE-55)

Parametrlar: `affiliateId`, `productId` (musbat son), `status` (`ACTIVE | STOPPED`), `code` (aniq 6 belgi
`/^[A-Za-z0-9]{6}$/`, aks holda 400 «code 6 belgili sahifa kodi»), `page`, `limit` (≤ 100). Davr, qidiruv, `NO_STOCK` —
400. Javob `{ items, total, page, limit, totalPages }`, tartib — `id` kamayish. Qator: `{ id, code, link, affiliateId,
affiliateName, productId, productName, template, salePrice, status, stop { source: ADMIN | FRAUD | SELLER_BLOCKED, at
(sotuvchi blokida null), by, byName, reason } | null, clicks, leads (hamma vaqt), createdAt }`.

Frontend: «Sahifalar» bo'limida qidiruv faqat aniq sahifa kodi bo'yicha (6 belgi to'liq kiritilganda yuboriladi;
boshqa matnda — izoh), holat kartalari «Hammasi / Faol / To'xtatilgan» — har biri `limit=1` so'rovi. Davr tanlagichi
yo'q (kliklar va lidlar — sahifa ochilgandan beri).

### 7.1. Taklif — sahifalarga qo'shimcha

| Parametr / maydon | Izoh |
|---|---|
| `markup` | narx ostidagi «tasdiqlangan narx» / «ustama +25 000 (+10%)»; hozir ko'rsatilmaydi |
| `integrations { postback, metaPixel, capi, tiktokPixel }` | kartadagi «Integratsiya» ustuni; hozir «—» |
| `sales` (yetkazilgan) | «Sotuvlar» ustuni va «… sotuv»; hozir «—» |
| `outOfStock` va `status=NO_STOCK` + holat kartasi «Qoldiq 0» | offer qoldig'i tugagan sahifalar |
| `counts { ALL, ACTIVE, STOPPED }` | holat kartalari — hozir 3 ta `limit=1` so'rov |
| `search` (sahifa kodi qismi, sotuvchi ismi yoki telefoni) | hozir faqat aniq `code` |
| `from`, `to` | kliklar, lidlar, sotuvlar davr bo'yicha (dizayn: «Sahifalar» bloki davr bilan) |

## 8. Sahifani to'xtatish va yoqish (BE-55)

```
POST /admin/streams/{id}/stop     { "reason": "…" }                       // 1–500 belgi (qirqiladi)
→ 200 sahifa (status STOPPED, stop.source ADMIN)
400 VALIDATION_ERROR ["reason sabab majburiy"] / ["reason 500 belgidan oshmasin"]
404 NOT_FOUND «Sahifa topilmadi»; 409 STREAM_ALREADY_STOPPED «Sahifa allaqachon to‘xtatilgan» (admin belgisi bor)

POST /admin/streams/{id}/resume   { "reason": "…", "overrideFraud"?: boolean }
→ 200 sahifa (ACTIVE; admin va firibgarlik belgilari tozalanadi)
409 STREAM_NOT_STOPPED «Sahifa to‘xtatilmagan — qayta ochish shart emas»
409 STREAM_FRAUD_STOPPED «Sahifa firibgarlik qarori bilan to‘xtatilgan — qayta ochishni tasdiqlang» (overrideFraud siz)
409 AFFILIATE_BLOCKED «Sotuvchi bloklangan yoki o‘chirilgan: avval blokdan chiqaring»
```

Frontend: sabab bo'sh bo'lsa so'rov yuborilmaydi; firibgarlik qarori bilan to'xtatilgan sahifani yoqish oynasida
alohida belgi («qarorni bekor qilib, sahifani qayta ochaman») — belgilanmasa so'rov yuborilmaydi, belgilansa
`overrideFraud: true`. Choralar tarixiga `STOP_STREAM` / `RESUME_STREAM`, auditga `stream.stop` / `stream.resume`
(`entityType: Stream`, `meta: { reason, code, affiliateId, targetName, before, after, overrideFraud?, ip }`).

## 9. Bloklash va blokdan chiqarish

`POST /admin/users/{id}/block` tanasi — `AdminUserBlockDto { reason? }` (≤ 500): boshqa maydon (`rule`) — 400 «property
rule should not exist». Frontend buzilgan qoidani sabab boshiga yozadi: `{ "reason": "Aldovli reklama: …" }` (oynadagi
sabab maydoni qoida nomi uzunligiga qisqaradi). Bloklashda sotuvchining hamma sahifasi `STOPPED` (`stop.source:
SELLER_BLOCKED`); blokdan chiqarishda qayta ochiladi — admin yoki firibgarlik qarori bilan to'xtatilgani bundan mustasno.

Taklif: `POST /admin/users/{id}/unblock` `{ reason }` — sabab auditga (`meta.reason`) va kartadagi blok tarixiga
(hozir tana o'qilmaydi — frontend sababni so'raydi va yuboradi, server e'tiborsiz qoldiradi); `rule` — alohida maydon
(`meta.rule`).

## 10. Ogohlantirish (1-qadam) — mavjud API bilan

Alohida endpoint shart emas: frontend `POST /admin/fraud/incidents { rule, affiliateId, reason }` (qo'lda hodisa) va
darhol `POST /admin/fraud/incidents/{id}/decision { action: "WARN", reason }` yuboradi. Shu qoida bo'yicha ochiq hodisa
bo'lsa — 409 (oynada xabar va «Firibgarlik markazida ochish» havolasi). Holat «Ogohlantirilgan» choralar tarixidagi
oxirgi `WARN` dan chiqadi. Taklif: §2/§3 dagi `status` va `sanction` shu qoidani serverda qo'llasin.

## 11. Server yo'lni bilmasa (eski backend, 404 «Cannot GET») — frontend nima qiladi

| Blok | Kelmasa |
|---|---|
| Ro'yxat (§2) | `/admin/users?role=AFFILIATE` (≤ 1000) + BE-46 + JShShIR arizalari + choralar tarixi brauzerda birlashtiriladi; balans ustuni «—» (izoh bilan) |
| Karta (§3) | `/admin/users/{id}` + JShShIR arizasi + choralar; «Ushlab turilgan», oferta, to'lov kartasi — «server tomonidan hali berilmaydi» |
| Balans yozuvlari (§4) | blok joyida, «Balans yozuvlari server tomonidan hali berilmaydi» |
| Sahifalar (§7) | kartadagi blok va «Sahifalar» bo'limi joyida, «…server tomonidan hali berilmaydi» |
| Kalitlar (§6) | blok joyida, «…server tomonidan hali berilmaydi» |
| Ushlash, kalitni bekor qilish | oynada «Server bu amalni hali qabul qilmaydi» (so'rov 404 «Cannot POST») |

## 12. Lidlar bloki — `sub1`

Dizayn kartadagi lidlar jadvalida `sub1` ustunini ko'rsatadi; `GET /admin/leads` qatorida `sub1` yo'q. Taklif:
`AdminLeadDto.sub1: string | null` (sahifa havolasidagi `sub1` belgisi). Kelmasa — «—».

## 13. Audit yozuvlari

| `action` | `entityType` / `entityId` | `meta` | Holat |
|---|---|---|---|
| `stream.stop`, `stream.resume` | Stream / sahifa | `reason`, `code`, `affiliateId`, `targetName`, `before`, `after`, `overrideFraud?` | bor (BE-55) |
| `user.block` | User / sotuvchi | `reason` | bor |
| `user.unblock` | User / sotuvchi | — (taklif: `reason`) | bor |
| `seller.fee.hold` | User / sotuvchi | `reason`, `rule`, `days` | taklif (§5) |
| `seller.fee.release` | User / sotuvchi | `reason` | taklif (§5) |
| `seller.api-key.revoke` | User / sotuvchi | `reason`, `key` | taklif (§6) |
