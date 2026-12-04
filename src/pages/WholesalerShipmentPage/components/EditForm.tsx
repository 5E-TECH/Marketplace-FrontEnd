import { Check, ChevronDown, CircleX } from 'lucide-react';
import { useEffect, useId, useMemo, useState, type FormEvent } from 'react';
import { useCabinetDashboardQuery, useCabinetProductsQuery, useUpdateShipmentMutation } from '../../../features/wholesalerCabinet/api/cabinetQueries';
import type { ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import type { CabinetShipment } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDate } from '../../../shared/lib/tashkentTime';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { draftTotal, editDraftOf, editValid, validateEdit, type EditDraft } from '../model/shipmentCard';
import styles from '../WholesalerShipmentPage.module.css';

interface Props {
  shipment: ShipmentCardView;
  onCancel: () => void;
  onSaved: (shipment: CabinetShipment) => void;
  /** Holat qatori uchun: «50 → 60 dona». */
  onTotal: (total: number | null) => void;
}

const SALEABLE = new Set(['ACTIVE', 'OUT_OF_STOCK']);

/**
 * «Arizani tahrirlash» (holatlar 1, taklif §6 `PATCH /wholesaler/shipments/{id}`): mahsulot, miqdor, kelish sanasi va
 * izoh — faqat «E'lon qilindi»da. Mahsulot tanlovi — faol o'z mahsulotlari; ostida shtrix-kod va sotuvdagi qoldiq.
 */
