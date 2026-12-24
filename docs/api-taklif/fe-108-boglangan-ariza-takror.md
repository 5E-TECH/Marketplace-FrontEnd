# FE-108: bog‘langan arizalar va «Takror» natijasi — API taklifi (BE-141)

**Holat:** BE-141 («9-qoida qayta: boshqa sotuvchidan ariza — o‘z lidi, bog‘lanadi; «Takror» natijasi») backend dev
(22a9115, origin/dev 013fd77) da **yo‘q**. Bugun backend 9-qoidani eski tartibda bajaradi: shu raqam va shu mahsulotga
yangi ariza sotuvchiga qaramay avvalgi lidga qo‘shiladi (`lead-intake.service` → `duplicateDecision`: `MERGE` — yangi
qator `MERGED`, `mergedIntoId` = asosiy lid, javobda `duplicate: true`). Ikkinchi sotuvchining arizasi alohida lid
bo‘lmaydi, operator uni kartada ko‘rmaydi.

Yangi endpoint so‘ralmaydi (`contract/pending-endpoints.json` da yangi qator yo‘q, faqat izohdagi ro‘yxatda) — mavjud
javoblarga **uch maydon** (§1, §2, §4), mavjud natija yo‘lidagi qoidalar (§3) va bitta xato kodi (§5).

Real server bu maydonlarni bermasa ekran avvalgidek ishlaydi: «Mijozning arizalari» bloki va «Bog‘langan ariza»
belgisi chiqmaydi, «Takror» natijasi avvalgi lidga bog‘laydi (bugungi `DUPLICATE` qoidasi), «Oldingi lidlar» — mavjud
`previousLeads` dan.

Frontend tiplari: `LeadLinked`, `LeadCard.streamCode?`, `LeadCard.linkedLeads?`, `LeadResultAccepted.closedAsDuplicate?`
(`src/features/operator/model/operatorTypes.ts`); `src/shared/api/contractAssertions.ts` da taklif maydoni sifatida
belgilangan (`_LeadCard`, `_LeadResultAccepted`). Qoidalar — `src/features/operator/lib/linkedLeads.ts`. Mock:
`src/mocks/handlers/operator.ts` (`seedMockLinkedLeads`, `closeLinked`, `duplicateRootOk`).

## «Takror» — yangi natija emas, mavjud `DUPLICATE`

BE-141 «yangi natija — «Takror»» deydi. Backendda `LeadOutcome.DUPLICATE` va `SubmitLeadResultDto.duplicateOfLeadId`
allaqachon bor, lid `MERGED` bo‘ladi va hamma statistikada «dublikat» (yaroqli emas, haq yozilmaydi) sanaladi — bu
«Takror» ning o‘zi. Taklif: yangi enum qo‘shilmaydi, `DUPLICATE` ishlatiladi; frontend natija nomini «Takror» qildi
(plitka, qo‘ng‘iroqlar, nazoratchi va admin ro‘yxatlari — hammasi `opw.outcome.DUPLICATE` orqali). Lid holati
`MERGED` nomi o‘zgarmadi — «Dublikat».

## 1. `LeadCardDto.streamCode` — lid kelgan sotuvchi sahifasi

```jsonc
{ "id": "7002", "status": "BOOKED", /* … */ "streamCode": "rtBcsZ" }   // sayt savati yoki sahifasiz lid — null
```

`stream.code` (lid `stream_id` si orqali). Admin kartasidagi `stream` obyekti bilan to‘qnashmasin deb nomi
`streamCode` (operatorga sotuvchi nomi va narxi kerak emas, faqat sahifa kodi — mijozga «qaysi sahifa» deb so‘rash
uchun). Operator yo‘llari: `POST /operator/leads/next`, `GET /operator/leads/{id}`, `PATCH /operator/leads/{id}/address`,
`POST|DELETE /operator/leads/{id}/items…` (hammasi `lead-card.service.ts` → `build()`).

## 2. `LeadCardDto.linkedLeads` — bog‘langan arizalar

```jsonc
"linkedLeads": [
  { "id": "7001", "createdAt": "2026-12-24T09:20:00.000Z", "status": "BOOKED", "streamCode": "mn2TGd",
    "productName": "Simsiz quloqchin", "quantity": 1, "salePrice": 262000 }
]
```

| Maydon | Turi | Ma’nosi |
|---|---|---|
| `id` | string (bigint) | bog‘langan lid |
| `createdAt` | ISO | ariza vaqti |
| `status` | `LeadStatus` | hozirgi holati (`MERGED` — «Takror» bilan yopilgan) |
| `streamCode` | string \| null | sotuvchi sahifasi kodi |
| `productName`, `quantity` | string, number | tovar va son |
| `salePrice` | number | shu sahifadagi narx (dona) — sotuvchilar narxi farq qilishi mumkin |

**Qoida** (BE-141 9-qoida qayta; mock xuddi shunday):
- Arizada shu raqam + shu mahsulot uchun **ochiq** lid (`NEW`, `BOOKED`, `CALLBACK`) bor va u **boshqa sotuvchi**
  sahifasidan (`stream.affiliate_id` farq qiladi) — yangi ariza o‘z lidi bo‘ladi va ikkalasi bog‘lanadi (masalan
  `lead.link_group_id` yoki `linked_lead` jadvali — backend tanlaydi).
- Shu sotuvchining takroriy arizasi — avvalgidek `MERGE` (o‘zgarmaydi).
- Avvalgi lid tasdiqlangan (`CONFIRMED`) bo‘lsa — yangi lid (BE-50 qoidasi) va bog‘lanadi: operator kartada eski
  buyurtmani ko‘radi va yangi buyurtma yoki «Takror» ni tanlaydi.
