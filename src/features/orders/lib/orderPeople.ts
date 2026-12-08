import { shortOptionalName as shortName } from '../../../shared/lib/personName';
import type { OrderActor, OrderDetail, OrderListItem } from '../model/orderTypes';

/**
 * Xodim va sotuvchi ismlari — dizayndagidek qisqa («Dilnoza Rahimova» → «Dilnoza R.»; admin-buyurtmalar,
 * admin-buyurtma-karta, nazoratchi-buyurtmalar). Backend to'liq ism beradi. Mijoz ismi, «Tizim», «Elchi» va telefon
 * raqami o'zgarmaydi (`shortPersonName` bitta so'zli va harf bilan boshlanmagan qiymatga tegmaydi).
 */
const shortActor = <T extends OrderActor | null | undefined>(actor: T): T => (actor ? { ...actor, name: shortName(actor.name) } : actor);
const shortBy = <T extends { by: string | null } | null | undefined>(value: T): T => (value ? { ...value, by: shortName(value.by) } : value);

export function shortOrderListNames(item: OrderListItem): OrderListItem {
  return { ...item, affiliateName: shortName(item.affiliateName), confirmedBy: shortActor(item.confirmedBy) };
}

export function shortOrderDetailNames(order: OrderDetail): OrderDetail {
  return {
    ...order,
    lead: order.lead
      ? {
          ...order.lead,
          // Holat tarixi: odam (USER yoki ID li) — qisqa; Elchi webhooki va tizim yozuvlari — o'zgarmaydi.
          statusHistory: (Array.isArray(order.lead.statusHistory) ? order.lead.statusHistory : []).map((entry) => (entry.actorId || entry.actorType === 'USER' ? { ...entry, actorName: shortName(entry.actorName) } : entry)),
        }
      : order.lead,
    customer: order.customer
      ? { ...order.customer, addressEditedBy: shortActor(order.customer.addressEditedBy), addressConfirmedBy: shortActor(order.customer.addressConfirmedBy) }
      : order.customer,
    // Backend sotuvchisiz lidda `affiliateName: null` beradi — tip `string` bo'lsa ham.
    stream: order.stream ? { ...order.stream, affiliateName: shortName(order.stream.affiliateName) } : order.stream,
    confirmedByActor: shortActor(order.confirmedByActor),
    parcel: order.parcel ? { ...order.parcel, label: shortBy(order.parcel.label) } : order.parcel,
    picking: shortBy(order.picking),
    cancel: shortBy(order.cancel),
    returnRequest: shortBy(order.returnRequest),
    dispute: shortBy(order.dispute),
  };
}
