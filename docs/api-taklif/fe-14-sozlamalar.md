# FE-14: Sozlamalar (ADM-2) — yetkazish, Elchi tarifi, narx, pul va lid qoidalari — API taklifi

**Holat (backend b0e9ab7, 2026-12-20):** §1–§3 backendda bor (BE-25), §4 — BE-48 (13 kalit, 9-qoida kaliti
`finished_order_new_lead` — BE-50). Hamma yozishda izoh (`comment`, 3–500) majburiy (BE-27 QA), faqat kelgusi tarifni
bekor qilishda ixtiyoriy. Hali yo'q: §5 kalitlari, §4 dagi `duplicate_window_days`, `rejected_reopen_days`,
`no_answer_sms_attempt` (ekranda «tizimda belgilangan» deb faqat o'qish), moliya sozlamasi qiymatida ism va izoh
(tarix audit jurnalidan). Eski backend (prod hozir) uchun 404 zaxira yo'llari qoldi.

Mock — `src/mocks/handlers/platformSettings.ts`, holat `src/mocks/settingsStore.ts` — b0e9ab7 dagidek (xabarlar,
status kodlari, `message[]` + `details[]`). Cookie: `mockSettingsApi=old` — eski backend be908a7 (lid qoidalari,
rejalashtirish, ta'sir hisobi va kelgusi tarifni tuzatish 404, `scheduled` yo'q, `effectiveFrom` → 400);
`mockSettings` = `error` | `slow` | `saveError`. Frontend — `src/features/platformSettings/*`, sahifalar
`src/pages/AdminSettingsPage/platform/*`.

Dizayn: Panel 2 — `superadmin-sozlama-narx`, `superadmin-sozlama-qoidalar`, `admin-yetkazish`, `admin-narx`
(FE-13); Panel 1 — `umumiy-ozgarishlar-tarixi`, `operator-buyurtma-formasi`.

## 0. Ishlatilgan mavjud endpointlar

| Endpoint | Rol | Ekranda |
| --- | --- | --- |
| `GET /admin/pricing/policy` | ADMIN, SUPERADMIN | Narx kalkulyatori, ustama chegarasi, yetkazish rejimi va summasi |
| `PUT /admin/pricing/policy` | SUPERADMIN | O'zgartirish (izoh majburiy 3–500); NRX-8 serverda (400) |
| `GET /admin/pricing/elchi-tariffs` | ADMIN, FINANCE, SUPERADMIN | Elchi tarifi: amaldagi, kelgusi, tarix |
| `POST /admin/pricing/elchi-tariffs` | SUPERADMIN | Yangi tarif `effectiveFrom` bilan (TC3) |
| `GET /admin/finance/settings` | ADMIN, FINANCE, SUPERADMIN | Rad to'lovi, minimal yechish |
| `PUT /admin/finance/settings/{key}` | SUPERADMIN | Qiymat, `effectiveFrom?`, izoh majburiy (TC5) |
| `POST /admin/finance/settings/{key}/cancel` | SUPERADMIN | Rejalashtirilganni bekor qilish (izoh majburiy) |
| `GET /admin/audit?entityType=…&entityId=…` | ADMIN, SUPERADMIN | Tarix: `PricePolicy/GLOBAL`, `ElchiTariff`, `FinanceSetting`, `LeadSetting` |

Admin (ADMIN) hamma bo'limni ko'radi, o'zgartira olmaydi — backend `PUT/POST` ni faqat SUPERADMIN ga beradi.
**Savol:** `admin-yetkazish` dizaynida Admin (Nodira K.) yetkazish ko'rinishini o'zgartiradi, backend esa
`PUT /admin/pricing/policy` ni faqat SUPERADMIN ga ochgan. Ekran backendga amal qiladi (Admin — faqat ko'rish).
Admin ham o'zgartirishi kerak bo'lsa — `deliveryMode`, `visibleCenter`, `visibleAddress` uchun ADMIN ga ruxsat.

## 1. Narx sozlamasini rejalashtirish (taklif, BE-09 kengaytmasi)

Kartada har sozlama «kuchga kirish vaqti bilan». Hozir `PUT /admin/pricing/policy` darhol yozadi.

```
PUT /admin/pricing/policy            (SUPERADMIN)
  + effectiveFrom?: string (ISO, kelajak)  — berilsa, qiymat shu paytdan kuchga kiradi

GET /admin/pricing/policy
  + scheduled: PolicyScheduledDto[]        — eng yaqini birinchi; bo'sh ro'yxat ham bo'lishi mumkin

PolicyScheduledDto = {
  values: Partial<PolicyValues>,  — faqat o'zgargan maydonlar
  effectiveFrom: string,
  changedBy: string | null, changedByName?: string | null, comment?: string | null, createdAt?: string | null
}

POST /admin/pricing/policy/scheduled/cancel   (SUPERADMIN)
  { effectiveFrom: string, comment: string (3–500) }   → 204; topilmasa yoki kuchga kirgan bo'lsa 404
  audit: pricing.policy.cancel, entity PricePolicy/GLOBAL, meta { cancelled, effectiveFrom, comment }
```

NRX-8 tekshiruvi rejalashtirilgan qiymatga ham — shu paytdagi Elchi tarifi bilan.
**404 / `scheduled` yo'q bo'lsa:** saqlash oynasida faqat «Darhol» (izoh bilan), «Belgilangan vaqtda» o'chiq.

## 2. Ta'sir hisobi (taklif) — `POST /admin/pricing/policy/preview`

Narx kalkulyatorida «Ta’sir» jadvali (nazorat jadvalining 5 qatori), «Misol» kartasi, yetkazish sahifasida
rejimlar jadvali va yashirilgan qism, pul qoidalarida «262 000 → 287 000» — hammasi serverda hisoblanadi
(ekranda formula takrorlanmaydi). Tahrirdagi qiymatlar saqlanmaydi.

```
POST /admin/pricing/policy/preview   (ADMIN, FINANCE, SUPERADMIN)
{
  params?: Partial<PolicyValues>,          — global ustiga (tahrirdagi qiymatlar)
  samples: [{ basePrice, affiliateFee?, weightGrams?, deliveryMode? }]   — 1–20 ta
}
→ { items: [{
    basePrice, affiliateFee, weightGrams, deliveryMode,
    calculation: { recommended, recommendedBase, breakevenBase, hardFloorBase, platformSharePercent,
                   delivery: { tariffCenter, tariffAddress, visibleCenter, visibleAddress, hidden, hiddenPriceAdd },
                   maxSalePrice },                — ustama chegarasi bilan eng yuqori narx (tavsiya narxdan)
    evaluation: { split, platformResult70, platformResult100 },
    modes: [{ mode, goodsPrice, delivery, customerTotal, platformResult70, platformResult100 }]
  }] }
```

`affiliateFee` berilmasa — tavsiya (reklama × koeffitsient). Hisob — BE-09 `PricingCalculator` (FE-13 bilan bir xil).
**404 bo'lsa:** jadval qiymatlari «—», izoh «server hisobi qo‘shilgach»; yetkazish summasi saqlangan qiymatdan.

## 3. Kelgusi Elchi tarifini tuzatish va bekor qilish (taklif)

`admin-yetkazish` → «Kelgusi tarif» kartasida «Tahrirlash» va «Bekor qilish». Hozir tarif faqat qo'shiladi.

```
PUT /admin/pricing/elchi-tariffs/{id}          (SUPERADMIN)
  ElchiTariffDto { centerBase, baseWeightGrams, perExtraKg, addressExtra, effectiveFrom (kelajak), comment? }
  → 204; kuchga kirgan tarif — 409; effectiveFrom o'tgan — 400
  audit: pricing.elchi-tariff.update, entity ElchiTariff/{id}, meta { before, fields, effectiveFrom, comment }

POST /admin/pricing/elchi-tariffs/{id}/cancel  (SUPERADMIN)
  { comment?: string }  → 204; kuchga kirgan — 409
  audit: pricing.elchi-tariff.cancel, entity ElchiTariff/{id}, meta { centerBase, baseWeightGrams, perExtraKg, addressExtra, effectiveFrom, comment }
  GET ro'yxatida bekor qilingan qator ko'rinmaydi (yoki `isDeleted: true`).
```

`POST /admin/pricing/elchi-tariffs` o'tgan sanani qabul qiladi — kelajak sana talab qilinishi tavsiya etiladi
(yaratilgan buyurtmalar tarifi o'zgarmasin). **404 bo'lsa:** tugmalar xato xabarini ko'rsatadi, tarif qoladi.

## 4. Lid qoidalari va qo'ng'iroq vaqti (taklif, BE-27 naqshi)

TZ 5-bo'lim raqamlari backend kodida (`QUEUE_RULES`, `LEAD_RULES`). Taklif — moliya sozlamalari shakli.

**12-qoida (qo'shimcha taklif faqat 09:00–18:00) qo'llanmaydi** — ega qarori EQ-14 (2026-11-28); backendda
`UPSELL_WINDOW` sukutda bo'sh, qoida o'chiq (lead-upsell.service.ts). Shuning uchun `upsell_window_start/end`
kalitlari taklifdan chiqarildi: ekranda «Qo‘shimcha tovar taklifi — istalgan vaqtda», tahrirda bu oyna yo'q va
09:00–18:00 tekshiruvi qo'llanmaydi (QA 2026-12-16).

```
GET  /admin/settings/leads                 (ADMIN, SUPERADMIN) → SettingStateDto[]
PUT  /admin/settings/leads/{key}           (SUPERADMIN) { value: int, effectiveFrom?, comment? }
POST /admin/settings/leads/{key}/cancel    (SUPERADMIN) { effectiveFrom, comment? }

SettingStateDto = { key, current: ValueDto | null, scheduled: ValueDto[], history: ValueDto[] }
ValueDto = { value, effectiveFrom, changedBy, changedByName?, comment?, createdAt? }
audit: lead.setting.update / lead.setting.cancel, entity LeadSetting/{key}, meta { before, after, effectiveFrom, comment }
```

| Kalit | Qoida | Birlik | Kod qiymati | Chegara |
| --- | --- | --- | --- | --- |
| `retry_1_minutes`, `retry_2_hours`, `retry_3_hours` | 1 | daq, soat, soat | 15, 1, 3 | 1–1440, 1–24, 1–24 |
| `retry_next_day_at` | 1 | kun boshidan daqiqa | 600 (10:00) | 0–1439 |
| `max_attempts`, `contact_window_days` | 2 | ta, kun | 6, 3 | 1–50, 1–30 |
| `callback_grace_minutes` | 4 | daq | 15 | 1–240 |
| `booking_minutes` | 5 (TC7) | daq | 10 | 1–120 |
| `max_new_bookings` | 6 | ta | 5 | 1–50 |
| `reminder_minutes` | 8 | daq | 5 | 1–120 |
| `duplicate_window_days` | 9 | kun | 30 | 1–365 |
| `rejected_reopen_days` | 10 | kun | 3 | 1–90 |
| `no_answer_sms_attempt` | 13 | urinish | backendda yo'q | 1–20 |
| `call_window_start`, `call_window_end` | 3 | daqiqa | 540, 1260 | tugash > boshlanish |

**404 bo'lsa (hozirgi backend, BE-48 kutilmoqda):** «Lid qoidalari» va «Qo‘ng‘iroq vaqti» kartalari tizimdagi
(backend kodidagi) qiymatlarni ko'rsatadi, sarlavhada «Faqat ko‘rish» belgisi (superadmin uchun ham), karta
boshida izoh «Bu qiymatlarni hozircha paneldan o‘zgartirib bo‘lmaydi…», «O‘zgartirish» va «Tarix» yo'q. Bron
muddati (TC7) haqiqiy backendda kodda — 10 daqiqa; ekran saqlash imkonini bermaydi, muvaffaqiyat ko'rsatmaydi.
Boshqa xato (5xx, tarmoq) — karta ichida «Qayta urinish»; birinchi javobgacha «Yuklanmoqda…».
BE-48 tayyor bo'lgach qiymatlar faqat API dan olinadi (FE kodidagi nusxa 404 uchungina).

## 5. Moliya sozlamalarining yangi kalitlari (taklif)

`PUT /admin/finance/settings/{key}` mavjud; `key` ro'yxatiga qo'shish: `markup_affiliate_share` (ustamadan
sotuvchiga, %, kodda 85) va `withdrawal_dual_approval_above` (ikki xodim tasdig'i, so'm, kodda 5 000 000).
**Kalit `GET` da bo'lmasa:** kod qiymati «faqat ko‘rish».

## 6. Ekranda tekshiriladigan backend xabarlari

- NRX-8: «Ko‘rinadigan yetkazish (markazgacha|eshikkacha) Elchi tarifidan (N) oshmaydi» — 400 (TC2).
- Qisman rejim: `visibleAddress` yuborilsa, u `tariffAddress − (tariffCenter − visibleCenter)` ga teng bo'lishi
  kerak (BE-09 `deliveryView`). Masalan eshikkacha 45 000 ↔ markazgacha 25 000 (TC1).
- Ruxsat: 403 — «Faqat superadmin o‘zgartiradi».
