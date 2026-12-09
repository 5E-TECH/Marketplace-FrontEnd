# FE-21: «Firibgarlik markazi» va «Ushlab turilgan haqlar» — API taklifi

**Holat:** hodisalar va choralar uchun backend (BE-35, `apps/lead-service/src/fraud.*`) **bor**: 5 ta endpoint
(§1). Ular faqat id beradi — sotuvchi, sahifa, mahsulot, operator va admin nomlari, ro'yxat sonlari, oxirgi
tekshiruv vaqti, yopilgan hodisa qarori yo'q. Shuning uchun frontend kelmagan maydonlarni o'zi topadi (§2–§4,
«Kelmasa» ustuni) — real backendda sahifa ishlaydi, faqat so'rovlar ko'payadi. **Ushlab turilgan haqlar** ro'yxati
(`finance.fee_hold`) uchun endpoint **yo'q** (§5): kelmasa (404) ro'yxat choralar tarixidagi `HOLD_FEE` /
`RELEASE_FEE` / `BLOCK_AFFILIATE` dan yig'iladi, summa «yozilmagan» ko'rinadi, ro'yxat sarlavhasida
«[taklif: ro‘yxat API si yo‘q]». Bitta haqni bekor qilish (§6) backendda yo'q — hozir haq faqat sotuvchini
bloklash bilan bekor bo'ladi; tugma bosilsa (404) shu haqida xabar chiqadi.

