import { describe, expect, it } from 'vitest';
import type { CollectionProduct, SiteBanner, SiteCollection } from '../model/siteContentTypes';
import {
  BANNER_LINK_PATTERN,
  bannerCounts,
  bannerFormErrors,
  bannerFormOf,
  bannerFormStatus,
  bannersOverLimit,
  bannerStatus,
  cacheMinutes,
  collectionFormErrors,
  collectionFormOf,
  collectionsOverLimit,
  collectionStatus,
  createBannerBody,
  forbiddenBannerText,
  fromTashkentInput,
  moveItem,
  nextSortOrder,
  nowInput,
  periodDays,
  productOnSite,
  SITE_CACHE_SECONDS,
  toTashkentInput,
  updateBannerBody,
  updateCollectionBody,
} from './siteContentRules';

const NOW = Date.parse('2026-12-24T09:00:00Z'); // Toshkent 14:00
const HOUR = 3_600_000;
const iso = (time: number) => new Date(time).toISOString();

function banner(patch: Partial<SiteBanner> = {}): SiteBanner {
  return {
    id: '1', title: 'Oshxona uchun hammasi', imageUrl: 'https://media.elchi.test/marketplace-media/banners/1.jpg', linkUrl: '/katalog/oshxona',
    sortOrder: 1, isActive: true, startsAt: null, endsAt: null, isVisible: true, createdAt: iso(NOW - 48 * HOUR), updatedAt: iso(NOW - HOUR),
    ...patch,
  };
}

const product = (id: string, onSite = true): CollectionProduct => ({ id, name: `Mahsulot ${id}`, imageUrl: null, onSite });

function collection(patch: Partial<SiteCollection> = {}): SiteCollection {
  return {
    id: '1', title: 'Oshxona uchun', sortOrder: 1, isActive: true, products: [product('502'), product('503')], isVisible: true,
    createdAt: iso(NOW - 48 * HOUR), updatedAt: iso(NOW - HOUR), ...patch,
  };
}

describe('bannerStatus — davr bo‘yicha (backend visible() chegaralari)', () => {
  it('muddatsiz faol banner — «Faol»', () => {
    expect(bannerStatus(banner(), NOW)).toBe('ACTIVE');
  });

  it('boshlanish kelajakda — «Rejalashtirilgan», aynan shu daqiqada — «Faol»', () => {
    expect(bannerStatus(banner({ startsAt: iso(NOW + 1) }), NOW)).toBe('SCHEDULED');
    expect(bannerStatus(banner({ startsAt: iso(NOW) }), NOW)).toBe('ACTIVE');
  });

  it('tugash o‘tgan yoki aynan hozir — «Muddati o‘tgan»; bir millisekund oldin — hali «Faol»', () => {
    expect(bannerStatus(banner({ endsAt: iso(NOW) }), NOW)).toBe('EXPIRED');
    expect(bannerStatus(banner({ endsAt: iso(NOW - HOUR) }), NOW)).toBe('EXPIRED');
    expect(bannerStatus(banner({ endsAt: iso(NOW + 1) }), NOW)).toBe('ACTIVE');
  });

  it('o‘chirilgan banner davridan qat’i nazar «O‘chirilgan»', () => {
    expect(bannerStatus(banner({ isActive: false }), NOW)).toBe('OFF');
    expect(bannerStatus(banner({ isActive: false, endsAt: iso(NOW - HOUR) }), NOW)).toBe('OFF');
    expect(bannerStatus(banner({ isActive: false, startsAt: iso(NOW + HOUR) }), NOW)).toBe('OFF');
  });

  it('vaqt o‘tishi bilan holat o‘zgaradi: rejalashtirilgan → faol → muddati o‘tgan', () => {
    const item = banner({ startsAt: iso(NOW + HOUR), endsAt: iso(NOW + 2 * HOUR) });
    expect(bannerStatus(item, NOW)).toBe('SCHEDULED');
    expect(bannerStatus(item, NOW + HOUR)).toBe('ACTIVE');
    expect(bannerStatus(item, NOW + 2 * HOUR)).toBe('EXPIRED');
  });

  it('sanoq kartalari va saytga sig‘magan (12 tadan keyingi) faol bannerlar', () => {
    const list = [
      banner({ id: '1' }), banner({ id: '2', isActive: false }), banner({ id: '3', startsAt: iso(NOW + HOUR) }),
      banner({ id: '4', endsAt: iso(NOW - HOUR) }),
    ];
    expect(bannerCounts(list, NOW)).toEqual({ ALL: 4, ACTIVE: 1, SCHEDULED: 1, EXPIRED: 1, OFF: 1 });
    const many = Array.from({ length: 14 }, (_, index) => banner({ id: String(index + 1), sortOrder: 14 - index }));
    // sortOrder kichigi birinchi: id 14 (sortOrder 1) … id 3 (sortOrder 12) saytda; id 2 va 1 — sig‘madi
    expect([...bannersOverLimit(many, NOW)].sort()).toEqual(['1', '2']);
  });
});

