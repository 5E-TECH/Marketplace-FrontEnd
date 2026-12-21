# FE-43: moliya «Soliq hisobotlari» — 1% reestri va sotuvchi daromad ma’lumotnomasi — API taklifi (BE-63)

**Holat (backend dev b0e9ab7 / 5d1d54a, 2026-12-21):** BE-63 backendda **yo‘q** — `tax`, `registry`, `income-statement`
yo‘llari ham, DTO lari ham yo‘q. Lekin 1% reestrining hamma raqami real API da bor, shuning uchun sahifa **real ma’lumotdan**
quriladi (pastda «Hozir»), taklif esa uni server tomonga ko‘chirish uchun.

## Hozir: reestr real ma’lumotdan (frontend)

| Nima | Qayerdan | Rollar |
| --- | --- | --- |
| To‘langan so‘rovlar: `amount` (yalpi), `taxAmount` (1%), `netAmount`, `paidAt`, `affiliateId` | `GET /admin/finance/withdrawals?status=PAID&page&limit=100` — hamma sahifa | ADMIN, FINANCE, SUPERADMIN |
| F.I.Sh., JShShIR oxirgi 4 raqami, ariza holati va ID si | `GET /admin/finance/self-employed?page&limit=100` — hamma sahifa (har sotuvchining oxirgi arizasi) | ADMIN, FINANCE, SUPERADMIN |
| To‘liq JShShIR («Ko‘rsatish») | `POST /admin/finance/self-employed/{id}/reveal` — **avval** audit `self-employed.reveal` (`entityType=SelfEmployed`), yozilmasa ochilmaydi | FINANCE, SUPERADMIN |

- Oy — `paidAt` ning Toshkent oyi. «To‘landi» bitta tranzaksiyada `WITHDRAWAL_PAID` jurnalini yozadi (AFFILIATE −summa,
  **TAX +1%**, COD_CLEARING +kartaga), shuning uchun reestr jami = shu oydagi `TAX` hisobi yozuvlari yig‘indisi
  (`GET /admin/finance/accounts/TAX/-/entries?journalKind=WITHDRAWAL_PAID&from&to`). Real backend tekshiruvi ikkalasini
  ham solishtiradi (so‘rovlar yig‘indisi = TAX yozuvlari = bazadagi yig‘indi).
- Frontend foizni o‘zi hisoblamaydi: faqat server `taxAmount` larini qo‘shadi (backend 1% ni yuqoriga yaxlitlaydi —
  `ceil(amount / 100)`).
- CSV — brauzerda (`buildCsv`: UTF-8 BOM, «;», CRLF, oxirida «Jami»), JShShIR **niqoblangan** (`****4018`).
- Gateway `forbidNonWhitelisted`: ro‘yxatga faqat `status`, `page`, `limit` yuboriladi; `limit ≤ 100`.

**Bu yo‘lning kamchiliklari (BE-63 nega kerak):**

1. Backendda oy filtri va yig‘indisi yo‘q — brauzer **hamma** to‘langan so‘rovni o‘qiydi (100 tadan; 10 000 dan oshsa sahifa
   «juda ko‘p» deydi). Ro‘yxat `createdAt` bo‘yicha — oldinroq yaratilib shu oyda to‘langan so‘rov bo‘lishi mumkin, erta
   to‘xtab bo‘lmaydi.
2. **To‘lov paytidagi JShShIR saqlanmaydi.** Ro‘yxat har sotuvchining *oxirgi* arizasini beradi; sotuvchi keyin boshqa
   JShShIR bilan qayta yuborgan bo‘lishi mumkin (lokal bazada sotuvchi 21 ning uch arizasida uch xil JShShIR). Frontend
   arizasi oydagi birinchi to‘lovdan keyin yuborilgan qatorni belgilaydi («soliq ro‘yxatida tekshiring»).
3. Qo‘lda belgilangan maqom (`PUT /admin/finance/affiliates/{id}/self-employed`) — arizasi yo‘q, JShShIR umuman yo‘q:
   qatorda «JShShIR yo‘q».
4. Soliq organiga to‘liq JShShIR kerak — brauzer har sotuvchini alohida ochsa, har biri alohida audit; server fayli bitta
   audit yozuvi bilan to‘liq JShShIR beradi (§2).
5. XLSX — brauzerda kutubxona yo‘q; server fayli (§2).
6. Sotuvchi ma’lumotnomasi — soliq agenti nomidan hujjat, faqat server (§3).

## 1. `GET /admin/finance/tax/registry?month=YYYY-MM&page&limit` — oylik reestr (frontend yig‘ishini almashtiradi)

Rollar: FINANCE, SUPERADMIN (ADMIN — 403, `accounts` dagi kabi). Query da faqat `month` (majburiy, `^\d{4}-(0[1-9]|1[0-2])$`
— aks holda 400 `["month: YYYY-MM kerak"]`), `page` ≥ 1, `limit` 1..100. Kelajak oy — 200, bo‘sh.

