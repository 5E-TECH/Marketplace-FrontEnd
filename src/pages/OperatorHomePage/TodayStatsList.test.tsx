import { render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { describe, expect, it } from 'vitest';
import { store } from '../../app/store/store';
import { TodayStatsList } from './QueueColumn';

const rateOf = () => screen.getByText('Tasdiq foizi').nextElementSibling?.textContent;

/** BE-51 sotuv bonusi maydonlari — bu testlarga ta'sir qilmaydi. */
const NO_SALES_BONUS = { salesBonus: 0, salesBonusCount: 0, salesBonusCancelled: 0, bonusCancellations: [] };

describe('TodayStatsList («Bugun» paneli, operator-bosh)', () => {
  it('tasdiq foizi — backend javobidagi foiz (0–100) o‘zicha: 41 → «41%», 100 barobar emas', () => {
    render(<Provider store={store}><TodayStatsList stats={{ attempts: 38, confirmed: 9, approveRate: 41, saleRate: 72, firstCallMedianMinutes: 4, upsellRate: 15, upsellBonus: 20_000, upsellBonusCount: 2, upsellBonusCancelled: 0, ...NO_SALES_BONUS }} /></Provider>);
    expect(rateOf()).toBe('41%');
    expect(screen.getByText('38')).toBeInTheDocument();
  });

  it('kasr foiz yaxlitlanadi; foiz yo‘q (maxraj 0) — «—»', () => {
    const { unmount } = render(<Provider store={store}><TodayStatsList stats={{ attempts: 3, confirmed: 1, approveRate: 33.3, saleRate: null, firstCallMedianMinutes: null, upsellRate: null, upsellBonus: 0, upsellBonusCount: 0, upsellBonusCancelled: 0, ...NO_SALES_BONUS }} /></Provider>);
    expect(rateOf()).toBe('33%');
    unmount();
    render(<Provider store={store}><TodayStatsList stats={{ attempts: 0, confirmed: 0, approveRate: null, saleRate: null, firstCallMedianMinutes: null, upsellRate: null, upsellBonus: 0, upsellBonusCount: 0, upsellBonusCancelled: 0, ...NO_SALES_BONUS }} /></Provider>);
    expect(rateOf()).toBe('—');
  });
});