describe('forbiddenBannerText — TZ 7–8: chegirma va’dasi va taymer', () => {
  it.each([
    ['Chegirma −50%', 'DISCOUNT'],
    ['Hamma narsaga 30 % arzon', 'DISCOUNT'],
    ['Narxlar -20 gacha', 'DISCOUNT'],
    ['Katta chegirmalar haftaligi', 'DISCOUNT'],
    ['Eski narx 300 000, yangisi 200 000', 'DISCOUNT'],
    ['Скидки на всё', 'DISCOUNT'],
    ['Big SALE', 'DISCOUNT'],
    ['Faqat bugun!', 'URGENCY'],
    ['Aksiya tugashiga 02:15:30', 'URGENCY'],
    ['Faqat 3 dona qoldi', 'URGENCY'],
    ['12 kishi ko‘ryapti', 'URGENCY'],
    ['Shoshiling, ulgurib qoling', 'URGENCY'],
    ['Только сегодня', 'URGENCY'],
    ['Hurry, only today', 'URGENCY'],
  ] as const)('«%s» — %s', (text, kind) => {
    expect(forbiddenBannerText(text)?.kind).toBe(kind);
  });

  it.each([
    'Oshxona uchun hammasi',
    'Simsiz quloqchinlar — yangi kolleksiya',
    '100% paxta choyshablar',
    'Bolalar uchun 3-7 yosh',
    'iPhone 15 - 128 GB',
    'Qishki sovg‘alar',
    'Yetkazib berish butun O‘zbekiston bo‘ylab',
  ])('«%s» — ruxsat', (text) => {
    expect(forbiddenBannerText(text)).toBeNull();
  });

  it('xabarda topilgan bo‘lak qaytadi', () => {
    expect(forbiddenBannerText('Yangi yil: 50% gacha')).toEqual({ kind: 'DISCOUNT', match: '50%' });
    expect(forbiddenBannerText('Faqat bugun')).toEqual({ kind: 'URGENCY', match: 'faqat bugun' });
  });
});

describe('BANNER_LINK_PATTERN — backend bilan bir xil', () => {
  it.each(['/katalog/telefon', '/product/501', '/', 'https://elchimarket.uz/aksiya', 'http://example.com'])('%s — to‘g‘ri', (value) => {
    expect(BANNER_LINK_PATTERN.test(value)).toBe(true);
  });
  it.each(['//evil.com', '/\\evil.com', 'katalog/telefon', 'elchimarket.uz/aksiya', '/api/v1/products', '/storefront/banners', '/katalog/a b', 'javascript:alert(1)'])('%s — rad', (value) => {
    expect(BANNER_LINK_PATTERN.test(value)).toBe(false);
  });
});

describe('Toshkent vaqti (datetime-local)', () => {
  it('ISO ↔ forma qiymati UTC+5 da', () => {
    expect(toTashkentInput('2026-12-24T09:00:00.000Z')).toBe('2026-12-24T14:00');
    expect(toTashkentInput('2026-12-31T20:30:00.000Z')).toBe('2027-01-01T01:30');
    expect(toTashkentInput(null)).toBe('');
    expect(fromTashkentInput('2026-12-24T14:00')).toBe('2026-12-24T09:00:00.000Z');
    expect(fromTashkentInput('2027-01-01T01:30')).toBe('2026-12-31T20:30:00.000Z');
  });

  it('bo‘sh — null, noto‘g‘ri — undefined (31-fevral ham)', () => {
    expect(fromTashkentInput('')).toBeNull();
    expect(fromTashkentInput('  ')).toBeNull();
    expect(fromTashkentInput('2026-02-31T10:00')).toBeUndefined();
    expect(fromTashkentInput('24.12.2026 14:00')).toBeUndefined();
  });

  it('«Darhol» — joriy daqiqa, ro‘yxat matni dd.mm.yyyy, HH:MM', () => {
    expect(nowInput(NOW + 42_000)).toBe('2026-12-24T14:00');
    expect(periodDays('2026-12-24T18:59:00.000Z')).toBe('24.12.2026, 23:59');
    expect(periodDays(null)).toBeNull();
  });
});

