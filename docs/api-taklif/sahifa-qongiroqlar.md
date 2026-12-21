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
| `/operator/stats` | Bugun va davr | `GET /operator/stats?from&to` | BE-25/BE-45/BE-51 (dev b0e9ab7): `attempts, confirmed, approveRate, saleRate, firstCallMedianMinutes, upsellRate, upsellBonus, upsellBonusCount, upsellBonusCancelled, salesBonus, salesBonusCount, salesBonusCancelled, bonusCancellations[]` |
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

BE-51 (dev b0e9ab7) dan beri backendda bor (taklif emas):
- `salesBonus`, `salesBonusCount`, `salesBonusCancelled` — sotuv bonusi (14-qoida, `lead.confirmed_by`), doim son:
  davrda yozilganlar minus davrda bekor qilinganlar (manfiy bo'lishi mumkin). «Bonus» katagi — `salesBonus`; davrda
  bonus yozilmagan va bekor qilinmagan bo'lsa (uchala son 0) — «— so‘m» va «mijoz buyurtmani olganda yoziladi» (taxta
  sukut holati).
- `bonusCancellations[]` — `{kind: SALE/UPSELL, leadId, orderId, amount, confirmedAt, cancelledAt, reason:
  RETURNED/FRAUD, rule, decidedBy}`, yangisi birinchi, ko'pi bilan 100. «Qaytarib olindi: N ta buyurtma» (turli
  `leadId`) va «Batafsil» oynasi: bir lidning bir qarordagi sotuv va upsell bonuslari bitta blokda, summa qo'shiladi;
  `FRAUD` da sabab — `rule` nomi («Soxta tasdiq» va boshqalar), `decidedBy` — admin; `RETURNED` da «Tizim».

Upsell bonusi (`upsellBonus`, `upsellBonusCount` — tovar soni) Upsell katagi izohida: «bonus 20 000 so‘m · 2 ta tovar».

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

## 5. FE-34 — admin yozuvlari karta bo'yicha: backend (dev be908a7) va taklif

Lokal real backend (dev be908a7, soxta telefoniya provayderi bilan haqiqiy qo'ng'iroqlar) da 2026-12-18 tekshirildi. Kartadagi har talab:

| Karta talabi | Backendda | Frontend |
|---|---|---|
| Filtr: operator | `GET /calls?operatorId` | xodimlar ro'yxatidan (`GET /admin/users?roles=OPERATOR_LEAD`) |
| Filtr: sana | `from`, `to` (Toshkent kuni) | «Davr»: bugun, kecha, 7 kun, 30 kun, barchasi |
| Filtr: lid | `leadId` (musbat son; «L-83» — 400) | qidiruvga «L-1276» yoki «1276» yozilsa — `leadId=1276`; topilmasa «Filtrlarni tozalash» (operator va davr) |
| Filtr: «yozuvsiz» | `recording=MISSING` (TEL-3: suhbat bo'lgan, yozuv kutish muddatidan keyin ham kelmagan yoki hodisa umuman kelmagan) | «Yozuvsiz» tabi; qator qizil (xato qatori) |
| Filtr: natija, ism bo'yicha qidiruv | **yo'q** — `result`, `search` → 400 «property … should not exist» | ro'yxat bo'sh va «serverda hali yoqilmagan» izohi (filtrsiz ro'yxat filtrlangandek ko'rsatilmaydi) |
| Tinglash | `POST /calls/{id}/recording-link {}` → audit `call.recording.listen`; fayl so'rovi → `call.recording.play` (`meta.mode: LISTEN`) | har tanlangan yozuv — yangi havola; «Yozuv tarixi» da bitta «Tingladi» |
| Yuklab olish | `{mode: DOWNLOAD}` — faqat ADMIN, SUPERADMIN → audit `call.recording.download` (+ fayl so'rovi `call.recording.play`, `meta.mode: DOWNLOAD`); SUPERVISOR, OPERATOR — 403 «Yozuvni yuklab olish faqat admin uchun» va `call.recording.denied` (`DOWNLOAD_FORBIDDEN`) | tugma faqat admin sahifasida; «Yozuv tarixi» da `play` (DOWNLOAD) «Tingladi» deb ko'rsatilmaydi |
| Yuklab olish sababi | **yo'q** — `reason` → 400 | so'rov sababsiz qayta yuboriladi, fayl yuklanadi; xabarda «sabab saqlanmadi» deyiladi (§4.1) |
| Nizo belgisi va izohi | **yo'q** — `POST /calls/{id}/dispute` → 404 «Cannot POST» (BE-52, EQ-02 to'sig'i) | oyna ochiladi, saqlashda «Nizoli belgisi serverda hali yoqilmagan»; muddat 90 kunligicha qoladi (soxta 1 yil ko'rsatilmaydi) |
| Saqlash muddati | **yo'q** — `LeadCallDto` da muddat maydoni yo'q | qo'ng'iroq vaqti + 90 kun («14.04.2027 gacha saqlanadi (90 kun)») |

### 5.1. BE-52 uchun aniq shakl (frontend shu bilan ishlaydi, mock — `src/mocks/handlers/supervisor.ts`)

1. `LeadCallDto` ga: `keptUntil: string | null` (ISO; BE-52 dagi `retain_until`; frontend `retainUntil` nomini ham
   o'qiydi), `dispute: {at, by, reason, kind} | null` (`by` — to'liq ism). Yozuvsiz qo'ng'iroqda `keptUntil: null`.
2. `POST /calls/{id}/dispute {kind, reason}` — ADMIN, SUPERADMIN (BE-52 «nizo qo'yish (ADMIN)»; nazoratchi ham
   belgilasinmi — FE-11 §6, egasi qarori; ruxsat bo'lmasa 403 — oynada server xabari). `kind`:
   `CUSTOMER_COMPLAINT | FRAUD_CHECK | WRONG_INFO | CONDUCT | OTHER`, `reason` 3–500 belgi. `keptUntil` =
   `requestedAt + 1 yil`. Yozuv tayyor emas — 409 `RECORDING_NOT_READY`. Audit `call.recording.dispute`
   `{kind, reason, keptUntil}`. Javob — yangilangan `LeadCallDto`.
3. `POST /calls/{id}/dispute/close {resolution}` — ADMIN, SUPERADMIN; `dispute: null`, `keptUntil` =
   `requestedAt + recording_retention_days`; 409 `NOT_DISPUTED`; audit `call.recording.dispute.close` (§4.2).
4. `GET /calls?disputed=true` va sahifa javobida `disputedCount` — «Nizoli» tabi va soni.
5. Muddat sozlamasi (`recording_retention_days`, sukut 90) o'zgarsa — «Saqlash va ruxsat» kartasidagi «90 kun» matni
   sozlamadan o'qilishi uchun `GET /admin/settings/telephony` javobida `recordingRetentionDays` bo'lsin.
6. Muddati o'tib o'chirilgan yozuv — audit `call.recording.expire` (tizim, `actorName: null`), qo'ng'iroq ro'yxatda
   qoladi («O‘chirilgan»).
