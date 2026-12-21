# FE-46: sotuvchi «Sifat va choralar» va firibgarlik chegaralari auditi — API taklifi

**Holat (backend be908a7):** firibgarlik hodisalari va choralari (BE-35, `apps/lead-service/src/fraud.*`) faqat admin
uchun bor: `GET /admin/fraud/incidents`, `GET /admin/fraud/actions` — ADMIN, SUPERADMIN. Sotuvchi o'z choralarini,
ushlab turilgan haqini va sifat tekshiruvi natijasini ko'radigan endpoint **yo'q** (§1–§3). Sotuvchiga chora xabari
backend dev b0e9ab7 (BE-66) dan beri **bor** — ogohlantirish, sahifani to'xtatish va bloklashda (§4).
Firibgarlik chegaralari kodda (`FRAUD_RULES`, `LEAD_RULES`) — sozlama va uning auditi yo'q (FE-21 taklifi
`docs/api-taklif/fe-21-sozlamalar.md`, bu yerda §5 — audit yozuvi).

Bor va ishlatiladigani: `GET /affiliate/stats?from&to&groupBy=STREAM` (BE-28) va `GET /affiliate/streams` — §3 javobi
kelmasa (404) «Sahifalaringiz sifati» jadvali shulardan, oxirgi 7 kun bo'yicha chiziladi.

**404 da ekran:** sotuvchi sahifasi soxta qator ko'rsatmaydi — «Choralar», «Ushlab turilgan haq» bloklarida «server bu
ro'yxatni hali bermaydi» degan ochiq matn; jazo zinasida joriy qadam ko'rsatilmaydi.

