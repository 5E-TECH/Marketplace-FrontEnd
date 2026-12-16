import { describe, expect, it } from 'vitest';
import { deviceLabel } from './deviceLabel';

describe('deviceLabel — xom User-Agent ekranga chiqmaydi (audit N5)', () => {
  it('brauzer va tizim', () => {
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36')).toBe('Chrome · Windows');
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1')).toBe('Safari · iPhone');
    expect(deviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0')).toBe('Firefox · Linux');
  });

  it('tayyor yorliq — o‘zi; noma’lum texnik satr va bo‘sh qiymat — null', () => {
    expect(deviceLabel('Chrome · Linux')).toBe('Chrome · Linux');
    expect(deviceLabel('curl/8.5.0')).toBeNull();
    expect(deviceLabel(null)).toBeNull();
    expect(deviceLabel('')).toBeNull();
  });
});
