# FE-106: operator lid kartasida to‘liq raqam va «Qo‘ng‘iroq qilish» — API taklifi (BE-139)

**Holat:** BE-139 («MVP: telefoniyasiz rejimda operatorga mijozning to‘liq raqami») backend dev (22a9115) da **yo‘q**.
Yangi endpoint so‘ralmaydi (`contract/pending-endpoints.json` da yangi qator yo‘q, faqat izohdagi ro‘yxatda) — mavjud
javoblarga **ikki maydon**: lid kartasida `phone` (§1) va operator holatida `phoneReveal` (§2). Audit — §3.

Real server bu maydonlarni bermasa ekran avvalgidek ishlaydi: kartada «Raqam yashirin — qo‘ng‘iroq tizim orqali»
(kompyuter) yoki `****4567` (telefon va planshet), BE-15 «Qo‘ng‘iroq qilish» tugmasi `callEnabled` bo‘yicha, natija qo‘lda.

Frontend tiplari: `LeadCard.phone?: string | null`, `OperatorStateInfo.phoneReveal?: boolean | null`
(`src/features/operator/model/operatorTypes.ts`); `src/shared/api/contractAssertions.ts` da taklif maydoni sifatida
belgilangan (`_LeadCard`, `_OperatorState`). Mock: `src/mocks/handlers/operator.ts` (`revealedPhone`), sozlama —
`configureMockTelephony({ phoneReveal: true })` (`src/mocks/telephony.ts`, sukut — o‘chiq).

## 1. `LeadCardDto.phone` — mijozning to‘liq raqami (E.164)

```jsonc
{
  "id": "7001",
  "status": "BOOKED",
  "customerName": "Aziza",
  "phoneMasked": "****4567",
  // BE-139: telefoniyasiz rejimda, lid so'rovchining bronida — to'liq raqam; boshqa hollarda null
  "phone": "+998901234567",
  // ...LeadCardDto ning qolgan maydonlari o'zgarmaydi
}
```

**Qaysi javoblarda** — `LeadCardDto` qaytaradigan hamma operator yo‘llari (`operator-leads.controller.ts`,
`@Roles(OPERATOR_LEAD, SUPERVISOR, SUPERADMIN)`):

| Yo‘l | Qachon |
|---|---|
| `POST /operator/leads/next` | «Keyingi lid» — bron qilingan karta |
| `GET /operator/leads/{id}` | kartani ochish (va sahifa yangilanganda) |
| `PATCH /operator/leads/{id}/address` | manzil saqlangach yangi karta |
| `POST /operator/leads/{id}/items`, `DELETE /operator/leads/{id}/items/{itemId}` | qo‘shimcha tovar (BE-45) — yangi karta |

Hammasi bitta joydan quriladi (`lead-card.service.ts` → `build()`), shuning uchun qoida bitta funksiyada bo‘lsa yetadi.

**Qoida** (frontend mock xuddi shunday ishlaydi):
- Sozlama `OPERATOR_PHONE_REVEAL` yoqilgan **va** telefoniya ulanmagan (`TELEPHONY_API_URL` yo‘q). Telefoniya ulangan
  bo‘lsa sozlama e’tiborsiz — `phone: null`.
- Lid so‘rovchida bron qilingan: `lead.operator_id = sub` va `status = BOOKED`. Rejalashtirilgan qo‘ng‘iroq (`CALLBACK`)
  kartasida — `null`: vaqti kelganda operator uni «Keyingi lid» bilan oladi, lid `BOOKED` bo‘ladi va raqam keladi.
- Rol: `OPERATOR_LEAD` va o‘z ish joyidagi `SUPERVISOR` (FE-32). `SUPERADMIN` — `null` (kartada «boshqa rollarda niqob
  o‘zgarmaydi»).
- Masofadan ishlovchi operator (BE-78, telefon yoki planshet) ham oladi — BE-139 dagi [taklif]. Ega boshqacha desa,
  backend masofaviy so‘rovda (`isRemoteClient`) `null` beradi — frontendda o‘zgarish kerak emas.
- Boshqa hamma hol — `null`. Maydon har doim javobda bo‘ladi (`@ApiProperty({ type: String, nullable: true })`),
  frontend esa maydon umuman yo‘qligini ham (`undefined`) «yo‘q» deb biladi.
