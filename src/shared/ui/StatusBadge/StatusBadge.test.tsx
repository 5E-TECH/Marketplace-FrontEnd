import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';
import { store } from '../../../app/store/store';
import { StatusBadge } from './StatusBadge';
import { isKnownStatus, statusEntry, UNKNOWN_STATUS, type StatusCode } from './statusConfig';

const renderBadge = (code: string) =>
  render(<Provider store={store}><StatusBadge family="order" code={code as StatusCode<'order'>} titlePrefix="Buyurtma holati" /></Provider>);

describe('StatusBadge — jadvalda yo‘q holat (audit N1)', () => {
  it('ma’lum holat — o‘z nomi bilan', () => {
    renderBadge('CONFIRMED');
    expect(screen.getByText('Tasdiqlandi')).toBeInTheDocument();
  });

  it('eski backend holati (PAID) — neytral «Noma’lum holat», sahifa yiqilmaydi', () => {
    renderBadge('PAID');
    expect(screen.getByText('Noma’lum holat')).toBeInTheDocument();
    expect(screen.getByTitle('Buyurtma holati: Noma’lum holat')).toBeInTheDocument();
  });

  it('obyekt prototipidagi nomlar (toString) ham noma’lum hisoblanadi', () => {
    renderBadge('toString');
    expect(screen.getByText('Noma’lum holat')).toBeInTheDocument();
  });

  it('statusEntry: kod yo‘q yoki satr emas — UNKNOWN_STATUS', () => {
    expect(statusEntry('order', undefined)).toBe(UNKNOWN_STATUS);
    expect(statusEntry('order', 42)).toBe(UNKNOWN_STATUS);
    expect(statusEntry('order', 'REFUNDED')).toBe(UNKNOWN_STATUS);
    expect(isKnownStatus('order', 'CONFIRMED')).toBe(true);
    expect(isKnownStatus('order', 'constructor')).toBe(false);
  });
});
