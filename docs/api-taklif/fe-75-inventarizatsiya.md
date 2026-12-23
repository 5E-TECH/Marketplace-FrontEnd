# FE-75: ombor — «Inventarizatsiya» va natija hujjati — API taklifi (BE-97)

**Holat (backend dev `22a9115`):** inventarizatsiya API **yo‘q** — `GET /admin/inventory/counts` → `404 «Cannot GET
/api/v1/admin/inventory/counts»`. Sahifalar taklif yo‘llarini (§3–§7) chaqiradi: yo‘l `404 «Cannot …»` bo‘lsa soxta
vazifa ko‘rsatilmaydi — «Inventarizatsiya vazifalarini server hali bermaydi», menyu va «Qoldiq» ning boshqa yorliqlari
ishlayveradi. Mock (`src/mocks/handlers/inventoryCounts.ts`) shu taklifni NestJS kabi qat’iy bajaradi: `ValidationPipe`
(`forbidNonWhitelisted`), class-validator xabarlari, rol — 403, holat xatolari — 409 va server matnlari.

Real qism (§1): farqni tasdiqlash yo‘li yo‘q bo‘lsa, admin tasdig‘i qoldiqni **real BE-16** `POST /admin/inventory/adjust`
bilan tuzatadi (§6.1) — qoldiq haqiqatan yangilanadi (TC3), vazifa holatini esa server hali saqlamaydi.

TZ: 6.6 **OMB-7** «Inventarizatsiya: oyiga bir marta to‘liq, har kuni tanlab» — «Farq 0.5% dan oshsa ogohlantirish»
(2-bosqich). Sahifalar: №218 `ombor-inventarizatsiya` «Oylik to‘liq va kunlik tanlab sanash» (holatlar: rejalashtirilgan;
sanalmoqda; farq > 0.5%; yakunlandi · oyna: farqni tasdiqlash), №286 `hujjat-inventarizatsiya` «Optovik tovari bo‘yicha
farq» (PDF — server). Karkas: `ombor-inventarizatsiya` — «Qoldiq» sahifasidagi «Inventarizatsiya» yorlig‘i. Dizayn
taxtasi (DZ-18, DZ-26) chizilmagan — UI «Qoldiq» (ombor-qoldiq, ombor-muddat), «Qabul» (ombor-qabul) va admin «Qoldiq»
uslubida.

## 1. Real — BE-16 (`AdminInventoryController`, ADMIN, WAREHOUSE, SUPERADMIN)

- `POST /admin/inventory/adjust` `{ variantId, delta (±1 000 000, 0 emas), reason 1–500, idempotencyKey? ≤ 255,
  lotId?, goodStock? }` → `201 { operation: "ADJUST", stockId, onHand, reserved }`. Musbat `delta` — partiyasiz
  ortiqcha; manfiy — partiyalardan yechiladi (bloklangan partiya bo‘lsa `lotId` yoki `goodStock` kerak — 409).
  Band qilingandan kam yoki manfiy qoldiq — `422 INSUFFICIENT_STOCK`. Bir xil `idempotencyKey` — saqlangan javob
  (`inventory.inventory_operation`, kalit `adjust:<key>`). Harakat — `stock_movement` `ADJUST` (havolasiz), audit
  `inventory.hq.adjust`.
- `GET /admin/inventory/stock`, `GET /admin/inventory/movements` — tasdiqdan keyin qoldiq va harakat shu yerda ko‘rinadi.

Mock `POST /admin/inventory/adjust` (`src/mocks/handlers/warehouse.ts`) shu bilan bir xil qilindi: `201` va javob
shakli, 400 matnlari, 0 / bo‘sh sabab / partiya — 409, 422, idempotentlik.

## 2. Qoidalar

- **Jadval.** Oyning 1-kuni — `FULL` (HQ ombordagi qoldig‘i > 0 bo‘lgan hamma SKU), har kuni — `SAMPLE` (eng uzoq
  sanalmagan N ta SKU, sukut 10). Vazifani server o‘zi ochadi (`source: "SCHEDULE"`, 00:05 Toshkent). Admin jadvaldan
  tashqari vazifa ham ochadi (§4, `source: "MANUAL"`).
- **Ko‘r-ko‘rona sanash.** `PLANNED` va `COUNTING` da qator `expected` — `null` (omborchi tizimdagi sonni ko‘rmaydi,
  sanoq unga «moslanmaydi»). Tizimdagi son — qator **birinchi sanalgan paytdagi** `quantity_on_hand` (snapshot); farq
  shu son bilan hisoblanadi, sanash davomidagi kirim/chiqim farqni buzmaydi.
- **Farq.** Qator: `counted − expected` (manfiy — kam, musbat — ortiqcha). Qator foizi: `|farq| ÷ expected × 100`;
  `expected = 0` va farq bor — foiz `null`, doim chegaradan oshgan. Vazifa foizi: `Σ|farq| ÷ Σexpected × 100` — kam va
  ortiqcha bir-birini yopmaydi.
