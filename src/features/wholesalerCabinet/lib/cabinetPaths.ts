/** Kabinet sahifalari manzillari — panel, ro'yxatlar va kartalar uchun bir xil. */
export const productPath = (id: string) => `/wholesaler/products/${encodeURIComponent(id)}`;

export const shipmentPath = (id: string) => `/wholesaler/shipments/${encodeURIComponent(id)}`;

export const proposalPath = (params?: { draft?: string; from?: string; copyDraft?: string }) => {
  const query = new URLSearchParams(Object.entries(params ?? {}).filter((entry): entry is [string, string] => Boolean(entry[1])));
  return `/wholesaler/products/new${query.size ? `?${query.toString()}` : ''}`;
};
