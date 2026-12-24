import { http } from 'msw';
import type { components } from '../../generated/api-types';
import {
  BOOKING_MINUTES,
  CALLBACK_GRACE_MINUTES,
  clampToCallWindow,
  closesAsNoContact,
  isNoAnswer,
  nextRetryAt,
  REMINDER_MINUTES,
  tashkentMoment,
  tashkentParts,
} from '../../features/operator/lib/leadRules';
import type {
  DeliveryMode,
  LeadAddressChange,
  LeadCard,
  LeadItem,
  LeadLinked,
  LeadPrice,
  LeadProductInfo,
  LeadResultAccepted,
  LeadUpsell,
  LeadUpsellOffer,
  OperatorAttemptItem,
  OperatorLeadListItem,
  OperatorStateInfo,
  WhereDeliver,
} from '../../features/operator/model/operatorTypes';
import { addDays } from '../../shared/lib/tashkentTime';
import { db, MOCK_PRODUCTS } from '../db';
import { mockPricingParams, TARIFF } from '../fixtures/adminProducts';
import { layerOf } from '../policyLayers';
import { REGION_TREE } from '../fixtures/regions';
import { createOrderFromLead, MOCK_OPERATORS, mockOperatorLoad, mockOperatorOverride, type MockOrderExtraItem } from '../orderStore';
import { checkMockCallResult, getMockCall, hangupMockCall, mockAttemptCall, mockCallEnabled, mockLiveCall, mockOperatorPhone, mockPhoneRevealed, mockTelephony, resetMockTelephony, startMockCall } from '../telephony';
import { resetMockDeviceBinding } from '../deviceBinding';
import { mobileMissing, remoteMobileChecked, resetMockRemoteWork } from '../remoteWork';
import { deliveryView, elchiTariffFor } from '../pricingCalculator';
import { recordMockStateEvent } from '../shiftStore';
import { API, fail, ok, seeded } from '../utils';
import { currentMockUser } from './auth';
import { findMockUserById } from '../fixtures/users';
import { mockQualityStats } from './callEvaluations';
import { mockMayTakeLead } from '../leadDistributionStore';

type Schemas = components['schemas'];
type LeadStatus = LeadCard['status'];

/**
 * Operator navbati (BE-13 / BE-25: /operator/*). Qoidalar backend'dagidek (TZ 5-bo'lim):
 * lid faqat «Onlayn»da, ≤ 5 bron, bron 10 daqiqa; navbat tartibi — avval vaqti kelgan
 * qayta qo'ng'iroqlar (o'zingiz rejalashtirganlari birinchi), keyin eng yangi lidlar;
 * natija tekshiruvi (sabab, vaqt, manzil); javobsiz urinishlar jadvali; muddati o'tgan
 * bron va kechikkan rejalashtirilgan qo'ng'iroq navbatga qaytadi.
 * FE-09: narx obyekti backend formulasi bilan (BE-09: yetkazish jami og'irlikka qarab), manzil tuzatish tarixi,
 * qoldiq va band qilish (taklif maydonlari — docs/api-taklif/fe-09-operator-buyurtma.md).
 */
const MINUTE = 60_000;
const ago = (minutes: number) => new Date(Date.now() - minutes * MINUTE).toISOString();
const ahead = (minutes: number) => new Date(Date.now() + minutes * MINUTE).toISOString();
const money = (value: number) => value.toLocaleString('ru-RU').replace(/\u00a0/g, ' ');
const OPERATOR = 'Dilnoza R.';

/**
 * Lid sahifasidagi tovar (narx, og'irlik, yetkazish rejimi, ombordagi qoldiq). Dastlabki uchtasi — umumiy
 * mock mahsulotlar; qolganlari FE-09 holatlari uchun (og'ir tovar alohida rejimda, oxirgi dona, bepul rejim,
 * og'irligi kiritilmagan — summa hisoblanmaydi).
 */
interface MockOffer {
  id: string;
  name: string;
  salePrice: number;
  weightGrams: number | null;
  deliveryMode: DeliveryMode;
  stock: number;
  category: string;
  /** BE-45: qo'shimcha taklif juftligi — faqat admin bazasida yo'q tovarlarda (bor bo'lsa — `upsellProductId`). */
  upsell?: string;
}

// Kechiktirib: `db.ts` bu faylni import qiladi (aylana import) — `MOCK_PRODUCTS` modul yuklanganda hali yo'q.
let offerList: readonly MockOffer[] | null = null;
const offers = (): readonly MockOffer[] => (offerList ??= [
  // FE-29: 501–503 juftligi — admin bazasidan (`upsellProductId`: quloqchin → oshxona tarozisi, tarozi → choynak; admin-offer
  // oynasida o'zgaradi); faqat shu ro'yxatdagilarniki — `upsell`: changyutgich → quloqchin (operator-upsell 11-kadr).
  { ...MOCK_PRODUCTS[0], weightGrams: 300, deliveryMode: 'PARTIAL', stock: 120, category: 'Elektronika' },
  { ...MOCK_PRODUCTS[1], weightGrams: 1_200, deliveryMode: 'PARTIAL', stock: 45, category: 'Uy-ro‘zg‘or' },
  { ...MOCK_PRODUCTS[2], weightGrams: 1_400, deliveryMode: 'PARTIAL', stock: 120, category: 'Uy-ro‘zg‘or' },
  { id: '520', name: 'Changyutgich', salePrice: 414_000, weightGrams: 5_600, deliveryMode: 'SEPARATE', stock: 14, category: 'Uy-ro‘zg‘or', upsell: '501' },
  { id: '521', name: 'Bolalar termos shishasi', salePrice: 180_000, weightGrams: 450, deliveryMode: 'PARTIAL', stock: 1, category: 'Bolalar uchun', upsell: '502' },
  { id: '522', name: 'Aqlli soat', salePrice: 294_000, weightGrams: 200, deliveryMode: 'FREE', stock: 40, category: 'Elektronika', upsell: '501' },
  { id: '523', name: 'Yoga gilamchasi', salePrice: 159_000, weightGrams: null, deliveryMode: 'PARTIAL', stock: 25, category: 'Sport' },
]);

/**
 * Admin mahsuloti (FE-12 mock bazasi) operator tovari sifatida: narx — tasdiqlangan narx, qoldiq — bo'sh qoldiq. Operator
 * ro'yxatida yo'q mahsulotni admin juftlik qilsa (masalan, «Aqlli soat» 505), operator ekrani uni shu ko'rinishda oladi.
 */
function adminOffer(productId: string): MockOffer | null {
  const product = db.adminProducts.find((item) => item.id === productId);
  if (!product) return null;
  return {
    id: product.id, name: product.name, salePrice: product.approvedPrice ?? 0, weightGrams: product.weightGrams ?? null,
    deliveryMode: product.deliveryMode, stock: product.stock?.available ?? 0,
    category: db.categories.find((item) => item.id === product.categoryId)?.name ?? '',
  };
}
const findOffer = (productId: string) => offers().find((item) => item.id === productId) ?? adminOffer(productId);
const offerOf = (productId: string) => findOffer(productId) ?? offers()[0];

/**
 * BE-45 juftlik: admin bazasidagi mahsulotda — uning `upsellProductId` si (admin-offer «Upsell juftligi» oynasi, `PUT
 * /admin/products/{id}/upsell-pair`); faqat operator mockidagi tovarlarda (520–523) — o'z namunasi.
 */
function pairIdOf(productId: string): string | null {
  const product = db.adminProducts.find((item) => item.id === productId);
  return product ? product.upsellProductId ?? null : offerOf(productId).upsell ?? null;
}

/** Katalog holati (backend `isWithdrawn`/`isCpaAvailable`, tasdiqlangan narx) — admin bazasidagi mahsulot uchun. */
function catalogBlock(productId: string): 'UNAVAILABLE' | 'NO_PRICE' | null {
  const product = db.adminProducts.find((item) => item.id === productId);
  if (!product) return null;
  if (product.status !== 'ACTIVE' || product.isBlocked || !product.cpaEnabled) return 'UNAVAILABLE';
  return product.approvedPrice === null ? 'NO_PRICE' : null;
}

/**
 * Narx parametrlari (backend `paramsFor`): admin bazasidagi mahsulotda — global → kategoriya → mahsulot darajasi (FE-48),
 * faqat operator mockidagi tovarlarda — o'z rejimi bilan global sozlama.
 */
function paramsOf(offer: MockOffer) {
  const product = db.adminProducts.find((item) => item.id === offer.id);
  return product ? mockPricingParams(product, layerOf(product)) : mockPricingParams({ deliveryMode: offer.deliveryMode, deliveryModeSource: 'PRODUCT' });
}

const extraKg = (grams: number) => Math.max(0, Math.ceil((grams - TARIFF.baseWeightGrams) / 1000));

/**
 * Ko'rinadigan yetkazish (backend `pricing.service.ts` `quoteFor`): bir donadagi ko'rinadigan summa + og'irlik
 * oshgani uchun tarif farqi; bepul rejimda 0. Og'irlik bo'lmasa — hisoblanmaydi (null).
 */
function deliveryQuote(offer: MockOffer, quantity: number, where: WhereDeliver) {
  if (offer.weightGrams === null) return null;
  const params = paramsOf(offer);
  const unit = deliveryView(params, TARIFF, offer.weightGrams);
  const address = where === 'ADDRESS';
  const weightGrams = offer.weightGrams * quantity;
  const tariff = elchiTariffFor(TARIFF, weightGrams, address);
  const visibleUnit = address ? unit.visibleAddress : unit.visibleCenter;
  const unitTariff = address ? unit.tariffAddress : unit.tariffCenter;
  const fee = params.deliveryMode === 'FREE' ? 0 : Math.min(tariff, visibleUnit + (tariff - unitTariff));
  const formula: LeadPrice['deliveryFormula'] = params.deliveryMode === 'FREE' ? null
    : params.deliveryMode === 'SEPARATE'
      ? { base: TARIFF.centerBase + (address ? TARIFF.addressExtra : 0), extraKg: extraKg(weightGrams), perExtraKg: TARIFF.perExtraKg, baseWeightGrams: TARIFF.baseWeightGrams }
      : { base: visibleUnit, extraKg: extraKg(weightGrams) - extraKg(offer.weightGrams), perExtraKg: TARIFF.perExtraKg, baseWeightGrams: TARIFF.baseWeightGrams };
  return { fee, formula, weightGrams };
}

/** Oldindan to'lov usuli — 6-savol javobigacha namuna [taklif]. */
const PREPAYMENT_METHOD = 'SMS-havola orqali (Click yoki Payme)';

/** Lid kartasidagi `price` va `POST …/quote` javobi (taklif maydonlari bilan). */
function priceFor(offer: MockOffer, quantity: number, whereDeliver: WhereDeliver, blacklisted = false): LeadPrice | null {
  const quote = deliveryQuote(offer, quantity, whereDeliver);
  if (!quote) return null;
  const subtotal = offer.salePrice * quantity;
  const options = { CENTER: deliveryQuote(offer, quantity, 'CENTER')?.fee ?? 0, ADDRESS: deliveryQuote(offer, quantity, 'ADDRESS')?.fee ?? 0 };
  return {
    unitPrice: offer.salePrice, quantity, subtotal, whereDeliver, deliveryFee: quote.fee, totalAmount: subtotal + quote.fee,
    deliveryMode: paramsOf(offer).deliveryMode, weightGrams: quote.weightGrams, deliveryOptions: options, deliveryFormula: quote.formula,
    prepayment: blacklisted ? { amount: quote.fee, method: PREPAYMENT_METHOD } : null,
  };
}

/**
 * Ko'p tovarli posilka (BE-34 `parcelPrice`, catalog `combinedDelivery`): Elchi tarifi — jami og'irlik bo'yicha;
 * mijozga ko'rinadigan yetkazish — eng katta birlik tarifli «bepul emas» qatordan (bir dona ko'rinadigan summa +
 * tarif farqi); hammasi bepul — 0. Formula va ikkala tur narxi berilmaydi (backend kabi `null`).
 */
function parcelPrice(lines: ReadonlyArray<{ productId: string; quantity: number; unitPrice: number }>, whereDeliver: WhereDeliver): LeadPrice | null {
  const entries = lines.map((line) => ({ offer: offerOf(line.productId), quantity: line.quantity }));
  if (!entries.length || entries.some(({ offer }) => offer.weightGrams === null)) return null;
  const address = whereDeliver === 'ADDRESS';
  const weightGrams = entries.reduce((sum, { offer, quantity }) => sum + (offer.weightGrams ?? 0) * quantity, 0);
  const tariff = elchiTariffFor(TARIFF, weightGrams, address);
  const paid = entries
    .map(({ offer }) => ({ offer, params: paramsOf(offer) }))
    .filter(({ params }) => params.deliveryMode !== 'FREE')
    .map(({ offer, params }) => {
      const unit = deliveryView(params, TARIFF, offer.weightGrams ?? 0);
      return { mode: params.deliveryMode, visible: address ? unit.visibleAddress : unit.visibleCenter, unitTariff: address ? unit.tariffAddress : unit.tariffCenter };
    })
    .sort((a, b) => b.unitTariff - a.unitTariff);
  const ref = paid[0];
  const deliveryFee = ref ? Math.min(tariff, ref.visible + (tariff - ref.unitTariff)) : 0;
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  return {
    unitPrice: lines[0].unitPrice, quantity: lines.reduce((sum, line) => sum + line.quantity, 0), subtotal, whereDeliver, deliveryFee,
    totalAmount: subtotal + deliveryFee, deliveryMode: ref?.mode ?? 'FREE', weightGrams, deliveryOptions: null, deliveryFormula: null, prepayment: null,
  };
}