- **Chegara (OMB-7).** «Oshsa» — qat’iy katta: aniq 0,5% oshmagan. Butun sonlarda: `|farq| × 1000 > expected × 5`
  (200 dan 1 — 0,5% — oshmagan; 199 dan 1 — oshgan). Vazifa chegaradan oshgan (`summary.overThreshold`) — holat
  «Farq > 0,5%» (qizil), qator chegaradan oshgan — qator qizil. Frontendda: `src/features/inventoryCount/lib/countDifference.ts`
  (vitest bilan) — server ham aynan shu qoidani ishlatsin.
- **Yakunlash.** Hamma qator sanalgan bo‘lishi shart (topilmagan tovar — qo‘lda `0`). Farq bor — `REVIEW` (admin
  tasdig‘i), yo‘q — `COMPLETED` (qoldiq o‘zgarmaydi).
- **Tasdiq.** Faqat admin (ADMIN, SUPERADMIN); izoh majburiy. Qoldiq `delta = counted − expected` ga tuzatiladi.

Holatlar: `PLANNED → COUNTING → REVIEW → COMPLETED`, `PLANNED → COUNTING → COMPLETED` (farqsiz), `PLANNED|COUNTING →
CANCELLED`. Ekrandagi «Farq > 0,5%» — server kodi emas: `REVIEW` + `summary.overThreshold`.

## 3. `GET /admin/inventory/counts` va `GET /admin/inventory/counts/{id}` (ADMIN, WAREHOUSE, SUPERADMIN)

Ro‘yxat: `?page&limit(1–100)&status&type` (boshqa parametr — 400). Tartib: `plannedFor` kamayish, keyin `id`.

```json
{
  "items": [InventoryCount (lines siz)], "total": 5, "page": 1, "limit": 20, "totalPages": 1,
  "counts": { "PLANNED": 2, "COUNTING": 0, "REVIEW": 1, "COMPLETED": 2, "CANCELLED": 0, "OVER_THRESHOLD": 1 }
}
```

`counts` — filtrdan qat’i nazar hamma holatlar soni (yorliq va KPI); `OVER_THRESHOLD` — `REVIEW` ichidagi chegaradan
oshganlar.

```json
InventoryCount = {
  "id": "13", "number": "INV-000013", "type": "FULL|SAMPLE", "status": "PLANNED|COUNTING|REVIEW|COMPLETED|CANCELLED",
  "source": "SCHEDULE|MANUAL", "plannedFor": "2026-12-22", "note": null,
  "createdAt", "createdBy": {"id","name"}|null, "startedAt", "startedBy", "finishedAt", "finishedBy",
  "approvedAt", "approvedBy", "approvalComment", "cancelledAt", "cancelReason",
  "summary": { "lines", "counted", "differenceLines", "overLines", "expectedTotal", "countedTotal",
               "absDifference", "netDifference", "percent": 2.0|null, "overThreshold": true },
  "lines": [{ "variantId", "productName", "sku", "barcode", "cell", "wholesalerId", "wholesalerName",
              "expected": 49|null, "counted": 48|null, "countedAt", "adjustedAt" }]
}
```

Karta: noto‘g‘ri id — 400, yo‘q — `404 COUNT_NOT_FOUND` «Inventarizatsiya topilmadi».

## 4. `POST /admin/inventory/counts` (ADMIN, SUPERADMIN) → `201 InventoryCount`

`{ type: "FULL"|"SAMPLE", plannedFor: "YYYY-MM-DD", sampleSize: 1–50 (SAMPLE da majburiy, FULL da — 400), note?: ≤ 500 }`.

- `plannedFor` bugundan oldin — 400 «Reja kuni bugundan oldin bo‘lmasin»; 62 kundan keyin — 400 «Reja kuni 62 kundan
  uzoq bo‘lmasin».
- Shu oyda bekor qilinmagan `FULL` bor — `409 FULL_COUNT_EXISTS`.
- Sanaladigan SKU yo‘q (qoldiq 0) — `409 NOTHING_TO_COUNT` «Omborda sanaladigan tovar yo‘q».
- `SAMPLE` — server tanlaydi: qoldig‘i > 0, eng uzoq sanalmagan (hech sanalmagani oldin).

## 5. Omborchi: boshlash, skan, son, yakunlash (WAREHOUSE, SUPERADMIN) → `200`

- `POST /counts/{id}/start` — `PLANNED → COUNTING`; holat boshqa — `409 COUNT_NOT_PLANNED`; reja kuni kelmagan —
  `409 COUNT_NOT_DUE` «Sanash dd.mm.yyyy kuni boshlanadi».
