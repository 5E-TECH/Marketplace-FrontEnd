import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, within } from '@testing-library/react';
import { App } from 'antd';
import type { ReactNode } from 'react';
import { Provider } from 'react-redux';
import { afterEach, describe, expect, it } from 'vitest';
import { store } from '../../../app/store/store';
import { mockTokenFor, mockUserByRole } from '../../../mocks/fixtures/users';
import { httpClient } from '../../../shared/api/httpClient';
import { getAdminProduct } from '../api/adminProductsApi';
import { adminProductKeys } from '../api/adminProductsQueries';
import { UpsellPairCard } from './UpsellPairCard';

/**
 * FE-29 QA 12-16: «Upsell juftligi» bloki — yozish huquqi rolga bog'liq (backend: `PUT …/upsell-pair` faqat ADMIN va
 * SUPERADMIN). Kartaning o'zi ham shu rollarga ochiq, shuning uchun faqat ko'rish holati — himoya: rol sessiyada
 * o'zgarsa, tugmalar chiqmaydi. Ma'lumot — mock bazadan (ADMIN sifatida o'qilgan), rol — `['auth','me']` keshida.
 */
const as = (role: Parameters<typeof mockUserByRole>[0]) => {
  httpClient.defaults.headers.common.Authorization = `Bearer ${mockTokenFor(mockUserByRole(role))}`;
};

async function renderCard(role: Parameters<typeof mockUserByRole>[0], productId: string) {
  as('ADMIN');
  const product = await getAdminProduct(productId);
  const pair = product.upsellProductId ? await getAdminProduct(product.upsellProductId) : null;
  as(role);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } });
  client.setQueryData(['auth', 'me'], mockUserByRole(role));
  if (pair) client.setQueryData(adminProductKeys.product(pair.id), pair);
  const wrap = (node: ReactNode) => <Provider store={store}><QueryClientProvider client={client}><App>{node}</App></QueryClientProvider></Provider>;
  return within(render(wrap(<UpsellPairCard product={product} />)).container).getByTestId('upsell-pair');
}

describe('FE-29 QA 12-16: «Upsell juftligi» bloki — rol bo‘yicha', () => {
  afterEach(() => {
    delete httpClient.defaults.headers.common.Authorization;
  });

  it('ADMIN: juftlik — nomi, turi, tasdiqlangan narx, sotuvchi haqi; tahrirlash va olib tashlash tugmalari bor', async () => {
    const block = await renderCard('ADMIN', '501');
    expect(await within(block).findByText('Oshxona tarozisi')).toBeInTheDocument();
    expect(within(block).getByText('Cross-sell — boshqa tovar')).toBeInTheDocument();
    expect(within(block).getByText('189 000 so‘m')).toBeInTheDocument();
    expect(within(block).getByText('Platformada qoladi')).toBeInTheDocument();
    expect(within(block).getByRole('button', { name: 'Juftlikni tahrirlash' })).toBeInTheDocument();
    expect(within(block).getByRole('button', { name: 'Juftlikni olib tashlash' })).toBeInTheDocument();
  });

  it('yozish huquqi yo‘q rol: juftlik ko‘rinadi, tugmalar yo‘q; bo‘sh holatda «Juftlik qo‘shish» ham yo‘q', async () => {
    const block = await renderCard('SUPERVISOR', '501');
    expect(await within(block).findByText('Oshxona tarozisi')).toBeInTheDocument();
    expect(within(block).queryAllByRole('button')).toHaveLength(0);

    const empty = await renderCard('SUPERVISOR', '503');
    expect(within(empty).getByText('Juftlik tanlanmagan')).toBeInTheDocument();
    expect(within(empty).getByText('Juftlikni admin belgilaydi.')).toBeInTheDocument();
    expect(within(empty).queryAllByRole('button')).toHaveLength(0);
  });
});
