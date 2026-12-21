import { describe, expect, it } from 'vitest';
import { isFlagOn, resolveSupervisorWorkspace } from './features';

describe('FE-32: nazoratchi ish joyi qarori (VITE_SUPERVISOR_WORKSPACE)', () => {
  it('sukut — yoqilgan (14-qaror «ha»); faqat aniq «yo‘q» qiymatlari o‘chiradi', () => {
    expect(isFlagOn(undefined)).toBe(true);
    expect(isFlagOn('')).toBe(true);
    expect(isFlagOn('true')).toBe(true);
    expect(isFlagOn('1')).toBe(true);
    for (const value of ['false', 'FALSE', ' 0 ', 'off', 'no']) expect(isFlagOn(value), value).toBe(false);
  });

  it('dev almashtirgichi (`on`/`off`) build qiymatidan ustun; boshqa qiymat e’tiborsiz', () => {
    expect(resolveSupervisorWorkspace('false', 'on')).toBe(true);
    expect(resolveSupervisorWorkspace(undefined, 'off')).toBe(false);
    expect(resolveSupervisorWorkspace('false', 'nimadir')).toBe(false);
    expect(resolveSupervisorWorkspace(undefined, null)).toBe(true);
  });
});
