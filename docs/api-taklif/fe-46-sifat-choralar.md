# FE-46: sotuvchi «Sifat va choralar» — qolgan API taklifi

**Holat (backend b0e9ab7):** asosiy yo'llar bor va ekran shularga ulangan (BE-66 / BE-65):

| Yo'l | Ekranda |
|---|---|
| `GET /affiliate/measures?page=1&limit=100` (`AffiliateMeasuresPageDto`) | «Choralar — N ta», «Tafsilot», banner va jazo zinasi |
| `GET /affiliate/measures/overview` (`sanction`, `heldFees`, `streams`, `rules`) | zina qadami, «Ushlab turilgan haq», «Sahifalaringiz sifati», «Qoidalar» |
| `GET /affiliate/streams?page=1&limit=100` | sifat jadvalida mahsulot nomi va «bugun ochildi» |
| `GET /affiliate/stats?from&to&groupBy=STREAM` (BE-28) | «Sotilish» ustuni (oxirgi `windowDays` Toshkent kuni) |
| `fraud_measure` kabinet xabari (WARN, STOP_STREAM, BLOCK_AFFILIATE) | «Bildirishnomalar»: sarlavha va matn o'zgarishsiz, bosilsa `/affiliate/quality` |
| `PUT /admin/settings/fraud/{key}`, `POST …/{key}/cancel` (izoh majburiy, 3–500) | superadmin «Firibgarlik qoidalari»; audit `fraud.setting.update` / `.cancel` |

`GET /affiliate/quality` ham bor, lekin ekranda alohida blok yo'q (dizaynda umumiy sifat kartasi chizilmagan): qoidalar,
jazo, ushlangan haq va oxirgi choralar `overview` va `measures` da bor — ortiqcha so'rov yuborilmaydi.

Server bermaydigan narsalar frontendda hisoblanadi (backend ta'riflari bilan) — quyidagi bo'shliqlar to'ldirilsa, hisob
olib tashlanadi. Mock — `src/mocks/handlers/sellerQuality.ts` (backend shakli va tekshiruvlari bilan).

## 1. Chora holati va dalili (`AffiliateMeasureDto`)

Hozir: `{id, action, streamId, streamCode, leadId, reason, createdAt}`. Dizayn (№87) ko'rsatadigan, lekin kelmaydigan
maydonlar:

```
status: 'ACTIVE' | 'DONE' | 'ENDED',   — «Amalda» · «Bajarildi» · «Tugadi»
endedAt: string | null,
rule: FraudRule | null,                — sarlavhada «sifatsiz trafik», «o‘z buyurtmasi»
evidence: { leads, valid, confirmed, validRate, confirmRate, from, to } | null   — faqat sonlar (QUALITY)
by: 'SYSTEM' | 'ADMIN',                — «Kim» (admin ismi berilmaydi)
```

Hozir frontend: holat tarixdan (ogohlantirish — keyin zinaning keyingi qadami amalda bo'lsa «Bajarildi», aks holda 30 kun
ichida «Amalda» — server jazosi WARNING bilan bir xil;
to'xtatish — sahifa qayta ochilmaguncha; haq — backend `activeHolds` ta'rifi), «Dalil» — admin qarori matni,
«Kim» — «Platforma», qoida nomi sarlavhada yo'q.

## 2. Haqni ushlash muddati sotuvchiga

`AffiliateQualityRulesDto` ga `feeHoldMaxDays` (sozlama `fee_hold_max_days`) va `feeHoldAutoRelease`
(`fee_hold_auto_release`) qo'shilsin. Hozir ekranda «admin qaroriga qadar · 30 kungacha» — sozlama sukuti (superadmin
muddatni o'zgartirsa yoki avtomatik qo'yib yuborishni yoqsa, sotuvchi eski matnni ko'radi).

## 3. Qaror qilingan ushlashlar

`heldFees` faqat faol ushlashlarni beradi. Dizayn holatlari «qo‘yib yuborildi» va «Bekor qilindi — [summa]» uchun oxirgi
qaror (lid, summa, qachon, qanday: `RELEASE_FEE` | `BLOCK_AFFILIATE`) kerak. Hozir frontend qaror vaqti va lidni choralar
tarixidan oladi, bekor qilingan summa ko'rsatilmaydi.

## 4. Tekshiruv vaqti

`overview` ga `lastCheckAt`, `nextCheckAt` (soatlik `fraud-detector`). Hozir sarlavha ostida «oxirgi 7 kun · har soatda
tekshiriladi» (dizayn: «oxirgi tekshiruv 14:20 · keyingisi bir soatdan keyin»).

## 5. Xabar

- `HOLD_FEE` va `RELEASE_FEE` da ham kabinet xabari (dizayn xabar-sotuvchi: «Haq ushlab turildi», «Haq qo‘yib yuborildi»).
- `data` ga `measureId` (`fraud_action.id`): bosilganda shu chora oynasi ochiladi (`/affiliate/quality?measure=<id>`).

## 5a. Mijoz telefoni (3-mezon)

Choralar tarixi (`reason`) va xabar matni (`body`) admin yozgan sababni o'zgarishsiz beradi — sababda telefon raqami
bo'lsa, javobda ham bor. Frontend raqamni ekranda `****4567` qilib ko'rsatadi; taklif — backend ham sotuvchiga
beriladigan `reason` va xabar matnida raqamni niqoblasin (`maskPhone`).

## 6. Firibgarlik sozlamalari

- Ekranda backenddagi 21 kalitning hammasi (`GET /admin/settings/fraud` dagi `value`, `min`, `max`); dizayndagi «chegara
  TZ’da yo‘q» qatorlari (bir qurilma, bir manzil, rad foizi) endi server qiymati bilan — son va davr alohida qatorda.
- Boshlang'ich qatorlar izohi (`lead.fraud_setting`, migratsiya): «Boshlang‘ich qiymat — TZ 7-bo‘lim va [taklif]
  (BE-65 migratsiyasi)» (19 kalit) va «Boshlang‘ich qiymat — IP qoidasi bilan bir xil [taklif] (BE-53 migratsiyasi)»
  (`spam_device_*`, 2 kalit) ichki belgili — ekran migratsiya qatorlarini bitta «Tizim · boshlang‘ich qiymatlar» yozuvi
  deb ko'rsatadi, izohini ko'rsatmaydi. Taklif: migratsiya izohi foydalanuvchiga mos matn bo'lsin («Boshlang‘ich qiymat»).
- Dizaynda izoh «ixtiyoriy», backendda majburiy — ekran backendga moslandi («majburiy · audit jurnaliga yoziladi»).

## 7. Savollar

1. «E’tiroz bildirish» (dizaynda, 38-savol) — kim ko'radi, javob muddati; javobgacha tugma ko'rsatilmaydi.
2. Bloklangan sotuvchi kabinetga kiradimi — «Hisobingiz bloklangan» holati faqat kirish ruxsat etilsa ko'rinadi.
3. «Kreativ o‘chirildi» (TZ 7 «aldovli reklama») — `FraudActionType` da yo'q; dizayndagi bu holat chizilmaydi.
4. Ogohlantirish va to'xtatish muddati (dizaynda belgilanmagan) — «Muddat: —».
