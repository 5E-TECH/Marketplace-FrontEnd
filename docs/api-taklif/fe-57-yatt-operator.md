# FE-57: YaTT operator kabineti va admin «Operator bozori» — API taklifi

**Holat:** backend dev (`72bb464`) da bu endpointlarning hech biri yo'q (BE-80 — ro'yxat, tekshiruv va admin tasdig'i;
BE-81 — operator haqi va pul yechish). Ekranlar quyidagi taklif API ga qurilgan. Endpoint 404 qaytarsa, o'sha blok
«Server hali … bermaydi» holatini ko'rsatadi (soxta raqam yo'q), sahifaning qolgani ishlayveradi. Mock taklifni to'liq
bajaradi (`src/mocks/handlers/operatorMarket.ts`, namunalar — `src/mocks/fixtures/operatorMarket.ts`), mock = backend
tekshiruvi — `src/mocks/handlers/operatorMarket.test.ts`.

Manba: TZ 1-bo'lim 7-qaror, 8-bo'lim «Operatorlar»; EQ-23 javoblari (kartada); sahifalar-royxati №117
`operator-mustaqil` (2-bosqich: ro'yxat, shartnoma, haq balansi, pul yechish), №190 `admin-operator-bozori` (YaTT
arizalari: bo'sh, ko'rib chiqilmoqda, qabul, rad · oyna: tasdiq yoki rad). Karkas-E: «Operator bozori» —
«Foydalanuvchilar» ichidagi yorliq.

Dizayn: taxtalar chizilmagan (DZ-17, DZ-19). Ekranlar E naqshlarida mavjud sahifalardan:

| Ekran | Yo'l | Rollar | Naqsh |
| --- | --- | --- | --- |
| Ro'yxat (3 qadam: telefon → ariza → shartnoma) | `/register/operator` | mehmon | Optovik ro'yxati (`/register/wholesaler`) |
| Arizam (tekshiruvda, rad etildi, yangi shartnoma) | `/operator/application` (karkassiz) | YaTT operator | Optovik holati (`WholesalerStatusPage`) |
| Kabinetim (holat, oy statistikasi, balans, pul yechish, tarix) | `/operator/cabinet` | YaTT operator (shtatdagiga — 403) | Sotuvchi «Balans» (`/affiliate/balance`), «Statistikam» kartochkalari |
| Operator bozori (navbat, tasdiq/rad, qabul qilingan, rad etilgan) | `/admin/users?tab=market` | ADMIN, SUPERADMIN | «O‘zini o‘zi band qilganlar» navbati (`/admin/self-employed`) |

Kirish sahifasi o'zgarmadi (dizayndagi ikki qatorli pastki qism): ro'yxatga havola — `/register/operator` (operator
tanlovi yoki reklama orqali beriladi). YaTT operator SMS kod bilan kiradi («Kim sifatida kirasiz» → SMS kod).
Shtatdagi operator menyusi o'zgarmadi; «Kabinetim» faqat YaTT operatorga ko'rinadi.

## 1. `GET /auth/me` → `operatorKind`

`OPERATOR_LEAD` foydalanuvchida yangi maydon:

```ts
operatorKind: 'STAFF' | 'INDEPENDENT';   // yo'q bo'lsa — STAFF (shtatdagi operator, mehnat shartnomasi)
```

`INDEPENDENT` — YaTT operator: ish joyi (`/operator/*`) faqat ariza tasdiqlangan va shartnomaning amaldagi versiyasi
qabul qilingan bo'lsa ochiladi (§3). Rol yangi emas — operator ish joyi, skript, natija, buyurtma formasi bir xil.

## 2. `POST /auth/register/operator` (ochiq)

SMS ro'yxat oqimi sotuvchi va optovik bilan bir xil: `POST /auth/otp/send {phone, purpose: 'REGISTER'}` →
`POST /auth/otp/verify` → `registrationToken`.

```ts
interface RegisterOperatorDto {
  registrationToken: string;
  lastName: string;          // 1..60
  firstName: string;         // 1..60
  pinfl: string;             // ^\d{14}$  JShShIR
  tin: string;               // ^\d{9}$   STIR (YaTT)
  certificateNumber: string; // 1..30     YaTT guvohnomasi raqami
  certificateDate: string;   // 'YYYY-MM-DD', kelajakda emas
  bankName: string;          // 1..120
  bankMfo: string;           // ^\d{5}$
  bankAccount: string;       // ^\d{20}$  YaTT hisob raqami (pul shu hisobga o'tkaziladi)
  contractVersion: string;   // `operator-contract` amaldagi versiyasi
  consentVersion: string;    // `personal-data-consent` amaldagi versiyasi
}
```

