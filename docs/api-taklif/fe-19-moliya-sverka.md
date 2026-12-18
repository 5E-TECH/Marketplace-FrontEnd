# FE-19: moliya — Elchi sverkasi va farqlar — API va taklif

**Holat:** frontend BE-46 ga ulangan (backend `dev`, kontraktda 7 ta yo‘l). Mock — `src/mocks/handlers/financeReconciliation.ts`
(BE-46 qoidalari va quyidagi taklif bilan). §1–2 — frontend ishlatadigan BE-46/BE-21 shakli, §2–7 — backendda
**yetishmayotgan** narsalar. Taklif kelmasa frontend tegishli qismni yashiradi yoki «—» qo‘yadi — sahifa buzilmaydi.

> **Backendga qo‘shildi (be908a7):** §2 maydonlari (`RemittanceDayDto`: `transferAt`, `system*`, `partial*`, `late*`,
> `releasedCount`, `notIncluded*`; `RemittanceItemDto`: `productName`, `deliveryMode`, `finishedAt`, `system*`,
> `weightGrams`, `lateDays`), §3 `GET …/reconciliation/awaiting` va `…/awaiting/items`, §4 `GET …/late`, §5
> `ElchiCheckItemDto.productName`, §6 `GET …/days/{day}/export` — `contract/openapi.json` da, `contract/pending-endpoints.json`
> dan o‘chirildi (FE-02, QA 12-16). O‘tkazmaga kirmagan posilkada `id` = `awaiting-<orderId>`, `elchiStatus` va `receivedAt`
> — `null`; kutilayotgan kunda `collected`/`elchiFee` — `null` bo‘lishi mumkin (UI «—»).

Dizayn: `moliya-sverka`, `moliya-sverka.holatlar`, `.planshet`, `.mobil` (lid repo, branch `dizayn/storefront-yonalishlar`).
Sahifa: `/finance` (FINANCE) — «Kunlik sverka» tabi; «Hisob-kitob» tabi (`moliya-elchi-hisobi`) — alohida karta, hozircha
`/finance/elchi-account` «tez orada».

## 1. Ishlatilayotgan endpointlar

| Endpoint | Ekranda |
|---|---|
| `GET /admin/finance/reconciliation/days?from&to` | Kunlar ustuni, kun paneli sarlavhasi, «Kun jami» (Elchi qatori, tizim o‘tkazmasi, farq), posilka tablari sonlari |
| `GET /admin/finance/reconciliation/items?day&state&search&page&limit=10` | Posilkalar jadvali (farqlilari tepada), «Ochiq farq» qutisidagi buyurtmalar (`state=DIFF`/`RESOLVED`) |
| `POST /admin/finance/reconciliation/items/{id}/resolve {comment}` | «Hal qilindi deb yopish» (TC2). 400/404/409 xabari forma ostida va toastda |
| `GET /admin/finance/reconciliation/elchi-check` | Tepadagi «Elchi bilan tekshiruv» qatori: ishlamoqda (`finishedAt=null`, har 5 s so‘raladi), bajarilmadi (`error`), chala (`truncated`), 404 — «hali bo‘lmagan» |
| `GET /admin/finance/reconciliation/elchi-check/items?state&search&page&limit=10` | «Elchi bilan tekshiruv — farqlar» (oxirgi tugagan tekshiruv), tablar `run.diffCount/resolvedCount/failed` dan |
| `POST /admin/finance/reconciliation/elchi-check/run` | «Hozir tekshirish»: 202 — «Tekshiruv boshlandi», 409 — «Tekshiruv hozir ishlamoqda» |
| `POST /admin/finance/reconciliation/elchi-check/items/{id}/resolve {comment}` | «Izoh bilan yopish» |
| `GET /admin/finance/cod-reconciliation?date` (BE-21) | Kun metasidagi «farq haqida ogohlantirish 17:21» (`alertedAt`); 404 — yozilmaydi |
| `GET /admin/finance/settings` (`refusal_fee`) | Tarif izohidagi «rad etilgan posilka 20 000 so‘m» |
| `GET /admin/pricing/elchi-tariffs` | Tarif izohi va «Nima farq qildi» dagi tarif jumlasi — **hozir faqat ADMIN** (§7) |

Qoidalar frontendda:
- Kunlar oynasi — oxirgi 31 kun; «Oldingi kunlar» ko‘rsatilgan kunlarni ko‘paytiradi, tugasa oynani 60 kunga kengaytiradi (≤ 366).
- Sukut bo‘yicha eng yangi o‘tkazma kuni tanlanadi; tanlangan kun URL da (`?kun=YYYY-MM-DD`).
- Farq qatori qizil (TC1), «Nima farq qildi» va izoh formasi qatorning o‘zida ochiladi; izoh 3–1000 belgi (TC2).
- `matchState=PARTIAL` qatori qizil emas — «Qisman o‘tkazildi · qoldi N» (sariq), lekin API uni `DIFF` da beradi, shuning uchun
  yopish mumkin.
- Kun jami (TC3): «Elchi hisobi» — `collected, elchiFee, refusalFee, elchiTotal`; «Tizim hisobi» — `systemTotal`;
  «Farq» — `elchiTotal − systemTotal`. Tizim hisobining bo‘linishi kelmasa — o‘sha kataklar «—» (§2).
- `resolution.by` — foydalanuvchi ID si: o‘zi yopgan bo‘lsa ismi, aks holda «Xodim #ID» (§2 `byName`).
- Elchi holati (`elchiStatus`) so‘zlari: `sold` → sotildi, `paid` → to‘landi, `cancelled` → bekor qilindi va h.k.
  (`frc.elchi.*`); noma’lumi xom ko‘rinadi.