describe('Banner formasi', () => {
  const valid = { ...bannerFormOf(), title: 'Oshxona uchun hammasi', imageUrl: 'https://media.elchi.test/marketplace-media/banners/1.jpg' };

  it('majburiy maydonlar, uzunlik, havola va davr', () => {
    expect(bannerFormErrors(bannerFormOf())).toEqual({ title: { code: 'required' }, imageUrl: { code: 'required' } });
    expect(bannerFormErrors(valid)).toEqual({});
    expect(bannerFormErrors({ ...valid, title: 'a'.repeat(256) }).title).toEqual({ code: 'tooLong' });
    expect(bannerFormErrors({ ...valid, linkUrl: 'katalog/oshxona' }).linkUrl).toEqual({ code: 'invalid' });
    expect(bannerFormErrors({ ...valid, startsAt: '2026-12-25T10:00', endsAt: '2026-12-25T10:00' }).endsAt).toEqual({ code: 'beforeStart' });
    expect(bannerFormErrors({ ...valid, startsAt: '2026-12-25T10:00', endsAt: '2026-12-25T10:01' })).toEqual({});
  });

  it('taqiqlangan matn — «forbidden» xatosi topilgan bo‘lak bilan', () => {
    expect(bannerFormErrors({ ...valid, title: 'Chegirma 50%' }).title).toEqual({ code: 'forbidden', kind: 'DISCOUNT', match: '50%' });
    expect(bannerFormErrors({ ...valid, title: 'Katta chegirma' }).title).toEqual({ code: 'forbidden', kind: 'DISCOUNT', match: 'chegirma' });
  });

  it('oldindan ko‘rsatiladigan holat', () => {
    expect(bannerFormStatus(valid, NOW)).toBe('ACTIVE');
    expect(bannerFormStatus({ ...valid, startsAt: '2026-12-25T00:00' }, NOW)).toBe('SCHEDULED');
    expect(bannerFormStatus({ ...valid, endsAt: '2026-12-24T13:59' }, NOW)).toBe('EXPIRED');
    expect(bannerFormStatus({ ...valid, isActive: false }, NOW)).toBe('OFF');
    expect(bannerFormStatus({ ...valid, endsAt: 'xato' }, NOW)).toBeNull();
  });

  it('yaratish tanasi: qirqilgan matn, bo‘sh havola — null, davr ISO da', () => {
    expect(createBannerBody({ ...valid, title: '  Oshxona  ', linkUrl: ' ', startsAt: '2026-12-25T00:00' }, 6)).toEqual({
      title: 'Oshxona', imageUrl: valid.imageUrl, linkUrl: null, sortOrder: 6, isActive: true, startsAt: '2026-12-24T19:00:00.000Z', endsAt: null,
    });
  });

  it('tahrir tanasi — faqat o‘zgarganlar; tegilmagan davr (soniyalari bilan) yuborilmaydi', () => {
    const item = banner({ startsAt: '2026-12-20T05:00:30.000Z', endsAt: '2026-12-31T18:59:59.000Z' });
    const form = bannerFormOf(item);
    expect(updateBannerBody(item, form)).toEqual({});
    expect(updateBannerBody(item, { ...form, endsAt: '2026-12-24T13:00' })).toEqual({ endsAt: '2026-12-24T08:00:00.000Z' });
    expect(updateBannerBody(item, { ...form, linkUrl: '', isActive: false })).toEqual({ linkUrl: null, isActive: false });
    expect(updateBannerBody(item, { ...form, startsAt: '' })).toEqual({ startsAt: null });
  });

  it('yangi banner ro‘yxat oxiriga', () => {
    expect(nextSortOrder([])).toBe(0);
    expect(nextSortOrder([{ sortOrder: 3 }, { sortOrder: 7 }])).toBe(8);
    expect(nextSortOrder([{ sortOrder: 2_147_483_647 }])).toBe(2_147_483_647);
  });
});