export function EditForm({ shipment, onCancel, onSaved, onTotal }: Props) {
  const { t } = useTranslation();
  const ids = { date: useId(), note: useId(), line: useId() };
  const today = tashkentDate();
  const update = useUpdateShipmentMutation();
  const products = useCabinetProductsQuery();
  const dashboard = useCabinetDashboardQuery();
  const [draft, setDraft] = useState<EditDraft>(() => editDraftOf(shipment));
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const errors = validateEdit(t, draft, today);
  const shown = tried ? errors : { lines: draft.lines.map(() => null), expectedAt: null };

  const total = draftTotal(draft);
  useEffect(() => onTotal(total), [onTotal, total]);
  useEffect(() => () => onTotal(null), [onTotal]);

  /** Tanlov: arizadagi mahsulotlar (holatidan qat'i nazar) va sotuvga ruxsat berilgan boshqa o'z mahsulotlari. */
  const options = useMemo(() => {
    const list = new Map(shipment.items.map((item) => [item.productId, item.productName]));
    for (const product of products.data ?? []) {
      if (SALEABLE.has(product.status) && !product.isBlocked) list.set(product.id, product.name);
    }
    return [...list].map(([id, name]) => ({ id, name }));
  }, [products.data, shipment.items]);
  const barcodeOf = (productId: string) => shipment.items.find((item) => item.productId === productId)?.barcode ?? null;
  const availableOf = (productId: string) => dashboard.data?.stock.find((row) => row.productId === productId)?.available ?? null;

  const setLine = (index: number, patch: Partial<EditDraft['lines'][number]>) =>
    setDraft((current) => ({ ...current, lines: current.lines.map((line, at) => (at === index ? { ...line, ...patch } : line)) }));

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setTried(true);
    setFailure(null);
    if (!editValid(errors) || !draft.expectedAt) return;
    update.mutate({
      id: shipment.id,
      expectedAt: draft.expectedAt,
      // Bo'sh izoh — izohni o'chiradi (taklif §6).
      note: draft.note.trim(),
      items: draft.lines.map((line) => {
        // Muddatli qatorning partiya va muddati saqlanadi (backend `forbidNonWhitelisted` — faqat bor bo'lsa).
        const original = shipment.items.find((item) => item.productId === line.productId && item.expiryTracked);
        return {
          productId: line.productId,
          quantity: Number(line.quantity),
          ...(original?.batch ? { batch: original.batch } : {}),
          ...(original?.expiryDate ? { expiryDate: original.expiryDate } : {}),
        };
      }),
    }, {
      onSuccess: onSaved,
      onError: (error) => {
        const status = httpStatus(error);
        setFailure(status === 404 || status === 405 ? t('wc.ship.dialog.unsupported') : getApiErrorMessage(error));
      },
    });
  };

  return (
    <form className={styles.form} onSubmit={submit} noValidate data-testid="shipment-edit-form" aria-labelledby={`${ids.line}-title`}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitle}>
          <h2 id={`${ids.line}-title`}>{t('wc.shipCard.edit.title')}</h2>
          <span>{t('wc.shipCard.edit.sub')}</span>
        </div>
      </div>
      {draft.lines.map((line, index) => {
        const productId = `${ids.line}-p${index}`;
        const quantityId = `${ids.line}-q${index}`;
        const error = shown.lines[index];
        const barcode = barcodeOf(line.productId);
        const available = availableOf(line.productId);
        const hint = [barcode, available !== null ? t('wc.shipCard.edit.onSale', { count: available }) : null].filter(Boolean).join(' · ');
        return (
          <div className={styles.lineGrid} key={productId}>
            <div>
              <div className={styles.labelRow}><label htmlFor={productId}>{t('wc.shipCard.edit.product')}<span aria-hidden>*</span></label></div>
              <div className={styles.control}>
                <select id={productId} value={line.productId} aria-required onChange={(event) => setLine(index, { productId: event.target.value })}>
                  {options.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
              {hint ? <p className={styles.hint}>{hint}</p> : null}
            </div>
            <div>
              <div className={styles.labelRow}><label htmlFor={quantityId}>{t('wc.shipCard.edit.quantity')}<span aria-hidden>*</span></label></div>
              <div className={styles.control} data-invalid={error ? true : undefined}>
                <input
                  id={quantityId}
                  inputMode="numeric"
                  autoComplete="off"
                  value={line.quantity}
                  aria-required
                  aria-invalid={error ? true : undefined}
                  aria-describedby={error ? `${quantityId}-e` : undefined}
                  onChange={(event) => setLine(index, { quantity: event.target.value.replace(/\D/g, '').slice(0, 7) })}
                />
                <span aria-hidden>{t('wc.shipCard.edit.unit')}</span>
              </div>
              {error ? <p className={styles.fieldError} id={`${quantityId}-e`}><CircleX aria-hidden />{error}</p> : null}
            </div>
          </div>
        );
      })}
      <div className={styles.pairGrid}>
        <div>
          <div className={styles.labelRow}><label htmlFor={ids.date}>{t('wc.shipCard.edit.expected')}</label></div>
          <DateInput
            id={ids.date}
            value={draft.expectedAt}
            min={today}
            status={shown.expectedAt ? 'error' : undefined}
            aria-invalid={shown.expectedAt ? true : undefined}
            aria-describedby={shown.expectedAt ? `${ids.date}-e` : undefined}
            onChange={(value) => setDraft((current) => ({ ...current, expectedAt: value }))}
          />
          {shown.expectedAt ? <p className={styles.fieldError} id={`${ids.date}-e`}><CircleX aria-hidden />{shown.expectedAt}</p> : null}
        </div>
        <div>
          <div className={styles.labelRow}>
            <label htmlFor={ids.note}>{t('wc.shipCard.edit.note')}</label>
            <span>{t('wc.shipCard.edit.optional')}</span>
          </div>
          <div className={styles.control}>
            <input id={ids.note} value={draft.note} maxLength={300} autoComplete="off" onChange={(event) => setDraft((current) => ({ ...current, note: event.target.value }))} />
          </div>
        </div>
      </div>
      {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wc.shipCard.edit.failed')}</strong><p>{failure}</p></div> : null}
      <div className={styles.formFoot}>
        <button type="submit" className={cabinet.primary} disabled={update.isPending} aria-busy={update.isPending || undefined}>
          <Check aria-hidden />{t(update.isPending ? 'wc.shipCard.edit.saving' : 'wc.shipCard.edit.save')}
        </button>
        <button type="button" className={styles.ghost} onClick={onCancel} disabled={update.isPending}>{t('wc.shipCard.edit.cancel')}</button>
        <span>{t('wc.shipCard.edit.footNote')}</span>
      </div>
    </form>
  );
}