## 2. Taklif — kun va posilka qatoriga maydonlar

`RemittanceDayDto` ga:

| Maydon | Tip | Nima uchun |
|---|---|---|
| `transferAt` | ISO \| null | «Elchi o‘tkazmasi 13.01.2027, 16:05». Kelmasa — sahifadagi posilkalarning eng kech `receivedAt` i |
| `systemCollected`, `systemElchiFee`, `systemRefusalFee` | number | «Kun jami» dagi «Tizim hisobi» qatori (buyurtmaga muhrlangan narx va tarif); sarlavhadagi «Elchi 4 000 so‘m ortiqcha haq ushlagan» |
| `partialCount`, `partialRemaining` | number | «Qisman o‘tkazildi · 11 posilka · 1 600 000 so‘m · 299 000 qoldi», «Keyingi o‘tkazmada 299 000» qutisi, «Qisman» tabi. **Taklif rejimida** `diffCount`/`openDiff`/`state=DIFF` faqat `MISMATCH` ni oladi; qisman — `state=PARTIAL` |
| `lateCount`, `lateAmount` | number | Kun «Kechikkan −299 000», «Kechikkan» tabi (`state=LATE`). Kunning posilkalari bir kunda yetkazilgan — kechikkan kunda qisman va kutilayotganlarning hammasi kechikkan: «Qisman»/«Kutilmoqda» tablari chiqmaydi, `state=LATE` ularni o‘z ichiga oladi |
| `releasedCount` | number | «O‘tkazma kelgan 12 ta buyurtmaning ulushlari «ushlab turilgan»dan «mavjud»ga o‘tdi» |

`RemittanceItemDto` ga: `productName`, `deliveryMode` (`CENTER`\|`DOOR`), `finishedAt` (Elchi «Yetkazildi/Rad etildi»
vaqti), `systemCollected`, `systemElchiFee`, `systemRefusalFee` («tizimda 40 000», «Nima farq qildi»), `weightGrams`
(tarif jumlasi), `lateDays`; `resolution.byName`.

`items?state=` ga qiymatlar: `PARTIAL`, `LATE`.

## 3. Taklif — o‘tkazma kutilayotgan kunlar

`GET /admin/finance/reconciliation/awaiting?from&to` → `AwaitingDay[]`:
`{ day, finishedOn, missed, orders, delivered, refused, collected, elchiFee, refusalFee, expectedTotal }` — posilkalar
yakunlangan (DELIVERED/REFUSED), Elchi o‘tkazmasi hali kelmagan; `missed` — kun o‘tdi, o‘tkazma kelmadi. Summalar — tizim
hisobi. Ekranda: «14.01 payshanba, bugun · Kutilmoqda · Elchi o‘tkazmasi hali kelmagan», panel «14.01 o‘tkazmasi hali
kelmagan — 1 899 000 so‘m kutilmoqda», «Kutilmoqda 1 899 000 / 2 279 000 − 320 000 − 60 000».

`GET /admin/finance/reconciliation/awaiting/items?day&search&page&limit` → `RemittanceItemPageDto` (qator shakli §2;
`state=PENDING`, `marketPaidAmount=null`, `receivedAt=null`, summalar — tizim kutgani), `finishedAt` o‘sish tartibida.

404 — kutilayotgan kunlar ko‘rinmaydi.

## 4. Taklif — kechikkanlar

`GET /admin/finance/reconciliation/late` → `{ count, amount }`: yetkazilganiga 2 kundan oshgan, puli to‘liq kelmagan
posilkalar (qisman — qoldig‘i, kirmagan — kutilgan o‘tkazma). Ekranda kunlar ostida «Kechikkan: 2 posilka — 299 000 so‘m ·
Hisob-kitob ›». 404 — quti chiqmaydi.

## 5. Taklif — tekshiruv qatoriga mahsulot nomi

`ElchiCheckItemDto.productName` — «Simsiz quloqchinlar · E-59097». Kelmasa — faqat Elchi raqami.

## 6. Taklif — kun eksporti

`GET /admin/finance/reconciliation/days/{day}/export?format=csv|pdf&parts=items,totals,diffs` → fayl
(`Content-Disposition`). Mijoz ismi va telefoni yo‘q — buyurtma raqami, trek, summalar. Fayl tayyorlangani audit jurnaliga
(`finance.reconciliation.export`). 404 — «Kun eksporti hali ishga tushmagan» xabari.

## 7. Taklif — moliyaga tarifni o‘qish

`GET /admin/pricing/elchi-tariffs` ni FINANCE ga ham ochish (faqat o‘qish). Hozir 403 — tarif izohi qisqa shaklda
(«Tizim hisobi — buyurtmaga muhrlangan narx va Elchi tarifi. O‘tkazma = …»), «Nima farq qildi» da tarif jumlasi chiqmaydi.

## 8. Lokal real backend sinovi (2026-12-06, backend `dev` 0fc5ccb)

FINANCE bilan, mock yo‘q, 52 so‘rov: kunlar, posilkalar, farqni yopish (200, bazada `resolution_comment`, `resolved_by`),
tekshiruv farqlari va «Izoh bilan yopish» (200), «Hozir tekshirish» (202; Elchi partner API lokal yo‘q — tekshiruv
«Elchi hech bir posilka holatini bermadi» bilan tugadi, ekranda «bajarilmadi», oldingi farqlar qoldi). Kutilgan javoblar:
404 — §3, §4, §6 va `cod-reconciliation` (kun hisoblanmagan); 403 — `elchi-tariffs` (§7). Taklif maydonlari kelmagani
uchun: qisman posilka «Farq bor» ichida, «Tizim hisobi» bo‘linishi «—», sarlavha sababi «kam/ko‘p o‘tkazgan».