Javob 201 — sotuvchi ro'yxati kabi: `{ accessToken }` + refresh cookie (sessiya boshlanadi). Foydalanuvchi:
`role: OPERATOR_LEAD`, `operatorKind: INDEPENDENT`, `name: "<lastName> <firstName>"`; ariza `PENDING`; shartnoma va
rozilik qabuli `identity.user_agreement` ga (`source: REGISTRATION`).

Tekshiruv tartibi va xatolar:

| Holat | Javob |
| --- | --- |
| Maydon xatosi, ortiqcha maydon (`forbidNonWhitelisted`) | 400 `VALIDATION_ERROR`, `details[{field, error}]` |
| Token yo'q yoki eskirgan | 410 `REGISTRATION_EXPIRED` |
| Versiya bo'sh yoki amaldagisi emas | 400 `OFFER_NOT_ACCEPTED` |
| Shartnoma yoki rozilik matni e'lon qilinmagan | 409 `OFFER_NOT_ACCEPTED` |
| Telefon bilan hisob bor | 409 `PHONE_ALREADY_REGISTERED` |
| Shu JShShIR bilan ariza bor | 409 `PINFL_TAKEN` (`details[{field: 'pinfl'}]`) — ekran 2-qadamga qaytadi |

Shartnoma matni — boshqa huquqiy hujjatlar bilan bir yo'lda: **`GET /legal/documents/operator-contract`** (yangi tur
`operator-contract`; `summary`, `sections`, `version`, `effectiveAt` — `LegalDocumentDto`). Superadmin e'lon qiladi
(FE-49 «Ofertalar» ga yangi tur qo'shiladi). Hozirgi backend turni bilmaydi — 400 `VALIDATION_ERROR`; ekran «Shartnoma
matni hali mavjud emas» deb ro'yxatni yakunlatmaydi.

SMS bilan kirish: `POST /auth/otp/send {purpose: 'LOGIN'}` YaTT operatorga ham ruxsat (hozir faqat sotuvchi va
optovik); shtatdagi operator parol bilan kirishda qoladi.

## 3. `GET /operator/independent/me` (YaTT operator)

```ts
interface IndependentOperatorDto {
  id: string;                         // foydalanuvchi ID
  name: string;
  phone: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  details: OperatorApplicationDetailsDto;  // §2 dagi 9 maydon
  submittedAt: string;
  decidedAt: string | null;
  rejectReason: 'PINFL_MISMATCH' | 'CERTIFICATE_INVALID' | 'ACTIVITY_MISMATCH' | 'BANK_DETAILS_INVALID' | 'OTHER' | null;
  rejectComment: string | null;
  contractVersion: string | null;     // qabul qilingan
  contractAcceptedAt: string | null;
  contractCurrent: boolean;           // qabul qilingani = amaldagi versiya
}
```

Shtatdagi operator — 403 `NOT_INDEPENDENT_OPERATOR`; boshqa rol — 403 `FORBIDDEN`.

**Ish joyi darvozasi (mezon «Tasdiqsiz operator ish joyiga kira olmaydi»):** YaTT operatorning `/operator/*`
so'rovlari (`/operator/independent/*` dan tashqari) ariza `APPROVED` bo'lmaguncha — 403 `OPERATOR_NOT_APPROVED`,
shartnomaning yangi versiyasi qabul qilinmaguncha — 403 `OPERATOR_CONTRACT_OUTDATED`. Lid navbati (BE-13) YaTT
operatorga tasdiqdan keyingina lid beradi. Frontend ham darvozani tutadi: `operatorKind: INDEPENDENT` bo'lsa ish
joyidan oldin `GET /operator/independent/me` so'raladi, ochiq bo'lmasa — `/operator/application`.

Bloklash — mavjud foydalanuvchi bloki (`/admin/users/{id}/block`); alohida holat yo'q.

## 4. `PUT /operator/independent/application` (YaTT operator)

Rad etilgan arizani tuzatib qayta yuborish: tana — §2 dagi 9 maydon (boshqa maydon — 400). Javob —
`IndependentOperatorDto` (`status: PENDING`, rad sababi tozalanadi, `submittedAt` yangilanadi, adminda
`resubmissions + 1`). Ariza `REJECTED` emas — 409 `APPLICATION_NOT_EDITABLE`; JShShIR boshqa arizada — 409 `PINFL_TAKEN`.

## 5. `POST /operator/independent/contract {contractVersion}` (YaTT operator)

Shartnomaning yangi versiyasini qabul qilish (`source: RE_ACCEPT`). Amaldagi versiya emas — 400 `OFFER_NOT_ACCEPTED`.
Javob — `IndependentOperatorDto` (`contractCurrent: true`).

## 6. Admin: «Operator bozori» (ADMIN, SUPERADMIN)

### 6.1. `GET /admin/operator-applications?status=PENDING&page=1&limit=20`

`status` — `PENDING | APPROVED | REJECTED` (bo'lmasa — hammasi); `limit` ≤ 100; boshqa parametr — 400. Tartib:
`PENDING` — eng eskisi oldin (navbat), qolganlari — oxirgi qaror oldin.

```ts
interface OperatorApplicationDto {
  id: string;
  userId: string;
  name: string;
  phone: string;
  status: 'PENDING' | 'APPROVED' | 'REJECTED';
  details: OperatorApplicationDetailsDto;   // JShShIR va hisob to'liq — faqat admin uchun
  submittedAt: string;
  resubmissions: number;
  decidedAt: string | null;
  decidedBy: string | null;                 // admin ismi
  rejectReason: RejectReason | null;
  rejectComment: string | null;
  contractVersion: string | null;
}
// javob: { items, total, page, limit, totalPages, counts: { PENDING, APPROVED, REJECTED } }
```

### 6.2. `GET /admin/operator-applications/{id}` — bitta ariza (404 `NOT_FOUND`).

### 6.3. `POST /admin/operator-applications/{id}/approve` — tana bo'sh

Ish joyi ochiladi (operatorning keyingi `/operator/*` so'rovi o'tadi; ekran 60 soniyada yoki qayta yuklaganda ko'radi).
Qaror qilingan ariza — 409 `APPLICATION_NOT_PENDING`. Audit: `operator.application.approve`. Ekranda tasdiq tugmasi
uchta tekshiruv belgilangach ochiladi (JShShIR F.I.Sh. ga mos, guvohnoma amal qiladi va faoliyat turi mos,
hisob raqami shu YaTT nomida).

### 6.4. `POST /admin/operator-applications/{id}/reject {reason, comment}`

`reason` — `PINFL_MISMATCH | CERTIFICATE_INVALID | ACTIVITY_MISMATCH | BANK_DETAILS_INVALID | OTHER`; `comment` —
majburiy, ≤ 500 (operatorga ko'rinadi). 409 `APPLICATION_NOT_PENDING`. Audit: `operator.application.reject`.

## 7. `GET /operator/earnings` (YaTT operator) — haq balansi

Ta'riflar sotuvchi balansi (`/affiliate/balance`, FE-07) bilan bir xil — moliya bitta ledgerdan ko'radi:

```ts
interface OperatorEarningsDto {
  hold: number;            // yetkazilgan, Elchi pulni o'tkazguncha ushlab turilgan haq
  available: number;       // ledger qoldig'i (teskari yozuvdan keyin manfiy bo'lishi mumkin)
  reserved: number;        // ko'rib chiqilayotgan so'rovlarda band — `available` ichida
  withdrawable: number;    // max(0, available − reserved)
  minAmount: number;       // 50 000
  taxPercent: number;      // YaTT o'zi to'laydi — 0
  twoApprovalAbove: number;
  blockReason: 'NOT_APPROVED' | 'DAILY_LIMIT' | 'BELOW_MIN' | null;
  accrued: number;         // hamma vaqt yozilgan haq (teskari yozuvlar ayirilgan)
  paid: number;            // to'langan so'rovlar yig'indisi
  soldOrders: number;      // haq yozilgan (yetkazilgan, qaytmagan) buyurtmalar
  feePerSale: number;      // bitta yetkazilgan buyurtma uchun haq (admin sozlamasi, 8-bo'lim)
  payout: { bankName: string; bankMfo: string; accountLast4: string } | null;
}
```

Tenglik (mezon «Balans moliya bilan bir xil»): `accrued = available + hold + paid`; ekran shu tenglikni ko'rsatadi.
Haq — 8-bo'lim: operator tasdiqlagan buyurtma mijozga yetkazilganda yoziladi (`HOLD`), Elchi pulni o'tkazganda
`AVAILABLE`, buyurtma qaytsa teskari yoziladi (`REVERSAL`).

## 8. `GET /operator/earnings/movements?page=1&limit=20`

```ts
interface OperatorMovementDto {
  id: string;
  kind: 'FEE' | 'REVERSAL' | 'WITHDRAWAL';
  state: 'HOLD' | 'AVAILABLE' | 'REVERSED' | 'PAID';
  amount: number;           // haq +, teskari yozuv va yechish −
  at: string;
  orderNumber: string | null;
  productName: string | null;
  withdrawalId: string | null;
}
// javob: { items, total, page, limit, totalPages }, yangisi oldin, limit ≤ 100
```

## 9. Pul yechish

`GET /operator/withdrawals?page&limit` — o'z so'rovlari (yangisi oldin). `POST /operator/withdrawals {amount}` — 201:

```ts
interface OperatorWithdrawalDto {
  id: string;
  amount: number;
  taxAmount: number;         // taxPercent bo'yicha (YaTT — 0)
  netAmount: number;
  status: 'REQUESTED' | 'APPROVED' | 'PAYING' | 'PAID' | 'REJECTED' | 'FAILED';
  requiredApprovals: number; // twoApprovalAbove dan yuqori — 2
  approvals: Array<{ approvedBy: string; approvedAt: string }>;
  rejectReason: string | null;
  failReason: string | null;
  createdAt: string;
  paidAt: string | null;
  accountLast4: string | null;
}
```

Qoidalar sotuvchi so'rovi bilan bir xil (kuniga 1 ta, kamida 50 000 so'm, ko'pi bilan `withdrawable`). Rad etish —
400 `BUSINESS_RULE_VIOLATION` (sotuvchi kabi) va mashina o'qiydigan sabab:

| `reason` | Qachon |
| --- | --- |
| `WITHDRAWAL_BELOW_MIN` | `amount < minAmount` (TC3) |
| `WITHDRAWAL_DAILY_LIMIT` | bugun (Toshkent) rad etilmagan so'rov bor |
| `WITHDRAWAL_OVER_AVAILABLE` | `amount > withdrawable` |

`amount` butun musbat emas yoki ortiqcha maydon — 400 `VALIDATION_ERROR`. Tasdiqlanmagan YaTT — 403
`OPERATOR_NOT_APPROVED` (§3). To'lov — moliya qo'lda (`MANUAL`) YaTT hisob raqamiga.

## 10. Boshqa joylarga ta'siri

- `GET /admin/users` («Xodimlar») — YaTT operatorlar xodim emas, ro'yxatga kirmaydi; ular «Operator bozori» yorlig'ida.
- Operator jamoalari va nazoratchi «Operatorlar» ro'yxati — YaTT operatorlar jamoasiz (jamoaga biriktirish — ochiq savol 3).
- Moliya (FE-20 «Pul yechish so'rovlari»): operator so'rovlari shu navbatga `payeeRole: 'OPERATOR'` bilan tushishi,
  ledger hisobi `OPERATOR` — taklif; moliya ekrani bu kartada o'zgartirilmadi.

## 11. Ochiq savollar (ega / backend)

1. **Haq summasi** — bitta yetkazilgan buyurtma uchun qat'iy summami yoki foizmi; sozlama qayerda (FE-14)?
2. **Ushlab turish muddati** — sotuvchi bilan bir xil (Elchi pulni o'tkazguncha)mi yoki qaytarish muddati (14 kun)mi?
3. **Jamoa** — YaTT operator nazoratchi jamoasiga biriktiriladimi (qo'ng'iroq sifati nazorati, qizil ro'yxat)?
4. **JShShIR va guvohnoma tekshiruvi** — my.soliq / reyestr API bilan avtomatikmi yoki admin qo'lda (hozirgi ekran)?
5. **Lid taqsimlash rejimlari** (№190 «sotuvchi rejimlari», BE-82) — bu kartada qurilmadi; FE-56 da taklif qilindi:
   `docs/api-taklif/fe-56-lid-taqsimoti.md` (katalog, sahifa taqsimoti, o'z operatori, nazoratchi guruhlari).