/**
 * Kartadagi narx: ko'p tovarli lidda butun posilka (birinchi qator soni — `quantity`), aks holda bitta tovar formulasi.
 * Backend `lead.card.quote` ham shunday: ko'p tovarda so'ralgan son faqat birinchi qatorniki.
 */
function cardPrice(lead: LeadCard, quantity: number, whereDeliver: WhereDeliver): LeadPrice | null {
  if (lead.items.length > 1) return parcelPrice(lead.items.map((item, index) => (index ? item : { ...item, quantity })), whereDeliver);
  return priceFor(offerOf(lead.product.id), quantity, whereDeliver, Boolean(lead.blacklistRejections));
}

const ADDRESSES: ReadonlyArray<Omit<NonNullable<LeadCard['address']>, 'whereDeliver' | 'confirmedAt' | 'editedByOperator'>> = [
  { regionSoato: '1730', regionName: 'Farg‘ona viloyati', districtSoato: '1730412', districtName: 'Qo‘qon shahri', addressLine: 'Turkiston ko‘chasi, 27-uy' },
  { regionSoato: '1726', regionName: 'Toshkent shahri', districtSoato: '1726266', districtName: 'Yunusobod tumani', addressLine: '19-mavze, 4-uy, 27-xonadon' },
  { regionSoato: '1718', regionName: 'Samarqand viloyati', districtSoato: '1718401', districtName: 'Samarqand shahri', addressLine: 'Registon ko‘chasi, 5-uy' },
  { regionSoato: '1722', regionName: 'Surxondaryo viloyati', districtSoato: '1722401', districtName: 'Termiz shahri', addressLine: 'Alpomish ko‘chasi, 3-uy' },
  { regionSoato: '1703', regionName: 'Andijon viloyati', districtSoato: '1703401', districtName: 'Andijon shahri', addressLine: 'Bobur shoh ko‘chasi, 44-uy' },
  { regionSoato: '1724', regionName: 'Sirdaryo viloyati', districtSoato: '1724401', districtName: 'Guliston shahri', addressLine: 'Mustaqillik ko‘chasi, 8-uy' },
  { regionSoato: '1730', regionName: 'Farg‘ona viloyati', districtSoato: '1730209', districtName: 'Bag‘dod tumani', addressLine: 'Navbahor ko‘chasi, 14-uy' },
];

const NAMES = ['Mohira', 'Gulnoza', 'Oybek', 'Saida', 'Nodir', 'Kamola'];

const addressText = (address: NonNullable<LeadCard['address']>) => `${address.regionName}, ${address.districtName}, ${address.addressLine}`;
const WHERE_TEXT: Record<WhereDeliver, string> = { CENTER: 'markazgacha', ADDRESS: 'eshikkacha' };

/**
 * Suhbat skripti — o'zgaruvchilarni server qo'yadi (admin-skript): ism, tovar, narx, yetkazish va manzil
 * (DZ-12: 4-qadam «Manzilni tasdiqlaymiz»).
 */
function script(lead: LeadCard): string {
  const { customerName: name, product, price, address } = lead;
  const fee = price?.deliveryFee ?? null;
  // FE-29: ko'p tovarli lid (saytdagi savat yoki qo'shimcha tovar) — tovarlar summasi va posilka yetkazishi.
  const multi = lead.items.length > 1;
  const goods = multi ? price?.subtotal ?? lead.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) : product.salePrice;
  const label = multi ? 'Tovarlar' : 'Narxi';
  const priceLine = fee === null
    ? `${label} ${money(goods)} so‘m. To‘lov tovarni olganingizda.`
    : fee === 0
      ? `${label} ${money(goods)} so‘m, yetkazish bepul. To‘lov tovarni olganingizda.`
      : `${label} ${money(goods)} so‘m, yetkazish viloyat va tuman markazigacha ${money(fee)} so‘m, jami ${money(goods + fee)} so‘m. To‘lov tovarni olganingizda.`;
  const site = lead.source === 'SITE' && multi;
  return [
    `Assalomu alaykum, ${name}! Elchi Market’dan qo‘ng‘iroq qilyapman. Suhbat sifat nazorati uchun yozib olinadi.`,
    site
      ? `Siz saytimizda ${lead.items.filter((item) => !item.upsell).map((item) => `«${item.name}»`).join(' va ')} uchun buyurtma qoldirgan edingiz. Rasmiylashtiramizmi?`
      : `Siz «${product.name}» uchun ariza qoldirgan edingiz. Buyurtmani rasmiylashtiramizmi?`,
    priceLine,
    address
      ? `Manzilni tasdiqlaymiz: ${addressText(address)}, yetkazish ${WHERE_TEXT[address.whereDeliver]}. To‘g‘rimi?`
      : 'Manzilni aniqlaymiz: viloyat, tuman yoki shahar, ko‘cha va uy; markazgacha yoki eshikkacha.',
  ].join('\n');
}

const WHERE_TEXT_RU: Record<WhereDeliver, string> = { CENTER: 'до центра', ADDRESS: 'до двери' };

/** Namuna skriptning ruschasi (BE-90): offerda ikkala skript bor deb — rus tilidagi operator shuni oladi. */
function scriptRu(lead: LeadCard): string {
  const { customerName: name, product, price, address } = lead;
  const fee = price?.deliveryFee ?? null;
  const multi = lead.items.length > 1;
  const goods = multi ? price?.subtotal ?? lead.items.reduce((sum, item) => sum + item.unitPrice * item.quantity, 0) : product.salePrice;
  const label = multi ? 'Товары' : 'Цена';
  const priceLine = fee === null
    ? `${label} ${money(goods)} сум. Оплата при получении.`
    : fee === 0
      ? `${label} ${money(goods)} сум, доставка бесплатно. Оплата при получении.`
      : `${label} ${money(goods)} сум, доставка до центра области и района ${money(fee)} сум, итого ${money(goods + fee)} сум. Оплата при получении.`;
  const site = lead.source === 'SITE' && multi;
  return [
    `Здравствуйте, ${name}! Звоню из Elchi Market. Разговор записывается для контроля качества.`,
    site
      ? `Вы оформили на сайте заказ: ${lead.items.filter((item) => !item.upsell).map((item) => `«${item.name}»`).join(' и ')}. Оформляем?`
      : `Вы оставили заявку на «${product.name}». Оформляем заказ?`,
    priceLine,
    address
      ? `Подтверждаем адрес: ${addressText(address)}, доставка ${WHERE_TEXT_RU[address.whereDeliver]}. Верно?`
      : 'Уточним адрес: область, район или город, улица и дом; до центра или до двери.',
  ].join('\n');
}

/**
 * BE-90 `pickCallScript`: operator tili `ru` va ruscha skript bor — ruscha; aks holda o'zbekcha (yo'q — `null`). Admin
 * offerda yozgani (FE-12, `PUT /admin/offer-content`) ustun; birorta skript yozilmagan bo'lsa — namuna (ikkala tilda).
 */
function pickScript(lead: LeadCard, operatorLanguage: 'uz' | 'ru'): { text: string | null; language: 'uz' | 'ru' | null } {
  const content = db.offerContents[lead.product.id];
  const written = Boolean(content?.callScript || content?.callScriptRu);
  const uz = written ? content?.callScript ?? null : script(lead);
  const ru = written ? content?.callScriptRu ?? null : scriptRu(lead);
  if (operatorLanguage === 'ru' && ru) return { text: ru, language: 'ru' };
  return uz ? { text: uz, language: 'uz' } : { text: null, language: null };
}

interface Seed {
  id: string;
  name: string;
  /** `MOCK_PRODUCTS` indeksi yoki FE-09 tovari (`offers()` id si). */
  product: number | string;
  address: number | null;
  status?: LeadStatus;
  source?: LeadCard['source'];
  createdMinutesAgo: number;
  attempts?: LeadCard['attempts'];
  previousLeads?: LeadCard['previousLeads'];
  stockShortage?: boolean;
  bookedUntil?: string | null;
  nextAttemptAt?: string | null;
  quantity?: number;
  /** Ketma-ket rad etgan mijoz (TZ 7): `blacklistRejections`. */
  blacklist?: number;
  /** Mijoz raqamining oxirgi 4 raqami (dizayndagi Aziza — 4567); bo'lmasa lid ID sidan barqaror. */
  last4?: string;
}

function makeLead(seed: Seed): LeadCard {
  const offer = typeof seed.product === 'string' ? offerOf(seed.product) : offers()[seed.product % MOCK_PRODUCTS.length];
  const address = seed.address === null ? null : ADDRESSES[seed.address % ADDRESSES.length];
  const attempts = seed.attempts ?? [];
  const created = ago(seed.createdMinutesAgo);
  const quantity = seed.quantity ?? 1;
  const history: LeadCard['history'] = [{ at: created, fromStatus: null, toStatus: 'NEW', actor: 'Tizim', note: null }];
  attempts.forEach((attempt, index) => {
    history.push({ at: attempt.at, fromStatus: index ? 'CALLBACK' : 'NEW', toStatus: 'CALLBACK', actor: attempt.operatorName, note: attempt.comment });
  });
  if (seed.status === 'BOOKED') history.push({ at: ago(2), fromStatus: 'NEW', toStatus: 'BOOKED', actor: OPERATOR, note: null });
  return {
    id: seed.id,
    status: seed.status ?? (attempts.length ? 'CALLBACK' : 'NEW'),
    source: seed.source ?? 'LANDING',
    customerName: seed.name,
    // Backend `maskPhone` (lead-card.service): faqat oxirgi 4 raqam — `****4567`.
    phoneMasked: `****${seed.last4 ?? String(seeded(seed.id, 1000, 9999))}`,
    phone: null,
    product: { id: offer.id, name: offer.name, salePrice: offer.salePrice },
    quantity,
    address: address && { ...address, whereDeliver: 'CENTER', confirmedAt: null, editedByOperator: false },
    // Backend: manzil (yetkazish turi) bo'lmasa narx obyekti yo'q.
    price: address ? priceFor(offer, quantity, 'CENTER', Boolean(seed.blacklist)) : null,
    rejectReason: null,
    callScript: null,
    // BE-90: skript tili (skript yo'q — null) va operator profil tili (mock operatorlari — o'zbekcha).
    callScriptLanguage: null,
    operatorLanguage: 'uz',
    stockShortage: seed.stockShortage ?? false,
    blacklistRejections: seed.blacklist ?? null,
    attemptsCount: attempts.length,
    bookedUntil: seed.bookedUntil ?? null,
    nextAttemptAt: seed.nextAttemptAt ?? null,
    orderId: null,
    attempts,
    history,
    previousLeads: seed.previousLeads ?? [],
    // BE-34: bitta tovarli lid — `items` bo'sh; tasdiqlash — operator qo'ng'irog'i.
    items: [],
    confirmMode: 'CALL',
    createdAt: created,
  };
}

/**
 * Javobdagi karta: skript — admin offer sozlamasida yozilgani (FE-12 TC3, `PUT /admin/offer-content`), bo'lmasa
 * namuna skript joriy narx va manzil bilan. BE-90: skript lid operatorining (so'rovchi) profil tilida.
 */
/**
 * Mijozning to'liq raqami (backend `lead.phone_e164`): kartadagi `phoneMasked` ning oxirgi 4 raqami bilan bir xil;
 * dizayndagi Aziza (L-1284, ****4567) — +998 90 123 45 67, qolganlari lid ID sidan barqaror.
 */
export function mockLeadPhone(lead: Pick<LeadCard, 'id' | 'phoneMasked'>): string {
  const last4 = lead.phoneMasked.replace(/\D/g, '').slice(-4).padStart(4, '0');
  // FE-108: bog'langan arizalar — bitta mijoz, bitta raqam (guruhdagi birinchi lid raqami).
  const key = SAME_PHONE[lead.id] ?? lead.id;
  const middle = key === 'L-1284' ? '123' : String(seeded(`${key}:phone`, 100, 999));
  return `+99890${middle}${last4}`;
}

/** Workspace so'rovchisi (`currentMockUser`): rol va ish joyi — to'liq raqam shu bo'yicha beriladi. */
type CardViewer = { id: string; name: string; role: string; language?: 'uz' | 'ru' };

