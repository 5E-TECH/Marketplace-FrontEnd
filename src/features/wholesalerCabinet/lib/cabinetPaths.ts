/** Kabinet sahifalari manzillari — panel, ro'yxatlar va kartalar uchun bir xil. */
export const productPath = (id: string) => `/wholesaler/products/${encodeURIComponent(id)}`;

export const shipmentPath = (id: string) => `/wholesaler/shipments/${encodeURIComponent(id)}`;

export const proposalPath = (params?: { draft?: string; from?: string; copyDraft?: string }) => {
  const query = new URLSearchParams(Object.entries(params ?? {}).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return `/wholesaler/products/new${query.size ? `?${query.toString()}` : ''}`;
};

/** «To'lovlar va aktlar» (FE-24): uch tab — alohida manzil; akt kartasi — `acts/:id`. */
export const PAYMENT_SECTIONS = {
  payments: '/wholesaler/payments',
  acts: '/wholesaler/payments/acts',
  transfers: '/wholesaler/payments/transfers',
} as const;
export type PaymentSection = keyof typeof PAYMENT_SECTIONS;

export const paymentSectionOf = (pathname: string): PaymentSection =>
  pathname.replace(/\/+$/, '') === PAYMENT_SECTIONS.acts ? 'acts' : pathname.replace(/\/+$/, '') === PAYMENT_SECTIONS.transfers ? 'transfers' : 'payments';

export const settlementPath = (id: string) => `${PAYMENT_SECTIONS.acts}/${encodeURIComponent(id)}`;

/** «Buyurtmalar» (FE-41): ro'yxat va «Sotuv hisoboti» — alohida manzil; telefonda buyurtma — `orders/:id`. */
export const ORDER_SECTIONS = {
  orders: '/wholesaler/orders',
  report: '/wholesaler/orders/report',
} as const;
export type OrderSection = keyof typeof ORDER_SECTIONS;

export const orderSectionOf = (pathname: string): OrderSection => (pathname.replace(/\/+$/, '') === ORDER_SECTIONS.report ? 'report' : 'orders');

export const orderPath = (id: string) => `${ORDER_SECTIONS.orders}/${encodeURIComponent(id)}`;

export const RETURNS_PATH = '/wholesaler/returns';
