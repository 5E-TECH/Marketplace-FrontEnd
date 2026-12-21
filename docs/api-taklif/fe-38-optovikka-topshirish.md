# FE-38 — optovikka topshirish (BE-57): backendga takliflar

Frontend (kabinet) «Optovikka topshirish» ekranini real BE-57 ga uladi (backend dev `b0e9ab7`):
`GET /warehouse/wholesaler-returns`, `POST …/acts`, `POST …/acts/{id}/handover`, `POST …/acts/{id}/cancel`,
`GET …/acts/{id}/pdf`, `POST …/acts/{id}/signed`; optovik tomoni — `GET /wholesaler/returns` (`acts`),
`GET /wholesaler/stock/acts/OT-….pdf`, `GET /wholesaler/stock/movements` (`RETURN_TO_SUPPLIER` → `WRITTEN_OFF` +
manba `HANDOVER` OT-…). Quyidagilar hozirgi API da yo‘q — frontend ularni ko‘rsatmaydi yoki halol bo‘sh holat beradi
(soxta ma’lumot yo‘q), mockda ham yo‘q.

## 1. Admin optovik kartasidagi aktlar ro‘yxatida OT-aktlar

`GET /admin/wholesalers/{id}/acts` (`WholesalerActDto.kind`) hozir faqat `DEFECT | RECEIVING | SETTLEMENT` beradi —
optovikka topshirish aktlari (OT-…) kirmaydi. Admin kartadagi «Qaytgan va brak» bo‘limida OT-aktlarni ko‘rmaydi.

Taklif: `kind` ga `RETURN_TO_SUPPLIER` qo‘shilsin (imzo kutayotgan va topshirilgan; bekor qilingani — yo‘q):

```json
{
  "id": "OT-000001",
  "kind": "RETURN_TO_SUPPLIER",
  "code": "OT-000001",
  "title": "Brak 3 dona, qaytarib olish 5 dona · topshirildi 18.12.2026 · vakil Karimov Akmal",
  "at": "2026-12-18T10:00:00.000Z",
  "sentAt": null
}
```

PDF — mavjud `GET /warehouse/wholesaler-returns/acts/{id}/pdf` (ADMIN ruxsati bor). Hozircha frontend kartada
«Optovikka qaytarish» sahifasiga havola beradi (`/admin/inventory/wholesaler-returns` — o‘sha BE-57 ekrani).

## 2. Imzolangan skanni ochish

`POST …/acts/{id}/signed` skanni saqlaydi, akt javobida `signedScan {fileName, contentType, size, uploadedAt}` bor,
lekin skanni o‘qish yo‘li yo‘q. Ekran hozir faqat «Imzolangan skan yuklangan: <nom> · <vaqt>» deydi.

Taklif: `GET /warehouse/wholesaler-returns/acts/{id}/signed` — ADMIN, WAREHOUSE, SUPERADMIN; fayl oqimi
(`Content-Type` — saqlangan tur, `Content-Disposition: inline; filename="OT-000001-imzoli.pdf"`); skan yo‘q yoki akt
bekor qilingan — 404 «Akt topilmadi». Optovik uchun ham kerak bo‘lsa — `GET /wholesaler/stock/acts/OT-000001-imzoli`
(faqat o‘z akti).

## 3. «Keyingi aktga» (`upcoming`)

Board javobida `upcoming` doim `[]` (BE-57 hujjati). Ekran plitkasi «Keyingi aktga» shuning uchun 0 ko‘rsatadi,
ro‘yxatda faqat «saralanayotgan qaytganlar» soni (`sortingReturns`) qoladi. Qabuli yakunlanmagan postavkadagi brakni
(qabul hali `RECEIVED` emas) shu yerga berish rejalashtirilsa — `{productName, quantity, basis: "PS-…"}` shaklida.
Rejada bo‘lmasa — frontend plitkani olib tashlaydi (dizayn bilan kelishib).