/** Nazoratchi jamoasida shu operator bormi (BE-55, `OPERATOR_TEAM_RPC.OF_SUPERVISOR`). */
function supervises(supervisorId: string, operatorId: string): boolean {
  const team = db.teams.find((item) => item.supervisorId === supervisorId);
  return Boolean(team) && findMockUserById(operatorId)?.staff?.teamId === team?.id;
}

/**
 * BE-139 (`PhoneRevealService.withPhone`): mijozning to'liq raqami (E.164) — telefoniyasiz rejim yoqilgan
 * (`OPERATOR_PHONE_REVEAL`, telefoniya ulanmagan), lid BOOKED va bron muddati o'tmagan, so'rovchi OPERATOR_LEAD yoki
 * SUPERVISOR: bron egasi yoki egasi jamoasining nazoratchisi. Admin va superadmin — yo'q. Avval audit
 * (`lead.phone.reveal`, raqamsiz), keyin raqam; qolgan hamma holda — null.
 */
export function mockRevealPhone(lead: Pick<LeadCard, 'id' | 'status' | 'bookedUntil'>, phone: string, viewer: CardViewer | null): string | null {
  if (!viewer || !mockPhoneRevealed()) return null;
  if (lead.status !== 'BOOKED' || !lead.bookedUntil || Date.parse(lead.bookedUntil) <= Date.now()) return null;
  if (viewer.role !== 'OPERATOR_LEAD' && viewer.role !== 'SUPERVISOR') return null;
  const holder = mockLeadHolder(lead.id);
  if (!holder) return null;
  // Mock: hamma operator — umumiy namuna ish joyi (Dilnoza R.); nazoratchi — o'z ish joyi yoki jamoasi.
  const own = viewer.role === 'OPERATOR_LEAD' ? current().owned.has(lead.id) : holder.id === viewer.id;
  if (!own && !(viewer.role === 'SUPERVISOR' && supervises(viewer.id, holder.id))) return null;
  db.userAudit.unshift({
    id: `UA-${Date.now().toString(36)}-${db.userAudit.length.toString()}`, createdAt: new Date().toISOString(), actorId: viewer.id, actorName: viewer.name,
    action: 'lead.phone.reveal', entityType: 'Lead', entityId: lead.id, meta: { role: viewer.role, operatorId: holder.id, ip: '127.0.0.1' },
  });
  return phone;
}

/** Sotuvchi sahifasi kodi (BE-141 taklifi, fe-108 §1): saytdagi savatdan kelgan lidda sahifa yo'q — null. */
const streamCodeOf = (lead: LeadCard) => (lead.source === 'SITE' ? null : mockStreamOf(lead.id));

/**
 * BE-141 taklifi (fe-108 §2): shu lid bilan bog'langan arizalar — bir raqam, bir mahsulot, boshqa sotuvchi sahifasi.
 * Guruh `seedMockLinkedLeads` bilan qo'shiladi (sukutdagi navbatda yo'q).
 */
const linkedIds = (id: string) => current().links.find((group) => group.includes(id))?.filter((item) => item !== id) ?? [];
const linkedLeadsOf = (id: string) => linkedIds(id).map((item) => current().leads.get(item)).filter((lead): lead is LeadCard => Boolean(lead));

function linkedDto(lead: LeadCard): LeadLinked {
  return {
    id: lead.id, createdAt: lead.createdAt, status: lead.status, streamCode: streamCodeOf(lead),
    productName: lead.product.name, quantity: lead.quantity, salePrice: lead.product.salePrice,
  };
}

/**
 * Backend `previousLeads` (lead-card.service): shu raqamdagi boshqa lidlar, `mergedIntoId` siz (birlashtirilgani
 * chiqmaydi), yangisi birinchi, ko'pi bilan 10. Bog'langan arizalar ham shu yerga tushadi — UI ularni ajratadi.
 */
function previousOf(lead: LeadCard): LeadCard['previousLeads'] {
  const linked = linkedLeadsOf(lead.id)
    .filter((item) => item.status !== 'MERGED')
    .map((item) => ({ id: item.id, createdAt: item.createdAt, productName: item.product.name, status: item.status, orderId: item.orderId, orderStatus: null, rejectReason: item.rejectReason }));
  return linked.length
    ? [...linked, ...lead.previousLeads].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 10)
    : lead.previousLeads;
}

function present(lead: LeadCard, operator: CardViewer | null = null): LeadCard {
  // Backend: `items` faqat 2+ qatorda; birinchi qator soni — lidning o'z soni. Taklif (fe-29 §3): og'irlik va qoldiq.
  const items: LeadItem[] = lead.items.length > 1
    ? lead.items.map((item, index) => {
      const quantity = index ? item.quantity : lead.quantity;
      return { ...item, quantity, lineTotal: item.unitPrice * quantity, weightGrams: offerOf(item.productId).weightGrams, available: mockStock(item.productId) };
    })
    : [];
  const operatorLanguage = operator?.language ?? 'uz';
  const picked = pickScript(lead, operatorLanguage);
  return {
    ...lead, items, attempts: withCalls(lead.attempts), callScript: picked.text, callScriptLanguage: picked.language, operatorLanguage,
    phone: mockRevealPhone(lead, mockLeadPhone(lead), operator), previousLeads: previousOf(lead), streamCode: streamCodeOf(lead),
    linkedLeads: linkedLeadsOf(lead.id).map(linkedDto),
  };
}

/** Qatorlar o'zgardi (BE-34, BE-45): karta narxi qayta hisoblanadi (manzil — yetkazish turi bo'lmasa narx yo'q). */
function withLines(lead: LeadCard, items: LeadItem[]): LeadCard {
  const next = { ...lead, items };
  return { ...next, price: next.address ? cardPrice(next, next.quantity, next.address.whereDeliver) : null };
}

/** Lid qatori (mock): `itemId` — store hisoblagichidan. */
function lineOf(productId: string, name: string, unitPrice: number, quantity: number, upsell: boolean): LeadItem {
  current().itemSeq += 1;
  return { itemId: `LI-${current().itemSeq}`, productId, name, quantity, unitPrice, lineTotal: unitPrice * quantity, upsell };
}

/**
 * Qo'shimcha tovar faqat bitta bron ichida yashaydi (backend `dropUpsellLines`): lid tasdiqlanmay bronni tark etsa
 * qo'shimcha qatorlar o'chadi; saytdan bo'lmagan lidda 0-qator ham (bitta tovarli shaklga qaytadi).
 */
function dropUpsellLines(lead: LeadCard, reason: string): LeadCard {
  const upsells = lead.items.filter((item) => item.upsell);
  current().declined.delete(lead.id);
  if (!upsells.length) return lead;
  const note = `Qo‘shimcha tovar olib tashlandi (${reason}): ${upsells.map((item) => `${item.name} × ${item.quantity}`).join(', ')}`;
  const history = [...lead.history, { at: new Date().toISOString(), fromStatus: lead.status, toStatus: lead.status, actor: 'Tizim', note }];
  return withLines({ ...lead, history }, lead.source === 'SITE' ? lead.items.filter((item) => !item.upsell) : []);
}

/** Urinishdagi qo'ng'iroq (BE-15): yozuv holati o'qilganda yangilanadi (suhbatda → kutilmoqda → tayyor). */
const withCalls = (attempts: LeadCard['attempts']) => attempts.map((attempt) => (attempt.call ? { ...attempt, call: mockAttemptCall(attempt.call.id) ?? attempt.call } : attempt));

interface OperatorStore {
  leads: Map<string, LeadCard>;
  /** Shu operatorniki: bronlar va o'zi rejalashtirgan qo'ng'iroqlar. Qolgani — umumiy navbat. */
  owned: Set<string>;
  /** Muddati o'tgan yoki tanaffusda qaytgan bronlar — navbat boshida (5-qoida). */
  returned: string[];
  stateSince: string;
  /** Shu operatorning bugungi urinishlari (yangisi birinchi) — «Bugungi urinishlarim». */
  log: OperatorAttemptItem[];
  /** Ombordagi sotuvga bor dona (band qilinganda kamayadi). */
  stock: Map<string, number>;
  /** Tasdiq paytida oxirgi donani boshqa buyurtma band qiladi (FE-09 19-kadr: ikki parallel tasdiq). */
  raceOnce: Set<string>;
  /** Mijoz sahifada yozgan manzil (operator tuzatsa ham) — buyurtma kartasida «Mijoz yozgani» (FE-26 TC5). */
  originals: Map<string, LeadCard['address']>;
  /** BE-45: shu bronda «Mijoz olmadi» vaqti (bron tugasa yoki natija kiritilsa tozalanadi). */
  declined: Map<string, string>;
  /** 12-qoida oynasi (`UPSELL_WINDOW`); egasi qoidani rad etgan — sukutda `null` (oyna yo'q). */
  upsellWindow: LeadUpsell['window'];
  itemSeq: number;
  /** FE-32: operator bo'lmagan xodimlar (nazoratchi, superadmin) ish joyi — har biriga o'zi (backend `operator_state` qatori). */
  desks: Map<string, OwnDesk>;
  /** BE-141 taklifi (fe-108): bog'langan arizalar guruhlari (bir raqam, bir mahsulot, turli sotuvchi sahifasi). */
  links: string[][];
  /** Bog'langan ariza tasdiqlangani uchun server «Takror» bilan yopgan lid → tasdiqlangan lid va o'sha ish joyi (409). */
  closedBy: Map<string, { confirmedLeadId: string; desk: Desk }>;
}

type DeskState = Schemas['OperatorStateDto']['state'];

/**
 * Ish joyi egasi (FE-32): holat, bronlar va urinishlar. Operatorlar — umumiy namuna (Dilnoza R., `db.operator.state`);
 * nazoratchi va superadmin — o'z ish joyi: backenddagidek qator yo'q bo'lsa «Oflayn», bron va urinishlar faqat o'ziniki.
 */
interface Desk {
  state: DeskState;
  stateSince: string;
  readonly owned: Set<string>;
  readonly log: OperatorAttemptItem[];
}

interface OwnDesk extends Desk {
  id: string;
  name: string;
  /** Holatni o'zi tanlagan — backendda `operator_state` qatori bor, queue-summary `operators` ida chiqadi. */
  touched: boolean;
}

/** Bugungi urinishlar namunasi (operator-bosh jadvalidagidek); «jami» statistika bilan bir xil — 38. */
function seedLog(): OperatorAttemptItem[] {
  const row = (minutesAgo: number, leadId: string, customerName: string, product: number, outcome: OperatorAttemptItem['outcome'], extra: Partial<OperatorAttemptItem> = {}): OperatorAttemptItem => ({
    at: ago(minutesAgo), leadId, customerName, productName: MOCK_PRODUCTS[product % MOCK_PRODUCTS.length].name, outcome,
    comment: null, rejectReason: null, nextAttemptAt: null, durationSeconds: null, ...extra,
  });
  return [
    row(4, 'L-1230', 'Dildora', 1, 'REJECTED', { rejectReason: 'NOT_NEEDED' }),
    row(8, 'L-1281', 'Shahzoda', 2, 'CALL_LATER', { nextAttemptAt: ahead(23 * 60) }),
    row(16, 'L-1262', 'Murod', 0, 'CONFIRMED'),
    row(21, 'L-1230', 'Dildora', 1, 'NO_ANSWER', { nextAttemptAt: ago(6) }),
    row(28, 'L-1279', 'Malika', 0, 'CALL_LATER', { nextAttemptAt: ahead(43) }),
    row(29, 'L-1274', 'Sherzod', 2, 'INVALID'),
    row(35, 'L-1232', 'Kamron', 1, 'CONFIRMED'),
    row(38, 'L-1245', 'Lola', 0, 'CONFIRMED'),
    row(45, 'L-1273', 'Nilufar', 1, 'THINKING', { nextAttemptAt: ahead(20 * 60) }),
    row(53, 'L-1232', 'Kamron', 1, 'PHONE_OFF', { nextAttemptAt: ago(38) }),
  ];
}

