# FE-47: mijoz shikoyatlari — API taklifi

**Holat (backend b0e9ab7, BE-67):** shikoyatlar API bor va frontend faqat shuni ishlatadi —
`POST /admin/complaints` (OPERATOR_LEAD, SUPERVISOR, ADMIN, SUPERADMIN), `GET /admin/complaints`,
`GET /admin/complaints/{id}`, `POST /admin/complaints/{id}/review`, `POST /admin/complaints/{id}/close` (ADMIN,
SUPERADMIN). Yangi endpoint chaqirilmaydi — `src/shared/api/pending-endpoints` ga yozuv yo'q. Quyidagilar — ekran
to'liq ishlashi uchun backendda yo'q narsalar; har birida hozir frontend nima qilishi yozilgan.

Frontend: `src/features/complaints/*`, `src/pages/AdminComplaintsPage/*`, operator — `src/pages/OperatorHomePage/
OperatorComplaint.tsx`, `LeadCardView.tsx`; lid va buyurtma kartasi — `RelatedComplaints`. Mock —
`src/mocks/handlers/complaints.ts` (backend validatsiyasi, xato kodlari va matnlari bilan bir xil). Dizayn:
Panel — `operator-shikoyat` (.dc, .planshet, .mobil, .holatlar), №109; admin ro'yxati (№178) chizilmagan —
firibgarlik markazi (`admin-firibgarlik*`) namunasida qurildi.

## 1. Ro'yxatni lid va buyurtma bo'yicha filtrlash — `GET /admin/complaints?leadId=&orderId=`

**Hozir:** `ComplaintQueryDto` da `leadId` / `orderId` yo'q (`forbidNonWhitelisted` — yuborilsa 400). Admin lid va
buyurtma kartasidagi «Mijoz shikoyatlari» bo'limi sotuvchi bo'yicha (`affiliateId`, sotuvchi noma'lum bo'lsa —
filtrsiz) `limit=100` bilan 5 sahifagacha oladi va shu lid / buyurtmaniki ajratiladi. Sotuvchida 500 dan ko'p
shikoyat bo'lsa eski shikoyat ko'rinmasligi mumkin — bo'lim ostida «eng yangi 500 ta ichidan qidirildi» yoziladi.

```
GET /admin/complaints?leadId=42            (ADMIN, SUPERADMIN; leadId — bigint, aks holda 400)
GET /admin/complaints?orderId=17           — shu buyurtma (orderId) YOKI shu buyurtma lidi (lead.order_id) bo'yicha
```

Javob — o'sha `ComplaintPageDto`. Kelsa — `scanComplaints` o'rniga bitta so'rov.

## 2. Holat sonlari — `counts`

**Hozir:** tablardagi sonlar («Yangi 2 · Ko'rib chiqilmoqda 1 · Hal qilindi 5 · Hammasi 8») uchun har holatga
`limit=1` so'rov yuboriladi (shu filtrlar bilan, `total`).

```
ComplaintPageDto += counts: { NEW: number, IN_REVIEW: number, CLOSED: number }   — status filtrisiz, qolgan filtrlar bilan
```

## 3. Operator o'z shikoyatini lid kartasida ko'rishi va lid tarixi

**Hozir:** backend shikoyatni lid tarixiga yozmaydi va operator `GET /admin/complaints` ni o'qiy olmaydi (403).
Dizayndagi «Shikoyat yuborildi · 14:38» belgisi va lid tarixidagi «Shikoyat yuborildi — … · Dilnoza R.» qatori `POST`
javobidan — faqat shu sessiyada (sahifa yangilansa yo'qoladi). Toastdagi «Lid tarixiga yozildi» so'zlari
olib tashlangan — haqiqatda yozilmaydi.

Taklif (ikkalasidan biri):

```
LeadCardDto += complaints: Array<{ id, status, createdAt, createdByName, reason?: string | null }>   — shu lid bo'yicha
lead_history += { kind: 'COMPLAINT', complaintId, actor, at }   — «Shikoyat yuborildi» qatori (holat o'zgarmaydi)
```

## 4. Sabab va reklama joyi — alohida maydonlar

**Hozir:** `CreateComplaintDto` da faqat `text`. Oynadagi «Nima haqida» (5 sabab) va «Reklamani qayerda ko'rgan»
matnning birinchi qatorlariga o'zbekcha yoziladi: `Soxta chegirma yoki «faqat bugun»` / `Reklama: Instagram` /
`Mijoz so'zlari: …`. Admin ekrani sababni shu qatordan taniydi (`parseComplaintText`); erkin matn (sayt formasi) —
«Erkin matn».

```
CreateComplaintDto += reason?: 'FAKE_DISCOUNT' | 'CURE_PROMISE' | 'PRICE_DELIVERY' | 'PREVIOUS_ORDER' | 'OTHER'
                      channel?: 'INSTAGRAM' | 'TELEGRAM' | 'FACEBOOK' | 'TIKTOK' | 'YOUTUBE' | 'OTHER'
                      — OTHER sababida text majburiy; ComplaintDto ga ham shu ikki maydon; ro'yxatda `reason` filtri
```

## 5. Qo'ng'iroq yozuvi shikoyatga biriktirilishi

**Hozir:** dizayn «Qo'ng'iroq yozuvi: 1-urinish, 14:36 — suhbat tugagach biriktiriladi» deydi; backend shikoyatga
qo'ng'iroq yoki urinish bog'lamaydi. Oynada urinish raqami va vaqti ko'rsatiladi, izoh — «yozuv lid kartasida qoladi,
admin urinishlarda tinglaydi»; admin shikoyat kartasida lid kartasiga havola.

```
CreateComplaintDto += callId?: string   — operator qo'ng'irog'i (shu lidniki, aks holda 400)
ComplaintDto += call: { id, attempt: number, startedAt, durationSeconds, recording: 'READY' | 'PENDING' | 'NONE' } | null
```

## 6. Ko'rib chiquvchi ismi — `reviewedByName`

**Hozir:** `ComplaintDto` da `reviewedBy` (id) bor, ismi yo'q — ism `GET /admin/users/{id}` dan olinadi (kesh 10 daq).

```
ComplaintDto += reviewedByName: string | null
```

## 7. Kreativni keyin bog'lash

**Hozir:** kreativ faqat yozishda (`creativeId`, faqat admin). Operator yozgan shikoyatda kreativ yo'q — «Kreativni
o'chirish» chorasi o'chiq («Shikoyatga kreativ bog'lanmagan»).

```
PATCH /admin/complaints/{id}   { creativeId: string }   (ADMIN, SUPERADMIN; NEW / IN_REVIEW; lid mahsulotining kreativi bo'lmasa 400)
```
