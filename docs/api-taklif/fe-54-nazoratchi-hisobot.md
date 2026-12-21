# FE-54: nazoratchi «Operatorlar → Hisobot» va KPI fayli — API taklifi

**Holat:** backendda (dev b0e9ab7) nazoratchi hisobotining **raqamlari bor** — BE-55 `GET /supervisor/metrics`
(`groupBy=OPERATOR`, faqat o'z jamoasi). **KPI fayli esa faqat admin uchun**: BE-79
`GET /admin/metrics/operators/export` — `@Roles(ADMIN, SUPERADMIN)`, nazoratchiga 403 «Bu amal uchun ruxsat yetarli
emas». Nazoratchi uchun eksport endpointi yo'q, upsell (operator «Mening statistikam») ham nazoratchiga berilmaydi
(`GET /operator/stats` — faqat o'zi uchun).

**Hozir frontend nima qiladi:**

- **Admin** «Operatorlar» hisobotida «Eksport» → backend fayli `GET /admin/metrics/operators/export?from&to`
  (CSV, audit `operator-kpi.export`). Oldingi frontend CSV (boshqa sarlavhalar) olib tashlandi — admin endi server faylini
  oladi.
- **Nazoratchi** «Operatorlar → Hisobot»da «Eksport» → ekrandagi qatorlardan (`/supervisor/metrics` javobi) **BE-79 bilan
  bir xil** CSV brauzerda tuziladi (`src/features/adminMetrics/lib/operatorKpiCsv.ts` — backend `metrics-report.ts`
  `operatorKpiTable` va `libs/common/src/files/csv.ts` ko'chirmasi): UTF-8 BOM, `;`, CRLF, 13 ustun va tartib bir xil,
  butun son — o'zicha, kasr — vergul bilan, null — bo'sh, «Jami» qatori. **Farqi:** upsell ustunlari (3 ta) bo'sh —
  nazoratchi upsell sonini ololmaydi; audit yozilmaydi. Quyidagi endpoint kelgach — brauzer fayli o'chiriladi va
  `downloadFile('/supervisor/metrics/operators/export', …)` ishlatiladi.

## 0. Ishlatilgan (bor) endpointlar

| Amal | Yo'l | Izoh |
|---|---|---|
| Nazoratchi hisoboti | `GET /supervisor/metrics?from&to&groupBy=OPERATOR` (BE-55) | `team`, `operators`, `leads.rows[].name` — faqat jamoa operatorlari |
| Jamoa (ism, blok) | `GET /supervisor/team` (BE-55) | qator nomi zaxirasi, «bloklangan» belgisi |
| Admin hisoboti | `GET /admin/metrics?from&to&groupBy=OPERATOR` (BE-46) | TC1 — nazoratchi qatorlari shu qatorlar bilan bir xil |
| Admin KPI fayli | `GET /admin/metrics/operators/export?from&to[&format=pdf]` (BE-79) | ADMIN/SUPERADMIN; `X-Requested-With` yoki `Authorization` shart |

## 1. Taklif: `GET /supervisor/metrics/operators/export`

```
GET /api/v1/supervisor/metrics/operators/export?from=YYYY-MM-DD&to=YYYY-MM-DD[&format=csv|pdf]
Rol: SUPERVISOR
So'rov: OperatorKpiExportQueryDto (BE-79 bilan bir xil; ortiqcha parametr — 400)
Faqat API mijozidan: `X-Requested-With: XMLHttpRequest` yoki `Authorization` (aks holda 403, BE-79 matni)
Throttle: 10 / daqiqa
Javob: fayl `operatorlar-kpi_{from}_{to}.csv|pdf`, `Cache-Control: private, no-store`
```

- **Qatorlar** — `GET /supervisor/metrics?groupBy=OPERATOR` qatorlari bilan aynan bir xil: faqat nazoratchining
  jamoasidagi operatorlar (`operatorIds` filtri), begona qator kelsa — 503 (BE-55 qoidasi). Jamoa yo'q yoki operatorsiz —
  faqat sarlavha va `Jami;;0;0;0;0;0;;;;;0;0`.
- **Ustunlar** — BE-79 bilan bir xil 13 ta, shu tartibda: `Operator ID si; Operator; Urinishlar; Ishlagan yaroqli lidlar;
  Tasdiqlangan; Sotuv (mijoz oldi); Rad etilgan; Tasdiq, %; Sotilish, %; Birinchi qo‘ng‘iroq (median), daq; Upsell, %;
  Upsell bonusi, so‘m; Upsell bonusi, dona`. Upsell — BE-79 dagi kabi `lead.stats.operator` (operator «Mening statistikam»)
  hisobi; jami upsell foizi bo'sh.
- **Audit** — `operator-kpi.export`, `entityType: 'OperatorKpi'`, `meta: { from, to, format, rows, teamId }`; audit
  yozilmasa — 503, fayl berilmaydi (BE-79 qoidasi).
- **Xatolar** — BE-79 bilan bir xil: davr (400 «from to dan katta», «Davr bir yildan oshmasin»), PDF chegarasi (400),
  boshqa rol (403), API mijozi emas (403).

## 2. Siyosat savoli (backend va mahsulot egasi)

BE-79 izohida va admin dizaynidagi eksport oynasida «eksport faqat admin» deyilgan; FE-54 kartasi esa nazoratchiga «KPI
faylini oladi» deydi. Agar nazoratchiga server fayli berilmasligi qaror qilinsa — §1 kerak emas, lekin u holda
brauzerdagi fayl ham olib tashlanishi kerakmi (yoki upsell ustunlari bo'sh holda qoladimi) — shuni hal qilish kerak.
Hozir frontend kartaga amal qiladi: nazoratchi faylni oladi, upsell bo'sh, audit yo'q.