function createStore(): OperatorStore {
  const noAnswer = (minutesAgo: number, operatorName = OPERATOR): LeadCard['attempts'][number] => ({ at: ago(minutesAgo), operatorName, outcome: 'NO_ANSWER', comment: null });
  const seeds: Seed[] = [
    {
      id: 'L-1284', name: 'Aziza', product: 0, address: 0, status: 'BOOKED', createdMinutesAgo: 6, bookedUntil: ahead(8), last4: '4567',
      previousLeads: [{ id: 'L-0736', createdAt: ago(13 * 24 * 60), productName: MOCK_PRODUCTS[2].name, status: 'REJECTED', orderId: null, orderStatus: null, rejectReason: 'TOO_EXPENSIVE' }],
    },
    {
      id: 'L-1255', name: 'Muxlisa', product: 1, address: 2, status: 'CALLBACK', createdMinutesAgo: 180, nextAttemptAt: ahead(12),
      attempts: [{ at: ago(60), operatorName: OPERATOR, outcome: 'THINKING', comment: 'Turmush o‘rtog‘i bilan maslahatlashadi' }],
    },
    {
      id: 'L-1253', name: 'Hilola', product: 2, address: 3, status: 'CALLBACK', createdMinutesAgo: 240, nextAttemptAt: ahead(95),
      attempts: [{ at: ago(90), operatorName: OPERATOR, outcome: 'CALL_LATER', comment: 'Hozir ishda' }],
    },
    // Umumiy navbat: qayta urinish (vaqti kelgan), oxirgi urinish, dublikat nomzodi, API lidi, qoldiq tugagan.
    { id: 'L-1275', name: 'Sarvar', product: 2, address: 1, createdMinutesAgo: 300, nextAttemptAt: ago(20), attempts: [noAnswer(200, 'Feruza Y.'), { ...noAnswer(100), outcome: 'BUSY' }] },
    { id: 'L-1138', name: 'Nargiza', product: 1, address: 3, createdMinutesAgo: 2 * 24 * 60, nextAttemptAt: ago(10), attempts: [1500, 1200, 900, 600, 300].map((minutes) => noAnswer(minutes)) },
    {
      id: 'L-1287', name: 'Shahnoza', product: 0, address: 1, createdMinutesAgo: 3,
      previousLeads: [{ id: 'L-1203', createdAt: ago(7 * 24 * 60), productName: MOCK_PRODUCTS[0].name, status: 'CALLBACK', orderId: null, orderStatus: null, rejectReason: null }],
    },
    { id: 'L-1291', name: 'Madina', product: 0, address: null, source: 'API', createdMinutesAgo: 9 },
    { id: 'L-1151', name: 'Jahongir', product: 2, address: 4, createdMinutesAgo: 20, stockShortage: true },
    ...NAMES.map((name, index) => ({ id: `L-12${60 + index}`, name, product: index, address: index % 5, createdMinutesAgo: 25 + index * 7 })),
    // FE-09 holatlari (navbat oxirida — FE-08 tartibi o'zgarmaydi): miqdor > qoldiq va oxirgi dona, qora ro'yxat,
    // og'ir tovar alohida rejimda, bepul rejim, og'irligi yo'q (summa hisoblanmaydi), eshikkacha bormaydigan tuman.
    { id: 'L-1233', name: 'Kamron', product: '521', address: 2, quantity: 2, createdMinutesAgo: 95 },
    { id: 'L-1241', name: 'Gulchehra', product: 0, address: 5, blacklist: 2, createdMinutesAgo: 100 },
    { id: 'L-1244', name: 'Bekzod', product: '520', address: 1, createdMinutesAgo: 105 },
    { id: 'L-1246', name: 'Sevinch', product: '522', address: 4, createdMinutesAgo: 110 },
    { id: 'L-1248', name: 'Ulug‘bek', product: '523', address: 3, createdMinutesAgo: 115 },
    { id: 'L-1249', name: 'Zuhra', product: 0, address: 6, createdMinutesAgo: 120 },
  ];
  const leads = new Map(seeds.map((seed) => [seed.id, makeLead(seed)]));
  return {
    leads, owned: new Set(['L-1284', 'L-1255', 'L-1253']), returned: [], stateSince: ago(20), log: seedLog(),
    stock: new Map(offers().map((offer) => [offer.id, offer.stock])), raceOnce: new Set(['L-1233']),
    originals: new Map([...leads.values()].map((lead) => [lead.id, lead.address])),
    declined: new Map(), upsellWindow: null, itemSeq: 0, desks: new Map(), links: [], closedBy: new Map(),
  };
}

// Kechiktirib yaratiladi: `db.ts` bu faylni reset uchun import qiladi (aylana import).
let store: OperatorStore | null = null;
const current = () => (store ??= createStore());

/** Operatorlar ish joyi (namuna) — `db.operator.state` va store maydonlari orqali. */
const sharedDesk: Desk = {
  get state() { return db.operator.state; },
  set state(value) { db.operator.state = value; },
  get stateSince() { return current().stateSince; },
  set stateSince(value) { current().stateSince = value; },
  get owned() { return current().owned; },
  get log() { return current().log; },
};

/** So'rov egasining ish joyi: operator — namuna; boshqa rol (backend SUPERVISOR, SUPERADMIN ga ham ochiq) — o'ziniki. */
function deskOf(user: { id: string; name: string; role: string } | null): Desk {
  if (!user || user.role === 'OPERATOR_LEAD') return sharedDesk;
  let desk = current().desks.get(user.id);
  if (!desk) {
    desk = { id: user.id, name: user.name, state: 'OFFLINE', stateSince: new Date().toISOString(), owned: new Set(), log: [], touched: false };
    current().desks.set(user.id, desk);
  }
  return desk;
}

const allDesks = (): Desk[] => [sharedDesk, ...current().desks.values()];
/** Lid kimdadir (bron yoki o'zi rejalashtirgan qo'ng'iroq) — umumiy navbatda emas. */
const taken = (id: string) => allDesks().some((desk) => desk.owned.has(id));

export function resetMockOperator(): void {
  store = null;
  resetMockTelephony();
  resetMockRemoteWork();
  resetMockDeviceBinding();
}

// ── FE-26: admin/nazoratchi lidlar va buyurtmalar shu store'dan o'qiydi ──

/** Lid kelgan sotuvchi sahifasi (mock): dizayndagi Aziza — k7m2qa (Jasur T.), qolganlari barqaror tanlov. */
const STREAMS = ['k7m2qa', 'p3v9tx', 'd2h6va', 'r9c4mn'] as const;
const STREAM_OF: Record<string, string> = { 'L-1284': 'k7m2qa', 'L-1287': 'd2h6va', 'L-1291': 'h2q7vz', 'L-1301': 'k7m2qa', 'L-1302': 'p3v9tx' };
export const mockStreamOf = (leadId: string) => STREAM_OF[leadId] ?? STREAMS[seeded(leadId, 0, STREAMS.length - 1)];

export const mockOperatorLeads = (): LeadCard[] => all();

/**
 * Nazoratchi «Taqsimot» (FE-56): sahifa kodi bo'yicha navbatda kutayotgan lidlar (bronlanmagan, ochiq) va eng eskisi.
 */
export function mockQueueByStream(): Map<string, { waiting: number; oldestAt: string }> {
  const result = new Map<string, { waiting: number; oldestAt: string }>();
  for (const lead of all().filter((item) => !taken(item.id) && isOpen(item))) {
    const code = mockStreamOf(lead.id);
    const since = lead.nextAttemptAt ?? lead.createdAt;
    const entry = result.get(code);
    if (!entry) result.set(code, { waiting: 1, oldestAt: since });
    else result.set(code, { waiting: entry.waiting + 1, oldestAt: Date.parse(since) < Date.parse(entry.oldestAt) ? since : entry.oldestAt });
  }
  return result;
}
/** Dilnoza R. — operator ish joyidagi holat; qolganlar — `MOCK_OPERATORS` dagi doimiy holat. */
export const mockOperatorState = (id: string) => (id === 'U-0003' ? db.operator.state : mockOperatorOverride(id)?.state ?? MOCK_OPERATORS.find((item) => item.id === id)?.state ?? 'OFFLINE');

/**
 * Dilnoza R. ish joyidagi holatini tashqaridan o'zgartirish (FE-11: nazoratchi holatni o'zgartirdi yoki TC2 testi).
 * Tanaffus va oflaynda bronlar navbatga qaytadi — operatorning o'zi o'zgartirgandagidek.
 */
export function setMockOwnOperatorState(state: 'ONLINE' | 'BREAK' | 'OFFLINE', reason = 'Nazoratchi holatni o‘zgartirdi — navbatga qaytdi'): void {
  if (state !== db.operator.state) {
    current().stateSince = new Date().toISOString();
    // FE-63: davomat holat hodisalaridan hisoblanadi (smena jadvali taklifi).
    recordMockStateEvent(OWN_OPERATOR, state);
  }
  db.operator.state = state;
  if (state !== 'ONLINE') for (const lead of mine().filter((item) => item.status === 'BOOKED')) release(lead, reason);
}

/** queue-summary operatori + taklif maydonlari (`maxBookings`, `scheduledCalls`, `activity`) — o'tkazish oynasi. */
export function mockQueueOperator(item: (typeof MOCK_OPERATORS)[number]) {
  const load = mockOperatorLoad(item.id);
  const mineNow = item.id === 'U-0003';
  const override = mineNow ? null : mockOperatorOverride(item.id);
  return {
    operatorId: item.id,
    name: item.name,
    state: mockOperatorState(item.id),
    activeBookings: (mineNow ? activeBookings() : item.bookings) + load.bookings,
    maxBookings: db.operator.maxBookings,
    scheduledCalls: (mineNow ? mine().filter((lead) => lead.status === 'CALLBACK').length : item.scheduled) + load.scheduled,
    // Holati o'zgartirilgan operator (FE-11) suhbatda emas.
    activity: item.activity && !override ? { kind: item.activity.kind, leadId: item.activity.leadId, since: new Date(Date.now() - item.activity.seconds * 1000).toISOString() } : null,
    // Taklif (fe-15 §13): holat qachondan — «13:15 dan», «tanaffus 22 daq».
    since: mineNow ? current().stateSince : override ? override.since : item.since === undefined ? null : new Date(Date.now() - item.since * 60_000).toISOString(),
  };
}
export const mockOwnedByMe = (id: string) => current().owned.has(id);
/** Lid kimda (FE-32): operator namunasi yoki o'z ish joyida lid olgan nazoratchi — admin ro'yxatidagi «Operator». */
export function mockLeadHolder(id: string): { id: string; name: string } | null {
  if (current().owned.has(id)) return { id: 'U-0003', name: OPERATOR };
  const desk = [...current().desks.values()].find((item) => item.owned.has(id));
  return desk ? { id: desk.id, name: shortName(desk.name) } : null;
}
/** queue-summary dagi o'z ish joyidagi xodimlar (FE-32: holatni tanlagan nazoratchi — backend `operator_state` qatorlari). */
const deskOperators = () => [...current().desks.values()].filter((desk) => desk.touched).map((desk) => ({
  operatorId: desk.id,
  name: desk.name,
  state: desk.state,
  activeBookings: activeBookings(desk),
  maxBookings: db.operator.maxBookings,
  scheduledCalls: mine(desk).filter((lead) => lead.status === 'CALLBACK').length,
  activity: null,
  since: desk.stateSince,
}));
export const mockOriginalAddress = (id: string) => current().originals.get(id) ?? null;
export const mockOfferOf = (productId: string) => offerOf(productId);
export const mockStock = (productId: string) => current().stock.get(productId) ?? adminOffer(productId)?.stock ?? 0;

/** Admin amali lidni o'zgartiradi (qayta ochish, o'tkazish, bronni bo'shatish). */
export function updateMockOperatorLead(id: string, update: (lead: LeadCard) => LeadCard, owned?: boolean): LeadCard | null {
  const lead = current().leads.get(id);
  if (!lead) return null;
  const next = update(lead);
  current().leads.set(id, next);
  if (owned === true) current().owned.add(id);
  if (owned === false) current().owned.delete(id);
  return next;
}

/** Bekor qilingan buyurtma: band tovar darhol bo'shaydi (BUY-3). */
export function releaseMockStock(productId: string, quantity: number): void {
  current().stock.set(productId, (current().stock.get(productId) ?? 0) + quantity);
}

/** Test va namoyish: ombordagi qoldiqni o'rnatish (FE-29: juftlik tovari tugagan — «Qoldiq tugagan — taklif qilinmaydi»). */
export function setMockStock(productId: string, quantity: number): void {
  current().stock.set(productId, quantity);
}

/**
 * 12-qoida oynasi (BE-45 `UPSELL_WINDOW`): `null` — qoida yoqilmagan (egasining qarori, sukut); `open: false` —
 * oynadan tashqari (testlar soatga bog'lanmasin — holat to'g'ridan-to'g'ri beriladi).
 */
export function setMockUpsellWindow(window: LeadUpsell['window']): void {
  current().upsellWindow = window;
}

/** Saytdagi savatdan lid (operator-lid-kartasi 12-kadr): Toshkent, Olmazor — mijoz yozgan manzil, hali tasdiqlanmagan. */
const SITE_CART_ADDRESS: NonNullable<LeadCard['address']> = {
  regionSoato: '1726', regionName: 'Toshkent shahri', districtSoato: '1726280', districtName: 'Olmazor tumani',
  addressLine: 'Qorasaroy ko‘chasi, 12-uy', whereDeliver: 'CENTER', confirmedAt: null, editedByOperator: false,
};
export const MOCK_SITE_CART_LEAD = 'L-1292';

/**
 * Saytdagi savatdan 2 ta mahsulotli lid (BE-34, SAYT-1): quloqchin × 1 va oshxona tarozisi × 1, bitta posilka.
 * Sukutdagi navbatga qo'shilmaydi (boshqa testlardagi «Navbatda: 14 ta lid» o'zgarmasin) — test yoki dev chaqiradi.
 */
