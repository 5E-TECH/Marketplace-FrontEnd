# Sahifalar «Qo‘ng‘iroqlar»: operator qo‘ng‘iroqlari, operator statistikasi, admin yozuvlari — API va taklif

**Holat:** uchala sahifa backend `dev` be908a7 dagi endpointlar bilan ishlaydi (§0). Dizayndagi qolgan bloklar uchun
taklif parametr, maydon va endpointlar (§1–§4). Mock — `src/mocks/handlers/operatorCalls.ts`,
`src/mocks/handlers/supervisor.ts`, `src/mocks/handlers/admin.ts`. Taklif yo'q bo'lsa sahifa buzilmaydi: blok joyida
qoladi, qiymat «—» yoki «serverda hali yo'q» izohi.

Dizayn: `operator-qongiroqlarim` (№105), `operator-statistikam` (№106), `admin-yozuvlar` (№163) — har biri
`.planshet`, `.mobil`, `.holatlar` bilan. Qoidalar: TEL-3 (har suhbatda yozuv), TEL-6 (tinglash auditda), TEL-7
(operator faqat o'zinikini tinglaydi, yuklab olish faqat admin).

## 0. Ishlatilgan endpointlar (backendda bor)

| Sahifa | Amal | Yo'l | Izoh |
|---|---|---|---|
| `/operator/calls` | Ro'yxat, «Hammasi» soni | `GET /operator/calls?from&to&recording&page&limit` | BE-15; operatorga `operatorId` majburan o'zi |
| `/operator/calls` | «Javobsiz» (zaxira) | `GET /operator/calls?recording=NONE` | `answered` taklifi rad etilsa |
| `/operator/calls` | Natija, izoh, keyingi qo'ng'iroq | `GET /operator/attempts?from&to&limit=100` | `call.id` bo'yicha qatorga qo'shiladi |
| `/operator/calls` | Tinglash | `POST /calls/{id}/recording-link {mode: LISTEN}` | boshqa operatorniki — 403 `NOT_OWNER`, audit `call.recording.denied` |
| `/operator/stats` | Bugun va davr | `GET /operator/stats?from&to` | BE-25/BE-45: `attempts, confirmed, approveRate, saleRate, firstCallMedianMinutes, upsellRate, upsellBonus, upsellBonusCount, upsellBonusCancelled` |
| `/operator/stats` | Natijalar taqsimoti, lidlar | `GET /operator/attempts?from&to&limit=100` | bugun |
| `/admin/recordings` | Ro'yxat, tablar, filtrlar | `GET /calls` | FE-11 (nazoratchi «Yozuvlar») bilan bir xil |
| `/admin/recordings` | Tinglash | `POST /calls/{id}/recording-link {mode: LISTEN}` | audit `call.recording.listen` |
| `/admin/recordings` | Yuklab olish | `POST /calls/{id}/recording-link {mode: DOWNLOAD}` → `GET /call-recordings/{token}` | faqat ADMIN/SUPERADMIN; audit `call.recording.download` |
| `/admin/recordings` | Operator filtri | `GET /admin/users?roles=OPERATOR_LEAD` | `queue-summary` adminga yopiq |
| `/admin/recordings` | «Yozuv tarixi» | `GET /admin/audit?entityType=Call&entityId={id}` | `actorName`, `meta.role`, `createdAt`; `listen` + `play` bitta qator |
| `/admin/recordings` | Nizoli deb belgilash | `POST /calls/{id}/dispute` | FE-11 §6.1 taklifi |

## 1. `GET /operator/calls` — taklif parametrlar va maydonlar

Dizayndagi tablar «Suhbat bo‘lgan» / «Javobsiz», «Natija», «Mahsulot» filtrlari va qidiruv uchun:

| Parametr | Qiymat | Ma'nosi |
|---|---|---|
| `answered` | `true` / `false` | `answeredAt` bor / yo'q. `recording=NONE` yetmaydi: javobsiz qo'ng'iroqning ham yozuvi bo'lishi mumkin (READY) |
| `result` | `CONFIRMED` / `REJECTED` / `INVALID` / `CALLBACK` | urinish natijasi (FE-11 `result` bilan bir xil) |
| `productId` | string | lid mahsuloti |
| `search` | string | lid raqami (`L-1230`) yoki mijoz ismi |

Javobga: `facets.products: [{id, name}]` — davrdagi mahsulotlar (filtr variantlari); har qatorga `productId`,
`productName`, `outcome`, `rejectReason`, `nextAttemptAt`, `comment` (hozir `/operator/attempts` dan olinadi).

Taklif parametr rad etilsa (400 `forbidNonWhitelisted`): «Javobsiz» — `recording=NONE`, «Suhbat bo‘lgan» — davrning
oxirgi 100 qo'ng'irog'idan (`answeredAt` bor) va «faqat oxirgi 100 tasi» izohi; natija/mahsulot/qidiruv — bo'sh
ro'yxat va «serverda hali yo'q» xabari.

## 2. `GET /operator/stats/days?from&to` — taklif endpoint

Operatorning o'zi, kunlar bo'yicha (1–31 kun, Toshkent). FE-21 `GET /supervisor/operators/{id}/stats` bilan bir xil
shakl:

```json
{ "days": [ { "date": "2027-01-14", "workday": true, "attempts": 38, "confirmed": 9, "valid": 22,
  "approveRate": 41, "firstCallMedianMinutes": 4, "received": 0, "refused": 0, "open": 9, "saleRate": null } ] }
```

Yo'q bo'lsa (404/405): har kun uchun `GET /operator/stats?from=kun&to=kun` (urinish, tasdiq, foizlar, median);
sanoqlar «—», jadval ostida izoh.

## 3. `GET /operator/stats` — taklif maydonlar

Backend ichida hisoblaydi, lekin javobga chiqarmaydi:

| Maydon | Ma'nosi |
|---|---|
| `leads` | davrda ishlangan lidlar |
| `validLeads` | yaroqli lidlar (tasdiq foizining maxraji) |
| `delivered` | mijoz olgan buyurtmalar |
| `refused` | mijoz olmagan (qaytgan) buyurtmalar |
| `upsellBonusCancellations[]` | `{orderId, confirmedAt, cancelledAt, reason: RETURNED/FAKE_CONFIRM, decidedBy, amount}` — «Qaytarib olindi» oynasi |
| `salesBonus` | BE-51 (14-qoida) sotuv bonusi, so‘m: davrda tasdiqlagan operatorga (`lead.confirmed_by`) — «Bonus» katagi |

`upsellBonusCancelled > 0` bo'lsa «Qaytarib olindi: N so‘m» va «Batafsil» — ro'yxat kelmasa oynada umumiy summa va izoh.

FE-31: «Bonus» katagi — `salesBonus`; maydon kelmaguncha «— so‘m» va «hali hisoblanmaydi» (taxta). Upsell bonusi
(`upsellBonus`, `upsellBonusCount` — tovar soni) Upsell katagi izohida: «bonus 20 000 so‘m · 2 ta tovar».

Tasdiq foizi izohidagi maxraj («9 / 22 yaroqli lid») faqat `Math.round(confirmed * 100 / maxraj) === approveRate`
bo'lsa ko'rsatiladi — sahifa urinishlardan hisoblagan yaroqli lid backend `worked` dan farq qilsa izohda boshqa son
chiqmaydi. `validLeads` (= `worked`) javobga qo'shilsa izoh doim aniq bo'ladi.

## 4. Admin yozuvlari — taklif

### 4.1. Yuklab olish sababi — `POST /calls/{id}/recording-link {mode: DOWNLOAD, reason}`

`reason` (majburiy admin uchun, 3–500 belgi) audit `call.recording.download` ning `meta.reason` iga yoziladi
(«kim, qachon, nima uchun»). Backend maydonni bilmasa (400 «property reason should not exist») — so'rov sababsiz qayta
yuboriladi, fayl baribir yuklanadi.

### 4.2. Nizoni yopish — `POST /calls/{id}/dispute/close` (yangi endpoint)

```json
{ "resolution": "Mijoz yozuvni eshitdi, e’tiroz qaytarib olindi" }
```

Faqat ADMIN/SUPERADMIN. `dispute` → `null`, `keptUntil` → `requestedAt + 90 kun`; audit
`call.recording.dispute.close` (`meta.resolution`). Javob — yangilangan `CallDto`. Xatolar: 400 `resolution`,
404, 409 `NOT_DISPUTED`. Yo'q bo'lsa (404/405) oynada «Nizoni yopish serverda hali yo'q» — belgi turibdi.

### 4.3. Audit yozuvlari

«Yozuv tarixi» uchun `call.recording.dispute` va `call.recording.dispute.close` ham `entityType: Call` bilan yozilsin;
muddati tugab o'chirilgan yozuv — `call.recording.expire` (tizim, `actorName: null`).
