# FE-64: Qo‘ng‘iroq sifatini baholash — varaqa, baho, haftalik kvota, operator baholari

**Holat:** backend BE-89 bilan ulandi (backend dev `b8ad117`, PR #201; lokal tekshiruv `9de4b39`). Hamma ekran real
API dan ishlaydi. Eski server (yo'l yo'q — `404 «Cannot GET /api/v1/…»`) bo'lsa har ekran «… server hali bermaydi»
holatini ko'rsatadi, sahifaning qolgan qismi ishlayveradi. Mock backend bilan bir xil javob beradi:
`src/mocks/handlers/callEvaluations.ts`.

TZ: TEL-12 — «Sifat baholash: nazoratchi yozuvni baholash varaqasi bo‘yicha baholaydi, ball operator reytingiga ta’sir
qiladi. Har operatordan haftasiga kamida 5 qo‘ng‘iroq baholanadi». Mezon va og‘irliklarni admin kiritadi.

Dizayn: taxtalar chizilmagan (DZ-19). Joylashuv karkas-E bo'yicha, menyu o'zgarmadi:

| Ekran | № | Yo'l | Rollar | Naqsh |
| --- | --- | --- | --- | --- |
| «Sifat bahosi» kartasi va «Haftalik kvota» | 129 `nazoratchi-baholash` | `/supervisor/recordings` (pleyer ostida; kvota — ro'yxat ostida) | SUPERVISOR | «Qo‘ng‘iroq yozuvlari» kartalari (FE-11) |
| «Sifat bahosi» va «Haftalik kvota» | — | `/admin/recordings` | ADMIN, SUPERADMIN (baholaydi ham) | o'sha |
| «Baholash varaqasi» | 130 `nazoratchi-varaqa` | `/supervisor/recordings/scorecard` (ko'rish), `/admin/recordings/scorecard` (tahrir, versiyalar) | SUPERVISOR; ADMIN, SUPERADMIN | «Taqiqlangan tovarlar» ro'yxat kartalari |
| «Sifat baholarim» | 112 `operator-baholarim` | `/operator/stats/evaluations` (Statistikam tabi) | OPERATOR_LEAD | «Statistikam» KPI va kartalar |

Frontend: `src/features/callEvaluation/*`, `src/pages/SupervisorRecordingsPage/components/{EvaluationCard,EvaluationForm,QuotaCard}.tsx`,
`src/pages/ScorecardPage/*`, `src/pages/OperatorEvaluationsPage/*`. Tiplar — generatsiya qilingan DTO lar
(`CallReviewTemplateDto`, `CallReviewDto`, `CallReviewQuotaDto`, `OperatorStatsDto.qualityScore`).

## 1. Real API (BE-89)

| Endpoint | Rollar | Ekranda |
| --- | --- | --- |
| `GET /call-reviews/template` | SUPERVISOR, ADMIN, SUPERADMIN | Baho formasi, varaqa sahifasi. Varaqa yo'q — 404 `CALL_REVIEW_TEMPLATE_MISSING` → «Baholash varaqasi hali kiritilmagan» |
| `GET /admin/call-review-template/versions` | ADMIN, SUPERADMIN | Varaqa sahifasi → «Versiyalar» (yangisi birinchi, `current`) |
| `PUT /admin/call-review-template` | ADMIN, SUPERADMIN | Varaqani saqlash — har safar yangi versiya; audit `call_review.template.update` |
| `POST /calls/{id}/review` | SUPERVISOR, ADMIN, SUPERADMIN | Baho (201); audit `call.review.create` |
| `GET /call-reviews?operatorId&week&page&limit` | SUPERVISOR, ADMIN, SUPERADMIN | Tanlangan qo'ng'iroq bahosi (operator baholari ichidan `callId` bilan) |
| `GET /call-reviews/quota?week&operatorId` | SUPERVISOR, ADMIN, SUPERADMIN | «Haftalik kvota» kartasi va pleyer ostidagi kvota qatori |
| `GET /call-reviews/{id}` | + OPERATOR_LEAD (faqat o'ziniki) | Ishlatilmaydi (ro'yxatda hamma maydon bor) |
| `GET /operator/call-reviews?week&page&limit` | OPERATOR_LEAD, SUPERVISOR | «Sifat baholarim» ro'yxati (10 tadan) va «Bu hafta baholandi» (`week`, `limit=1` → `total`) |
| `GET /operator/stats?from&to` → `qualityScore`, `qualityReviews` | OPERATOR_LEAD, SUPERVISOR, SUPERADMIN | «O‘rtacha baho» — oxirgi 30 kun |

Asosiy qoidalar (backend kodi — `apps/lead-service/src/call-review/*`):

- **Varaqa:** 1–20 mezon; mezon — `key` (`^[a-z][a-z0-9_]{0,39}$`, takrorlanmaydi), `title` 2–120 (qirqiladi),
  `weight` 1–100, `maxScore` 1–10. Og'irliklar yig'indisi istalgan — mezon ulushi = og'irlik / jami. Frontend yangi
  mezon kalitini nomdan yasaydi (`criterionKey`), mavjud kalit saqlanadi.
- **Umumiy ball:** Σ(ball / maxScore × og'irlik) / Σ og'irlik × 100, 2 xonagacha (0–100). Rang: 85+ yaxshi, 60–84
  o'rtacha, < 60 past.
- **Baho:** suhbat bo'lgan (`ANSWERED`) va yozuvi saqlangan qo'ng'iroqqa bitta; o'z qo'ng'irog'i baholanmaydi (403);
  izoh ixtiyoriy, ≤ 1000. Tekshiruv tartibi: rol 403 → `id` 400 → tana 400 → qo'ng'iroq 404 → o'ziniki 403 →
  `CALL_NOT_REVIEWABLE` 409 → `CALL_REVIEW_TEMPLATE_MISSING` 409 → `CALL_REVIEW_TEMPLATE_CHANGED` 409 → ballar 400
  (satr) → `CALL_REVIEW_EXISTS` 409.
- **Varaqa o'zgarsa:** ochiq formadagi `templateId` eski — 409 `CALL_REVIEW_TEMPLATE_CHANGED`; forma yangi varaqani
  yuklab, ballarni qaytadan so'raydi. Qo'yilgan baholar o'z versiyasi (mezon nomi, og'irligi, eng yuqori bali) bilan qoladi.
- **Kvota:** Toshkent haftasi (dushanba–yakshanba), baho yozilgan hafta hisoblanadi; `week` — haftaning istalgan kuni.
  Ro'yxatda — shu haftada suhbat bo'lgan yoki bahosi bor operatorlar (`reviews`, `missing`, `averageScore`,
  `answeredCalls`); hafta tugagach bajarilmaganlar `warning` → «Bajarilmadi». Kelgusi hafta — bo'sh ro'yxat.
- **Hafta oxiri ogohlantirishi:** backend har faol nazoratchi va adminga panel xabari yuboradi
  (`call_review_quota_weekly`); qo'ng'iroqcha uni «Qo‘ng‘iroq yozuvlari» sahifasiga olib boradi
  (`notificationPath.ts`; backend `path` `/supervisor/call-reviews` — frontendda bunday yo'l yo'q).

## 2. Eski taklifdan farqlar (backendga moslandi)

| Mavzu | Eski taklif (UI) | Backend → hozir |
| --- | --- | --- |
| Yo'llar | `/call-evaluations/*`, `/calls/{id}/evaluation`, `/operator/evaluations` | jadvaldagi yo'llar (§1) |
| Mezon | `id`, `description`, `maxScore` (yig'indi 100) | `key`, `weight` 1–100, `maxScore` 1–10; izoh maydoni yo'q; yig'indi istalgan |
| Ball | ballar yig'indisi / 100, foiz | og'irlikli 0–100, kasr bilan (86.5) |
| Izoh | majburiy, 3–1000 | ixtiyoriy, ≤ 1000; operatorda «Izoh yozilmagan» |
| Kim baholaydi | faqat nazoratchi, admin faqat ko'radi | nazoratchi, admin, superadmin; o'z qo'ng'irog'i — yo'q |
| Varaqa saqlash | `version` bilan, eskisi — 409 | har saqlash yangi versiya, oxirgisi yutadi; versiyalar ro'yxati (admin) |
| Varaqa yo'q | bo'lmaydi | 404 `CALL_REVIEW_TEMPLATE_MISSING` — bo'sh holat; admin birinchi versiyani kiritadi |
| Kvota qamrovi | hamma operator | shu haftada suhbat yoki bahosi bor operatorlar; nazoratchi hammasini ko'radi |
| Kvota haftasi | faqat dushanba, kelgusi — 400 | istalgan kun, kelgusi hafta — bo'sh |
| O'tgan hafta belgisi | frontend hisoblardi | backend `warning` |
| Operator xulosasi | `summary` (hafta soni, 30 kun o'rtachasi) | `week` filtri bilan son + `/operator/stats` `qualityScore` |

## 3. Backendda hali yo'q (frontend aylanib o'tadi)

Bu yo'llar frontendda chaqirilmaydi — `contract/pending-endpoints.json` da yozuv yo'q.

1. **Qo'ng'iroq bo'yicha baho** (`GET /calls/{id}/review` yoki `GET /call-reviews?callId=`). Hozir frontend operator
   baholarini (`?operatorId`, 100 tadan, yangisi birinchi) varaqlab `callId` ni qidiradi; qo'ng'iroqdan eski baholarga
   yetganda to'xtaydi. Ko'p baholangan operatorda ortiqcha so'rov bo'ladi.
2. **Ismlar.** Kvota qatorida va bahoda operator / baholovchi ismi yo'q (`operatorId`, `reviewerId` — ID). Frontend
   ismni «Qo‘ng‘iroq yozuvlari» ro'yxatidagi operatorlardan oladi, topilmasa `#ID`; bahoda baholovchi o'zi bo'lsa
   «Siz», boshqasi — faqat vaqt.
3. **Mahsulot va davomiylik** bahoda yo'q — operator ro'yxatida mahsulot o'rnida varaqa versiyasi ko'rinadi.
4. **Bahoni tuzatish yoki o'chirish** yo'q — bitta qo'ng'iroqqa bitta baho, o'zgarmaydi.
5. **Kvota qatori jamoa bo'yicha** (nazoratchi — faqat o'z jamoasi) yo'q — hamma operator ko'rinadi.
6. **FE-21 operator profili** «Sifat bahosi» bloki hali bo'sh (alohida karta; `/operator/stats` `qualityScore` dan
   to'ldirish mumkin).
