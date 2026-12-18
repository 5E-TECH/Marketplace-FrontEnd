import { describe, expect, it } from 'vitest';
import type { Category } from '../../categories/model/categoryTypes';
import { changedFields, emptyProductForm, inheritedFlag, productBody, productErrorsFromApi, slugPreview, toGrams, toMm, validateProductForm, type ProductFormValues } from './productForm';

const filled: ProductFormValues = {
  ...emptyProductForm('7'),
  name: 'Simsiz kolonka', slug: 'simsiz-kolonka', categoryId: '11', description: 'Bluetooth kolonka',
  weightKg: '0,8', lengthCm: '20', widthCm: '10', heightCm: '9.5', basePrice: '150000', images: ['https://cdn/1.jpg'],
};

const category = (id: string, parentId: string | null, extra: Partial<Category> = {}, children: Category[] = []): Category => ({
  id, name: `K${id}`, slug: `k${id}`, parentId, iconUrl: null, sortOrder: 0, isActive: true, isBad: null, expiryTracked: null, children, ...extra,
});

describe('mahsulot formasi (FE-25, OPT-2)', () => {
  it('kg → gramm, sm → mm; vergul ham nuqta', () => {
    expect(toGrams('0,8')).toBe(800);
    expect(toGrams('5.6')).toBe(5600);
    expect(toMm('9.5')).toBe(95);
    expect(productBody(filled)).toMatchObject({ weightGrams: 800, lengthMm: 200, widthMm: 100, heightMm: 95, basePrice: 150_000, isBad: false });
  });

  it('QA 12-16: tanada faqat backend DTO maydonlari — `expiryTracked`, `videos`, `slug`, `subtitle` yo‘q', () => {
    // `AdminCreateProductDto` / `AdminUpdateProductDto` (backend be908a7, `forbidNonWhitelisted`).
    const dto = ['name', 'categoryId', 'description', 'price', 'basePrice', 'affiliateFee', 'weightGrams', 'lengthMm', 'widthMm', 'heightMm', 'oldPrice', 'imageUrl', 'images', 'attributes', 'cpaEnabled', 'isBad', 'mxikCode', 'packageCode'];
    const body = productBody({ ...filled, isBad: true, mxikCode: '03304001001000000', packageCode: '1500012' });
    expect(Object.keys(body).filter((key) => !dto.includes(key))).toEqual([]);
    expect(body).not.toHaveProperty('expiryTracked');
    expect(body).not.toHaveProperty('videos');
    expect(emptyProductForm()).not.toHaveProperty('videos');
    expect(emptyProductForm()).not.toHaveProperty('expiryTracked');
  });

  it('TC2: og‘irliksiz — «weight» xatosi; noto‘g‘ri o‘lcham va kodlar', () => {
    expect(validateProductForm(filled, { isNew: true, requireCodes: false })).toEqual({});
    expect(validateProductForm({ ...filled, weightKg: '' }, { isNew: true, requireCodes: false })).toEqual({ weightKg: 'weight' });
    expect(validateProductForm({ ...filled, weightKg: '0', lengthCm: 'abc' }, { isNew: true, requireCodes: false }))
      .toEqual({ weightKg: 'dimension', lengthCm: 'dimension' });
    expect(validateProductForm({ ...filled, images: [] }, { isNew: true, requireCodes: false })).toEqual({ images: 'image' });
    // Butun gramm/mm ga aylanganda 0 bo'ladigan qiymat — saqlanmaydi (backend `>= 1`).
    expect(validateProductForm({ ...filled, weightKg: '0.0004', heightCm: '0.04' }, { isNew: true, requireCodes: false })).toEqual({ weightKg: 'dimension', heightCm: 'dimension' });
    expect(validateProductForm({ ...filled, images: [] }, { isNew: false, requireCodes: false })).toEqual({});
    expect(validateProductForm(filled, { isNew: false, requireCodes: true })).toEqual({ mxikCode: 'required', packageCode: 'required' });
    expect(validateProductForm({ ...filled, mxikCode: '123', packageCode: '12a' }, { isNew: false, requireCodes: false })).toEqual({ mxikCode: 'mxik', packageCode: 'package' });
  });

  it('slug va qisqa tavsif yuborilmaydi (backendda yo‘q); slug — nomdan, saqlangan nom o‘zgarmasa serverdagisi', () => {
    expect(productBody(filled)).not.toHaveProperty('slug');
    expect(productBody(filled)).not.toHaveProperty('subtitle');
    expect(changedFields({ ...filled, name: 'Simsiz kolonka Pro', slug: 'simsiz-kolonka-pro' }, filled)).toEqual({ name: 'Simsiz kolonka Pro' });
    expect(slugPreview('Yo‘l g‘ilofi 2', null)).toBe('yol-gilofi-2');
    expect(slugPreview('Simsiz quloqchinlar ', { name: 'Simsiz quloqchinlar', slug: 'simsiz-quloqchinlar-2' })).toBe('simsiz-quloqchinlar-2');
    expect(slugPreview('Simsiz quloqchinlar Pro', { name: 'Simsiz quloqchinlar', slug: 'simsiz-quloqchinlar-2' })).toBe('simsiz-quloqchinlar-pro');
  });

  it('PATCH — faqat o‘zgargan maydonlar', () => {
    expect(changedFields({ ...filled, lengthCm: '13' }, filled)).toEqual({ lengthMm: 130 });
    expect(changedFields(filled, filled)).toEqual({});
    expect(changedFields({ ...filled, mxikCode: '' }, { ...filled, mxikCode: '03304001001000000' })).toEqual({ mxikCode: null });
  });

  it('server xatosi → maydon: slug 409, shartnoma 409, 400 details', () => {
    expect(productErrorsFromApi(409, ['slug'])).toEqual({ slug: 'slugTaken' });
    expect(productErrorsFromApi(409, [])).toEqual({ wholesalerId: 'inactive' });
    expect(productErrorsFromApi(400, ['weightGrams', 'images', 'mxikCode', 'unknown'])).toEqual({ weightKg: 'weight', images: 'image', mxikCode: 'mxik' });
    expect(productErrorsFromApi(500, [])).toEqual({});
  });

  it('BAD va muddat — o‘zida yoki eng yaqin otadan', () => {
    const tree = [category('14', null, { expiryTracked: true }, [category('15', '14', { isBad: true }), category('16', '14')])];
    expect(inheritedFlag(tree, '15', 'isBad')).toEqual({ value: true, from: null });
    expect(inheritedFlag(tree, '15', 'expiryTracked')).toEqual({ value: true, from: 'K14' });
    expect(inheritedFlag(tree, '16', 'isBad')).toEqual({ value: false, from: null });
  });
});