- Format — E.164 (`lead.phone_e164`, masalan `+998901234567`), `phoneMasked` ning oxirgi 4 raqami bilan bir xil.
- O‘zgarmaydi: `GET /operator/leads` ro‘yxati, nazoratchi va admin ekranlari, eksport, sotuvchi API — hammasi niqob bilan.

**Frontend qanday ishlatadi.** Kartaning «Telefon» qatorida: `+998 90 123 45 67`, «Nusxalash» (buferga E.164) va
`<a href="tel:+998901234567">Qo‘ng‘iroq qilish</a>` — telefon va planshetda bir bosishda qo‘ng‘iroq oynasi, kompyuterda
tizimdagi qo‘ng‘iroq dasturi. Tanib bo‘lmaydigan qiymat (E.164 emas) kelsa — avvalgi yashirin ko‘rinish. Natija
avvalgidek qo‘lda kiritiladi; BE-15 tugmasi `callEnabled` bo‘yicha (o‘zgarmagan).

## 2. `OperatorStateDto.phoneReveal` — telefoniyasiz rejim yoqilgan

```jsonc
// GET /operator/state, PUT /operator/state javobi
{ "state": "ONLINE", "activeBookings": 1, "maxBookings": 5, "since": "…", "callEnabled": false,
  "phoneReveal": true }   // OPERATOR_PHONE_REVEAL yoqilgan va telefoniya ulanmagan
```

**Muammo.** Telefon va planshetda (FE-50, DZ-11) ish joyi «Keyingi lid» ni faqat `callEnabled: true` da ochadi — aks
holda operator mijozga qo‘ng‘iroq qila olmaydigan lidni olib qo‘yardi («Qo‘ng‘iroq ulanmagan» kartasi). Telefoniyasiz
MVP da `callEnabled` doim `false`, shuning uchun telefondan ishlovchi operator lid ola olmaydi — kartadagi `tel:`
havolasigacha yetib bormaydi. Frontend rejimni lid kartasidan oldin bilishi kerak.

**Taklif.** `phoneReveal: boolean` — §1 dagi sozlama sharti (`OPERATOR_PHONE_REVEAL` va telefoniya yo‘q); operatorga
bog‘liq emas. Frontend: masofadan ishlashda `callEnabled || phoneReveal` bo‘lsa «Keyingi lid» ochiq, «Ruxsat berildi»
kartasida «o‘z telefoningizdan qo‘ng‘iroq qilasiz, raqam to‘liq, natijani o‘zingiz belgilaysiz». Mobil raqam talabi
(`RemoteMobileGuard`, 409 `OPERATOR_MOBILE_MISSING`) o‘zgarmaydi. Maydon kelmasa — `false` (hozirgidek).

## 3. Audit

Har to‘liq raqam berilishi — `identity.activity_log` (BE-139 «Har berilish auditda»):

```jsonc
{ "action": "lead.phone.reveal", "entityType": "Lead", "entityId": "7001", "actorId": "22",
  "meta": { "via": "GET /operator/leads/:id", "remote": false } }
```

Frontend kartani ochganda, manzil saqlanganda, qo‘shimcha tovar qo‘shilganda/olinganda va oyna qayta faollashganda
(React Query `refetchOnWindowFocus`) so‘raydi — bitta bronda bir necha marta. Taklif: bitta bron (`lead_id`,
`operator_id`, `booked_at`) uchun bitta yozuv, yoki har javob — backend tanlaydi. Admin «Audit jurnali» amalni kod
bilan ko‘rsatadi va «Amal» filtri bilan topadi (`?action=lead.phone.reveal`) — frontendda o‘zgarish kerak emas.

## 4. Ochiq savollar

1. `CALLBACK` kartasida ham raqam kerakmi (operator rejalashtirilgan vaqtdan oldin o‘zi qo‘ng‘iroq qilmoqchi bo‘lsa)?
   Taklif — yo‘q (§1), qo‘ng‘iroq vaqti kelganda lid baribir bronga o‘tadi.
2. Masofadan ishlovchi operatorga ham beriladimi? Taklif — ha (BE-139 [taklif]); ega «yo‘q» desa, faqat backend o‘zgaradi.
3. Audit — har javobmi yoki bronda bir marta (§3)?