export function seedMockSiteCartLead({ booked = false }: { booked?: boolean } = {}): LeadCard {
  const lead = makeLead({ id: MOCK_SITE_CART_LEAD, name: 'Laylo', product: '501', address: null, source: 'SITE', createdMinutesAgo: 2 });
  const items = ['501', '502'].map((id) => {
    const offer = offerOf(id);
    return lineOf(offer.id, offer.name, offer.salePrice, 1, false);
  });
  const cart = withLines({ ...lead, address: SITE_CART_ADDRESS }, items);
  current().leads.set(cart.id, cart);
  current().originals.set(cart.id, SITE_CART_ADDRESS);
  if (booked) bookMockLead(cart.id);
  return current().leads.get(cart.id) ?? cart;
}

/** FE-108: bog'langan arizalar — Nodira ikki sotuvchi sahifasidan (k7m2qa, p3v9tx) bir tovarga ariza qoldirgan. */
export const MOCK_LINKED_LEADS = ['L-1301', 'L-1302'] as const;
/** Bog'langan guruhdagi lidlar bitta raqamda (`mockLeadPhone`). */
const SAME_PHONE: Record<string, string> = { 'L-1302': 'L-1301' };

/**
 * BE-141 taklifi (fe-108 §2): bir mijoz ikki sotuvchi sahifasidan bir tovarga ariza qoldirgan — har biri o'z lidi,
 * ikkalasi bog'langan. Birinchisi 4 daqiqa oldin (k7m2qa), ikkinchisi 1 daqiqa oldin (p3v9tx) — «Keyingi lid» ikkinchisini
 * beradi va birinchisini ham shu operatorga bron qiladi. Oldingi lid — 20 kun oldin rad etilgan («Kerak emas»).
 * Sukutdagi navbatga qo'shilmaydi (boshqa testlardagi navbat soni o'zgarmasin) — test yoki dev chaqiradi.
 */
export function seedMockLinkedLeads({ booked = false }: { booked?: boolean } = {}): LeadCard[] {
  const previousLeads: LeadCard['previousLeads'] = [
    { id: 'L-0912', createdAt: ago(20 * 24 * 60), productName: MOCK_PRODUCTS[1].name, status: 'REJECTED', orderId: null, orderStatus: null, rejectReason: 'NOT_NEEDED' },
  ];
  const [first, second] = MOCK_LINKED_LEADS;
  const leads = [
    makeLead({ id: first, name: 'Nodira', product: 0, address: 1, createdMinutesAgo: 4, last4: '3021', previousLeads }),
    makeLead({ id: second, name: 'Nodira', product: 0, address: 1, createdMinutesAgo: 1, last4: '3021', previousLeads }),
  ];
  for (const lead of leads) {
    current().leads.set(lead.id, lead);
    current().originals.set(lead.id, lead.address);
  }
  current().links = [...current().links.filter((group) => !group.some((id) => (MOCK_LINKED_LEADS as readonly string[]).includes(id))), [...MOCK_LINKED_LEADS]];
  if (booked) for (const lead of leads) bookMockLead(lead.id);
  return leads.map((lead) => current().leads.get(lead.id) ?? lead);
}

/** «Buyurtma tasdiqlandi» — lid ma'lumotlari bilan buyurtma (FE-26: ro'yxat va kartada; FE-29: hamma qatorlar). */
function confirmOrder(lead: LeadCard, quantity: number, operatorName: string) {
  const offer = offerOf(lead.product.id);
  const address = lead.address;
  const original = current().originals.get(lead.id) ?? null;
  const extraItems: MockOrderExtraItem[] = lead.items.slice(1).map((item) => ({
    productId: item.productId, name: item.name, quantity: item.quantity, unitPrice: item.unitPrice, weightGrams: offerOf(item.productId).weightGrams ?? 0, upsell: item.upsell,
  }));
  // Ko'p tovarli buyurtma: yetkazish — butun posilka (tasdiqlangan son bilan).
  const parcel = extraItems.length && address ? cardPrice(lead, quantity, address.whereDeliver) : null;
  return createOrderFromLead({
    leadId: lead.id,
    name: lead.customerName,
    phone: `+998 90 ${lead.id.slice(2, 5)} ${lead.id.slice(-2)} ${seeded(lead.id, 10, 99)}`,
    regionSoato: address?.regionSoato ?? '',
    districtSoato: address?.districtSoato ?? '',
    addressLine: address?.addressLine ?? '',
    whereDeliver: address?.whereDeliver ?? 'CENTER',
    original: original ? { regionSoato: original.regionSoato, districtSoato: original.districtSoato, addressLine: original.addressLine, whereDeliver: original.whereDeliver } : null,
    operatorName: MOCK_OPERATORS.some((item) => item.name === operatorName) ? operatorName : OPERATOR,
    product: { id: offer.id, name: offer.name, weightGrams: offer.weightGrams },
    quantity,
    unitPrice: lead.product.salePrice,
    deliveryFee: parcel?.deliveryFee ?? lead.price?.deliveryFee ?? 0,
    deliveryMode: paramsOf(offer).deliveryMode,
    streamCode: mockStreamOf(lead.id),
    leadCreatedAt: lead.createdAt,
    blacklist: Boolean(lead.blacklistRejections),
    extraItems,
  });
}

/**
 * Test va namoyish uchun: navbatdagi lidni shu operatorga bron qiladi (FE-09 holatlari navbat oxirida turadi).
 * Playwright handler'lari test jarayonida ishlaydi — test shu funksiyani to'g'ridan-to'g'ri chaqiradi.
 */
export function bookMockLead(id: string): void {
  const lead = current().leads.get(id);
  if (!lead) throw new Error(`Mock lid topilmadi: ${id}`);
  current().leads.set(id, { ...withStatus(lead, 'BOOKED', OPERATOR, null), bookedUntil: ahead(BOOKING_MINUTES) });
  current().owned.add(id);
  current().declined.delete(id);
}

// Backend `operator-leads`/`operator-calls` controller: `@Roles(OPERATOR_LEAD, SUPERVISOR, SUPERADMIN)` (FE-32: nazoratchi ish joyi).
const WORKSPACE_ROLES = ['OPERATOR_LEAD', 'SUPERVISOR', 'SUPERADMIN'] as const;

/**
 * Sessiya va rol. Telefon yoki planshetdan ruxsatsiz operator (BE-78, 403 `REMOTE_ACCESS_DENIED`) — umumiy
 * `authHandlers` darvozasida, bu yerga yetmaydi.
 */
const guard = (request: Request, cookies: Record<string, string>, roles: readonly string[] = WORKSPACE_ROLES) => {
  const user = currentMockUser(request, cookies);
  if (!user) return { denied: fail(401, 'UNAUTHENTICATED', 'Sessiya tugagan'), user: null };
  if (!roles.includes(user.role)) return { denied: fail(403, 'FORBIDDEN', 'Bu bo‘lim operator uchun'), user };
  return { denied: null, user };
};

/** «Dilnoza Rahimova» → «Dilnoza R.» */
const shortName = (name: string | undefined) => {
  const [first = 'Operator', last = ''] = (name ?? '').split(' ');
  return last ? `${first} ${last[0]}.` : first;
};

const all = () => [...current().leads.values()];
const mine = (desk: Desk = sharedDesk) => all().filter((lead) => desk.owned.has(lead.id));
const activeBookings = (desk: Desk = sharedDesk) => mine(desk).filter((lead) => lead.status === 'BOOKED').length;
const isOpen = (lead: LeadCard) => lead.status === 'NEW' || lead.status === 'CALLBACK';
const isDue = (lead: LeadCard, now: number) => lead.status === 'CALLBACK' && (!lead.nextAttemptAt || Date.parse(lead.nextAttemptAt) <= now);

/**
 * `callEnabled` — shu operator uchun (backend `enabledFor(operatorId)`): provayder ulangan va telefon biriktirilgan
 * (turi muhim emas — telefondan lid olishda MOBILE alohida tekshiriladi, 409). Nazoratchi o'z ish joyida (FE-32) — `desk`.
 */
function stateDto(operatorId: string, desk: Desk = sharedDesk): OperatorStateInfo {
  // Taklif (fe-106 §2): `phoneReveal` — telefoniyasiz rejim, bron qilingan lid kartasida to'liq raqam keladi.
  return { state: desk.state, activeBookings: activeBookings(desk), maxBookings: db.operator.maxBookings, since: desk.stateSince, callEnabled: mockCallEnabled(operatorId), phoneReveal: mockPhoneRevealed() };
}

const OWN_OPERATOR = 'U-0003';

/**
 * BE-78 `lead.queue.release-operator` (ruxsat olinganda, har `false` da): suhbati yo'q bronlar natijasiz navbatga
 * qaytadi (tarixda sabab), holat — «Oflayn». Suhbatdagi lid operatorda qoladi. Rejalashtirilganlar tegmaydi. Javob —
 * qaytgan bronlar soni.
 */
export function releaseMockRemoteOperator(operatorId: string): number {
  if (operatorId !== OWN_OPERATOR) return 0;
  const live = mockLiveCall(operatorId)?.leadId ?? null;
  const booked = mine().filter((lead) => lead.status === 'BOOKED' && lead.id !== live);
  for (const lead of booked) release(lead, 'Masofadan ishlash ruxsati olindi — navbatga qaytdi');
  if (db.operator.state !== 'OFFLINE') current().stateSince = new Date().toISOString();
  db.operator.state = 'OFFLINE';
  return booked.length;
}

function withStatus(lead: LeadCard, toStatus: LeadStatus, actor: string, note: string | null = null): LeadCard {
  return { ...lead, status: toStatus, history: [...lead.history, { at: new Date().toISOString(), fromStatus: lead.status, toStatus, actor, note }] };
}

/** Bron navbatga qaytadi va navbat boshida turadi (5-qoida). */
function release(lead: LeadCard, note: string, desk: Desk = sharedDesk) {
  const status: LeadStatus = lead.attemptsCount ? 'CALLBACK' : 'NEW';
  const left = { ...withStatus(lead, status, 'Tizim', note), bookedUntil: null, nextAttemptAt: status === 'CALLBACK' ? new Date().toISOString() : null };
  current().leads.set(lead.id, dropUpsellLines(left, 'bron muddati tugadi'));
  desk.owned.delete(lead.id);
  current().returned = [lead.id, ...current().returned.filter((id) => id !== lead.id)];
}

/** Muddati o'tgan bron (5-qoida) va 15 daqiqa kechikkan rejalashtirilgan qo'ng'iroq (4-qoida). */
function sweep(): void {
  const now = Date.now();
  for (const desk of allDesks()) {
    for (const lead of mine(desk)) {
      if (lead.status === 'BOOKED' && lead.bookedUntil && Date.parse(lead.bookedUntil) <= now) {
        release(lead, 'Bron muddati tugadi — navbatga qaytdi', desk);
      } else if (lead.status === 'CALLBACK' && lead.nextAttemptAt && Date.parse(lead.nextAttemptAt) + CALLBACK_GRACE_MINUTES * MINUTE <= now) {
        current().leads.set(lead.id, withStatus(lead, 'CALLBACK', 'Tizim', 'Rejalashtirilgan vaqtdan 15 daqiqa o‘tdi — navbatga qaytdi'));
        desk.owned.delete(lead.id);
      }
    }
  }
}

/**
 * Navbat boshidagi lid: o'zimning vaqti kelgan qo'ng'irog'im → navbatga qaytgan bronlar →
 * umumiy vaqti kelgan qayta qo'ng'iroqlar → eng yangi lid.
 */
function pickNext(desk: Desk, operatorId?: string): LeadCard | null {
  const now = Date.now();
  // Lid taqsimoti (FE-56, taklif BE-82): cheklangan sahifa lidi — faqat biriktirilgan operatorga (muddat o'tsa — hammaga).
  const allowed = (lead: LeadCard) => mockMayTakeLead(mockStreamOf(lead.id), lead.nextAttemptAt ?? lead.createdAt, operatorId, now);
  const returned = current().returned
    .map((id) => current().leads.get(id))
    .find((lead): lead is LeadCard => Boolean(lead) && !taken(lead?.id ?? '') && isOpen(lead as LeadCard) && allowed(lead as LeadCard));
  const byTime = (a: LeadCard, b: LeadCard) => Date.parse(a.nextAttemptAt ?? a.createdAt) - Date.parse(b.nextAttemptAt ?? b.createdAt);
  const ownDue = mine(desk).filter((lead) => isDue(lead, now)).sort(byTime);
  const pool = all().filter((lead) => !taken(lead.id) && isOpen(lead) && allowed(lead));
  const due = pool.filter((lead) => isDue(lead, now)).sort(byTime);
  const fresh = pool.filter((lead) => lead.status === 'NEW').sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
  return ownDue[0] ?? returned ?? due[0] ?? fresh[0] ?? null;
}

