# FE-106: operator lid kartasida to‘liq raqam va «Qo‘ng‘iroq qilish» — API taklifi (BE-139)

**Holat:** BE-139 backend dev da bor (PR #221, merge f522725; kontrakt 650ad5d bilan sinxron). To‘liq raqam
(`LeadCardDto.phone`, `AdminLeadCardDto.phone`), qoidalar, audit va `Cache-Control` — §1, backendda tayyor, frontend
shunga moslangan. **Hali yo‘q** — bitta maydon: operator holatidagi `phoneReveal` (§2). U
`contract/pending-endpoints.json` izohidagi ro‘yxatda qoladi («faqat maydonlar»); yangi endpoint so‘ralmaydi.

Frontend tiplari: `LeadCard.phone` — DTO dagi kabi `string | null`, majburiy (`src/features/operator/model/operatorTypes.ts`);
`AdminLeadCard.phone` — DTO dan (`src/features/adminLeads/model/adminLeadTypes.ts`); `OperatorStateInfo.phoneReveal?` —
taklif maydoni (`src/shared/api/contractAssertions.ts`: `_OperatorState` da istisno). Mock: `mockRevealPhone()`
(`src/mocks/handlers/operator.ts`) — §1 jadvalining aynan nusxasi, sozlama `configureMockTelephony({ phoneReveal: true })`
(`src/mocks/telephony.ts`, sukut — o‘chiq).

## 1. BE-139 da bor (650ad5d) — frontend nimaga tayanadi

`phone` — E.164 (`lead.phone_e164`), maydon har doim javobda, quyidagi hollardan tashqari `null`:

| Kim | Qayerda | Shart |
|---|---|---|
| Operator | `POST /operator/leads/next`, `GET /operator/leads/{id}`, `PATCH …/address`, `POST …/items`, `DELETE …/items/{itemId}` | lid o‘zining bronida (`BOOKED`, `bookedUntil` o‘tmagan) |
| Nazoratchi | yuqoridagilar | lidni o‘zi bron qilgan |
| Nazoratchi | `GET /admin/leads/{id}` | lid o‘z jamoasi operatorining yoki o‘zining bronida |

- Sozlama: `OPERATOR_PHONE_REVEAL=on` va telefoniya ulanmagan (`TELEPHONY_API_URL` yo‘q). Telefoniya ulangan bo‘lsa — `null`.
- `CALLBACK`, boshqa operatorning lidi, ro‘yxatlar, eksport — `null` yoki maydonsiz. Admin va superadmin — `null`.
- Audit: har berilish — `identity.activity_log`, `lead.phone.reveal`, obyekt `Lead` + lid ID, `meta: {role, operatorId, ip}`;
  raqamning o‘zi yozilmaydi. Audit yozilmasa — `phone: null`. Admin «Audit jurnali» da `?action=lead.phone.reveal` bilan topiladi
  (frontend: `GET /admin/audit` — o‘zgarishsiz).
- `GET /operator/leads/{id}` va `GET /admin/leads/{id}` — `Cache-Control: private, no-store`.

**Frontend qanday ishlatadi.**
- Operator kartasi (`LeadCardView`): «Telefon» qatorida `+998 90 123 45 67`, «Nusxalash» (buferga E.164) va
  `<a href="tel:+998901234567">Qo‘ng‘iroq qilish</a>`; telefon va planshetda havola ≥ 44 px. `phone` yo‘q, E.164 emas,
  lid `BOOKED` emas yoki `bookedUntil` o‘tgan bo‘lsa — avvalgi yashirin ko‘rinish («Raqam yashirin — qo‘ng‘iroq tizim
  orqali» yoki `****4567`). Natija qo‘lda, BE-15 tugmasi `callEnabled` bo‘yicha (o‘zgarmagan).
- Nazoratchi lid kartasi (`/supervisor/leads/{id}`, `LeadSections`): raqam, «Nusxalash», `tel:` va «bron davomida
  ko‘rinadi» izohi; `null` da «Raqam yashirin».
- Backend talablari bajarilgan: karta fonda takror so‘ralmaydi (`refetchOnWindowFocus: false` — umumiy sukut,
  `useLeadCardQuery` da interval yo‘q; karta faqat ochilganda, manzil saqlanganda va tovar qo‘shilganda/olinganda keladi —
  `staleTime` 30 s), raqam brauzer xotirasiga (localStorage, sessionStorage) yozilmaydi, bron tugagach ekrandan olinadi.

## 2. Hali yo‘q: `OperatorStateDto.phoneReveal` — telefoniyasiz rejim yoqilgan

```jsonc
// GET /operator/state, PUT /operator/state javobi
{ "state": "ONLINE", "activeBookings": 1, "maxBookings": 5, "since": "…", "callEnabled": false,
  "phoneReveal": true }   // OPERATOR_PHONE_REVEAL yoqilgan va telefoniya ulanmagan
```

**Muammo.** Telefon va planshetda (FE-50, DZ-11) ish joyi «Keyingi lid» ni faqat `callEnabled: true` da ochadi — aks
holda operator mijozga qo‘ng‘iroq qila olmaydigan lidni olib qo‘yardi («Qo‘ng‘iroq ulanmagan» eslatmasi). Telefoniyasiz
rejimda `callEnabled` doim `false`. BE-139 masofaviy operatorga ham raqam beradi, lekin frontend rejimni lid kartasidan
oldin bila olmaydi: telefondan ishlovchi operator «Keyingi lid» ni bosa olmaydi. Kompyuterdan olingan (yoki
qayta qo‘ng‘iroq vaqti kelgan) bron telefonda ochiladi — raqam va `tel:` havolasi ishlaydi, tepada «Qo‘ng‘iroq ulanmagan»
eslatmasi turadi (real tekshiruvda ko‘rildi).

**Taklif.** `phoneReveal: boolean` — §1 dagi sozlama sharti (`OPERATOR_PHONE_REVEAL` yoqilgan va telefoniya yo‘q); operatorga
bog‘liq emas. Bu shart `PhoneRevealService` da allaqachon bor — holat javobiga chiqarish kifoya. Frontend tayyor:
masofadan ishlashda `callEnabled || phoneReveal` bo‘lsa «Keyingi lid» ochiq, «Ruxsat berildi» kartasida «o‘z
telefoningizdan qo‘ng‘iroq qilasiz, raqam to‘liq, natijani o‘zingiz belgilaysiz». Mobil raqam talabi
(`RemoteMobileGuard`, 409 `OPERATOR_MOBILE_MISSING`) o‘zgarmaydi. Maydon kelmasa — `false` (hozirgidek).

## 3. Ochiq savollar

1. Masofadan ishlovchi operator: BE-139 ga ko‘ra raqamni oladi ([taklif]). Ega «yo‘q» desa — §2 kerak emas, telefonda
   avvalgidek `****4567`.
2. Admin lid kartasida to‘liq raqam (FE-26 taklifi, «25-qaror»): BE-139 adminga `null` beradi, frontend shunga moslangan
   (adminda «Raqam yashirin», «Mijoz tarixi» havolasi ham yo‘q). Admin ham ko‘rishi kerakmi — ega qarori kerak
   (`docs/api-taklif/fe-26-admin-lidlar-buyurtmalar.md` §6).
