import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

export type WhereDeliver = Schemas['LeadPriceDto']['whereDeliver'];
/** Yetkazishni ko'rsatish rejimi (TZ 2.4): alohida, qisman, bepul — admin mahsulot bo'yicha tanlaydi. */
export type DeliveryMode = NonNullable<Schemas['PricePolicyDto']['deliveryMode']>;

/**
 * Narx obyekti (BE-09 / BE-13). Taklif maydonlari (FE-09, docs/api-taklif/fe-09-operator-buyurtma.md) —
 * kelmasa ekran ularsiz ishlaydi: rejim belgisi, ikki yetkazish narxi, og'irlik izohi va oldindan to'lov.
 */
export type LeadPrice = Schemas['LeadPriceDto'] & {
  deliveryMode?: DeliveryMode | null;
  /** Posilkaning jami og'irligi (dona × og'irlik), gramm. */
  weightGrams?: number | null;
  /** Shu miqdor uchun ikkala yetkazish turi — «Markazgacha 30 000 · eshikkacha 50 000». */
  deliveryOptions?: Record<WhereDeliver, number> | null;
  /** `deliveryFee = base + extraKg × perExtraKg` — «40 000 + 3 × 4 000»; bepulda null. */
  deliveryFormula?: { base: number; extraKg: number; perExtraKg: number; baseWeightGrams: number } | null;
  /** Qora ro'yxatdagi mijoz: yetkazish puli oldindan (TZ 7). */
  prepayment?: { amount: number; method: string } | null;
};

/** Operator tuzatgan manzil maydoni: eski va yangi qiymat (nomi bilan; yetkazish — `CENTER`/`ADDRESS`). BE-25 `LeadHistoryChangeDto`. */
export type LeadAddressChange = Schemas['LeadHistoryChangeDto'];

/**
 * Lid tarixi yozuvi (BE-25): `changes` — manzil saqlanganda o'zgargan maydonlar; bo'sh ro'yxat — manzil o'zgarishsiz
 * tasdiqlangan (yozuv ko'rsatilmaydi), manzilga aloqasi yo'q yozuvda `null`.
 */
export type LeadHistoryEntry = Schemas['LeadHistoryEntryDto'];

/**
 * Lid urinishi. `operatorId` — taklif (docs/api-taklif/fe-10-operator-softfon.md §3): operator faqat o'z urinishining
 * yozuvini tinglaydi (TEL-7). Kelmasa — `operatorName` joriy foydalanuvchining qisqa ismi bilan solishtiriladi.
 */
export type LeadAttempt = Schemas['LeadAttemptDto'] & { operatorId?: string | null };

/**
 * Lid qatori (BE-34: saytdagi savatdan; BE-45: operator qo'shgan qo'shimcha tovar — `upsell`). Ko'p tovarli lidda
 * birinchi qator — lidning o'z tovari, uning sonini operator formada o'zgartiradi (`quote`/`result` `quantity`).
 * Taklif (docs/api-taklif/fe-29-kop-tovarli-buyurtma.md §3): `weightGrams` — bir dona og'irligi, `available` — omborda
 * sotuvga bor dona; kelmasa qatorda «Og'irlik» va «Omborda mavjud» ko'rinmaydi.
 */
export type LeadItem = Schemas['LeadCardItemDto'] & { weightGrams?: number | null; available?: number | null };

/**
 * BE-141 (taklif, docs/api-taklif/fe-108-boglangan-ariza-takror.md §2): shu raqam va shu mahsulotga boshqa sotuvchi
 * sahifasidan kelgan bog'langan ariza — har biri o'z lidi, ikkalasi bitta operatorga birga beriladi. Operator mijoz
 * tanlaganini tasdiqlaydi, qolgani «Takror» (`DUPLICATE` → `MERGED`) bilan yopiladi.
 */
export interface LeadLinked {
  id: string;
  /** Ariza vaqti. */
  createdAt: string;
  status: Schemas['LeadCardDto']['status'];
  /** Sotuvchi sahifasi kodi (`stream.code`); sahifasiz lidda — null. */
  streamCode: string | null;
  productName: string;
  quantity: number;
  /** Shu sahifadagi narx (dona), so'm — sotuvchilar narxi farq qilishi mumkin. */
  salePrice: number;
}

