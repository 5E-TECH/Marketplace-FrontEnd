import { afterEach, describe, expect, it, vi } from 'vitest';
import { currentDeviceId, isDeviceId } from './deviceId';

/** FE-69: shu brauzerning qurilma ID si — bir marta yaratiladi, `localStorage` da qoladi. */
describe('deviceId', () => {
  afterEach(() => localStorage.clear());

  it('bir marta yaratiladi va keyin o‘sha qiymat; buzilgan qiymat almashtiriladi', () => {
    const first = currentDeviceId();
    expect(isDeviceId(first)).toBe(true);
    expect(currentDeviceId()).toBe(first);
    expect(localStorage.getItem('elchi_device_id')).toBe(first);
    localStorage.setItem('elchi_device_id', 'soxta');
    const next = currentDeviceId();
    expect(isDeviceId(next)).toBe(true);
    expect(localStorage.getItem('elchi_device_id')).toBe(next);
  });

  it('xotira yopiq bo‘lsa — sahifa davomida bitta qiymat', () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied'); });
    const first = currentDeviceId();
    expect(isDeviceId(first)).toBe(true);
    expect(currentDeviceId()).toBe(first);
  });

  it('UUID v4 dan boshqasi — ID emas', () => {
    expect(isDeviceId('5d0c8a2e-7b41-4e3f-9a6d-1c2b3e4f5a60')).toBe(true);
    expect(isDeviceId('5d0c8a2e-7b41-1e3f-9a6d-1c2b3e4f5a60')).toBe(false);
    expect(isDeviceId(42)).toBe(false);
  });
});
