# FE-21: Sozlamalar → «Firibgarlik qoidalari» — API taklifi

**Holat:** backendda firibgarlik chegaralari **kodda** — `apps/lead-service/src/fraud.service.ts` `FRAUD_RULES`
(yaroqli lid 60%, tasdiq 25%, kamida 50 lid, davr 7 kun), `apps/lead-service/src/lead-rules.ts` `LEAD_RULES`
(bir IP dan 10 daqiqada 5 tadan ortiq ariza, 2 marta rad etgan raqam — qora ro'yxat), sifat tekshiruvi cron
`EVERY_HOUR`. Ularni o'qish va o'zgartirish API si **yo'q**; haqni ushlab turish muddati («30 kun») backendda umuman
yo'q. Mavjud `GET/PUT /admin/settings` — boshqa narsa (platforma: `commissionPercent`, `minimumOrderAmount`,
`supportPhone`), firibgarlik maydonlari unda yo'q.

Mock — `src/mocks/handlers/fraudSettings.ts` (holatlar: `mockFraudSettings` cookie = `slow` | `error` | `missing` |
`saveError` | `scheduled`). Frontend — `src/features/fraudSettings/*`, sahifa `src/pages/AdminSettingsPage/*`.

Dizayn: Panel 1 — `superadmin-sozlama-firibgarlik` (`.planshet`, `.mobil`, `.holatlar`); saqlash oynasi, tarix,
rejalashtirilgan o'zgarish va uni bekor qilish — P-SA1 `superadmin-sozlama-narx.holatlar` naqshi.

Taklif shakli BE-27 moliya sozlamalariga (`GET /admin/finance/settings`, `PUT …/{key}`, `POST …/{key}/cancel`)
o'xshatildi: har kalitning joriy qiymati, rejalashtirilganlari va tarixi; kelajak vaqtga rejalashtirish va bekor
qilish; har o'zgarish audit jurnaliga.

## 1. Ishlatilgan endpointlar

Hammasi — taklif (§2–§4). Mavjud backend endpointi ishlatilmaydi.

## 2. Qoidalar — `GET /admin/settings/fraud` (taklif)

```
GET /admin/settings/fraud   (ADMIN, SUPERADMIN)
→ FraudSettingStateDto[]

FraudSettingStateDto = {
  key: FraudSettingKey,
  current: FraudSettingValueDto | null,      — hozir amaldagi
  scheduled: FraudSettingValueDto[],         — kelajakda kuchga kiradiganlar, eng yaqini birinchi
  history: FraudSettingValueDto[],           — oldingi qiymatlar, yangisi birinchi (20 tagacha)
}

FraudSettingValueDto = {
  value: number,              — butun son
  effectiveFrom: string,      — ISO, qachondan kuchga kiradi (kirgan)
  changedBy: string | null,   — `user:<id>` yoki migratsiya
  changedByName?: string,     — «Akmal Sobirov» [taklif: BE-27 da yo'q — frontend ism ko'rsatadi]
  comment?: string | null,    — saqlashdagi izoh
  createdAt?: string,         — qachon kiritilgan (rejalashtirilganda effectiveFrom dan oldin)
}
```

| `key` | Ekrandagi qator | Birlik | Chegara [taklif] | Hozir kodda |
|---|---|---|---|---|
| `quality_min_valid_percent` | Yaroqli lid, kamida | % | 0–100 | 60 (`FRAUD_RULES.qualityMinValidPercent`) |
| `quality_min_confirm_percent` | Tasdiq, kamida | % | 0–100 | 25 |
| `quality_min_leads` | Hisob boshlanadi | lid | 1–10 000 | 50 |
| `quality_window_days` | Davr | kun | 1–90 | 7 |
| `check_interval_hours` | Tekshiruv oralig'i | soat | 1–24 | 1 (cron `EVERY_HOUR`) |
| `fee_hold_max_days` | Haqni ushlab turish, ko'pi bilan | kun | 1–365 | **yo'q** (dizaynda 30) |
| `spam_ip_max_leads` | Bir IP dan arizalar | ta | 1–1000 | 5 (`LEAD_RULES.ipMaxLeads`) |
| `spam_ip_window_minutes` | Oraliq | daqiqa | 1–1440 | 10 (`LEAD_RULES.ipWindowMinutes`) |
| `blacklist_rejections` | Rad soni | marta | 1–20 | 2 (`LEAD_RULES.blacklistRejections`) |

Raqami yo'q qoidalar («Sotuvchi raqami mijoz sifatida — avtomatik», «Bir qurilma yoki IP dan ko'p lid», «Bir manzilga
ko'p buyurtma», «Rad foizi o'rtachadan yuqori») va «Raqami sozlanmaydigan qoidalar» bloki — frontend matni, API kerak emas.