- `POST /counts/{id}/scans` `{ code: 1–100 (shtrix-kod yoki SKU), quantity?: 1–1000 }` → `{ line, progress: { lines,
  counted } }`, qator `counted += quantity`. `COUNTING` emas — `409 COUNT_NOT_COUNTING`; kod topilmadi — `404
  CODE_NOT_FOUND` «Kod topilmadi: X»; `SAMPLE` da vazifada yo‘q SKU — `409 NOT_IN_COUNT` «{nomi} bu sanashda yo‘q»;
  `FULL` da ro‘yxatda yo‘q SKU (qoldig‘i 0 deb turgan, lekin tokchada bor) — yangi qator qo‘shiladi.
- `PUT /counts/{id}/lines/{variantId}` `{ counted: 0–1 000 000 }` — qo‘lda son (quti; `0` — topilmadi), skanlar
  sonini almashtiradi. Qator yo‘q — `404 LINE_NOT_FOUND`.
- `POST /counts/{id}/finish` → `InventoryCount` (`REVIEW` yoki `COMPLETED`, endi `expected` ochiq). Sanalmagan qator
  bor — `409 COUNT_INCOMPLETE` «N ta tovar hali sanalmagan» (`uncounted: N`).

## 6. Admin: tasdiq va bekor qilish (ADMIN, SUPERADMIN) → `200 InventoryCount`

- `POST /counts/{id}/approve` `{ comment: 3–500 }` — `REVIEW` emas — `409 COUNT_NOT_IN_REVIEW`. Farqi bor har qator
  uchun **bitta tranzaksiyada**: `quantity_on_hand += counted − expected`, `stock_movement` `ADJUST`
  (`reference_type: INVENTORY_COUNT`, `reference_id: id`, sabab — «Inventarizatsiya INV-000013: sanaldi 48, tizimda
  49 — {izoh}»), qator `adjustedAt`, vazifa `COMPLETED` + `approvedAt/By/Comment`, audit. Birorta qator band
  qilingandan kam bo‘lib qolsa — `422 INSUFFICIENT_STOCK`, hech narsa yozilmaydi. Kamomad partiyalardan BE-16 `adjust`
  qoidasi bilan yechiladi (avval sotiladigan partiya).
- Idempotentlik: har qator kaliti `inventory-count:{id}:{variantId}` — §6.1 dagi bilan **bir xil**: frontend avval
  BE-16 bilan tuzatgan qator ikkinchi marta tuzatilmaydi.
- `POST /counts/{id}/cancel` `{ reason: 3–500 }` — faqat `PLANNED`/`COUNTING`, aks holda `409 COUNT_NOT_CANCELLABLE`.

### 6.1. Server tasdiq yo‘lini bermasa (hozir)

`POST /counts/{id}/approve` → `404 «Cannot POST»` bo‘lsa, frontend farqi bor har qatorni real `POST
/admin/inventory/adjust { variantId, delta: counted − expected, reason (yuqoridagi matn), idempotencyKey:
"inventory-count:{id}:{variantId}" }` bilan tuzatadi (barqaror kalit — qayta bosish yoki tarmoq uzilishi qoldiqni ikki
marta o‘zgartirmaydi). Sahifada: «Qoldiq tuzatildi (N ta tovar). Vazifa holatini server hali saqlamaydi».

## 7. Natija hujjati `GET /admin/inventory/counts/{id}/result.pdf` (ADMIN, WAREHOUSE, SUPERADMIN)

Hujjat №286 «Inventarizatsiya natijasi — optovik tovari bo‘yicha farq»: sarlavha (raqam, turi, reja kuni, kim sanagan
va tasdiqlagan, izoh), optovik bo‘yicha guruh — tovar, SKU, yacheyka, tizimda, sanaldi, farq, foiz, jami; chegaradan
oshgan qatorlar belgilangan. Faqat `REVIEW`/`COMPLETED` — aks holda `409 COUNT_NOT_FINISHED`. Frontend faqat yuklab
oladi (`inventarizatsiya-INV-000013.pdf`); yo‘l yo‘q — «Natija hujjatini server hali bermaydi».

## 8. FE-39 bilan bog‘liqlik

FE-39 §5 taklifi `POST /warehouse/stock-adjust-requests` — omborchining bitta SKU bo‘yicha tuzatish **so‘rovi**.
Inventarizatsiya farqi alohida oqim: so‘rov ochilmaydi — vazifaning o‘zi admin tasdig‘iga boradi (§6). Ikkalasi ham
qoldiqni faqat admin tasdig‘i bilan o‘zgartiradi.

## 9. Ochiq savollar

1. Jadval vaqti va `SAMPLE` hajmi (10) — sozlamaga chiqarilsinmi (platforma sozlamalari)?
2. Oy boshidagi `FULL` sanash vaqtida yig‘ish to‘xtatiladimi yoki snapshot (§2) yetarlimi?
3. Farq chegaradan oshganda kimga xabar (admin, nazoratchi) — bildirishnoma turi.