Mock — `src/mocks/handlers/fraud.ts` + `src/mocks/fixtures/fraud.ts` (namuna sanasi 14.01.2027, 14:37; e2e
holatlari: `mockFraudFailures` — `blockIdentity` (502), `notApplicable` (400), `incidents` / `incident` / `actions`
/ `holds` (500); `closeMockIncident` (409), `clearMockFraud` (bo'sh), `setMockFraudNow` (28-kun, 31-kun)).
Frontend — `src/features/adminFraud/*`, sahifalar `src/pages/AdminFraudPage/*`, `src/pages/AdminFeeHoldsPage/*`.

Dizayn: Panel 1 — `admin-firibgarlik` (№174) va `admin-ushlangan-haqlar` (№176), `.planshet`, `.mobil`, `.holatlar`.

## 1. Ishlatilgan endpointlar

| Endpoint | Holat | Ekranda |
|---|---|---|
| `GET /admin/fraud/incidents?state&rule&from&to&page&limit` | bor | ro'yxat, tab sonlari (`total`, `open`) |
| `GET /admin/fraud/incidents/{id}` | bor | hodisa: dalil, choralar, qaror |
| `POST /admin/fraud/incidents` `{rule, affiliateId?, streamId?, leadId?, operatorId?, reason}` | bor | «Hodisa ochish»; 409 — «#id hodisani ochish» |
| `POST /admin/fraud/incidents/{id}/decision` `{action, reason}` | bor | qaror; «Asossiz» (`DISMISS`); haqni qo'yib yuborish (`RELEASE_FEE`) |
| `GET /admin/fraud/actions?by&affiliateId&from&to&page&limit` | bor | «Choralar tarixi», «Kim:», jazo zinasi |
| `GET /admin/metrics?from&to&groupBy=DAY\|AFFILIATE\|OPERATOR` | bor | «Taqqoslash uchun — platforma», «Ilhom B., 7 kun», soxta tasdiq dalili |
| `GET /admin/users/{id}`, `GET /admin/users?role=AFFILIATE\|OPERATOR` | bor | nomlar (taklif maydonlari kelmasa), «Hodisa ochish» obyekt ro'yxati |
| `GET /admin/leads/{id}` | bor | SELF_ORDER lid mahsuloti (`productName` kelmasa) |
| `GET /admin/fraud/fee-holds`, `GET /admin/fraud/fee-holds/{leadId}` | **taklif** (§5) | «Ushlab turilgan haqlar», bo'lim tabi soni |
| `POST /admin/fraud/fee-holds/{leadId}/cancel` | **taklif** (§6) | «Haqni bekor qilish» |

Xatolar: 409 `FRAUD_INCIDENT_CLOSED` — «Bu hodisa allaqachon yopilgan.» (vaqt yangilangan hodisadan); 400
`FRAUD_ACTION_NOT_APPLICABLE` — «Bu chora shu hodisaga mos emas.» + server matni; `BLOCK_AFFILIATE` da 502 —
«Qaror yozildi va sahifalar to‘xtatildi, lekin akkaunt bloklanmadi.» + «Foydalanuvchilar» havolasi.

## 2. Hodisa — `FraudIncidentDto` ga maydonlar (taklif)

| Maydon | Turi | Nima uchun | Kelmasa |
|---|---|---|---|
| `affiliateName` | string \| null | «Diyor S.» — ro'yxat, sarlavha, oynalar | `GET /admin/users/{affiliateId}` (ism qisqartiriladi) |
| `streamCode` | string \| null | «sahifa m5t8kd», STOP oynasi sarlavhasi | QUALITY `summary` dan («Sahifa m5t8kd: …»), oxiri `#streamId` |
| `productName` | string \| null | «Elektr choynak», «L-1242 · Bolalar termos shishasi» | SELF_ORDER — `GET /admin/leads/{leadId}`; boshqa — «—» |
| `operatorName` | string \| null | FAKE_CONFIRM «Temur K.» | `GET /admin/users/{operatorId}` |
| `detectedByName`, `closedByName` | string \| null | «Qo‘lda ochdi: Nodira K.», «Kim» | `GET /admin/users/{id}` |
| `feeHeld` | boolean | holat «Haq ushlab turildi», «Haqni qo‘yib yuborish» varianti | hodisa choralaridagi oxirgi `HOLD_FEE`/`RELEASE_FEE`; ro'yxatda — tizim ochgan SELF_ORDER |
| `decision` | `{action, reason, actorId, actorName, at}` \| null | yopilgan hodisa «Qaror — faqat o‘qish», ro'yxatda «Ogohlantirish · Nodira K.» | detail `actions[]` dagi admin chorasi; ro'yxatda faqat holat |
| `affiliateStreams` | string[] | BLOCK oynasi «Hamma sahifasi to‘xtaydi (1 ta: m5t8kd)» | sahifa kodi bitta deb olinadi |
| `affiliateHeldAmount` | number \| null | BLOCK oynasi «Diyor S.da hozir 0 so‘m» | qator ko'rsatilmaydi |

## 3. Ro'yxat — `FraudIncidentPageDto` ga (taklif)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `counts {open, closed, all}` (joriy `rule/from/to` bilan) | «Ochiq 5 · Yopilgan 3 · Hammasi 8» | har holat uchun `limit=1` so'rov (`total`) |
| `countsByRule {QUALITY: n, …, BLACKLIST: n}` (7 kun) | qoidalar jadvali «7 kunda» | 7 kunlik ro'yxat (`limit=100`) va choralar (`BLACKLIST`) dan sanaladi |
| `lastCheckAt` (ISO) | «Tekshiruv har soatda · oxirgisi 14:20» | joriy soat boshi + «[taklif: vaqt API da yo‘q]» |

SPAM_IP `evidence` ga: `firstAt`, `lastAt` («12:31–12:40»), `devices` («2 ta»), yopilganda `queued`, `confirmed`
(«navbatga qo‘yildi — 4 tasi tasdiqlandi»). Kelmasa — `windowMinutes` dan oraliq, qolgani «—».

`GET /admin/metrics` `groupBy=OPERATOR` qatoriga `worked` (yakunlangan buyurtmalar) — «Sotilish, 7 kun 58% · 11 / 19
yakunlangan». Kelmasa — `delivered + refused`.

## 4. Choralar tarixi — `FraudActionDto` ga (taklif)

| Maydon | Nima uchun | Kelmasa |
|---|---|---|
| `actorName` | «Kim» ustuni «Nodira K.» | `GET /admin/users/{actorId}`; `null` — «Tizim» |
| `affiliateName` | «Kimga» «Diyor S.» | `GET /admin/users/{affiliateId}` |
| `streamCode` | «sahifa m5t8kd» | `target` (STREAM id) yoki hodisa ma'lumoti |
| `targetName` | qora ro'yxat «Gulchehra · mijoz» | «mijoz» |
| `rule` (`HOLD_FEE`, `RELEASE_FEE` da ham) | «Qoida» ustuni | hodisa xaritasidan, yo'q bo'lsa «Sotuvchining o‘z buyurtmasi» |

`FraudActionQueryDto` ga `action` filtri (haqlar ro'yxatini choralardan yig'ishda faqat kerakli turlar).

## 5. Ushlab turilgan haqlar — `GET /admin/fraud/fee-holds` (taklif)

```
GET /admin/fraud/fee-holds?status=HELD|RELEASED|CANCELLED&rule=<FraudRule>&from=YYYY-MM-DD&to=YYYY-MM-DD&search=<lid yoki sotuvchi>&page=1&limit=50
    (ADMIN, SUPERADMIN; yangisi tepada — heldAt DESC)
→ { items: FeeHoldDto[], total, page, limit, totalPages, counts: FeeHoldCountsDto }

GET /admin/fraud/fee-holds/{leadId} → FeeHoldDto   (404 — haq yo'q)

FeeHoldDto = {
  leadId: string,
  affiliateId: string | null, affiliateName: string | null,
  streamId: string | null, streamCode: string | null, productName: string | null,
  rule: FraudRule | null,            — ushlagan hodisa qoidasi
  incidentId: string | null,         — «Hodisani ochish» va qo'yib yuborish shu hodisa orqali
  status: 'HELD' | 'RELEASED' | 'CANCELLED',
  reason: string,                    — ushlash sababi (dalil)
  heldAt: string, heldBy: string | null, heldByName: string | null,          — null — tizim qoidasi
  decidedAt: string | null, decidedBy: string | null, decidedByName: string | null,
  decidedVia: 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'CANCEL' | 'DISMISS' | null,
  decisionReason: string | null,
  amount: number | null,             — so'm; buyurtma yetkazilmaguncha null («yozilmagan»)
  delivered: boolean,
}

FeeHoldCountsDto = {
  held: number, heldAmount: number | null,                  — «Ushlab turilgan 1 lid»
  releasedWeek: number,                                     — «Qo‘yib yuborilgan 0 · 7 kunda»
  cancelled: number, cancelledAmount: number | null,        — «Bekor qilingan 58 000 so‘m»
  lastCancelled: { affiliateId, affiliateName, decidedAt, decidedVia } | null,   — «Bobur Y. · bloklashda, 12.01»
  overdue: number,                                          — 30 kundan ortiq ushlanganlar (ogohlantirish)
}
```

Manba — `finance.fee_hold` + lid/sotuvchi nomlari. «Muddat» («1-kun · 30 kungacha», 28-kun «2 kun qoldi», 31-kun
«30 kun o‘tdi — qaror kerak») frontendda `heldAt` dan Toshkent kunlari bilan hisoblanadi; 30 kunlik avtomatik qaytarish
yo'q (ega 2026-11-18). **Kelmasa (404):** `GET /admin/fraud/actions` (3 sahifa × 100) dan `holdsFromActions`: `HOLD_FEE`
→ ushlangan, keyingi `RELEASE_FEE` → qo'yib yuborildi («Asossiz: …» — `DISMISS`), sotuvchini bloklash → bekor
qilindi; summa `null`, qoida noma'lum bo'lsa — sabab matni.

**Qo'yib yuborish** — mavjud `POST /admin/fraud/incidents/{incidentId}/decision {action: 'RELEASE_FEE', reason}`
(`incidentId` — haqni ushlagan hodisa). 409 — «Hodisa allaqachon yopilgan — boshqa admin qaror qildi.», 400
`FRAUD_ACTION_NOT_APPLICABLE` — «Bu haqni endi qo‘yib yuborib bo‘lmaydi — holati o‘zgargan.»; ikkalasida ro'yxat
yangilanadi. Toast «L-1242 haqi qo‘yib yuborildi» «Hodisa yopildi. Ilhom B.ga xabar yuborildi.» — lekin backend
`RELEASE_FEE` da sotuvchiga xabar yubormaydi (§7).

## 6. Bitta haqni bekor qilish — `POST /admin/fraud/fee-holds/{leadId}/cancel` (taklif)

```
POST /admin/fraud/fee-holds/{leadId}/cancel   { reason: string (1–500) }   (ADMIN, SUPERADMIN)
→ FeeHoldDto (status CANCELLED, decidedVia 'CANCEL')
400 — sabab bo'sh; 404 — haq yo'q; 409 — haq bo'yicha qaror allaqachon qilingan
```

Natija: `finance.fee_hold` CANCELLED (yakuniy, HOLD da qoladi — moliya qo'lda hal qiladi), `fraud_action` ga yozuv
(taklif: yangi `CANCEL_FEE` turi yoki `FRAUD_DECISIONS` ga `CANCEL_FEE`), audit. Hodisa yopilsinmi — [savol].
Kelmasa (404, ro'yxat choralardan yig'ilgan): «Haqni alohida bekor qilish hali serverda yo‘q [taklif] — hozir haq
faqat sotuvchini bloklash bilan bekor bo‘ladi.»

## 7. Xabarlar

`RELEASE_FEE` da ham `fraud.measure.applied` (sotuvchiga xabar); notification-service hozir bu hodisani tinglamaydi —
dizayndagi «…ga xabar yuborildi» matnlari shunga bog'liq [savol].

## 8. Savollar

1. «Qora ro‘yxat» tabi (№175 chizilmagan) — hozir ko'rinadi, lekin o'chirilgan («Tez orada»).
2. WARN, RELEASE_FEE, HOLD_FEE, REVOKE_BONUS — tasdiq oynasisiz yuboriladi (faqat STOP va BLOCK chizilgan).
3. MISLEADING_AD, CUSTOMER_THEFT, COURIER_CASH choralari chizilmagan — hodisa obyektlariga mos hammasi ko'rsatiladi.
4. «Boshqaruv paneli» (dizayn) sahifasi yo'q — havola bosh sahifaga (`/`); «Operatorlar hisoboti» — `/admin/users`.
5. «Sotuvchi kartasi» — `/admin/users/{id}` (FE-15); sotuvchilar sahifasi hali yo'q.
6. Bitta haqni bekor qilishda hodisa yopiladimi; 30 kundan keyin nima bo'ladi.
7. Zinadagi o'rni «[egaga savol, E 6]», «ko‘p» va «ancha» chegaralari TZ'da yo'q — matnda qavsda qoldi.