Ekranda: «Amalda: 28.12.2026 dan · Akmal S.» — `current.effectiveFrom` larning eng yangisi; «Bu bo'limda oxirgi
o'zgarish» — `createdAt` (yo'q bo'lsa `effectiveFrom`) bo'yicha eng yangi yozuv, ismi va izohi; «Tarix» — hamma
kalitlarning `history` + `current` + `scheduled` i; bir odam bir paytda bir izoh bilan saqlaganlari bitta yozuv.

**404 bo'lsa (hozirgi backend):** ekran yopilmaydi — kod qiymatlari (yuqoridagi jadval, ushlab turish muddati «—»)
faqat o'qish uchun ko'rsatiladi; «O'zgartirish», «Tarix», «Amalda» va «oxirgi o'zgarish» chiqmaydi; dizayndagi
«[taklif: qiymatlar hozir kodda — o'qish va saqlash API si yo'q]» izohi turadi. Boshqa xato (5xx, tarmoq) —
«Sozlamani yuklab bo'lmadi» va «Qayta urinish».

## 3. Saqlash — `PUT /admin/settings/fraud/{key}` (taklif)

```
PUT /admin/settings/fraud/{key}   (faqat SUPERADMIN; ADMIN — 403)
{ value: number, effectiveFrom?: string, comment?: string }
→ { key, before: number | null, after: number, effectiveFrom: string, laterScheduled: FraudSettingValueDto[] }
```

- `effectiveFrom` berilmasa — darhol (keyingi soatlik tekshiruvdan). Berilsa — Toshkent vaqti bilan ISO
  (`2027-01-15T00:00:00+05:00`); o'tgan vaqt — 400.
- `value` — butun son, §2 jadvalidagi chegarada; aks holda 400 `VALIDATION_ERROR` (xabar oynada ko'rsatiladi).
- Shu kalitga shu vaqtga allaqachon rejalashtirilgan — 409 «Shu vaqtga allaqachon kiritilgan».
- `comment` — dizaynda **ixtiyoriy** («ixtiyoriy · audit jurnaliga yoziladi»); BE-27 da majburiy (3–500) [savol].
- Ochiq hodisalar va qo'llangan choralar o'zgarmaydi; yangi qiymat keyingi tekshiruvdan qo'llanadi.
- Audit: kim, qachon, kalit, oldin → keyin, kuchga kirish vaqti, izoh.

Frontend bir nechta o'zgargan qiymatni **har kalitga ketma-ket `PUT`** bilan saqlaydi (bir xil `effectiveFrom` va
`comment`). Biri yiqilsa qolganlari yuborilmaydi, ro'yxat qayta so'raladi, oyna ochiq qoladi.
[savol] Atomar `PUT /admin/settings/fraud { values: {key: value}, effectiveFrom?, comment? }` qulayroq — bir
saqlash bitta audit yozuvi bo'ladi va qisman saqlanish bo'lmaydi.

## 4. Rejalashtirilganni bekor qilish — `POST /admin/settings/fraud/{key}/cancel` (taklif)

```
POST /admin/settings/fraud/{key}/cancel   (faqat SUPERADMIN)
{ effectiveFrom: string, comment?: string }
→ FraudSettingValueDto   — bekor qilingan qiymat
```

- Hali kuchga kirmagan, aynan shu `effectiveFrom` dagi qiymat o'chadi; topilmasa yoki kuchga kirib bo'lgan — 404
  «Rejalashtirilgan qiymat topilmadi yoki allaqachon kuchga kirgan».
- Ekrandagi «Rejalashtirilgan o'zgarish · 15.01.2027, 00:00 dan» bloki bir vaqtdagi hamma kalitlarni birlashtiradi —
  frontend har kalitga `cancel` yuboradi. Bekor qilish audit jurnaliga yoziladi.

## 5. Savollar

- [savol] Tekshiruv oralig'i (`check_interval_hours`) sozlanadimi? Hozir cron qat'iy `EVERY_HOUR`; dizayn uni
  sozlanadigan qilib ko'rsatadi.
- [savol] «Haqni ushlab turish, ko'pi bilan 30 kun» — backendda bu muddat va uni kuzatish yo'q (`finance.fee_hold`
  o'qilmaydi). Muddat o'tsa ham «o'zi qaytmaydi — admin qaror qiladi» (dizayn) — demak faqat eslatma uchunmi?
- [savol] Lid qoidalari (`LEAD_RULES`) uchun alohida bo'lim («Lid qoidalari — 9 ta sozlanadigan qoida») rejalangan;
  `spam_ip_*` va `blacklist_rejections` ikkala bo'limda ham ko'rinadimi yoki bitta manba bo'ladimi?
