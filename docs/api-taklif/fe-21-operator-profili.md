# FE-21: nazoratchi — Operator profili — API va taklif

**Holat:** sahifa `/supervisor/operators/{operatorId}` backend `dev` 6dd628d dagi endpointlar bilan ishlaydi (§1);
ko'rsatkichlar, hodisa va bonus uchun backendda endpoint **yo'q** — taklif (§2–§4). Mock —
`src/mocks/handlers/operatorProfile.ts`. Taklif endpointi 404 bersa, sahifa buzilmaydi: dizayndagi hamma blok qoladi,
qiymat o'rnida «—» (§5).

Dizayn: Panel 1 — `nazoratchi-operator-profili` (`.planshet`, `.mobil`, `.holatlar`). Manba — p-n3 §2, §2.2, §9.
Kirish: Operatorlar «Hozir» → operator oynasi → «To‘liq profil».

Jonli yangilanish: holat va «Hozir» — har 5 s (`queue-summary`), profil va qo'ng'iroqlar — har 30 s.

## 1. Ishlatilgan endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Ism, holat, «Hozir», bronlar | `GET /operator/queue-summary` | `operators[] {operatorId, name, state, activeBookings, maxBookings, scheduledCalls, activity}`; `since` — FE-11 §3 taklifi. Hech kirmagan operator bu ro'yxatda yo'q |
| Rejalashtirilgan qo'ng'iroqlar, «Hozir» dagi mijoz | `GET /supervisor/queue` (FE-11 §2 taklifi) yoki `/admin/leads?tab=ACTIVE` | CALLBACK + `operatorId`; `customerName`, `productName`, `bookedUntil` |
| Kod, softfon, qo'shilgan sana, oxirgi kirish | `GET /supervisor/team` (FE-15 §14 taklifi) | profil (§2) bo'lmasa — shu yerdan; u ham bo'lmasa kod `userCode(id)` |
| «Bugun» (zaxira) | `GET /supervisor/metrics?from&to&groupBy=OPERATOR` (BE-55, FE-11 §4) | profil `today` bermasa — operator qatori (qatori yo'q — «—»); jamoa — hamma qatorlar yig'indisi |
| So'nggi qo'ng'iroqlar | `GET /calls?operatorId&from&to&page=1&limit=4` | bugun (Toshkent); «Hammasi · N» — `total` |
| Tinglash | `POST /calls/{id}/recording-link {mode: LISTEN}` | audit `call.recording.listen` (FE-11 §1) |
| Nizoli deb belgilash | `POST /calls/{id}/dispute {kind, reason}` | FE-11 §6.1 taklifi |
| Holatni o'zgartirish | `POST /supervisor/operators/{id}/state {state, reason}` | FE-11 §6.2 taklifi |

## 2. Profil — `GET /supervisor/operators/{id}/profile` (taklif)

Bitta so'rovda sarlavha kartasi, «Bugun», jamoa o'rtachasi, ochiq hodisa va bonus. Ruxsat: SUPERVISOR (faqat o'z
jamoasi operatori), ADMIN, SUPERADMIN. Boshqa jamoa yoki mavjud bo'lmagan operator — 404 `NOT_FOUND`.

```
GET /supervisor/operators/{id}/profile
→ {
  operatorId, name, code,                          — «Operator · U-1051»
  createdAt, lastLoginAt | null,                   — «Hali kirmagan · qo‘shildi 14.01.2027, 14:52»
  softphone: { account, workspace: BROWSER | SIP | APP } | null,   — «Brauzer softfoni · ofis», «softfon 2088»
  generatedAt,                                     — «14.01.2027, 14:37 gacha»
  today: {                                         — «Bugun» (Toshkent kuni)
    attempts, answered | null,                     — «38», «25 suhbat, 13 javobsiz»
    confirmed, valid,                              — «9», tasdiq foizi «41% · 9 / 22 yaroqli»
    firstCallMedianMinutes | null,                 — «4 daq · median»
    upsellRate | null,                             — 2-bosqich (dizaynda «—»)
    bonusAmount | null                             — EQ-04 dan keyin (dizaynda «—»)
  } | null,
  team: { confirmed, valid, firstCallMedianMinutes | null } | null,   — «jamoa 42%», «jamoa 5 daq»
  openIncident: {                                  — soxta tasdiq shubhasi (TZ 7), Firibgarlik markazida
    id, rule: FAKE_CONFIRM, status: OPEN | IN_REVIEW, openedAt, orderIds[]
  } | null,
  bonus: {
    revoked: { at, decidedBy, rule, reason | null, orderIds[], amount | null } | null,  — «Bonus qaytarib olindi — 1 ta buyurtma»
    request: { id, at, status: PENDING | ACCEPTED | REJECTED } | null                    — nazoratchi so'rovi (§4)
  }
}
```

- `team` — shu nazoratchi jamoasi bo'yicha bugun: tasdiq va yaroqli yig'indisi, birinchi qo'ng'iroq medianasi.
- `openIncident` — nazoratchi `/admin/fraud/*` ni o'qiy olmaydi (faqat ADMIN); unga faqat shu qisqa ma'lumot kerak.
- `bonus.revoked.decidedBy` — to'liq ism, frontend qisqartiradi («Nodira K.»).

## 3. Davr ko'rsatkichlari — `GET /supervisor/operators/{id}/stats?from&to` (taklif)

«Tasdiqlaganlari qanday yakunlandi» (rad foizi) va «7 kunda N ta buyurtma tasdiqladi» jadvali. `from`, `to` —
Toshkent sanasi (`YYYY-MM-DD`), davr 1–31 kun; aks holda 400 `VALIDATION_ERROR`. Ruxsat va 404 — §2 dagidek.

```
GET /supervisor/operators/{id}/stats?from=2027-01-08&to=2027-01-14
→ {
  from, to,
  days: [{                                        — har kun, dam olish kuni ham
    date, workday,                                 — workday=false → «10.01 — dam olish»
    attempts, confirmed, valid, firstCallMedianMinutes | null,
    received, refused                              — shu kuni tasdiqlangan buyurtmalardan: mijoz oldi / olmadi
  }],
  total: { attempts, confirmed, valid, firstCallMedianMinutes | null, received, refused, open },
  team: { received, refused } | null               — «Jamoa, shu davr: 30% (72 / 244)»
}
```

- Rad foizi = `refused / (received + refused)` — faqat yakunlangan buyurtmalar; `open` — hali yakunlanmagan.
- Belgi faqat «O‘rtachadan yuqori / yuqori emas»: «ancha» chegarasi TZ'da yo'q [savol 2].
- `total.firstCallMedianMinutes` — butun davr medianasi (kunlik medianalardan emas). `total` kelmasa — frontend
  kunlardan yig'adi (median — «—»).
- Rad foizi bloki doim oxirgi 7 kun (bugun bilan); jadval — tanlangan davr («Oxirgi 7 kun», «Oldingi 7 kun»).
- `workday` — ish jadvali API si yo'q; kelmasa — hamma kun ish kuni.

## 4. Bonusni qaytarish so'rovi — `POST /supervisor/operators/{id}/bonus-revoke-requests` (taklif) [savol 1]

Bonusni faqat admin qaytaradi (BE-35 `REVOKE_BONUS`, Firibgarlik markazi). Nazoratchi so'rovni ochiq soxta tasdiq
hodisasiga qo'shadi; natija profilda («Qaytarish so‘rovi · adminda»), qaror — `bonus.revoked`.

```
POST /supervisor/operators/{id}/bonus-revoke-requests   (SUPERVISOR)
{ incidentId, orderIds: string[], reason }             — reason majburiy, 1–1000 belgi
→ 201 { id, at, status: PENDING }
```

| Javob | Qachon | Ekranda |
|---|---|---|
| 400 `VALIDATION_ERROR` (`reason`) | sabab bo'sh | maydon ostida «Sabab va dalilni yozing — …» (frontend ham tekshiradi) |
| 404 | operator jamoada yo'q / endpoint yo'q | toast «serverda hali yoqilmagan» |
| 409 `FRAUD_INCIDENT_CLOSED` | hodisa yopilgan yoki `incidentId` boshqa | toast «Hodisa yopilgan — sahifa yangilandi.» |
| 409 `CONFLICT` | shu operatorga kutilayotgan so'rov bor | toast (server matni); menyu bandi allaqachon o'chiq |

Audit: `operator.bonus.revoke-request` `{incidentId, orderIds, reason}`, `entityType: User`, `entityId` — operator.

⋯ menyudagi «Bonusni qaytarishni so‘rash» bandi ochiq hodisa bo'lmasa yoki so'rov `PENDING` bo'lsa o'chiq (sababi
`title` da).

## 5. Taklif endpointi yo'q bo'lsa (404)

| Endpoint | Ekranda |
|---|---|
| profil (§2) | ism va holat — `queue-summary`; kod/softfon — `/supervisor/team`; «Bugun» — `/supervisor/metrics?groupBy=OPERATOR`; ular ham yo'q bo'lsa — «—»; hodisa ogohlantirishi va bonus qaytarilgani ko'rinmaydi, bonus so'rovi o'chiq |
| davr (§3) | rad foizi «—», «Jamoa, shu davr: —»; jadvalda 7 kun, qiymatlar «—» |
| so'rov (§4) | toast «serverda hali yoqilmagan» |
| ism hech qayerdan topilmadi | «Operator topilmadi» (dizaynda yo'q kadr — FE-11 operator oynasidagi matn) |
| profil 5xx va ism yo'q | «Profil ochilmadi … Qayta urinish» (holatlar 6) |

«Ma’lumot kam» (holatlar 4): `lastLoginAt = null` yoki bugun, davrda va qo'ng'iroqlarda nol. Noma'lum (404) qiymat
bo'yicha bu holat tanlanmaydi.

## 6. Audit nomlari

Taklif `operator.bonus.revoke-request` — admin «Audit jurnali»da kod bilan; FE-11 dagi `call.recording.listen`,
`call.recording.dispute`, `operator.state.update` profil oynalaridan ham yoziladi.

## 7. [savol]

1. Bonus so'rovi (p-n3 §9 savol 6): nazoratchi so'rovi umuman kerakmi yoki faqat admin qaror qiladimi.
2. Rad foizi «ancha yuqori» chegarasi (p-n3 §9 savol 7) — hozir faqat «yuqori / yuqori emas».
3. «Hodisani ochish» — admin Firibgarlik markazi sahifasi; nazoratchiga ruxsat yo'q. Hozir havola o'chiq
   («Firibgarlik markazi — faqat admin uchun»). Nazoratchiga faqat ko'rish sahifasi kerakmi?
4. «dam olish» — ish jadvali API si yo'q; `workday` ni backend qayerdan oladi.
5. «Bonus hisobi», «Bugun» bonus summasi — EQ-04 gacha placeholder.