- Rad etilgan (`REJECTED`) lid bog‘lanmaydi: 10-qoida — yangi ariza darhol yangi lid, «Oldingi lidlar» da sababi bilan.
- `linkedLeads` — guruhdagi boshqa lidlar (shu lidsiz), holatidan qat’i nazar (yopilganlari ham ko‘rinadi), vaqt
  bo‘yicha. Bog‘lanmagan lidda — `[]`.
- **Birga berish:** `POST /operator/leads/next` lidni bron qilganda guruhdagi ochiq lidlar ham shu operatorga shu
  `bookedUntil` bilan bron qilinadi (tarix: «Bog‘langan ariza X bilan birga berildi»). Bron chegarasi (`maxBookings`)
  asosiy lid uchun tekshiriladi. Bron tugasa — hammasi birga navbatga qaytadi.
- `previousLeads` o‘zgarmaydi (bog‘langan lidlar ham unda bo‘lishi mumkin) — frontend ularni «Oldingi lidlar» dan
  chiqaradi, ikki marta ko‘rinmaydi.

**Frontend qanday ishlatadi.** Kartada «Bog‘langan ariza · 14:34» belgisi, ochiq bo‘lsa ko‘k izoh «Mijoz boshqa
sahifadan ham ariza qoldirgan — 14:34» va «Mijozning arizalari» ro‘yxati: vaqt, sahifa kodi, lid, tovar × son, narx,
holat, «Shu lid» belgisi. Ochiq bog‘langan qatorda — «Mijoz shuni tanladi» (§3).

## 3. «Takror» bog‘langan lidga — `POST /operator/leads/{id}/result`

```jsonc
{ "outcome": "DUPLICATE", "duplicateOfLeadId": "7001" }
```

- `duplicateRoot` (`lead-queue.service`) bugungi shartiga (shu raqam, shu mahsulot, boshqa lid, `mergedIntoId` bo‘yicha
  ildizga) bog‘langan lid ham kiradi — boshqa sotuvchidan bo‘lsa ham.
- Natija: lid `MERGED`, `mergedIntoId` = tanlangan lid, haq va postback yo‘q (bugungidek).
- Tanlangan bog‘langan lid shu operatorda bronda bo‘lsa — bron muddati yangilanadi (operator o‘sha kartaga o‘tib
  buyurtmani tasdiqlaydi). [taklif — BE-141 da yozilmagan; backend boshqacha qilsa frontend o‘zgarmaydi, karta baribir
  ochiladi.]
- Xatolar bugungidek: natija faqat o‘z bronida (`404` «Lid topilmadi yoki bu operatorda emas»), `duplicateOfLeadId`
  yo‘q — `400 { message: ['duplicateOfLeadId avvalgi lid ID si majburiy'], errorCode: 'VALIDATION_ERROR' }`, mos
  kelmasa — `400 ['duplicateOfLeadId shu raqam va mahsulotdagi boshqa lid bo‘lishi kerak']`, operator bo‘lmagan rol —
  `403 FORBIDDEN`.

## 4. `LeadResultAcceptedDto.closedAsDuplicate` — tasdiqda qolganlari «Takror»

```jsonc
// POST /operator/leads/7002/result { "outcome": "CONFIRMED", ... } javobi
{ "leadId": "7002", "status": "CONFIRMED", "nextAttemptAt": null, "closedAsDuplicate": ["7001"] }
```

BE-141: «bittasini tasdiqlaydi, qolganlari «Takror» bilan yopiladi». Operator ikkinchi so‘rov yubormasligi uchun
server tasdiq tranzaksiyasida guruhdagi **ochiq** lidlarni yopadi: `MERGED`, `mergedIntoId` = tasdiqlangan lid,
tarixda `actor: Tizim`, izoh «Takror: mijoz bog‘langan arizani (7002) tasdiqladi — haq yozilmaydi», bron bo‘shaydi.
Haq va postback faqat tasdiqlangan lid sotuvchisiga. `closedAsDuplicate` — yopilganlar ID si (`[]` — yo‘q); frontend
«Buyurtma tasdiqlandi» kartasida «Takror: 7001 — haq yozilmaydi» va toastda ko‘rsatadi.

## 5. Xato `409 LINKED_LEAD_CONFIRMED`

Operator bog‘langan lidga natija yuborsa, lekin u §4 bo‘yicha allaqachon «Takror» bilan yopilgan (masalan ikkinchi
oynada boshqasini tasdiqlagan):

```jsonc
{ "statusCode": 409, "errorCode": "LINKED_LEAD_CONFIRMED",
  "message": "Mijoz bog‘langan arizasini tasdiqladi (7002) — bu lid «Takror» bilan yopildi",
  "confirmedLeadId": "7002" }
```

Bugungi backend bunday holatda `404` beradi — frontend uni ham to‘g‘ri ko‘rsatadi (karta yopiladi, «Lid endi sizda
emas»). `409` kelsa — «Mijoz boshqa arizasini tasdiqlagan: 7001 «Takror» bilan
yopildi, 7002 tasdiqlangan». Kod `src/shared/api/apiError.ts` va `apiErrorTranslations.ts` da (uz/ru/en).

## 6. O‘zgarmaydi

- `CallListQueryDto` da `result` filtri yo‘q; frontendning «Natija» guruhi `DUPLICATE` ni «Yaroqsiz» guruhiga qo‘shadi
  (bugungidek).
- Hisobotlar: `MERGED` — «dublikat», yaroqli lidga kirmaydi (bugungidek); «Takror» shu yerga tushadi.
- `previousLeads` (`LeadPreviousDto`: sana, mahsulot, holat, `rejectReason`) — 10-qoida uchun yetarli, o‘zgarmaydi.
