# FE-56: Sotuvchi «Lid taqsimoti» va nazoratchi taqsimot rejimlari — API taklifi

**Holat:** backend dev (`1c296dd`) da bu endpointlarning hech biri yo'q (BE-82 — taqsimot rejimlari, o'z operatori,
nazoratchi ko'rinishi; BE-80 — bozor operatorlari katalogi). Ekranlar quyidagi taklif API ga qurilgan. O'qish so'rovi
yo'li serverda bo'lmasa (NestJS 404 `Cannot GET /api/v1/…`), o'sha blok «… hali mavjud emas — server hali bermaydi»
holatini ko'rsatadi (soxta ma'lumot yo'q), sahifaning qolgani (sahifa sozlamalari, sahifalar ro'yxati, navbat)
ishlayveradi. Mock taklifni to'liq bajaradi (`src/mocks/handlers/leadDistribution.ts`, holat —
`src/mocks/leadDistributionStore.ts`, namunalar — `src/mocks/fixtures/leadDistribution.ts`), mock = backend tekshiruvi —
`src/mocks/handlers/leadDistribution.test.ts`. Operatorlar — FE-57 YaTT operatorlari (`fixtures/operatorMarket.ts`).

Manba: TZ 5-bo'lim 16-qoida («Lid operatorga uch usulda beriladi»: umumiy navbat — sukut, tanlangan operatorlar,
o'z operatori); sahifalar-royxati №93 `sotuvchi-lid-taqsimoti` (holatlar: umumiy, tanlangan, o'z operatori, bo'sh ·
oynalar: operator tanlash, operator qo'shish), №132 `nazoratchi-taqsimot` (uch rejim va guruhlar · oyna: guruh
yaratish). Karkas-E: sotuvchi menyusida «Postback va API» dan keyin (2.9); nazoratchida — «Navbat» ichidagi «Taqsimot»
yorlig'i.

Dizayn: taxtalar chizilmagan. Ekranlar E naqshlarida mavjud sahifalardan:

