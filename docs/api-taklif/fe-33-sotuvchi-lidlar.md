# FE-33: Sotuvchi «Lidlar va buyurtmalar» — API taklifi

**Holat:** ro'yxat va CSV manbasi (`GET /affiliate/leads`, BE-28) va «Lidlaringiz taqdiri» sonlari
(`GET /affiliate/stats`, BE-28 — FE-06 bilan bir xil so'rov) backendda **bor**; frontend ularni o'zgartirmasdan
ishlatadi (§0). Bu hujjat faqat dizayndagi (`sotuvchi-lidlar`, `.planshet`, `.mobil`, `.holatlar`) **yetishmayotgan**
narsalarni taklif qiladi: server filtrlari (§1), qator maydonlari (§2), lid tafsiloti (§3).

Mock — `src/mocks/handlers/affiliate.ts` (`mockSellerLeads` cookie: `review` — tekshiruvdagi arizalar, `taklif` —
§2 maydonlari va §3 tafsiloti; cookiesiz mock backenddagidek: faqat DTO maydonlari, tafsilot 404). Frontend —
`src/features/affiliateLeads/*`, sahifa `src/pages/AffiliateLeadsPage/*`.

## 0. Ishlatilgan endpointlar (backendda bor)

| Endpoint | Nima uchun |
| --- | --- |
| `GET /affiliate/leads?from&to&page&limit&streamId&status` → `AffiliateLeadsPageDto` | ro'yxat (10 tadan; telefonda «Yana 10 ta lid»), «Sahifa» va «Lid holati» filtri, CSV (100 tadan, eng ko'pi 5 000) |
| `GET /affiliate/stats?from&to&groupBy=DAY[&streamId]` → `AffiliateStatsDto` | «Lidlaringiz taqdiri»: `totals` — FE-06 «Statistika» bilan bir xil so'rov va kesh kaliti |
| `GET /affiliate/streams?page=1&limit=100` | «Sahifa» filtri; tafsilotda mahsulot nomi va narx (`productName`, `salePrice`) |
| `GET /affiliate/api-keys` | lid API kaliti hech qachon bo'lmagan sotuvchida hamma lid sahifadan — «Manba» filtri aniq ishlaydi |

Sotuvchi ID si so'rovda yo'q — backend tokendan oladi (`@CurrentUser('sub')`); boshqa parametr (`affiliateId`) — 400
«property affiliateId should not exist»; boshqa sotuvchining `streamId` si — bo'sh ro'yxat. Qatorda ism, manzil,
to'liq raqam va S1/S3 varianti yo'q; raqam — `****4567`, tekshiruvdagi arizada — `****`.

## 1. Server filtrlari (taklif)

Dizayndagi «Lid raqami» qidiruvi va «Buyurtma», «Pul», «Manba» filtrlari uchun parametr yo'q (yuborilsa — 400
`forbidNonWhitelisted`). Hozir frontend bunday filtr tanlanganda davrdagi **hamma** lidni 100 tadan oladi va o'zi
saralaydi (eng ko'pi 5 000 ta; ko'p bo'lsa «Davrni qisqartiring» izohi). Taklif — `AffiliateLeadsQueryDto` ga:

```
search?: string            // lid raqami: «1287» yoki «L-1287» → l.id = 1287
orderGroup?: 'NONE' | 'ACTIVE' | 'DELIVERED' | 'REFUSED' | 'CANCELLED'
                           // NONE — order_status IS NULL; DELIVERED — DELIVERED_LIKE (DELIVERED, REMITTED, SETTLED,
                           // RETURN_REQUESTED); REFUSED — REFUSED, RETURNING, RETURNED_GRADED; CANCELLED; qolgani — ACTIVE
commissionState?: AffiliateCommissionState   // commissionOf() natijasi bo'yicha
source?: 'LANDING' | 'API'                   // lead.source
```

«Yetkazildi» (TC2) hozir — «Buyurtma: Yetkazildi» (frontend guruhi, yuqoridagi DELIVERED ro'yxati). Lid holati
(`status`) — serverda.

## 2. Qator maydonlari (taklif) — `AffiliateLeadRowDto` ga

| Maydon | Dizayn | Hozir |
| --- | --- | --- |
| `source: 'LANDING' \| 'API'` | «API» belgisi, «Manba» filtri, tafsilotda «Manba» | yo'q: kalit bo'lmagan sotuvchida — «Sotuvchi sahifasi», aks holda «—» va filtr yopiq |
| `statusAt: string \| null` | «Tasdiqlandi · 13.01, 19:58», «hozirgina, 14:38» | yo'q — izoh ko'rsatilmaydi |
| `nextCallAt: string \| null` | «keyingi qo‘ng‘iroq 15:20» | yo'q |
| `attempts: number \| null` | «3 urinish» | yo'q |
| `orderStatusAt: string \| null` | buyurtma ostida «bugun, 13:42» | yo'q |
| `underReview: boolean` | «Tekshiruvda» belgisi va banner | `phoneLast4 === '****'` dan aniqlanadi |

Hammasi `lead.lead` jadvalida bor (`source`, `updated_at`/`lead_history`, `next_attempt_at`, `attempts`,
`order_status_at`, `review_reason`); ism, manzil, to'liq raqam va variant qo'shilmaydi.

## 3. Lid tafsiloti — `GET /affiliate/leads/{id}` (taklif)

Dizayn «Lid tafsiloti» (o'ngdan panel 480 px; telefonda to'liq sahifa): lid yo'li vaqtlari, postback natijasi,
mahsulot, «Mijoz to‘laydi: 262 000 + yetkazish 30 000».

```
GET /affiliate/leads/{id}   (AFFILIATE; faqat o'z lidi — boshqasi 404)
→ AffiliateLeadRowDto & §2 maydonlari & {
    productName: string | null,
    salePrice: number | null, deliveryFee: number | null,
    balance: number | null,                 // teskari yozilganda — sotuvchi balansi
    events: { type: 'CREATED' | LeadStatus | `ORDER_${LeadOrderStatus}` | 'FEE_HOLD' | 'FEE_AVAILABLE' | 'FEE_REVERSED',
              at: string,
              postback?: { event: string, httpStatus: number | null, attempt: number, maxAttempts: number, ok: boolean } }[]
  }
```

Hozir backendda yo'q (404 «Cannot GET …»): frontend tafsilotni ro'yxat qatoridan yig'adi — lid yo'li holatlardan
(vaqt faqat «Lid keldi» da), mahsulot va narx — sahifadan (`/affiliate/streams`), yetkazish narxi ko'rsatilmaydi.
Tafsilot havolasi to'g'ridan ochilsa (telefon sahifasi, bildirishnoma `?lead=…`, ekranda yo'q qator) — lid oxirgi
90 kun ichidan 100 tadan qidiriladi; topilmasa (boshqa sotuvchining lidi) — «Lid ochilmadi». Ro'yxat qatorida mahsulot
yo'q — mahsulot nomi tafsilot sarlavhasida sahifadan olinadi (dizayn jadvalida «Mahsulot» ustuni yo'q).
