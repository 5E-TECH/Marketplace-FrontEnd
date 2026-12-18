# FE-35: admin «Sotuvchilar», sotuvchi kartasi va «Sahifalar» — API taklifi

**Holat:** backendda (dev, `be908a7`) sotuvchilar bo'limi uchun alohida API **yo'q** (BE-55 hali qilinmagan):
`/admin/sellers*` va `/admin/streams*` — 404. Frontend avval taklif endpointini so'raydi, 404 bo'lsa — mavjud
endpointlardan yig'adi (§11). Yig'ib bo'lmaydigan bloklar (balans yozuvlari, sahifalar ro'yxati, lid API kalitlari)
joyida qoladi va «server tomonidan hali berilmaydi» deb yoziladi — soxta son chiqmaydi, dizayn bloki tashlanmaydi.

Rollar: hamma endpoint — `ADMIN`, `SUPERADMIN` (boshqa rol — 403 `FORBIDDEN`). Har bir o'zgartiruvchi amal sababi
bilan auditga (`GET /admin/audit?entityType=User&entityId={sotuvchi}`) va choralar tarixiga (`GET /admin/fraud/actions`)
yoziladi. Sabab bo'sh bo'lsa — 400 (frontend bo'sh sabab bilan so'rov yubormaydi).

Dizayn: `admin-sotuvchilar` (№150: ro'yxat, planshet, mobil, holatlar), `admin-sotuvchi-karta` (№151: karta,
planshet, mobil, holatlar va 7 ta tasdiq oynasi). `admin-sahifalar` (№153) chizilmagan (DZ-13) — «Sahifalar» bo'limi
mavjud taxtalar naqshidan (ro'yxat sahifasi + kartadagi «Sahifalar» bloki) №153 mazmuni bilan qurilgan.

Mock — `src/mocks/handlers/adminSellers.ts` + `src/mocks/fixtures/adminSellers.ts` (statistika — BE-46 mock'i
`platformMetrics`, mavjud balans — FE-20 mock'i, blok — FE-15 mock'i: sonlar bo'limlar orasida bir xil). Frontend —
`src/features/adminSellers/*`, sahifalar `src/pages/AdminSellersPage/*`, `src/pages/AdminSellerPage/*`,
`src/pages/AdminSellerPagesPage/*`.

## 1. Ishlatilgan endpointlar

| Endpoint | Holat | Ekranda |
|---|---|---|
| `GET /admin/users?role=AFFILIATE&page&limit` | bor (BE-05) | ro'yxat yig'ilganda: sotuvchi hisoblari (ism, telefon, blok) |
| `GET /admin/users/{id}` | bor (BE-05; topilmasa 409) | karta yig'ilganda: hisob, blok |
| `POST /admin/users/{id}/block`, `…/unblock` | bor (BE-05; tanasiz) | «Bloklash», «Blokdan chiqarish» (+ taklif maydonlari §9) |
| `POST /admin/users/{id}/impersonate` | bor (faqat SUPERADMIN) | karta sarlavhasidagi «Nomidan ko'rish» |
| `GET /admin/metrics?from&to&groupBy=AFFILIATE&productId` | bor (BE-46) | ro'yxat ustunlari (lid, foizlar), kartadagi «Natija» — FE-22 «Hisobot: sotuvchi» bilan bir manba |
| `GET /admin/finance/self-employed`, `…/{id}` | bor (BE-22) | JShShIR ustuni va filtri, navbat banneri, kartadagi «Mavjud» (`available`), JShShIR oxirgi 4 raqami, faoliyat turi |
| `GET /admin/finance/withdrawals?affiliateId` | bor | kartadagi «Pul yechish» qatori |
| `GET /admin/fraud/actions?affiliateId` | bor (BE-35) | holat (ogohlantirilgan), kartadagi «Choralar» |
| `POST /admin/fraud/incidents` + `POST /admin/fraud/incidents/{id}/decision` (`WARN`) | bor (BE-35) | «Ogohlantirish» (§10) |
| `GET /admin/leads?affiliateId&from&to` | bor | kartadagi «Lidlar» (mijoz raqami niqoblangan) |
| `GET /admin/audit?entityType=User&entityId` | bor | kartadagi «Audit jurnalidan» |
| `GET /admin/sellers` | **taklif** (§2) | ro'yxat: balans, sahifalar soni, oferta versiyasi, holat sanasi, server sahifalashi |
| `GET /admin/sellers/{id}` | **taklif** (§3) | karta: ushlab turilgan haq, oferta, to'lov kartasi, jazo tafsiloti |
| `GET /admin/sellers/{id}/ledger` | **taklif** (§4) | «Balans» → oxirgi yozuvlar |
| `POST /admin/sellers/{id}/fee-hold`, `…/fee-hold/release` | **taklif** (§5) | «Haqni ushlab turish», «Haqni qo'yib yuborish» |
| `GET /admin/sellers/{id}/api-keys`, `POST …/api-keys/{keyId}/revoke` | **taklif** (§6) | «Lid API kalitlari va postback», «Kalitni bekor qilish» |
| `GET /admin/streams` | **taklif** (§7) | «Sahifalar» bo'limi va kartadagi «Sahifalar» bloki |
| `POST /admin/streams/{id}/pause`, `…/resume` | **taklif** (§8) | «Sahifani to'xtatish», «Sahifani yoqish» |

## 2. `GET /admin/sellers` — sotuvchilar ro'yxati

```
GET /admin/sellers?from=2027-01-08&to=2027-01-14&status=WARNING&selfEmployed=NOT_VERIFIED&productId=501
                  &search=k7m2&sort=leads&page=1&limit=25
```

| Parametr | Turi | Izoh |
|---|---|---|
| `from`, `to` | `YYYY-MM-DD` (majburiy) | statistika davri, Toshkent kuni; ≤ 366 kun; xato — 400 `details[field]` |
| `status` | `ACTIVE \| WARNING \| HOLD \| BLOCKED` | holat (kartalar) |
| `selfEmployed` | `VERIFIED \| NOT_VERIFIED` | NOT_VERIFIED — kiritilmagan, tekshiruvda, rad etilgan, bekor qilingan |
| `productId` | string | faqat shu mahsulot bo'yicha lidi bor sotuvchilar; statistika ham shu mahsulot bo'yicha |
| `search` | string | ism (qism), telefon raqamlari (≥ 3 raqam), aniq ID, sahifa kodi (qism) |
| `sort` | `leads \| validRate \| approveRate \| saleRate \| balance` | `leads`, `balance` — ko'pi tepada; foizlar — pasti tepada (`null` oxirida); teng bo'lsa — ism |
| `page`, `limit` | number | `limit` ≤ 100 |

```jsonc
200 {
  "items": [{
    "id": "U-0001", "name": "Jasur Toshmatov", "phone": "+998901234567",
    "status": "ACTIVE",                  // ACTIVE | WARNING | HOLD | BLOCKED
    "statusSince": null,                 // jazo yoki blok sanasi (ISO)
    "streams": 3, "stoppedStreams": 0,
    "offerVersion": "1.2",
    "selfEmployed": { "status": "VERIFIED", "applicationId": "41", "submittedAt": "2027-01-02T09:00:00Z" }, // NONE | PENDING | VERIFIED | REJECTED | REVOKED
    "stats": { /* BE-46 groupBy=AFFILIATE qatori: clicks, leads, invalid, duplicates, validLeads, validLeadRate, confirmed,
                  approveRate, delivered, refused, saleRate, inTransit, inReview, affiliateIncome, epc */ },   // davrda qator yo'q — null
    "balance": { "available": 692500, "hold": 302500, "at": "2027-01-14T09:37:00Z" },                      // BE-22 hisobi
    "createdAt": "2026-11-01T08:00:00Z"
  }],
  "total": 41, "page": 1, "limit": 25,
  "counts": { "ALL": 41, "ACTIVE": 38, "WARNING": 1, "HOLD": 1, "BLOCKED": 1 },   // hamma sotuvchilar bo'yicha, filtrlarsiz
  "notVerified": { "NONE": 24, "PENDING": 4, "REJECTED": 1 }                     // «kiritilmagan 24 · tekshiruvda 4 · rad etilgan 1»
}
```

Holat qoidasi: `BLOCKED` — hisob bloklangan; aks holda faol jazo (`HOLD` — §5 ushlash, `WARNING` — oxirgi `WARN`
qarori); aks holda `ACTIVE`. Telefon to'liq keladi — frontend hamma joyda niqoblaydi (`+998 90 *** 45 67`), CSV da ham.

## 3. `GET /admin/sellers/{id}` — sotuvchi kartasi

```jsonc
200 {
  "id": "U-0001", "name": "Jasur Toshmatov", "phone": "+998901234567", "status": "HOLD", "createdAt": "…",
  "sanction": { "kind": "HOLD", "since": "…", "until": "…", "by": "Akmal Sobirov", "reason": "…" },   // yoki null
  "block": { "at": "…", "by": "Akmal Sobirov", "reason": "Aldovli reklama" },                          // yoki null
  "selfEmployed": { "status": "VERIFIED", "applicationId": "41", "submittedAt": "…", "pinflLast4": "3079",
                    "activity": "SMM va internet-marketing", "checkedAt": "…" },
  "balance": { "available": 692500, "hold": 302500, "at": "…" },
  "offer": { "version": "1.2", "acceptedAt": "…" },
  "payoutCard": { "mask": "8600 **** **** 7731", "system": "UZCARD", "addedAt": "…" },                  // yoki null
  "phoneVerifiedAt": "…"
}
404 SELLER_NOT_FOUND — bunday sotuvchi yo'q yoki hisob sotuvchi emas
```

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

## 7. `GET /admin/streams` — sahifalar (oqimlar)

```
GET /admin/streams?from&to&affiliateId=U-0001&status=STOPPED&productId=501&search=k7m2&page=1&limit=25
```

| Parametr | Izoh |
|---|---|
| `from`, `to` | kliklar, lidlar, sotuvlar davri (majburiy, ≤ 366 kun) |
| `affiliateId` | bitta sotuvchining sahifalari (kartadagi blok, «Sotuvchi: …» filtri) |
| `status` | `ACTIVE` — ariza qabul qiladi; `STOPPED` — admin, blok yoki firibgarlik qarori bilan; `NO_STOCK` — faol, lekin offer qoldig'i 0 |
| `productId`, `search` | mahsulot; sahifa kodi (qism), sotuvchi ismi yoki telefon raqamlari |

```jsonc
200 {
  "items": [{
    "id": "7001", "code": "k7m2qa", "link": "https://…/k7m2qa",
    "affiliateId": "U-0001", "affiliateName": "Jasur Toshmatov",
    "productId": "501", "productName": "Simsiz quloqchinlar",
    "salePrice": 262000, "markup": 0,
    "status": "ACTIVE",                                                   // ACTIVE | STOPPED
    "stop": { "at": "…", "by": "Akmal Sobirov", "reason": "…", "kind": "ADMIN" },   // ADMIN | BLOCK | FRAUD; faol — null
    "outOfStock": false,
    "integrations": { "postback": true, "metaPixel": true, "capi": true, "tiktokPixel": false },
    "clicks": 500, "leads": 40, "sales": 10,                              // davr bo'yicha; sotuvlar — yetkazilgan
    "createdAt": "…"
  }],
  "total": 3, "page": 1, "limit": 25,
  "counts": { "ALL": 3, "ACTIVE": 3, "STOPPED": 0, "NO_STOCK": 0 }       // affiliateId va productId bo'yicha, holat va qidiruvsiz
}
```

Saralash: yangilari tepada (`createdAt` kamayish), teng bo'lsa — lidlar ko'pi. Hozir backendda admin uchun sahifalar ro'yxati yo'q
(`/affiliate/streams` — faqat sotuvchining o'zi; BE-46 da sahifa kesimi yo'q, FE-22 taklifi `GET /admin/metrics/streams`
ham hali yo'q).

## 8. Sahifani to'xtatish va yoqish

```
POST /admin/streams/{id}/pause    { "reason": "Sifatsiz trafik: …" }
→ 200 sahifa (§7 qatori, status STOPPED, stop.kind ADMIN)
400 VALIDATION_ERROR — reason bo'sh (frontend bunday so'rov yubormaydi)
404 — sahifa topilmadi; 409 STREAM_ALREADY_STOPPED

POST /admin/streams/{id}/resume   { "reason": "…" }
→ 200 sahifa (ACTIVE)
400 — reason bo'sh; 409 STREAM_OWNER_BLOCKED — sotuvchi bloklangan (avval blokdan chiqariladi);
409 STREAM_NOT_STOPPED — sahifa admin tomonidan to'xtatilmagan
```

To'xtatilgan sahifa yangi ariza qabul qilmaydi (landingda «Buyurtma vaqtincha qabul qilinmaydi»), kelgan lidlar
operatorlarda qoladi, sotuvchining boshqa sahifalari ishlaydi. Choralar tarixiga `STOP_STREAM` (`incidentId: null`,
`targetType: STREAM`), auditga `stream.pause` / `stream.resume` (`meta: { reason, code }`, `entityId` — sotuvchi).

## 9. Bloklash va blokdan chiqarish — qo'shimcha maydonlar

Backend `POST /admin/users/{id}/block|unblock` tanasiz ishlaydi (qo'shimcha maydonlar e'tiborsiz qoladi). Taklif:

| Maydon | Endpoint | Izoh |
|---|---|---|
| `reason` (majburiy) | block, unblock | auditga `meta.reason`; kartadagi «Bloklangan · sana · sabab» banneri |
| `rule` | block | buzilgan qoida (`FraudRule`) — auditga `meta.rule` |

Backenddagi hozirgi ta'sir (o'zgarmaydi): bloklashda sotuvchining hamma sahifasi `STOPPED`; blokdan chiqarishda
qayta ochiladi — firibgarlik qarori bilan to'xtatilgani (`fraudStoppedAt`) bundan mustasno. Tasdiq oynasidagi matn shunga
mos: «Bloklashda to'xtagan sahifalar qayta ishlaydi; alohida to'xtatilgan sahifa to'xtaganicha qoladi». Taklif: admin
to'xtatgan sahifa (§8) ham blokdan chiqarishda yopiqligicha qolsin.

## 10. Ogohlantirish (1-qadam) — mavjud API bilan

Alohida endpoint shart emas: frontend `POST /admin/fraud/incidents { rule, affiliateId, reason }` (qo'lda hodisa) va
darhol `POST /admin/fraud/incidents/{id}/decision { action: "WARN", reason }` yuboradi. Shu qoida bo'yicha ochiq hodisa
bo'lsa — 409 (oynada xabar va «Firibgarlik markazida ochish» havolasi). Holat «Ogohlantirilgan» choralar tarixidagi
oxirgi `WARN` dan chiqadi. Taklif: §2/§3 dagi `status` va `sanction` shu qoidani serverda qo'llasin.

## 11. Server bermasa (404) — frontend nima qiladi

| Blok | Kelmasa |
|---|---|
| Ro'yxat (§2) | `/admin/users?role=AFFILIATE` (≤ 1000) + BE-46 + JShShIR arizalari + choralar tarixi brauzerda birlashtiriladi; ostida izoh «Ro'yxat hisoblar, statistika va choralardan yig'ildi…»; balans ustuni «—» (izoh bilan), sahifalar soni ko'rinmaydi, qidiruv sahifa kodini bilmaydi |
| Karta (§3) | `/admin/users/{id}` + JShShIR arizasi (`available` — «Mavjud») + choralar; «Ushlab turilgan», oferta, to'lov kartasi — «server tomonidan hali berilmaydi» |
| Balans yozuvlari (§4) | blok joyida, «Balans yozuvlari server tomonidan hali berilmaydi» |
| Sahifalar (§7) | kartadagi blok va «Sahifalar» bo'limi joyida, «…server tomonidan hali berilmaydi»; bir sotuvchining natijasi — «Hisobot: sotuvchi»da |
| Kalitlar (§6) | blok joyida, «…server tomonidan hali berilmaydi» |
| Ushlash, to'xtatish, kalitni bekor qilish | oynada «Server bu amalni hali qabul qilmaydi» (so'rov 404) |

## 12. Lidlar bloki — `sub1`

Dizayn kartadagi lidlar jadvalida `sub1` ustunini ko'rsatadi; `GET /admin/leads` qatorida `sub1` yo'q. Taklif:
`AdminLeadDto.sub1: string | null` (sahifa havolasidagi `sub1` belgisi). Kelmasa — «—».

## 13. Audit yozuvlari (yangi)

| `action` | `entityType` / `entityId` | `meta` |
|---|---|---|
| `seller.fee.hold` | User / sotuvchi | `reason`, `rule`, `days` |
| `seller.fee.release` | User / sotuvchi | `reason` |
| `stream.pause`, `stream.resume` | User / sotuvchi | `reason`, `code` |
| `seller.api-key.revoke` | User / sotuvchi | `reason`, `key` |
| `user.block` (+ `rule`), `user.unblock` (+ `reason`) | User / sotuvchi | §9 |