| Ekran | Yo'l | Rollar | Naqsh |
| --- | --- | --- | --- |
| «Lid taqsimoti» kartasi (rejim, operatorlar, ogohlantirish) | `/affiliate/pages/:id#lid-taqsimoti` | AFFILIATE | Shu sahifadagi «Shablon» kartalari (radio karta) |
| Operator tanlash (oyna) | o'sha | AFFILIATE | FE-57 «Operator bozori» qatorlari, `Dialog` |
| Operator qo'shish (oyna) | o'sha va `/affiliate/distribution?tab=own` | AFFILIATE | `Dialog` + `PhoneInput` |
| Sahifalar ro'yxatidagi qator | `/affiliate/pages` | AFFILIATE | «Holat» ustuni, «Sozlamalar» ro'yxati |
| Lid taqsimoti (sahifalarim, o'z operatorlarim, katalog) | `/affiliate/distribution` | AFFILIATE | Yorliqlar — admin «Buyurtmalar» bo'limlari; sonlar — «JShShIR tekshiruvi» kartalari; jadval — FE-57 |
| Lid taqsimlash rejimlari (sonlar, cheklangan sahifalar, guruhlar) | `/supervisor/distribution` | SUPERVISOR | «Navbat | Taqsimot» bo'limlari; sonlar va jadval — yuqoridagidek |

## 1. `AffiliateStreamDto.distribution` (sahifalar ro'yxati, `GET /affiliate/streams`, `PATCH /affiliate/streams/{id}`)

```ts
distribution?: {
  mode: 'ALL' | 'SELECTED' | 'OWN';   // ALL — umumiy navbat (sukut)
  operatorCount: number;
  operatorNames: string[];            // «Sardor Aliyev» … — qisqa ro'yxat uchun
  unavailable: number;                // lid ololmaydigan biriktirilgan operatorlar (bozordan chiqqan, bloklangan…)
}
```

Maydon yo'q — frontend «Umumiy navbat» deb ko'rsatadi (bu rost: hozirgi backend lidni faqat umumiy navbatga beradi).
Sahifani `PATCH` qilish taqsimotni o'zgartirmaydi — alohida yo'l (§3): `forbidNonWhitelisted` sahifa formasini
notanish maydon bilan rad etmasin.

## 2. `GET /affiliate/operators` (AFFILIATE) — operatorlar katalogi

`?search=&sort=RATING|CONFIRM_RATE|CALLS&page=1&limit=20` (limit ≤ 100; ortiqcha parametr — 400 `VALIDATION_ERROR`).
Faqat **bozorda faol** YaTT operatorlar: ariza tasdiqlangan, shartnomaning amaldagi versiyasi qabul qilingan, bloklanmagan,
bozordan chiqmagan va **hech kimning o'z operatori emas**. Shtatdagi operatorlar katalogda yo'q.

```ts
{ items: Array<{
    id: string; name: string;
    rating: number | null;       // sifat baholari o'rtachasi 0–100 (FE-64), oxirgi 30 kun; baho yo'q — null
    confirmRate: number | null;  // tasdiqlangan / ishlangan lidlar, %, oxirgi 30 kun; lid kam — null
    calls30d: number;
    languages: Array<'uz' | 'ru'>;
    online: boolean;
    marketSince: string;         // ariza tasdiqlangan vaqt
  }>; total; page; limit; totalPages }
```

Telefon, JShShIR, bank ma'lumoti — **yo'q**. Saralash: `RATING` (sukut, null oxirida), `CONFIRM_RATE`, `CALLS`; teng
bo'lsa — ism.

## 3. Sahifa taqsimoti (AFFILIATE, faqat o'z sahifasi)

### 3.1. `GET /affiliate/streams/{id}/distribution`

```ts
{
  streamId: string;
  mode: 'ALL' | 'SELECTED' | 'OWN';
  operators: Array<{ id; name; rating: number | null; confirmRate: number | null;
                     availability: 'ACTIVE' | 'LEFT_MARKET' | 'CONTRACT_OUTDATED' | 'NOT_APPROVED' | 'BLOCKED' }>;
  fallbackMinutes: number | null;   // SELECTED: shu daqiqada olinmasa lid umumiy navbatga o'tadi (taklif — 15)
  updatedAt: string | null;         // ALL va hech qachon o'zgartirilmagan — null
}
```

Boshqa sotuvchining sahifasi — 404 `NOT_FOUND` («Sahifa bu sotuvchiniki emas»; yo'l yo'qligidan farqi — xabar matni).

### 3.2. `PUT /affiliate/streams/{id}/distribution {mode, operatorIds}` → §3.1 javobi

- `mode` — `ALL | SELECTED | OWN`; `operatorIds` — string massiv, takrorsiz; boshqa maydon — 400.
- `ALL` — `operatorIds` bo'sh; `SELECTED` — 1…10; `OWN` — ≥ 1 (ko'pi bilan o'z operatorlari soni). Xato — 400
  `VALIDATION_ERROR`, `details[{field:'operatorIds'}]`.
- `SELECTED` — har operator katalogda bo'lishi kerak (§2), aks holda 400 `OPERATOR_NOT_AVAILABLE` (`details` — kim).
- `OWN` — faqat shu sotuvchining o'z operatori; boshqa sotuvchiniki yoki begona — 400 `OPERATOR_NOT_OWN`; o'ziniki,
  lekin lid ololmaydi (tasdiqlanmagan, bloklangan…) — 400 `OPERATOR_NOT_AVAILABLE`.
- To'xtatilgan sahifa (`status: STOPPED`) — 409 `STREAM_STOPPED`.
- Boshqaning sahifasi — 404 `NOT_FOUND`.

## 4. O'z operatorlari (AFFILIATE)

**Ta'rif (taklif):** o'z operatori — Elchi'da ro'yxatdan o'tgan YaTT operator (FE-57), sotuvchi uni telefon raqami bilan
qo'shadi. U **faqat bitta sotuvchiga** biriktiriladi, katalogda (§2) ko'rinmaydi va faqat shu sotuvchining `OWN`
rejimidagi sahifalari lidini oladi. Ariza hali tasdiqlanmagan operatorni qo'shsa bo'ladi, lekin u tasdiqlanguncha lid
olmaydi (`availability: NOT_APPROVED`).

- `GET /affiliate/own-operators` → `{ items: Array<{ id; name; phoneLast4; availability; rating; confirmRate; addedAt;
  streams /* shu operatorga OWN bilan biriktirilgan sahifalar */ }> }`. To'liq telefon raqami — yo'q.
- `POST /affiliate/own-operators {phone: '+998XXXXXXXXX'}` → 201 (yuqoridagi element). Xatolar:
  400 `VALIDATION_ERROR` (raqam noto'g'ri, ortiqcha maydon); 404 `OPERATOR_NOT_FOUND` (bu raqam bilan operator yo'q);
  409 `OPERATOR_IS_STAFF` (shtatdagi operator), `OPERATOR_ALREADY_ADDED`, `OPERATOR_TAKEN` (boshqa sotuvchiniki),
  `OWN_OPERATOR_LIMIT` (ko'pi bilan 5 ta — taklif).
- `DELETE /affiliate/own-operators/{id}` → `{ removed: true, streamsReset: number }`: operator shu sotuvchining `OWN`
  sahifalaridan chiqariladi; operatori qolmagan sahifa `ALL` ga qaytadi (`streamsReset` — shunday sahifalar soni).
  Ro'yxatda yo'q — 404 `NOT_FOUND`.

## 5. Navbat qoidasi (backend, `POST /operator/leads/next`)

Mock shu qoidani bajaradi (`mockMayTakeLead`, `src/mocks/leadDistributionStore.ts`):

1. Sahifa `ALL` (yoki taqsimot yo'q) — lidni har qanday operator oladi (hozirgidek).
2. `SELECTED` / `OWN` — lidni faqat biriktirilgan **faol** operator oladi.
3. Biriktirilganlarning hech biri lid ololmasa (bozordan chiqqan, bloklangan, shartnoma eskirgan) — lid darhol umumiy
   navbatga o'tadi. **Lid yo'qolmaydi.**
4. `SELECTED` — tanlanganlar lidni `fallbackMinutes` ichida olmasa (lid navbatga tushgan yoki rejim o'zgargan vaqtdan),
   lid umumiy navbatga o'tadi. `OWN` — vaqt bo'yicha o'tish yo'q (sotuvchi shuni tanlagan); faqat 3-band.
5. Nazoratchining ko'chirishi va qizil ro'yxat har qanday rejimda ishlaydi (BE-82).

## 6. `GET /supervisor/distribution` (SUPERVISOR; ADMIN, SUPERADMIN — o'qish)

`?mode=SELECTED|OWN&page=1&limit=20` (`ALL` — 400: umumiy navbat sahifalari bu ro'yxatda emas).

```ts
{
  fallbackMinutes: number | null;
  modes: Array<{ mode: 'ALL' | 'SELECTED' | 'OWN'; pages: number; waitingLeads: number; operators: number | null /* ALL — null */ }>;
  items: Array<{                       // cheklangan sahifalar, kutayotgan lid ko'pi oldin
    streamId; code; productName; sellerName; mode: 'SELECTED' | 'OWN';
    operators: Array<{ id; name; kind: 'STAFF' | 'INDEPENDENT'; availability; online: boolean }>;
    waitingLeads: number; oldestWaitingAt: string | null; updatedAt: string;
  }>;
  total; page; limit; totalPages;
}
```

Mijoz ismi, raqami, manzili — **yo'q** (faqat sonlar).

## 7. Operator guruhlari (SUPERVISOR; o'qish — ADMIN, SUPERADMIN ham)

- `GET /supervisor/distribution/operators` → `{ items: Array<{ id; name; kind; availability; online }> }` — guruhga
  qo'shsa bo'ladigan operatorlar: shtatdagilar va bozorda faol YaTT operatorlar.
- `GET /supervisor/operator-groups` → `{ items: Array<{ id; name; note: string | null; operators: …; createdAt; createdBy }> }`
  (yangisi oldin).
- `POST /supervisor/operator-groups {name, note, operatorIds}` → 201 (faqat SUPERVISOR): `name` 2–60 belgi (trim),
  `note` ≤ 200 yoki `null` (bo'sh satr → `null`), `operatorIds` 1–50, takrorsiz, har biri §7 ro'yxatida. Xato — 400
  `VALIDATION_ERROR` + `details`; nom band — 409 `GROUP_NAME_TAKEN`. `createdBy` — nazoratchi ismi.
- `DELETE /supervisor/operator-groups/{id}` (faqat SUPERVISOR) — guruh o'chadi, operatorlar o'zgarmaydi; yo'q — 404.

Bu kartada guruh — **kuzatish uchun** (kim liniyada, kim lid ololmaydi). Guruhning navbatga ta'siri — ochiq savol 4.

## 8. Rollar

| Yo'l | AFFILIATE | SUPERVISOR | ADMIN / SUPERADMIN | Boshqa |
| --- | --- | --- | --- | --- |
| `/affiliate/operators`, `/affiliate/streams/{id}/distribution`, `/affiliate/own-operators*` | ✓ | 403 | 403 | 403 |
| `GET /supervisor/distribution*`, `GET /supervisor/operator-groups` | 403 | ✓ | ✓ (o'qish) | 403 |
| `POST|DELETE /supervisor/operator-groups*` | 403 | ✓ | 403 | 403 |

Kirmagan — 401.

## 9. Ochiq savollar (ega / backend)

1. **Kutish muddati** — tanlangan operatorlar lidni necha daqiqada olmasa umumiy navbatga o'tadi (taklif — 15; EQ-23
   ochiq)? `OWN` uchun ham muddat kerakmi?
2. **O'z operatori ta'rifi** (TZ 10-savol) — Elchi'da ro'yxatdan o'tgan YaTT operatormi (taklif) yoki sotuvchining
   o'z xodimi (Elchi hisobisiz)? Bir operator bir nechta sotuvchiga biriktirilsa bo'ladimi? Uning haqi kimdan (sotuvchi
   to'laydimi, platforma)?
3. **Operator bozordan chiqdi** — navbatdagi va bronlangan lidlari nima bo'ladi: bron darhol umumiy navbatga qaytadimi
   (taklif — ha, lid yo'qolmaydi), sotuvchiga xabar boradimi (taklif — sozlamada ogohlantirish, FE-30 bildirishnoma)?
4. **Nazoratchi guruhlari va sotuvchi tanlovi** — guruh lidni taqsimlashga ta'sir qiladimi (masalan, rus tilli lidlar —
   faqat shu guruhga)? Ta'sir qilsa — qaysi ustun: sotuvchi tanlovi yoki nazoratchi guruhi? Hozir (taklif) — sotuvchi
   tanlovi, guruh faqat kuzatish uchun.
5. **Katalog** — shtatdagi operatorlar ham tanlansa bo'ladimi (taklif — yo'q, faqat bozor operatorlari)? Reyting manbai —
   FE-64 baholari o'rtachasi (taklif) yoki tasdiq % / qaytish?
6. **Rejim darajasi** (TZ 9-savol) — har sahifa uchun (BE-82, taklif) yoki butun sotuvchi uchun bitta?
7. **Chegaralar** — bitta sahifaga 10 tagacha tanlangan operator, 5 tagacha o'z operatori (taklif).
