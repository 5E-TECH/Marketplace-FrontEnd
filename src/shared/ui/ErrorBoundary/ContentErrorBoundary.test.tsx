import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { App } from 'antd';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { store } from '../../../app/store/store';
import { ContentErrorBoundary } from './ContentErrorBoundary';

const state = { broken: true };

function Page() {
  if (state.broken) throw new Error('Eski holat kodi');
  return <p>Sahifa mazmuni</p>;
}

const client = new QueryClient();
const wrap = (node: ReactNode) => (
  <Provider store={store}><QueryClientProvider client={client}><App>{node}</App></QueryClientProvider></Provider>
);

describe('ContentErrorBoundary — mazmun joyidagi xato (audit N1)', () => {
  beforeEach(() => {
    state.broken = true;
    // React chegaraga tushgan xatoni konsolga yozadi — test chiqishini toza tutamiz.
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  it('render xatosi — sahifa joyida LoadError, «Qayta urinish» qayta chizadi', () => {
    render(wrap(<><nav>Menyu</nav><ContentErrorBoundary resetKey="/admin/orders"><Page /></ContentErrorBoundary></>));
    expect(screen.getByText('Menyu')).toBeInTheDocument();
    expect(screen.getByRole('alert')).toHaveTextContent('Sahifaning bu qismini ko‘rsatib bo‘lmadi');
    expect(screen.queryByText('Nimadir noto‘g‘ri ketdi')).not.toBeInTheDocument();

    state.broken = false;
    fireEvent.click(screen.getByRole('button', { name: 'Qayta urinish' }));
    expect(screen.getByText('Sahifa mazmuni')).toBeInTheDocument();
  });

  it('boshqa bo‘limga o‘tilsa xato holati o‘zi tozalanadi', () => {
    const view = render(wrap(<ContentErrorBoundary resetKey="/admin/orders"><Page /></ContentErrorBoundary>));
    expect(screen.getByRole('alert')).toBeInTheDocument();

    state.broken = false;
    view.rerender(wrap(<ContentErrorBoundary resetKey="/admin/leads"><Page /></ContentErrorBoundary>));
    expect(screen.getByText('Sahifa mazmuni')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });
});