describe('moveItem — butun ro‘yxat yangi tartib bilan', () => {
  const items = [{ id: '5' }, { id: '2' }, { id: '9' }];
  it('yuqoriga va pastga', () => {
    expect(moveItem(items, '2', -1)).toEqual([{ id: '2', sortOrder: 1 }, { id: '5', sortOrder: 2 }, { id: '9', sortOrder: 3 }]);
    expect(moveItem(items, '2', 1)).toEqual([{ id: '5', sortOrder: 1 }, { id: '9', sortOrder: 2 }, { id: '2', sortOrder: 3 }]);
  });
  it('chetdan chiqib bo‘lmaydi', () => {
    expect(moveItem(items, '5', -1)).toBeNull();
    expect(moveItem(items, '9', 1)).toBeNull();
    expect(moveItem(items, '404', 1)).toBeNull();
  });
});

describe('To‘plamlar', () => {
  it('holat: saytda / bo‘sh / o‘chirilgan', () => {
    expect(collectionStatus(collection())).toBe('VISIBLE');
    expect(collectionStatus(collection({ isVisible: false }))).toBe('EMPTY');
    expect(collectionStatus(collection({ isActive: false, isVisible: false }))).toBe('OFF');
  });

  it('saytda 10 tadan keyingilari', () => {
    const list = Array.from({ length: 12 }, (_, index) => collection({ id: String(index + 1), sortOrder: index + 1 }));
    expect([...collectionsOverLimit(list)]).toEqual(['11', '12']);
  });

  it('forma xatolari: nom, uzunlik, taqiq, 50 tadan ko‘p mahsulot', () => {
    expect(collectionFormErrors(collectionFormOf())).toEqual({ title: { code: 'required' } });
    expect(collectionFormErrors({ ...collectionFormOf(), title: 'a'.repeat(121) }).title).toEqual({ code: 'tooLong' });
    expect(collectionFormErrors({ ...collectionFormOf(), title: 'Faqat bugun' }).title?.code).toBe('forbidden');
    const many = Array.from({ length: 51 }, (_, index) => product(String(index + 1)));
    expect(collectionFormErrors({ title: 'Gadjetlar', products: many, isActive: true }).products).toEqual({ code: 'tooLong' });
  });

  it('tahrir: tartib yoki tarkib o‘zgarsa — productIds to‘liq; o‘zgarmasa — yuborilmaydi', () => {
    const item = collection();
    const form = collectionFormOf(item);
    expect(updateCollectionBody(item, form)).toEqual({});
    expect(updateCollectionBody(item, { ...form, products: [...form.products].reverse() })).toEqual({ productIds: ['503', '502'] });
    expect(updateCollectionBody(item, { ...form, products: [...form.products, product('510')], title: 'Oshxona uchun ' })).toEqual({ productIds: ['502', '503', '510'] });
    expect(updateCollectionBody(item, { ...form, isActive: false })).toEqual({ isActive: false });
  });

  it('mahsulot saytda: faol, bloklanmagan, CPA yoqilgan, narxi tasdiqlangan', () => {
    const base = { status: 'ACTIVE', isBlocked: false, cpaEnabled: true, approvedPrice: 189_000 };
    expect(productOnSite(base)).toBe(true);
    expect(productOnSite({ ...base, status: 'PENDING_REVIEW' })).toBe(false);
    expect(productOnSite({ ...base, isBlocked: true })).toBe(false);
    expect(productOnSite({ ...base, cpaEnabled: false })).toBe(false);
    expect(productOnSite({ ...base, approvedPrice: null })).toBe(false);
  });
});

describe('Sayt keshi', () => {
  it('bannerlar — keyingi ochilishda (1 daqiqagacha), to‘plamlar — 1 daqiqagacha', () => {
    expect(cacheMinutes(SITE_CACHE_SECONDS.banners)).toBe(1);
    expect(cacheMinutes(SITE_CACHE_SECONDS.collections)).toBe(1);
    expect(cacheMinutes(300)).toBe(5);
    expect(cacheMinutes(301)).toBe(6);
  });
});