function listItem(lead: LeadCard): OperatorLeadListItem {
  const callbackAt = lead.status === 'CALLBACK' ? lead.nextAttemptAt : null;
  const last = lead.attempts.at(-1);
  return {
    id: lead.id,
    status: lead.status,
    customerName: lead.customerName,
    productName: lead.product.name,
    bookedUntil: lead.status === 'BOOKED' ? lead.bookedUntil : null,
    callbackAt,
    reminderDue: Boolean(callbackAt && Date.parse(callbackAt) - Date.now() <= REMINDER_MINUTES * MINUTE),
    lastOutcome: last?.outcome ?? null,
    lastComment: last?.comment ?? null,
    lastAttemptAt: last?.at ?? null,
    // Taklif (fe-29 §5): bron kartasida «Sayt · 2 ta mahsulot».
    source: lead.source,
    itemsCount: lead.items.length > 1 ? lead.items.length : null,
  };
}

/** Shu lid tovari uchun omborda sotuvga bor dona (qoldiq tugagan lidda — 0). */
const stockOf = (lead: LeadCard) => (lead.stockShortage ? 0 : current().stock.get(lead.product.id) ?? 0);

function productInfo(lead: LeadCard): LeadProductInfo {
  const offer = offerOf(lead.product.id);
  const center = deliveryQuote(offer, 1, 'CENTER');
  const address = deliveryQuote(offer, 1, 'ADDRESS');
  return {
    id: offer.id,
    name: offer.name,
    category: offer.category,
    imageUrl: null,
    description: `${offer.name} — kundalik foydalanish uchun. Tavsif optovik kartasidan olinadi.`,
    highlights: ['Kafolat va sertifikat — optovik hujjatlarida', 'Tovar platforma omborida', 'To‘lov tovarni olganda'],
    available: stockOf(lead),
    weightKg: offer.weightGrams === null ? null : offer.weightGrams / 1000,
    contents: null,
    salePrice: lead.product.salePrice,
    deliveryFee: center && address ? { CENTER: center.fee, ADDRESS: address.fee } : null,
    pageUrl: null,
    warning: null,
  };
}

const OUTCOME_STATUS: Record<Schemas['SubmitLeadResultDto']['outcome'], LeadStatus> = {
  CONFIRMED: 'CONFIRMED',
  REJECTED: 'REJECTED',
  INVALID: 'INVALID',
  DUPLICATE: 'MERGED',
  CALL_LATER: 'CALLBACK',
  THINKING: 'CALLBACK',
  NO_ANSWER: 'CALLBACK',
  BUSY: 'CALLBACK',
  PHONE_OFF: 'CALLBACK',
};

const OUTCOMES = Object.keys(OUTCOME_STATUS);
const REJECT_REASONS = ['TOO_EXPENSIVE', 'NOT_NEEDED', 'BOUGHT_ELSEWHERE', 'OTHER'];

/** «Takror» asosiy lidi: o'zi emas; bog'langan ariza yoki shu mahsulotdagi avvalgi lid (backend `duplicateRoot`). */
function duplicateRootOk(lead: LeadCard, targetId: string): boolean {
  if (targetId === lead.id) return false;
  if (linkedIds(lead.id).includes(targetId)) return true;
  return lead.previousLeads.some((item) => item.id === targetId && item.productName === lead.product.name);
}

function validateResult(lead: LeadCard, body: Partial<Schemas['SubmitLeadResultDto']>) {
  const { outcome } = body;
  if (!outcome || !OUTCOMES.includes(outcome)) return fail(400, 'VALIDATION_ERROR', 'Natija tanlanmagan');
  if (outcome === 'REJECTED' && (!body.rejectReason || !REJECT_REASONS.includes(body.rejectReason))) return fail(400, 'VALIDATION_ERROR', 'Rad sababi majburiy');
  if (outcome === 'REJECTED' && body.rejectReason === 'OTHER' && !body.comment?.trim()) return fail(400, 'VALIDATION_ERROR', '«Boshqa sabab» — izoh majburiy');
  if (outcome === 'CALL_LATER' && !body.callbackAt) return fail(400, 'VALIDATION_ERROR', 'Qayta qo‘ng‘iroq vaqti majburiy');
  if (body.callbackAt && (Number.isNaN(Date.parse(body.callbackAt)) || Date.parse(body.callbackAt) <= Date.now())) return fail(400, 'VALIDATION_ERROR', 'Qayta qo‘ng‘iroq vaqti o‘tib ketgan');
  // Backend `submitResult` → `duplicateRoot`: shu raqam va shu mahsulotdagi boshqa lid (BE-141 taklifi: bog'langan ariza ham).
  if (outcome === 'DUPLICATE' && !body.duplicateOfLeadId) return fail(400, 'VALIDATION_ERROR', ['duplicateOfLeadId avvalgi lid ID si majburiy']);
  if (outcome === 'DUPLICATE' && !duplicateRootOk(lead, String(body.duplicateOfLeadId))) return fail(400, 'VALIDATION_ERROR', ['duplicateOfLeadId shu raqam va mahsulotdagi boshqa lid bo‘lishi kerak']);
  if (outcome === 'CONFIRMED' && !lead.address?.confirmedAt) return fail(400, 'ADDRESS_NOT_CONFIRMED', 'Manzil tasdiqlanmagan');
  return null;
}

/** Tasdiqlangan lidning bog'langan ochiq arizalari → «Takror» (MERGED, tarixda sabab); yopilganlar ID si. */
function closeLinked(confirmedLeadId: string, desk: Desk): string[] {
  const closed: string[] = [];
  for (const other of linkedLeadsOf(confirmedLeadId)) {
    if (!isOpen(other) && other.status !== 'BOOKED') continue;
    const merged = { ...withStatus(other, 'MERGED', 'Tizim', `Takror: mijoz bog‘langan arizani (${confirmedLeadId}) tasdiqladi — haq yozilmaydi`), bookedUntil: null, nextAttemptAt: null };
    current().leads.set(other.id, dropUpsellLines(merged, 'bog‘langan ariza tasdiqlandi'));
    for (const item of allDesks()) item.owned.delete(other.id);
    current().closedBy.set(other.id, { confirmedLeadId, desk });
    closed.push(other.id);
  }
  return closed;
}

// ── FE-29: qo'shimcha taklif (BE-45) ──

/** Bitta buyurtmada ko'pi bilan qator (backend `MAX_LEAD_LINES`). */
const MAX_LEAD_LINES = 50;

/** Qo'shish va olib tashlash — faqat bronlagan operator, faol suhbatda (natija kiritilgach yopiq). */
const bookedLead = (id: string, desk: Desk) => mine(desk).find((item) => item.id === id && item.status === 'BOOKED') ?? null;

function withNote(lead: LeadCard, actor: string, note: string): LeadCard {
  return { ...lead, history: [...lead.history, { at: new Date().toISOString(), fromStatus: lead.status, toStatus: lead.status, actor, note }] };
}

/** 12-qoida oynasidan tashqari — 400 (backend `assertWindow`). */
function outsideWindow() {
  const window = current().upsellWindow;
  return window && !window.open ? fail(400, 'VALIDATION_ERROR', `Qo‘shimcha taklif faqat ${window.from}–${window.to} (12-qoida)`) : null;
}

/**
 * `GET …/upsell` (backend `LeadUpsellService.get`): juftlik — lid tovari uchun admin tanlagani; sabab tartibi — sotuv,
 * narx, qoldiq (lidga qo'shilgan son bilan), keyin «lidda bor». Taklif (fe-29 §4): `category`.
 */
function upsellOf(lead: LeadCard): LeadUpsell {
  const pairId = pairIdOf(lead.product.id);
  // Juftlik mahsuloti o'chirilgan (katalogda yo'q) — backenddagidek `pair: null`.
  const pairOffer = pairId ? findOffer(pairId) : null;
  const inLead = new Map<string, number>([[lead.product.id, lead.quantity], ...lead.items.map((item) => [item.productId, item.quantity] as [string, number])]);
  let pair: LeadUpsellOffer | null = null;
  if (pairOffer) {
    const stock = mockStock(pairOffer.id);
    const wanted = inLead.get(pairOffer.id) ?? 1;
    const block = catalogBlock(pairOffer.id);
    pair = {
      productId: pairOffer.id, name: pairOffer.name, price: block === 'NO_PRICE' ? null : pairOffer.salePrice, stock, weightGrams: pairOffer.weightGrams, image: null,
      unavailableReason: block ?? (stock < wanted ? 'OUT_OF_STOCK' : inLead.has(pairOffer.id) ? 'IN_LEAD' : null),
      category: pairOffer.category,
    };
  }
  return {
    pair,
    window: current().upsellWindow,
    lines: present(lead).items.filter((item) => item.upsell).map(({ itemId, productId, name, quantity, unitPrice, lineTotal }) => ({ itemId, productId, name, quantity, unitPrice, lineTotal })),
    declinedAt: current().declined.get(lead.id) ?? null,
  };
}

/** Backend `operatorStats` (lead-stats.service): urinishlar, tasdiq % — tasdiq / ishlangan yaroqli lid, birinchi qo'ng'iroq. */
function deskStats(desk: Desk): Schemas['OperatorStatsDto'] {
  const attempts = desk.log.length;
  const confirmed = desk.log.filter((item) => item.outcome === 'CONFIRMED').length;
  const worked = new Set(desk.log.filter((item) => item.outcome !== 'INVALID' && item.outcome !== 'DUPLICATE').map((item) => item.leadId)).size;
  const firsts = desk.log
    .filter((item) => current().leads.get(item.leadId)?.attempts[0]?.at === item.at)
    .map((item) => (Date.parse(item.at) - Date.parse(current().leads.get(item.leadId)?.createdAt ?? item.at)) / MINUTE)
    .sort((a, b) => a - b);
  const median = firsts.length ? (firsts.length % 2 ? firsts[(firsts.length - 1) / 2] : (firsts[firsts.length / 2 - 1] + firsts[firsts.length / 2]) / 2) : null;
  return {
    attempts, confirmed, approveRate: worked ? Math.round((confirmed * 100) / worked) : null, saleRate: null,
    firstCallMedianMinutes: median === null ? null : Math.round(median), upsellRate: confirmed ? 0 : null,
    upsellBonus: 0, upsellBonusCount: 0, upsellBonusCancelled: 0,
    salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, bonusCancellations: [],
  };
}

/**
 * BE-46 `groupBy=OPERATOR` (FE-32): backend qatorni urinish egasi bo'yicha beradi — o'z ish joyida urinish qilgan
 * nazoratchi ham alohida qator bo'lib chiqadi (operatorlar qatoriga qo'shilmaydi).
 */
export function mockDeskCounts(): Array<{ id: string; attempts: number; confirmed: number; worked: number; firstCall: number | null }> {
  return [...current().desks.values()].filter((desk) => desk.log.length).map((desk) => {
    const stats = deskStats(desk);
    const worked = new Set(desk.log.filter((item) => item.outcome !== 'INVALID' && item.outcome !== 'DUPLICATE').map((item) => item.leadId)).size;
    return { id: desk.id, attempts: stats.attempts, confirmed: stats.confirmed, worked, firstCall: stats.firstCallMedianMinutes };
  });
}