export type LeadCard = Omit<Schemas['LeadCardDto'], 'price' | 'history' | 'attempts' | 'items'> & {
  price: LeadPrice | null;
  history: LeadHistoryEntry[];
  attempts: LeadAttempt[];
  /** Bitta tovarli lidda bo'sh; ko'p tovarda `price` — butun posilka (yetkazish bir marta, og'irliklar yig'indisi). */
  items: LeadItem[];
  /**
   * BE-139 (taklif, docs/api-taklif/fe-106-operator-toliq-raqam.md §1): telefoniyasiz rejimda mijozning to'liq raqami
   * (E.164) — faqat lid so'rovchi operator (yoki o'z ish joyidagi nazoratchi) bronida bo'lsa. Boshqa hollarda null yoki
   * umuman yo'q — kartada avvalgidek yashirin raqam.
   */
  phone?: string | null;
  /** BE-141 (taklif, fe-108 §1): shu lid kelgan sotuvchi sahifasi kodi; sayt va sahifasiz lidda — null. */
  streamCode?: string | null;
  /**
   * BE-141 (taklif, fe-108 §2): bog'langan arizalar (shu lidsiz), vaqt bo'yicha. Kelmasa yoki bo'sh — blok ko'rinmaydi,
   * karta avvalgidek.
   */
  linkedLeads?: LeadLinked[] | null;
};

/**
 * Qo'shimcha taklif juftligi (BE-45, `GET /operator/leads/{id}/upsell`). `price` — tasdiqlangan narx (ustamasiz).
 * Taklif (fe-29 §4): `category` — oynadagi «Uy-ro‘zg‘or» izohi; kelmasa ko'rinmaydi.
 */
export type LeadUpsellOffer = Schemas['LeadUpsellOfferDto'] & { category?: string | null };
export type LeadUpsellReason = NonNullable<LeadUpsellOffer['unavailableReason']>;
/** `window` — 12-qoida (yoqilgan bo'lsa), `declinedAt` — shu bronda «Mijoz olmadi». */
export type LeadUpsell = Omit<Schemas['LeadUpsellDto'], 'pair'> & { pair: LeadUpsellOffer | null };
export type LeadAddress = NonNullable<LeadCard['address']>;
export type LeadStatus = LeadCard['status'];
export type LeadOutcome = Schemas['SubmitLeadResultDto']['outcome'];
export type LeadRejectReason = NonNullable<Schemas['SubmitLeadResultDto']['rejectReason']>;
export type LeadResultInput = Schemas['SubmitLeadResultDto'];
/**
 * `stockAvailable` — taklif: band qilingandan keyin omborda qolgan dona («band qilindi: mavjud 119»).
 * `closedAsDuplicate` — BE-141 taklifi (fe-108 §4): tasdiqda server «Takror» bilan yopgan bog'langan lidlar ID si.
 */
export type LeadResultAccepted = Schemas['LeadResultAcceptedDto'] & { stockAvailable?: number | null; closedAsDuplicate?: string[] | null };
export type OperatorQueueSummary = Schemas['OperatorQueueSummaryDto'];

/**
 * Bron va rejalashtirilgan qo'ng'iroq qatori. `lastOutcome`, `lastComment`, `lastAttemptAt` —
 * taklif (BE-13): «15:00 Bobur — O'ylab ko'radi «Turmush o'rtog'i bilan…»» qatori uchun
 * (operator-bosh, operator-rejalashtirilgan). Backendda hali yo'q — bo'lmasa ekran «—» ko'rsatadi.
 */
export type OperatorLeadListItem = Schemas['OperatorLeadListItemDto'] & {
  lastOutcome?: LeadOutcome | null;
  lastComment?: string | null;
  lastAttemptAt?: string | null;
  /** Taklif (fe-29 §5): saytdagi savatdan kelgan lid — bron kartasida «Sayt · 2 ta mahsulot». Kelmasa — tovar nomi. */
  source?: LeadCard['source'] | null;
  itemsCount?: number | null;
};

/**
 * «Bugungi urinishlarim · oxirgi 10 tasi» (operator-bosh). Taklif (BE-13): `GET /operator/attempts`.
 * `durationSeconds` — suhbat davomiyligi (yozuvlar FE-10 / BE-15 bilan); hozir bo'sh.
 */
export interface OperatorAttemptItem {
  at: string;
  leadId: string;
  customerName: string;
  productName: string;
  outcome: LeadOutcome;
  comment: string | null;
  rejectReason: LeadRejectReason | null;
  nextAttemptAt: string | null;
  durationSeconds: number | null;
  /**
   * Backend (BE-15, `OperatorAttemptItemDto.call`): urinishga bog'langan qo'ng'iroq — `recording: READY` bo'lsa «Suhbat»
   * ustunidagi ▶ yozuvni ochadi (`POST /calls/{id}/recording-link`, operator faqat o'ziniki). Qo'ng'iroqsiz urinishda yo'q.
   */
  call?: LeadAttemptCall | null;
}

export interface OperatorAttemptsPage {
  items: OperatorAttemptItem[];
  total: number;
}

