import { describe, expect, it } from 'vitest';
import { readTelegramConnection, readTelegramLink } from '../api/telegramApi';
import type { TelegramConnection } from '../model/telegramTypes';
import {
  formatCountdown,
  isLinkExpired,
  linkSecondsLeft,
  shouldPollLink,
  telegramHandle,
  telegramStatusChip,
  telegramView,
  topicTexts,
  withTopic,
} from './telegramRules';

const NOW = Date.parse('2026-12-23T09:37:00Z');
const base: TelegramConnection = {
  available: true,
  status: 'NOT_LINKED',
  username: null,
  linkedAt: null,
  disconnectedAt: null,
  disconnectReason: null,
  topics: [
    { key: 'new_sale', title: 'Yangi sotuv', enabled: true },
    { key: 'payout', title: 'To‘lovlar', enabled: false },
  ],
};
const link = { url: 'https://t.me/elchi_market_bot?start=AbC_d-1', expiresAt: new Date(NOW + 10 * 60_000).toISOString() };

describe('Telegram holati (FE-59)', () => {
  it('karta holati: ulangan — bot o‘chiq bo‘lsa ham; ulanmagan va bot o‘chiq — «hali yoqilmagan»', () => {
    expect(telegramView(base)).toBe('notLinked');
    expect(telegramView({ ...base, status: 'DISCONNECTED' })).toBe('disconnected');
    expect(telegramView({ ...base, available: false })).toBe('unavailable');
    expect(telegramView({ ...base, available: false, status: 'DISCONNECTED' })).toBe('unavailable');
    expect(telegramView({ ...base, available: false, status: 'ACTIVE' })).toBe('active');
  });

  it('holat belgisi so‘z va rang bilan', () => {
    expect(telegramStatusChip({ ...base, status: 'ACTIVE' })).toEqual({ key: 'tg.status.ACTIVE', tone: 'success' });
    expect(telegramStatusChip({ ...base, status: 'DISCONNECTED' })).toEqual({ key: 'tg.status.DISCONNECTED', tone: 'warning' });
    expect(telegramStatusChip(base)).toEqual({ key: 'tg.status.NOT_LINKED', tone: 'neutral' });
  });

  it('havola muddati: qolgan soniya, eskirgan, sanoq «9:05»', () => {
    expect(linkSecondsLeft(link, NOW)).toBe(600);
    expect(linkSecondsLeft(link, NOW + 594_500)).toBe(6);
    expect(isLinkExpired(link, NOW + 600_000)).toBe(true);
    expect(linkSecondsLeft(link, NOW + 700_000)).toBe(0);
    expect(formatCountdown(545)).toBe('9:05');
    expect(formatCountdown(0)).toBe('0:00');
    expect(formatCountdown(-3)).toBe('0:00');
  });

  it('holat faqat havola ochiq, eskirmagan va hali ulanmaganda so‘raladi (TC3, TC5)', () => {
    expect(shouldPollLink(null, base, NOW)).toBe(false);
    expect(shouldPollLink(link, base, NOW)).toBe(true);
    expect(shouldPollLink(link, undefined, NOW)).toBe(true);
    expect(shouldPollLink(link, { ...base, status: 'ACTIVE' }, NOW)).toBe(false);
    expect(shouldPollLink(link, base, NOW + 600_000)).toBe(false);
  });

  it('tur nomi tarjimada; noma’lum tur — server nomi, izohsiz', () => {
    const t = (key: string) => `[${key}]`;
    expect(topicTexts({ key: 'new_sale', title: 'Yangi sotuv' }, t)).toEqual({ title: '[tg.topic.new_sale.title]', description: '[tg.topic.new_sale.text]' });
    expect(topicTexts({ key: 'promo', title: 'Aksiyalar' }, t)).toEqual({ title: 'Aksiyalar', description: null });
    expect(topicTexts({ key: 'promo', title: '' }, t).title).toBe('promo');
  });

  it('optimistik belgi faqat o‘sha turni almashtiradi; nom @ bilan', () => {
    expect(withTopic(base, 'payout', true).topics.map((topic) => topic.enabled)).toEqual([true, true]);
    expect(withTopic(base, 'new_sale', false).topics.map((topic) => topic.enabled)).toEqual([false, false]);
    expect(telegramHandle('ali_savdo')).toBe('@ali_savdo');
    expect(telegramHandle(null)).toBeNull();
  });
});

describe('Telegram javoblarini o‘qish', () => {
  it('holat: konvert ochiladi, noma’lum sabab va buzuq sana — null', () => {
    const value = readTelegramConnection({ statusCode: 200, message: 'OK', data: { ...base, status: 'DISCONNECTED', disconnectedAt: '2026-12-23T09:00:00.000Z', disconnectReason: 'SPAM', linkedAt: 'x' } });
    expect(value).toMatchObject({ status: 'DISCONNECTED', disconnectReason: null, linkedAt: null, disconnectedAt: '2026-12-23T09:00:00.000Z' });
  });

  it('noma’lum holat yoki turlarsiz javob — xato (sahifa «undefined» chizmaydi)', () => {
    expect(() => readTelegramConnection({ ...base, status: 'PAUSED' })).toThrow();
    expect(() => readTelegramConnection({ available: true, status: 'ACTIVE' })).toThrow();
    expect(() => readTelegramConnection({ ...base, topics: [{ key: 'new_sale', title: 'x', enabled: 'yes' }] })).toThrow();
  });

  it('havola faqat https://t.me/<bot>?start=<token> bo‘lsa olinadi', () => {
    expect(readTelegramLink({ data: link })).toEqual(link);
    expect(() => readTelegramLink({ ...link, url: 'javascript:alert(1)' })).toThrow();
    expect(() => readTelegramLink({ ...link, url: 'http://t.me/elchi_market_bot?start=abc' })).toThrow();
    expect(() => readTelegramLink({ ...link, url: 'https://evil.example/elchi?start=abc' })).toThrow();
    expect(() => readTelegramLink({ ...link, expiresAt: 'ertaga' })).toThrow();
  });
});