export const operatorHandlers = [
  // Taklif (BE-13): sahifa yangilanganda holat «Oflayn» dan boshlanmasin.
  http.get(`${API}/operator/state`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    return ok(stateDto(user?.id ?? '', deskOf(user)));
  }),

  http.put(`${API}/operator/state`, async ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['UpdateOperatorStateDto']>;
    if (body.state !== 'ONLINE' && body.state !== 'BREAK' && body.state !== 'OFFLINE') {
      return fail(400, 'VALIDATION_ERROR', 'state: ONLINE, BREAK yoki OFFLINE');
    }
    const desk = deskOf(user);
    if (body.state !== desk.state) {
      desk.stateSince = new Date().toISOString();
      // FE-63: operator holati — davomat hodisasi (kirish, tanaffus, ketish).
      if (user?.role === 'OPERATOR_LEAD') recordMockStateEvent(user.id, body.state);
    }
    desk.state = body.state;
    if ('touched' in desk) desk.touched = true;
    // Tanaffus va oflayn — bronlar navbatga qaytadi; rejalashtirilganlar operatorda qoladi (operator-karkas 3).
    if (body.state !== 'ONLINE') {
      for (const lead of mine(desk).filter((item) => item.status === 'BOOKED')) release(lead, 'Operator tanaffusga chiqdi — navbatga qaytdi', desk);
    }
    return ok(stateDto(user?.id ?? '', desk));
  }),

  // Operator ham o'qiydi: «Navbatda: 14 ta lid — 6 qayta qo'ng'iroq, 8 yangi» (operator-bosh).
  http.get(`${API}/operator/queue-summary`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies, ['OPERATOR_LEAD', 'SUPERVISOR', 'ADMIN', 'SUPERADMIN']);
    if (denied) return denied;
    sweep();
    const now = Date.now();
    const desk = user?.role === 'ADMIN' ? sharedDesk : deskOf(user);
    const pool = all().filter((lead) => !taken(lead.id) && isOpen(lead));
    const summary: Schemas['OperatorQueueSummaryDto'] = {
      newLeads: pool.filter((lead) => lead.status === 'NEW').length,
      dueCallbacks: pool.filter((lead) => isDue(lead, now)).length + mine(desk).filter((lead) => isDue(lead, now)).length,
      booked: activeBookings(desk),
      // Backend: hamma `operator_state` qatorlari — holatni tanlagan nazoratchi ham (FE-32).
      operators: [...MOCK_OPERATORS.map(mockQueueOperator), ...deskOperators()],
    };
    return ok(summary);
  }),

  http.get(`${API}/operator/leads`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    return ok(mine(deskOf(user)).filter((lead) => lead.status === 'BOOKED' || lead.status === 'CALLBACK').map(listItem));
  }),

  http.post(`${API}/operator/leads/next`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    // BE-78 `RemoteMobileGuard`: telefon yoki planshetdagi operatorga qo'ng'iroq mobil raqamiga keladi — MOBILE telefonsiz
    // lid berilmaydi (409). Nazoratchi (FE-32) va kompyuter — tekshiruvsiz.
    if (remoteMobileChecked(user, request) && mockOperatorPhone(user?.id ?? '')?.kind !== 'MOBILE') return mobileMissing();
    sweep();
    // Backend `takeNext`: rolga qaramaydi — tanaffus, oflayn va bron chegarasi nazoratchiga ham (FE-32).
    const desk = deskOf(user);
    if (desk.state === 'BREAK') return fail(409, 'OPERATOR_ON_BREAK', 'Operator tanaffusda');
    if (desk.state === 'OFFLINE') return fail(409, 'OPERATOR_OFFLINE', 'Operator oflayn');
    if (activeBookings(desk) >= db.operator.maxBookings) return fail(409, 'BOOKING_LIMIT_REACHED', 'Bronlar to‘la');
    const lead = pickNext(desk, user?.id);
    if (!lead) return fail(404, 'LEAD_QUEUE_EMPTY', 'Navbat bo‘sh');
    const booked: LeadCard = { ...withStatus(lead, 'BOOKED', shortName(user?.name), null), bookedUntil: ahead(BOOKING_MINUTES) };
    current().leads.set(lead.id, booked);
    desk.owned.add(lead.id);
    current().declined.delete(lead.id);
    // BE-141 taklifi (fe-108 §2): bog'langan ochiq arizalar shu operatorga birga beriladi (bron chegarasi asosiy lidga).
    for (const other of linkedLeadsOf(lead.id)) {
      if (!isOpen(other) || taken(other.id)) continue;
      current().leads.set(other.id, { ...withStatus(other, 'BOOKED', shortName(user?.name), `Bog‘langan ariza ${lead.id} bilan birga berildi`), bookedUntil: booked.bookedUntil });
      desk.owned.add(other.id);
      current().declined.delete(other.id);
    }
    return ok(present(booked, user));
  }),

  http.get(`${API}/operator/leads/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id));
    return lead ? ok(present(lead, user)) : fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bron muddati tugagan');
  }),

  // Taklif (BE-13 / OPT-2): «Mahsulot ma'lumoti» paneli.
  http.get(`${API}/operator/leads/:id/product`, ({ request, cookies, params }) => {
    const { denied } = guard(request, cookies);
    if (denied) return denied;
    const lead = current().leads.get(String(params.id));
    return lead ? ok(productInfo(lead)) : fail(404, 'NOT_FOUND', 'Lid topilmadi');
  }),

  http.post(`${API}/operator/leads/:id/result`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const desk = deskOf(user);
    const lead = mine(desk).find((item) => item.id === String(params.id) && (item.status === 'BOOKED' || item.status === 'CALLBACK'));
    // BE-141 taklifi (fe-108 §5): mijoz bog'langan boshqa arizasini tasdiqlagan — bu lid server tomonidan «Takror» bilan yopilgan.
    const gone = lead ? null : current().closedBy.get(String(params.id));
    if (gone && gone.desk === desk) {
      return fail(409, 'LINKED_LEAD_CONFIRMED', `Mijoz bog‘langan arizasini tasdiqladi (${gone.confirmedLeadId}) — bu lid «Takror» bilan yopildi`, undefined, { confirmedLeadId: gone.confirmedLeadId });
    }
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bron muddati tugagan');
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['SubmitLeadResultDto']>;
    const invalid = validateResult(lead, body);
    if (invalid || !body.outcome) return invalid ?? fail(400, 'VALIDATION_ERROR', 'Natija tanlanmagan');

    const { outcome } = body;
    // TEL-4 (BE-15): telefoniya ulangan bo'lsa «javob bermadi / band / o'chiq» faqat server aniqlaganidek.
    const telephony = checkMockCallResult(lead.id, user?.id ?? '', outcome);
    if (telephony.error) return fail(telephony.error.status, telephony.error.errorCode, telephony.error.message);
    // Band qilish (BE-16; sinxron xato — taklif): miqdor qoldiqdan ko'p yoki oxirgi dona shu soniyada band bo'ldi.
    let stockAvailable: number | null = null;
    if (outcome === 'CONFIRMED') {
      const quantity = body.quantity ?? lead.quantity;
      // BE-45 `checkBeforeConfirm`: qolgan qatorlar qoldig'i yetmasa — 409, operator olib tashlaydi yoki sonini kamaytiradi.
      const short = lead.items.slice(1).filter((item) => mockStock(item.productId) < item.quantity);
      const shortText = short.map((item) => (mockStock(item.productId) > 0 ? `${item.name}: omborda ${mockStock(item.productId)} dona` : `${item.name}: qoldiq tugagan`)).join('; ');
      if (short.some((item) => item.upsell)) return fail(409, 'CONFLICT', `Qo‘shimcha tovarni buyurtmaga qo‘shib bo‘lmaydi (${shortText}). Uni olib tashlang yoki sonini kamaytiring`);
      if (short.length) return fail(409, 'CONFLICT', `Savatdagi tovar yetmaydi (${shortText}). Sonini kamaytiring`);
      const available = stockOf(lead);
      if (quantity > available) return fail(409, 'OUT_OF_STOCK', `Omborda ${available} dona bor`, undefined, { available });
      if (current().raceOnce.delete(lead.id)) {
        current().stock.set(lead.product.id, 0);
        return fail(409, 'OUT_OF_STOCK', 'Oxirgi dona boshqa buyurtmaga band bo‘ldi', undefined, { available: 0 });
      }
      stockAvailable = available - quantity;
      current().stock.set(lead.product.id, stockAvailable);
      for (const item of lead.items.slice(1)) current().stock.set(item.productId, mockStock(item.productId) - item.quantity);
    }
    const now = Date.now();
    const operator = shortName(user?.name);
    const comment = body.comment?.trim() || null;
    const call = telephony.link(`${lead.id}-${lead.attempts.length + 1}`);
    // Taklif (fe-10 §3): urinishda `operatorId` — operator faqat o'z yozuvini tinglaydi.
    const attempts = [...lead.attempts, { at: new Date(now).toISOString(), operatorId: user?.id ?? null, operatorName: operator, outcome, comment, ...(call ? { call } : {}) }];
    let status = OUTCOME_STATUS[outcome];
    let nextAttemptAt: string | null = null;
    let note = comment;

    if (outcome === 'CALL_LATER' || outcome === 'THINKING') {
      // «O'ylab ko'radi» vaqtsiz — ertasi kuni (TZ 5); soat TZ'da yo'q, 10:00 [namuna].
      const requested = body.callbackAt ? Date.parse(body.callbackAt) : tashkentMoment(addDays(tashkentParts(now).date, 1), '10:00');
      nextAttemptAt = new Date(clampToCallWindow(requested)).toISOString();
    } else if (isNoAnswer(outcome)) {
      const failed = attempts.filter((item) => isNoAnswer(item.outcome)).length;
      if (closesAsNoContact(failed, Date.parse(lead.createdAt), now)) {
        status = 'NO_CONTACT';
        note = 'Aloqa bo‘lmadi — 6 urinish yoki 3 kun';
      } else {
        nextAttemptAt = new Date(nextRetryAt(failed, now)).toISOString();
      }
    }

    const closed: LeadCard = {
      ...withStatus(lead, status, operator, note),
      attempts,
      attemptsCount: attempts.length,
      bookedUntil: null,
      nextAttemptAt,
      rejectReason: outcome === 'REJECTED' ? body.rejectReason ?? null : lead.rejectReason,
      quantity: body.quantity ?? lead.quantity,
      orderId: outcome === 'CONFIRMED' ? confirmOrder(lead, body.quantity ?? lead.quantity, operator).id : lead.orderId,
    };
    // BE-45: tasdiqlanmagan suhbatdagi qo'shimcha tovar keyingi qo'ng'iroqqa o'tmaydi.
    current().leads.set(lead.id, outcome === 'CONFIRMED' ? closed : dropUpsellLines(closed, 'natija kiritildi, tasdiqlanmadi'));
    desk.log.unshift({
      at: new Date(now).toISOString(), leadId: lead.id, customerName: lead.customerName, productName: lead.product.name, outcome,
      comment, rejectReason: outcome === 'REJECTED' ? body.rejectReason ?? null : null, nextAttemptAt, durationSeconds: call?.durationSeconds ?? null,
      ...(call ? { call } : {}),
    });
    // «Keyinroq» va «O'ylab ko'radi» — lid operatorda qoladi; javobsiz — umumiy navbatga; qolgani yopiladi.
    if (outcome !== 'CALL_LATER' && outcome !== 'THINKING') desk.owned.delete(lead.id);
    // BE-141 taklifi (fe-108 §3): «Takror» — mijoz tanlagan bog'langan ariza shu operatorda bronda bo'lsa, bron yangilanadi.
    const target = outcome === 'DUPLICATE' ? current().leads.get(String(body.duplicateOfLeadId)) : undefined;
    if (target && target.status === 'BOOKED' && desk.owned.has(target.id) && linkedIds(lead.id).includes(target.id)) {
      current().leads.set(target.id, { ...target, bookedUntil: ahead(BOOKING_MINUTES) });
    }
    // BE-141 taklifi (fe-108 §4): tasdiqda bog'langan ochiq arizalar server tomonidan «Takror» bilan yopiladi — haq yozilmaydi.
    const closedAsDuplicate = outcome === 'CONFIRMED' ? closeLinked(lead.id, desk) : [];
    const accepted: LeadResultAccepted = { leadId: lead.id, status, nextAttemptAt, ...(outcome === 'CONFIRMED' ? { stockAvailable, closedAsDuplicate } : {}) };
    return ok(accepted);
  }),

  // BE-38: saqlash — tasdiq; tuzatilgan maydonlar eski va yangi qiymati bilan lid tarixiga (`changes` — taklif).
  http.patch(`${API}/operator/leads/:id/address`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id) && (item.status === 'BOOKED' || item.status === 'CALLBACK'));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['UpdateLeadAddressDto']>;
    const fieldError = (field: keyof Schemas['UpdateLeadAddressDto'], message: string) =>
      fail(400, 'VALIDATION_ERROR', message, undefined, { details: [{ field, error: message }] });
    const region = REGION_TREE.find((item) => item.satoCode === body.regionSoato);
    if (!region) return fieldError('regionSoato', 'Viloyat Elchi ro‘yxatida yo‘q');
    const district = region.districts.find((item) => item.satoCode === body.districtSoato);
    if (!district) return fieldError('districtSoato', 'Tuman tanlangan viloyatga tegishli emas');
    const line = body.addressLine?.trim() ?? '';
    if (!line) return fieldError('addressLine', 'Ko‘cha va uy kiritilmagan');
    const where = body.whereDeliver;
    if (where !== 'CENTER' && where !== 'ADDRESS') return fieldError('whereDeliver', 'Yetkazish turi tanlanmagan');
    if (where === 'ADDRESS' && district.doorDelivery === false) return fieldError('whereDeliver', 'Elchi Pochta bu tumanda eshikkacha olib bormaydi');

    const before = lead.address;
    const changes: LeadAddressChange[] = [];
    if (before?.regionSoato !== region.satoCode) changes.push({ field: 'region', from: before?.regionName ?? null, to: region.name });
    if (before?.districtSoato !== district.satoCode) changes.push({ field: 'district', from: before?.districtName ?? null, to: district.name });
    if (before?.addressLine !== line) changes.push({ field: 'addressLine', from: before?.addressLine ?? null, to: line });
    if (before?.whereDeliver !== where) changes.push({ field: 'whereDeliver', from: before?.whereDeliver ?? null, to: where });
    const at = new Date().toISOString();
    const actor = shortName(user?.name);
    const entry = (note: string, list: LeadAddressChange[]) => ({ at, fromStatus: lead.status, toStatus: lead.status, actor, note, changes: list });
    const updated: LeadCard = {
      ...lead,
      address: {
        regionSoato: region.satoCode,
        regionName: region.name,
        districtSoato: district.satoCode,
        districtName: district.name,
        addressLine: line,
        whereDeliver: where,
        confirmedAt: at,
        editedByOperator: Boolean(before?.editedByOperator) || (before !== null && changes.length > 0),
      },
      price: cardPrice(lead, lead.quantity, where),
      // Mijoz manzili birinchi marta kiritilsa (API lidi) — bu tuzatish emas, faqat tasdiq.
      history: [...lead.history, ...(before && changes.length ? [entry('Operator manzilni tuzatdi', changes)] : []), entry('Operator manzilni tasdiqladi', [])],
    };
    current().leads.set(lead.id, updated);
    return ok(present(updated, user));
  }),

  // Summa (BE-09): yetkazish jami og'irlikka qarab; lid o'zgarmaydi. Og'irlik bo'lmasa — 400 (backend kabi).
  http.post(`${API}/operator/leads/:id/quote`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['LeadPriceQuoteDto']>;
    const quantity = Number(body.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return fail(400, 'VALIDATION_ERROR', 'Miqdor 1 dan 1000 gacha butun son');
    const whereDeliver = body.whereDeliver === 'ADDRESS' ? 'ADDRESS' : 'CENTER';
    // BE-34: ko'p tovarli lidda — butun posilka; so'ralgan son faqat birinchi qatorniki.
    const price = cardPrice(lead, quantity, whereDeliver);
    return price ? ok(price) : fail(400, 'VALIDATION_ERROR', 'Narx hisoblash uchun bazaviy narx va og‘irlik kerak (BE-07)');
  }),

  // ── FE-29: qo'shimcha taklif (BE-45) va ko'p tovarli lid qatorlari ──

  http.get(`${API}/operator/leads/:id/upsell`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id));
    return lead ? ok(upsellOf(lead)) : fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
  }),

  http.post(`${API}/operator/leads/:id/items`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const outside = outsideWindow();
    if (outside) return outside;
    const body = (await request.json().catch(() => ({}))) as Partial<Schemas['AddLeadItemDto']>;
    const quantity = Number(body.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return fail(400, 'VALIDATION_ERROR', 'Soni 1 dan 1000 gacha bo‘lishi kerak');
    const lead = bookedLead(String(params.id), deskOf(user));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const productId = String(body.productId ?? '');
    if (lead.product.id === productId) return fail(409, 'CONFLICT', 'Bu tovar lidda bor — sonini buyurtma formasida o‘zgartiring');
    const offer = findOffer(productId);
    if (!offer) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    // Backend `LeadUpsellService.add`: sotuvda emas yoki narxi tasdiqlanmagan tovar qo'shilmaydi.
    const block = catalogBlock(productId);
    if (block === 'UNAVAILABLE') return fail(400, 'VALIDATION_ERROR', 'Bu tovar sotuvda emas — qo‘shib bo‘lmaydi');
    if (block === 'NO_PRICE') return fail(400, 'VALIDATION_ERROR', 'Tovar narxi tasdiqlanmagan — qo‘shib bo‘lmaydi');
    const stock = mockStock(productId);
    if (stock < quantity) return fail(400, 'VALIDATION_ERROR', stock > 0 ? `Qoldiq yetarli emas: omborda ${stock} dona` : 'Qoldiq tugagan — taklif qilinmaydi');
    if (lead.items.some((item) => item.productId === productId)) return fail(409, 'CONFLICT', 'Bu tovar lidda allaqachon bor');
    if (Math.max(lead.items.length, 1) + 1 > MAX_LEAD_LINES) return fail(400, 'VALIDATION_ERROR', `Bitta buyurtmada ${MAX_LEAD_LINES} tadan ko‘p tovar bo‘lmaydi`);
    // Bitta tovarli lid: birinchi qo'shishda 0-qator lid tovaridan yaratiladi.
    const base = lead.items.length ? lead.items : [lineOf(lead.product.id, lead.product.name, lead.product.salePrice, lead.quantity, false)];
    const note = `Qo‘shimcha tovar qo‘shildi: ${offer.name} × ${quantity}, ${money(offer.salePrice)} so‘m`;
    const updated = withLines(withNote(lead, shortName(user?.name), note), [...base, lineOf(offer.id, offer.name, offer.salePrice, quantity, true)]);
    current().leads.set(lead.id, updated);
    return ok(present(updated, user), 201);
  }),

  http.delete(`${API}/operator/leads/:id/items/:itemId`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const lead = bookedLead(String(params.id), deskOf(user));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const item = lead.items.find((line) => line.itemId === String(params.itemId));
    if (!item) return fail(404, 'NOT_FOUND', 'Qator topilmadi');
    if (!item.upsell) return fail(400, 'VALIDATION_ERROR', 'Bu qator qo‘shimcha tovar emas — olib tashlanmaydi');
    const left = lead.items.filter((line) => line.itemId !== item.itemId);
    // Saytdan bo'lmagan lid: qo'shimcha qolmasa — 0-qator ham (lid bitta tovarli shaklga qaytadi).
    const items = lead.source !== 'SITE' && !left.some((line) => line.upsell) ? [] : left;
    const updated = withLines(withNote(lead, shortName(user?.name), `Qo‘shimcha tovar olib tashlandi: ${item.name} × ${item.quantity}`), items);
    current().leads.set(lead.id, updated);
    return ok(present(updated, user));
  }),

  http.post(`${API}/operator/leads/:id/upsell/decline`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const lead = bookedLead(String(params.id), deskOf(user));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const updated = withNote(lead, shortName(user?.name), 'Qo‘shimcha taklif: mijoz olmadi');
    current().leads.set(lead.id, updated);
    current().declined.set(lead.id, new Date().toISOString());
    return ok(upsellOf(updated), 201);
  }),

  // Taklif (fe-29 §1): qo'shimcha tovar bilan posilka summasi — lid o'zgarmaydi.
  http.post(`${API}/operator/leads/:id/items/quote`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const body = (await request.json().catch(() => ({}))) as { productId?: string; quantity?: number; leadQuantity?: number; whereDeliver?: string };
    const quantity = Number(body.quantity);
    const leadQuantity = Number(body.leadQuantity);
    if (![quantity, leadQuantity].every((value) => Number.isSafeInteger(value) && value >= 1 && value <= 1000)) return fail(400, 'VALIDATION_ERROR', 'Soni 1 dan 1000 gacha bo‘lishi kerak');
    const offer = findOffer(String(body.productId ?? ''));
    if (!offer) return fail(404, 'NOT_FOUND', 'Mahsulot topilmadi');
    const whereDeliver = body.whereDeliver === 'ADDRESS' ? 'ADDRESS' : 'CENTER';
    const base = lead.items.length > 1
      ? lead.items.map((item, index) => (index ? item : { ...item, quantity: leadQuantity }))
      : [{ productId: lead.product.id, quantity: leadQuantity, unitPrice: lead.product.salePrice }];
    const lines = base.some((item) => item.productId === offer.id)
      ? base.map((item) => (item.productId === offer.id ? { ...item, quantity } : item))
      : [...base, { productId: offer.id, quantity, unitPrice: offer.salePrice }];
    const price = parcelPrice(lines, whereDeliver);
    return price ? ok(price) : fail(400, 'VALIDATION_ERROR', 'Narx hisoblash uchun bazaviy narx va og‘irlik kerak (BE-07)');
  }),

  // Taklif (fe-29 §2): birinchidan boshqa qator soni (saytdagi savat qatori yoki qo'shimcha tovar).
  http.patch(`${API}/operator/leads/:id/items/:itemId`, async ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    sweep();
    const lead = bookedLead(String(params.id), deskOf(user));
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const index = lead.items.findIndex((line) => line.itemId === String(params.itemId));
    if (index < 0) return fail(404, 'NOT_FOUND', 'Qator topilmadi');
    if (index === 0) return fail(400, 'VALIDATION_ERROR', 'Birinchi tovar soni buyurtma formasida (quantity) o‘zgaradi');
    const body = (await request.json().catch(() => ({}))) as { quantity?: number };
    const quantity = Number(body.quantity);
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 1000) return fail(400, 'VALIDATION_ERROR', 'Soni 1 dan 1000 gacha bo‘lishi kerak');
    const item = lead.items[index];
    const stock = mockStock(item.productId);
    if (quantity > item.quantity && stock < quantity) return fail(400, 'VALIDATION_ERROR', `Qoldiq yetarli emas: omborda ${stock} dona`);
    const items = lead.items.map((line, at) => (at === index ? { ...line, quantity, lineTotal: line.unitPrice * quantity } : line));
    const updated = withLines(withNote(lead, shortName(user?.name), `Soni o‘zgartirildi: ${item.name} × ${item.quantity} → ${quantity}`), items);
    current().leads.set(lead.id, updated);
    return ok(present(updated, user));
  }),

  // Taklif (BE-13): «Bugungi urinishlarim · oxirgi 10 tasi, jami N».
  http.get(`${API}/operator/attempts`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const limit = Math.min(50, Math.max(1, Number(new URL(request.url).searchParams.get('limit')) || 10));
    const desk = deskOf(user);
    const items = desk.log.slice(0, limit).map((item) => {
      // BE-15: `call` — urinishga bog'langan qo'ng'iroq (yozuv holati so'rov paytidagi).
      const call = item.call ? mockAttemptCall(item.call.id) : null;
      return call ? { ...item, durationSeconds: call.durationSeconds, call } : item;
    });
    // Namuna operatorining bugungi «jami» si statistika bilan bir xil (38); o'z ish joyida — faqat o'z urinishlari.
    return ok({ items, total: (desk === sharedDesk ? 28 : 0) + desk.log.length });
  }),

  http.get(`${API}/operator/stats`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    // FE-32: o'z ish joyidagi nazoratchi — backend `operatorStats` kabi faqat o'z urinishlari (operator_id = o'zi).
    const desk = deskOf(user);
    // BE-89: sifat balli (davrda yozilgan baholar o'rtachasi va soni).
    const query = new URL(request.url).searchParams;
    const quality = mockQualityStats(cookies, user?.id ?? '', query.get('from'), query.get('to'));
    if (desk !== sharedDesk) return ok({ ...deskStats(desk), ...quality });
    // Foizlar backenddagidek 0–100 (lead-service offer-math.ts; OpenAPI misoli approveRate 41). BE-45: `upsellRate` — qo'shimcha tovarli tasdiqlar / tasdiqlar;
    // `upsellBonus*` — upsell bonusi (so'm, soni, qaytarish sababli bekor qilingani), OpenAPI misolidagidek.
    const stats: Schemas['OperatorStatsDto'] = { attempts: 38, confirmed: 9, approveRate: 41, saleRate: 72, firstCallMedianMinutes: 4, upsellRate: 15, upsellBonus: 20_000, upsellBonusCount: 2, upsellBonusCancelled: 0,
      // BE-51: sotuv bonusi (so'm, soni, bekor qilingani) va bekor qilingan bonuslar ro'yxati — bu mockda yozilmagan.
      salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, bonusCancellations: [], ...quality };
    return ok(stats);
  }),
  // BE-15 (OPR-6, T6): server qo'ng'irog'i — lid shu operatorning bronida bo'lishi shart; raqam javobda yo'q.
  // BE-78 `RemoteMobileGuard`: telefon yoki planshetdagi operatorda MOBILE telefon bo'lmasa — 409.
  http.post(`${API}/operator/leads/:id/call`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    if (remoteMobileChecked(user, request) && mockOperatorPhone(user?.id ?? '')?.kind !== 'MOBILE') return mobileMissing();
    sweep();
    const lead = mine(deskOf(user)).find((item) => item.id === String(params.id) && item.status === 'BOOKED');
    if (!lead) return fail(404, 'NOT_FOUND', 'Lid topilmadi yoki bu operatorda emas');
    const started = startMockCall({ leadId: lead.id, operatorId: user?.id ?? '', operatorName: shortName(user?.name), customerName: lead.customerName });
    return 'errorCode' in started ? fail(started.status, started.errorCode, started.message) : ok(started, 201);
  }),

  http.get(`${API}/operator/calls/:id`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const call = getMockCall(user?.id ?? '', String(params.id));
    return call ? ok(call) : fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
  }),

  http.post(`${API}/operator/calls/:id/hangup`, ({ request, cookies, params }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const call = hangupMockCall(user?.id ?? '', String(params.id));
    return call ? ok(call) : fail(404, 'NOT_FOUND', 'Qo‘ng‘iroq topilmadi');
  }),

  // Taklif (EQ-02): brauzer softfoni — SIP over WSS; `mock:` — provayder o'rniga ilova ichidagi namuna.
  http.get(`${API}/operator/softphone`, ({ request, cookies }) => {
    const { denied, user } = guard(request, cookies);
    if (denied) return denied;
    const phone = mockOperatorPhone(user?.id ?? '');
    if (!mockCallEnabled(user?.id ?? '') || phone?.kind !== 'EXTENSION' || !mockTelephony().softphone) return fail(404, 'SOFTPHONE_NOT_AVAILABLE', 'Softfon berilmagan');
    return ok({
      wssUrl: 'mock://softphone', sipUri: `sip:${phone.value}@pbx.example.uz`, authUser: phone.value, authPassword: 'mock-softphone',
      displayName: user?.name ?? 'Operator', iceServers: [{ urls: 'stun:stun.example.uz:3478' }], expiresAt: ahead(12 * 60),
    });
  }),
];