/**
 * Holat. `since` — taklif (BE-13): «Tanaffusdasiz · 6 daqiqa» («14:31 dan»).
 * `callEnabled` (BE-15): telefoniya ulangan va operatorga telefon biriktirilgan — «Qo'ng'iroq qilish» tugmasi;
 * false bo'lsa natija qo'lda kiritiladi (FE-08 dagidek).
 */
export type OperatorStateInfo = Schemas['OperatorStateDto'] & {
  since?: string | null;
  /**
   * BE-139 (taklif, fe-106 §2): telefoniyasiz rejim yoqilgan — bron qilingan lid kartasida `phone` keladi, operator o'z
   * telefonidan qo'ng'iroq qiladi. Telefon va planshetda (FE-50) «Keyingi lid» server qo'ng'irog'isiz ham ochiladi.
   * Kelmasa — false (avvalgidek).
   */
  phoneReveal?: boolean | null;
};

/**
 * Server qo'ng'irog'i (BE-15, T6): tizim avval operator telefonini (softfon yoki stol telefoni), keyin mijozni chaqiradi —
 * raqam ekranda yo'q. Bosqich `GET /operator/calls/{id}` dan so'raladi (SSE yo'q).
 * Taklif maydonlari (docs/api-taklif/fe-10-operator-softfon.md) — kelmasa ekran ularsiz ishlaydi:
 * `notice` — yozuv haqidagi avtomatik ogohlantirish (TEL-5): eshittirilmoqda (qizil chiziq), eshittirildi yoki
 * eshittirilmadi (operator skriptning 1-gapini o'zi aytadi); `supervisor` — nazoratchi ulangan (2-bosqich).
 */
export type LeadCall = Schemas['LeadCallDto'] & {
  notice?: CallNotice | null;
  supervisor?: CallSupervisor | null;
};
export type LeadCallStatus = LeadCall['status'];
export type CallEndReason = NonNullable<LeadCall['endReason']>;
/** Urinishning qo'ng'irog'i (BE-15 `LeadAttemptDto.call`, `OperatorAttemptItemDto.call`). */
export type LeadAttemptCall = Schemas['LeadAttemptCallDto'];

export interface CallNotice {
  state: 'PLAYING' | 'PLAYED' | 'SKIPPED';
  /** Ogohlantirish uzunligi, soniya — «Yozilmoqda · ogohlantirish» chizig'i shu vaqtda to'ladi. */
  seconds: number;
}

/** Nazoratchi suhbatga ulangan: tinglaydi (operator eshitadi), operatorga gapiradi, suhbatga qo'shildi. */
export interface CallSupervisor {
  name: string;
  mode: 'LISTEN' | 'WHISPER' | 'BARGE';
  since: string;
}

/**
 * Taklif (EQ-02): brauzer softfoni — SIP over WSS. `GET /operator/softphone` operatorning ichki raqami uchun
 * qisqa muddatli kirish ma'lumotini beradi; operatorga mobil raqam biriktirilgan bo'lsa 404 (softfon kerak emas).
 */
export interface SoftphoneConfig {
  /** `wss://…` — provayderning SIP WebSocket manzili. */
  wssUrl: string;
  /** `sip:1001@pbx.example.uz` */
  sipUri: string;
  authUser: string;
  /** Qisqa muddatli parol — xotirada, saqlanmaydi. */
  authPassword: string;
  displayName: string;
  iceServers: Array<{ urls: string | string[]; username?: string; credential?: string }>;
  /** Shundan keyin qayta so'raladi. */
  expiresAt: string;
}

/**
 * «Mahsulot ma'lumoti» paneli (operator-mahsulot). Backendda hali yo'q — taklif:
 * `GET /operator/leads/{id}/product` (BE-13 / OPT-2), docs/api-taklif/fe-08-operator.md.
 * Narx — lid sahifasidagi narx; qoldiq — omborda sotuvga bor dona.
 */
export interface LeadProductInfo {
  id: string;
  name: string;
  category: string | null;
  imageUrl: string | null;
  description: string | null;
  highlights: string[];
  /** Omborda sotuvga bor (band qilinmagan) dona; null — ombor javob bermadi. */
  available: number | null;
  weightKg: number | null;
  contents: string | null;
  salePrice: number;
  /** 1 dona uchun ikki yetkazish turi; katalog javob bermasa null. */
  deliveryFee: { CENTER: number; ADDRESS: number } | null;
  /** Mijoz ko'rgan sotuvchi sahifasi. */
  pageUrl: string | null;
  /** BAD, kosmetika va h.k. — operator aytishi shart bo'lgan ogohlantirish (TZ 7, 8). */
  warning: string | null;
}