```json
{
  "month": "2026-12", "from": "2026-12-01", "to": "2026-12-31", "generatedAt": "2027-01-02T04:00:00.000Z",
  "items": [
    {
      "affiliateId": "21", "fullName": "Sinov Sotuvchi", "applicationId": "3", "pinflLast4": "3079",
      "pinflSource": "PAYOUT", "selfEmployedStatus": "VERIFIED",
      "payouts": 1, "grossAmount": 50000, "taxAmount": 500, "netAmount": 49500,
      "firstPaidAt": "2026-12-10T18:47:42.034Z", "lastPaidAt": "2026-12-10T18:47:42.034Z"
    }
  ],
  "totals": { "sellers": 1, "payouts": 1, "grossAmount": 50000, "taxAmount": 500, "netAmount": 49500 },
  "ledgerTaxAmount": 500,
  "total": 1, "page": 1, "limit": 20, "totalPages": 1
}
```

- Qator — sotuvchi; oy — `withdrawal_request.paid_at` Toshkent oyi (`status = PAID`). Tartib — F.I.Sh., keyin ID.
- `applicationId`, `pinflLast4` — **to‘lov paytida tasdiqlangan** ariza (`pinflSource: PAYOUT`); taklif: «To‘landi» da
  `withdrawal_request.self_employed_application_id` ni saqlash. Saqlanmagan eski to‘lovlarda — oxirgi ariza
  (`pinflSource: LATEST`). Ariza yo‘q (qo‘lda belgilangan) — `null`, `pinflSource: NONE`.
- `totals` — butun oy (sahifa emas); `ledgerTaxAmount` — shu oyda `TAX` hisobiga `WITHDRAWAL_PAID` bilan yozilganlar
  yig‘indisi: `totals.taxAmount` ga teng bo‘lishi shart (MOL-8 o‘zini tekshirishi), teng bo‘lmasa frontend ogohlantiradi.

## 2. `GET /admin/finance/tax/registry/export?month=YYYY-MM&format=csv|xlsx` — reestr fayli

Rollar: FINANCE, SUPERADMIN. Query da faqat `month` va `format` (sukut `csv`); boshqa parametr — 400.

- Ustunlar: `№; Sotuvchi (F.I.Sh.); Sotuvchi ID; JShShIR; To‘lovlar soni; To‘langan daromad, so‘m; Ushlangan soliq 1%, so‘m;
  Kartaga o‘tkazilgan, so‘m; Birinchi to‘lov; Oxirgi to‘lov`, oxirida «Jami» qatori. **JShShIR — to‘liq** (soliq organi
  uchun), summalar butun so‘m.
- CSV: UTF-8 BOM, «;», CRLF. XLSX: bitta varaq `1% YYYY-MM`.
- `Content-Disposition: attachment; filename*=UTF-8''soliq-reestri_01.12-31.12.2026.xlsx` (frontend nomni shundan oladi —
  FE-02 `downloadFile`).
- Har yuklab olish auditga **avval** yoziladi: `tax-registry.export`, `entityType=TaxRegistry`, `entityId=<month>`,
  `meta: { month, format, rows, taxAmount }`; yozilmasa — 503 (fayl berilmaydi), `self-employed.reveal` kabi.
- `Cache-Control: private, no-store`.

Frontend: «XLSX» tugmasi shu yo‘lni `format=xlsx` bilan chaqiradi; 404 (hozirgi backend) — «XLSX fayli serverda hali
tayyorlanmaydi — CSV ni yuklab oling» (soxta fayl yo‘q). CSV hozircha brauzerda yasaladi (JShShIR niqoblangan); §2 kelgach
CSV ham shu yo‘ldan olinadi.

## 3. `GET /affiliate/tax/income-statement?period=YYYY-MM|YYYY` — sotuvchi daromad va soliq ma’lumotnomasi (PDF)

Rollar: AFFILIATE (o‘ziniki). Query da faqat `period`: oy (`2026-12`) yoki yil (`2026`); boshqa format — 400
`["period: YYYY-MM yoki YYYY kerak"]`; kelajak davr — 400 «Davr hali kelmagan».

- Mazmun (`hujjat-daromad-malumotnomasi`, №279 — chizilmagan; `hujjat-tolov-kvitansiyasi` uslubida): soliq agenti
  (platforma) rekvizitlari, sotuvchi F.I.Sh. va JShShIR (niqoblangan), davr, har to‘lov qatori (sana, so‘ralgan, 1%, kartaga),
  jami, «Platforma soliq agenti sifatida 1% ni ushlab qoldi», sana va raqam.
- Davrda to‘lov yo‘q — 200, nol jami bilan hujjat (sotuvchi «daromad yo‘q» ma’lumotnomasini ham olishi mumkin).
- `Content-Disposition: attachment; filename*=UTF-8''daromad-malumotnomasi_2026-12.pdf`; `Cache-Control: private, no-store`.

Frontend: «JShShIR va soliq maqomi» sahifasi — «Soliq — 1%» kartasida «Ushlangan soliq» (hamma to‘langan so‘rovlar
1% i), ostida «Daromad va soliq ma’lumotnomasi» kartasi: davr tanlovi (12 oy, 2 yil), shu davrning real jami (o‘z
to‘langan so‘rovlari, `GET /affiliate/withdrawals?status=PAID`) va «PDF yuklab olish». 404 — «Ma’lumotnoma fayli hali
tayyorlanmaydi; yuqoridagi summalar — to‘langan so‘rovlaringiz bo‘yicha» (soxta fayl yo‘q).

## Keyin (FE-81)

QQS va aylanma solig‘i (`moliya-soliq` «turlar») — FE-81. Sahifada turlar qatori bor, ular hozir yopiq.
