# FE-56: Sotuvchi «Lid taqsimoti» va nazoratchi taqsimot rejimlari — API (BE-82) va qolgan taklif

**Holat (backend dev `9de4b39`, BE-82 — PR #199):** sotuvchi qismi backendda bor va frontend shu haqiqiy API ga
ulangan (§2–§3, §5). Nazoratchi «Taqsimot» (rejimlar sonlari, cheklangan sahifalar, operator guruhlari) BE-82 ga
kirmagan — taklif bo'lib qoladi (§6–§7, `contract/pending-endpoints.json`). O'qish so'rovi yo'li serverda bo'lmasa
(NestJS 404 `Cannot GET /api/v1/…`) o'sha blok «… hali mavjud emas — server hali bermaydi» holatini ko'rsatadi (soxta
ma'lumot yo'q), sahifaning qolgani ishlaydi. Biznes 404 («Sahifa topilmadi») — oddiy xato.

Mock (`src/mocks/handlers/leadDistribution.ts`, holat — `src/mocks/leadDistributionStore.ts`, namunalar —
`src/mocks/fixtures/leadDistribution.ts`) sotuvchi yo'llarida backend javoblari, matnlari va tekshiruv tartibini
takrorlaydi; mock = backend tekshiruvi — `src/mocks/handlers/leadDistribution.test.ts`. Real tekshiruv —
`/home/hucker/elchi-wt/real/fe56-check.mjs` (UI = API = DB).

Manba: TZ 5-bo'lim 16-qoida («Lid operatorga uch usulda beriladi»: umumiy navbat — sukut, tanlangan operatorlar,
o'z operatori); sahifalar-royxati №93 `sotuvchi-lid-taqsimoti`, №132 `nazoratchi-taqsimot`. Karkas-E: sotuvchi
menyusida «Postback va API» dan keyin (2.9); nazoratchida — «Navbat» ichidagi «Taqsimot» yorlig'i.

Dizayn: taxtalar chizilmagan. Ekranlar E naqshlarida mavjud sahifalardan:

| Ekran | Yo'l | Rollar | Naqsh |
| --- | --- | --- | --- |
| «Lid taqsimoti» kartasi (rejim, operatorlar, ogohlantirish) | `/affiliate/pages/:id#lid-taqsimoti` | AFFILIATE | Shu sahifadagi «Shablon» kartalari (radio karta) |
| Operator tanlash (oyna) | o'sha | AFFILIATE | FE-57 «Operator bozori» qatorlari, `Dialog` |
| Sahifalar ro'yxatidagi qator | `/affiliate/pages` | AFFILIATE | «Holat» ustuni, «Sozlamalar» ro'yxati |
| Lid taqsimoti (sahifalarim, o'z operatorlarim, katalog) | `/affiliate/distribution` | AFFILIATE | Yorliqlar — admin «Buyurtmalar» bo'limlari; sonlar — «JShShIR tekshiruvi» kartalari; jadval — FE-57 |
| Lid taqsimlash rejimlari (sonlar, cheklangan sahifalar, guruhlar) | `/supervisor/distribution` | SUPERVISOR | «Navbat \| Taqsimot» bo'limlari; sonlar va jadval — yuqoridagidek |

## Qisqacha: nima haqiqiy, nima farq qildi, nima yo'q

| Taklif (1-tur) | Backend BE-82 | Frontend |
| --- | --- | --- |
| `GET /affiliate/operators` — katalog (reyting, tasdiq %, qo'ng'iroqlar, tillar, liniyada, sahifalash) | `GET /affiliate/distribution-operators` → `[{id, name, own}]` — faol operatorlar, ≤ 100, statistikasiz | Katalog va tanlash oynasi — ism, «O‘z operatori» belgisi, ism bo'yicha qidiruv; reyting va saralash olib tashlandi |
| `GET\|PUT /affiliate/streams/{id}/distribution`, `operators[].availability`, 1–10 | Bor: `{streamId, mode, operators[{id,name,own}], fallbackMinutes, ownModeEnabled}`, SELECTED 1–20 | Haqiqiy; «lid ololmaydi» — tanlangan, lekin faol ro'yxatda yo'q operator |
| `AffiliateStreamDto.distribution` (ro'yxatda) | Yo'q | Har sahifa uchun `GET …/distribution` (keshi sahifa sozlamasi bilan bitta) — taklif §1 qoladi |
| `GET\|POST /affiliate/own-operators`, `DELETE …/{id}` (sotuvchi telefon bilan qo'shadi) | Yo'q: o'z operatorini **superadmin** biriktiradi (`/admin/lead-distribution/own-operators`) | «O‘z operatorlarim» — faqat ko'rish (`own: true` lar); qo'shish oynasi olib tashlandi |
| Kutish muddati 15 daq, faqat SELECTED | `selectedFallbackMinutes` (sukut 10, 1–1440), superadmin sozlamasi; OWN uchun ham | Matnlarda serverdagi qiymat |
| OWN darhol ishlaydi | `ownModeEnabled` (sukut o'chiq); o'chiq bo'lsa OWN sahifa ALL kabi | OWN faqat yoqilganda ko'rinadi; o'chiq yoki o'z operatori yo'q — halol izoh |
| To'xtatilgan sahifa — 409 | Backend rad etmaydi | Interfeys to'xtatilgan sahifada kartani faqat ko'rsatadi |
| Nazoratchi §6–§7 | Yo'q | Taklif; real backendda «hali mavjud emas» |

## 1. Sahifalar ro'yxatida rejim (taklif, qoladi)

Backend `GET /affiliate/streams` qatorida taqsimot yo'q, shuning uchun ro'yxat («Mening sahifalarim», «Lid taqsimoti»)
har sahifa uchun §3 ni so'raydi. Taklif: ro'yxat qatoriga `distributionMode: 'ALL' | 'SELECTED' | 'OWN'` va
`distributionOperatorCount: number` — N ta so'rov kerak bo'lmaydi (ismlar baribir sahifa sozlamasida).

## 2. `GET /affiliate/distribution-operators` (AFFILIATE) — haqiqiy

→ `Array<{ id: string; name: string | null; own: boolean }>`: faol `OPERATOR_LEAD` (faol, bloklanmagan, o'chirilmagan,
ko'pi bilan 100), boshqa sotuvchining o'z operatori yo'q; `own` — shu sotuvchiga biriktirilgan. Telefon va boshqa
shaxsiy ma'lumot yo'q. Tanlangan operator bu ro'yxatda bo'lmasa (bloklandi, o'chirildi, boshqaga biriktirildi) —
interfeys ogohlantiradi (TC2).

Taklif (qoladi): katalog uchun statistika — reyting (FE-64 baholari), tasdiq %, 30 kunlik qo'ng'iroqlar, tillar,
liniyada; 100 dan ko'p operator bo'lsa — `?search&page&limit`.

## 3. Sahifa taqsimoti (AFFILIATE, faqat o'z sahifasi) — haqiqiy

- `GET /affiliate/streams/{id}/distribution` → `{ streamId; mode: 'ALL'|'SELECTED'|'OWN'; operators: Array<{id; name; own}>
  /* faqat SELECTED, bloklangani ham */; fallbackMinutes: number; ownModeEnabled: boolean }`.
- `PUT /affiliate/streams/{id}/distribution {mode, operatorIds?}` → o'sha javob. `operatorIds` faqat SELECTED da.

Xatolar (hammasi 400 `VALIDATION_ERROR`, `message: [..]`, `details: [{field, error}]`), backend tartibida:

| Holat | `field` | Matn |
| --- | --- | --- |
| Ortiqcha maydon | (nomi) | `property X should not exist` |
| Noto'g'ri rejim | `mode` | `mode must be one of the following values: ALL, SELECTED, OWN` |
| > 20, takror | `operatorIds` | class-validator matnlari |
| Son emas | `operatorIds` | `operatorIds musbat son bo‘lishi kerak` |
| Begona sahifa | — | 404 `Sahifa topilmadi` |
| ALL/OWN + ID | `operatorIds` | `operatorIds faqat SELECTED rejimida beriladi (…)` |
| SELECTED bo'sh | `operatorIds` | `operatorIds SELECTED rejimida 1–20 ta operator tanlanadi` |
| Boshqa sotuvchining o'z operatori | `operatorIds` | `operatorIds boshqa sotuvchining operatori tanlanmaydi: …` |
| Faol emas | `operatorIds` | `operatorIds faqat faol operator tanlanadi: …` |
| OWN o'chiq | `mode` | `mode OWN (…) hali yoqilmagan (…)` |
| OWN, o'z operatori yo'q | `mode` | `mode OWN uchun sotuvchining o‘z operatori kerak — hali biriktirilmagan` |

Server matnida ichki belgilar bor, shuning uchun interfeys `details[].field` bo'yicha o'z matnini ko'rsatadi
(`operatorIds` — «operatorlardan biri endi lid ololmaydi…», `mode` — «O‘z operatorim rejimi hozir mavjud emas…»,
404 — «Sahifa topilmadi»). `operatorIds` rad etilsa faol operatorlar ro'yxati yangilanadi va ogohlantirish chiqadi.

Mock farqi: mock ID lari `U-0003` ko'rinishida, shuning uchun mock `operatorIds` da `U-` prefiksini ham qabul qiladi.

## 4. O'z operatori — admin API (BE-82), sotuvchi qismi taklif

Haqiqiy (frontend hozircha ishlatmaydi — administrator ekrani bu kartada yo'q):
`GET|PUT /admin/settings/lead-distribution` (`selectedFallbackMinutes` 1–1440, `ownModeEnabled`; o'qish ADMIN,
yozish SUPERADMIN), `GET /admin/lead-distribution/own-operators?affiliateId=`, `PUT …/own-operators/{operatorId}
{affiliateId}` (boshqaga biriktirilgan — 409; boshqa sotuvchilarning SELECTED idan chiqariladi), `DELETE …/{operatorId}`.

Taklif (qoladi): sotuvchi o'z operatorini o'zi qo'shishi/olib tashlashi (`/affiliate/own-operators`) yoki ariza
berishi; superadmin uchun «Lid taqsimoti sozlamalari» ekrani (alohida karta).

## 5. Navbat qoidasi (backend `lead-distribution.ts`, `POST /operator/leads/next`)

- Qayta qo'ng'iroq egasi lidni har doim oladi.
- O'z operatori (OWN yoqilgan va biriktirilgan): faqat o'z sotuvchisi sahifalaridan; SELECTED sahifada — tanlangan
  bo'lsa. Sahifasiz lid — yo'q.
- Platforma operatori: ALL — ha; SELECTED — tanlangan yoki lid `selectedFallbackMinutes` kutdi; OWN — OWN o'chiq,
  kutdi yoki sotuvchida o'z operatori yo'q. «Kutdi» = `GREATEST(created_at, COALESCE(next_attempt_at, created_at))`
  dan beri muddat o'tdi.
- Tanlangan operator bloklansa ham tanlovda qoladi — lid muddatdan keyin umumiy navbatga o'tadi (yo'qolmaydi).

Mock `mockMayTakeLead` shu qoidani takrorlaydi (operator «Keyingi lid» mocki).

## 6. `GET /supervisor/distribution` (taklif; SUPERVISOR, ADMIN, SUPERADMIN — o'qish)

`?mode=SELECTED|OWN&page=1&limit=20` (`ALL` — 400).

```ts
{
  fallbackMinutes: number | null;
  modes: Array<{ mode: 'ALL' | 'SELECTED' | 'OWN'; pages: number; waitingLeads: number; operators: number | null /* ALL — null */ }>;
  items: Array<{                       // cheklangan sahifalar, kutayotgan lid ko'pi oldin
    streamId; code; productName; sellerName; mode: 'SELECTED' | 'OWN';
    operators: Array<{ id; name; availability: 'ACTIVE' | 'INACTIVE'; online: boolean }>; // OWN — sotuvchining o'z operatorlari
    waitingLeads: number; oldestWaitingAt: string | null; updatedAt: string;
  }>;
  total; page; limit; totalPages;
}
```

Mijoz ismi, raqami, manzili — **yo'q** (faqat sonlar).

## 7. Operator guruhlari (taklif; SUPERVISOR, o'qish — ADMIN, SUPERADMIN ham)

- `GET /supervisor/distribution/operators` → `{ items: Array<{ id; name; availability; online }> }` — faol operatorlar.
- `GET /supervisor/operator-groups` → `{ items: Array<{ id; name; note: string | null; operators: …; createdAt; createdBy }> }`.
- `POST /supervisor/operator-groups {name, note, operatorIds}` → 201 (faqat SUPERVISOR): `name` 2–60 (trim), `note`
  ≤ 200 yoki `null`, `operatorIds` 1–50, takrorsiz, faol. Xato — 400 `VALIDATION_ERROR` + `details`; nom band — 409
  `GROUP_NAME_TAKEN`.
- `DELETE /supervisor/operator-groups/{id}` (faqat SUPERVISOR) — guruh o'chadi; yo'q — 404.

Guruh — kuzatish uchun; navbatga ta'siri — ochiq savol 3.

## 8. Rollar

| Yo'l | AFFILIATE | SUPERVISOR | ADMIN | SUPERADMIN |
| --- | --- | --- | --- | --- |
| `/affiliate/distribution-operators`, `/affiliate/streams/{id}/distribution` | ✓ | 403 | 403 | 403 |
| `GET /admin/settings/lead-distribution`, `GET /admin/lead-distribution/own-operators` | 403 | 403 | ✓ | ✓ |
| `PUT /admin/settings/lead-distribution`, `PUT\|DELETE /admin/lead-distribution/own-operators/{id}` | 403 | 403 | 403 | ✓ |
| `GET /supervisor/distribution*`, `GET /supervisor/operator-groups` (taklif) | 403 | ✓ | ✓ | ✓ |
| `POST\|DELETE /supervisor/operator-groups*` (taklif) | 403 | ✓ | 403 | 403 |

Kirmagan — 401.

## 9. Ochiq savollar (ega / backend)

1. **Sahifalar ro'yxati** — `GET /affiliate/streams` qatoriga rejim (§1) qo'shiladimi? Hozir har sahifa alohida so'raladi.
2. **O'z operatorini kim qo'shadi** — faqat superadmin (BE-82) yoki sotuvchi ham (ariza / telefon bilan)? Superadmin
   ekrani qaysi kartada?
3. **Nazoratchi ko'rinishi va guruhlar** (§6–§7) — qaysi backend kartasida? Guruh navbatga ta'sir qiladimi?
4. **Katalog statistikasi** (§2) — reyting manbai va 100 dan ko'p operator bo'lsa sahifalash.
5. **To'xtatilgan sahifa** — taqsimotni o'zgartirish backendda ruxsat; interfeys faqat ko'rsatadi. Shunday qoladimi?