Mock — `src/mocks/handlers/sellerQuality.ts` (manba — FE-21 mock firibgarlik ombori `src/mocks/handlers/fraud.ts`:
admin qarori shu zahoti sotuvchi sahifasida ko'rinadi); frontend — `src/features/sellerQuality/*`,
`src/pages/AffiliateQualityPage/*`. Dizayn: Panel 2 — `sotuvchi-sifat-choralar` (№87), `.planshet`, `.mobil`,
`.holatlar`; xabar — `xabar-sotuvchi` («3 · Choralar»).

Hamma endpoint — faqat **AFFILIATE**, sotuvchi JWT `sub` dan olinadi (so'rovda sotuvchi ID si yo'q — boshqa sotuvchining
choralarini so'rab bo'lmaydi). Xatolar: 401 `UNAUTHENTICATED`, 403 `FORBIDDEN` (boshqa rol), 400 `VALIDATION_ERROR`.

## 1. Choralar — `GET /affiliate/fraud/measures`

```
GET /affiliate/fraud/measures?page=1&limit=50        (AFFILIATE; limit 1–100, aks holda 400; yangisi tepada — createdAt DESC)
→ {
  items: SellerMeasureDto[], total, page, limit, totalPages,
  stage: 0 | 1 | 2 | 3,              — jazo zinasidagi joriy qadam (faol choralar bo'yicha eng yuqorisi; 0 — chora yo'q)
}

SellerMeasureDto = {
  id: string,                        — fraud_action.id
  incidentId: string | null,
  action: 'WARN' | 'STOP_STREAM' | 'HOLD_FEE' | 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'REMOVE_CREATIVE',
  rule: FraudRule | null,            — HOLD_FEE / RELEASE_FEE da ham hodisa qoidasi
  streamId: string | null, streamCode: string | null, productName: string | null,
  leadId: string | null,             — HOLD_FEE / RELEASE_FEE: lid
  creativeName: string | null,       — REMOVE_CREATIVE: o'chirilgan kreativ nomi
  reason: string,                    — admin qarori matni o'zgarishsiz (FE-21 «Sabab va dalil»); telefon raqamlari niqoblangan (****4567)
  evidence: Record<string, number | string>,   — faqat sonlar va vaqt: QUALITY — leads, valid, confirmed, validRate, confirmRate, from, to
  status: 'ACTIVE' | 'DONE' | 'ENDED',         — «Amalda» · «Bajarildi» (keyingi qadam bilan almashgan) · «Tugadi»
  by: 'SYSTEM' | 'ADMIN',            — admin ismi berilmaydi
  createdAt: string, endedAt: string | null,
}
```

- **Ro'yxatga kirmaydi:** `REVIEW_HOLD`, `REVIEW_QUEUE`, `REVIEW_SPAM`, `BLACKLIST` (mijoz telefoni), `REVOKE_BONUS`
  (operator), `DISMISS` (hodisa asossiz — sotuvchiga chora emas).
- **evidence dan olib tashlanadi:** `ip`, `note`, telefon, mijoz ismi, `thresholds` (chegaralar §3 da).
- **status:** `WARN` — keyingi qadam (`STOP_STREAM`, `HOLD_FEE`, `BLOCK_AFFILIATE`) kelguncha `ACTIVE`, keyin `DONE`;
  `STOP_STREAM` — sahifa `STOPPED` ekan `ACTIVE`; `HOLD_FEE` — `finance.fee_hold` `HELD` ekan `ACTIVE`, keyin `ENDED`;
  `RELEASE_FEE` — `ENDED`; `BLOCK_AFFILIATE`, `REMOVE_CREATIVE` — `ACTIVE`.
- **stage:** `BLOCK_AFFILIATE` faol — 3; `HOLD_FEE` faol — 2; `WARN`, `STOP_STREAM`, `REMOVE_CREATIVE` faol — 1; aks
  holda 0. Kelmasa frontend shu qoidani `items` dan o'zi hisoblaydi.
- **REMOVE_CREATIVE** — yangi chora turi (TZ 7 «aldovli reklama → kreativni o'chirish»): hozir `FraudActionType` da yo'q,
  admin kreativni moderatsiyada o'chiradi, firibgarlik tarixiga yozilmaydi. Taklif: `FRAUD_DECISIONS` ga qo'shish yoki
  kreativ o'chirilganda `MISLEADING_AD` hodisasiga `fraud_action` yozish.

Ekranda: jazo zinasi va «Hozir: …», yuqori banner (eng yuqori faol chora), «Choralar — N ta» jadvali, «Tafsilot» oynasi.

## 2. Ushlab turilgan haq — `GET /affiliate/fraud/fee-holds`

```
GET /affiliate/fraud/fee-holds           (AFFILIATE; heldAt DESC, 50 tagacha)
→ {
  items: SellerFeeHoldDto[],
  heldAmount: number,                — HELD lardagi yozilgan haq yig'indisi, so'm (yozilmaganlari qo'shilmaydi)
  heldCount: number,
  maxDays: number,                   — «30 kungacha» (sozlama `fee_hold_max_days`, FE-21 taklifi)
}

SellerFeeHoldDto = {
  leadId: string, streamCode: string | null, productName: string | null,
  rule: FraudRule | null,
  status: 'HELD' | 'RELEASED' | 'CANCELLED',
  amount: number | null,             — so'm; buyurtma yetkazilmaguncha null («hali yozilmagan»)
  delivered: boolean,
  heldAt: string, decidedAt: string | null,
  decidedVia: 'RELEASE_FEE' | 'BLOCK_AFFILIATE' | 'DISMISS' | 'CANCEL' | null,
}
```

Manba — `finance.fee_hold` (lead_id, affiliate_id, status) + summa: shu lid buyurtmasining `ORDER_DELIVERED` jurnalidagi
AFFILIATE yozuvi (yetkazilmagan bo'lsa `null`). Ushlash sababi va admin ismi berilmaydi (sabab — §1 choralarida).

## 3. Sifat tekshiruvi — `GET /affiliate/fraud/quality`

```
GET /affiliate/fraud/quality             (AFFILIATE)
→ {
  lastCheckAt: string | null,        — oxirgi soatlik tekshiruv (`fraud-detector` cron)
  nextCheckAt: string | null,
  thresholds: { minLeads: 50, validPercent: 60, confirmPercent: 25, windowDays: 7, feeHoldMaxDays: 30 },
  items: SellerQualityRowDto[],      — sotuvchining hamma sahifasi (o'chirilmaganlar), id ASC
}

SellerQualityRowDto = {
  streamId: string, code: string, productName: string,
  status: 'ACTIVE' | 'STOPPED',
  createdAt: string,
  from: string,                      — o'lchov boshi: max(hozir − windowDays, shu sahifaga oxirgi ogohlantirish (QUALITY bo'yicha WARN qarori))
  since: 'WINDOW' | 'DECISION',      — DECISION — «11.01, 16:05 dan» (ogohlantirishdan keyin faqat yangi trafik)
  leads: number, valid: number, confirmed: number,   — `detectQuality` dagi sanash bilan bir xil (yaroqli = lid − INVALID − MERGED)
  delivered: number, refused: number,                — «Sotilish» = yetkazilgan / (yetkazilgan + rad)
}
```

Nega kerak: `detectQuality` lidlarni `/affiliate/stats` dan boshqacha sanaydi (tekshiruvdagi lidlar, ogohlantirishdan
keyingi oyna) — ekrandagi son tizim qaror qilgan son bilan bir xil bo'lishi kerak. **Kelmasa (404):** jadval
`GET /affiliate/stats?groupBy=STREAM` (oxirgi 7 kun, Toshkent kunlari) va `GET /affiliate/streams` dan; ustun
ostida «7 kun», tekshiruv vaqti ko'rsatilmaydi, chegaralar — kod qiymatlari (50 lid, 60 %, 25 %).

## 4. Sotuvchiga xabar — `fraud_measure` (backend b0e9ab7, BE-66 — bor)

notification-service `fraud.measure.applied` ni tinglaydi (`lead-messages.controller.ts` `onFraudMeasure`) va
sotuvchiga **kabinet** xabarini yozadi:

```
type: 'fraud_measure'
title: «Ogohlantirish» | «Sahifa to‘xtatildi» | «Hisobingiz bloklandi»
body: chora va sabab, masalan «Sahifa k7m2qa bo‘yicha sizga ogohlantirish berildi. Sabab: …. Takrorlansa sahifa
      to‘xtatilishi mumkin.» (`lead-messages.ts` `fraudMeasureMessage`)
data: { action, streamId, streamCode }   — action: WARN | STOP_STREAM | BLOCK_AFFILIATE; bloklashda sahifa yo'q (null);
      streamCode faqat xavfsiz belgilar (`[A-Za-z0-9_-]{1,32}`), boshqasi — null
```

Xabar faqat `WARN`, `STOP_STREAM`, `BLOCK_AFFILIATE` da keladi; `HOLD_FEE` va `RELEASE_FEE` da sotuvchiga xabar yo'q.
`data` da chora ID si, hodisa, qoida va lid **yo'q** — frontend: qatorda belgi `action` dan, sarlavha «Sahifa
<kod>» (bloklashda — backend sarlavhasi), matn — backend `body`; bosilsa `/affiliate/quality` (chora oynasi ochilmaydi —
`?measure=` qo'yilmaydi). SMS (`fraud_measure_sms`, sahifani to'xtatish va bloklashda) — `FRAUD_MEASURE_SMS=on` bo'lsa,
kabinet ro'yxatiga kirmaydi.

Taklif (qolgani): `data` ga `actionId` qo'shilsa — bosilganda shu chora oynasi ochiladi (`?measure=<id>`).

## 5. Chegara o'zgarishi auditi

FE-21 taklifidagi `PUT /admin/settings/fraud/{key}` va `POST …/{key}/cancel` (faqat SUPERADMIN) `audit_log` ga yozsin
(BE-27 `finance.setting.update` naqshida):

| action | entityType | entityId | meta |
|---|---|---|---|
| `fraud.setting.update` | `FraudSetting` | kalit (`quality_min_valid_percent` …) | `{ before, after, effectiveFrom, comment, ip }` |
| `fraud.setting.cancel` | `FraudSetting` | kalit | `{ value, effectiveFrom, comment, ip }` |

`GET /admin/audit?action=fraud.setting.update` va `?entityType=FraudSetting&entityId=<kalit>` — «Audit jurnali».
Hozir chegaralar kodda: o'zgartirish faqat deploy bilan, audit yo'q.

## 6. Savollar

1. «E’tiroz bildirish» (dizaynda `[TZ’da yo‘q]`, 38-savol) — kim ko'radi, javob muddati; javobgacha tugma va oyna
   ko'rsatilmaydi.
2. Bloklangan sotuvchi kabinetga kiradimi: hozir backend bloklanganni kiritmaydi (401) — «Hisobingiz bloklangan» holati
   faqat kirish ruxsat etilsa ko'rinadi. Yordam kanali (dizaynda `[yordam kanali — TZ’da yo‘q]`) — matnga qo'shilmadi.
3. Ogohlantirish va sahifa to'xtatish muddati (dizaynda `[muddat — TZ’da yo‘q]`) — «Muddat: —».
4. «Oxirgi ogohlantirish» (2-qadamdan keyin keyingisi bloklash) — dizaynda taklif matni; admin haqni ushlaganda
   ko'rsatiladi, tizim avtomatik ushlaganda (o'z buyurtmasi, tekshiruvgacha) ko'rsatilmaydi.
