import { ChevronRight, Layers, Pencil } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AdminProductListItem, DeliveryMode } from '../../../features/adminProducts/model/adminProductTypes';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useGlobalPolicyQuery, type PolicyValues } from '../../../features/categories/api/categoryPolicyApi';
import { useElchiTariffsQuery } from '../../../features/platformSettings/api/platformSettingsQueries';
import { splitTariffs } from '../../../features/platformSettings/lib/deliveryRules';
import { productOwnValues, useCategoryLayersQuery, useLevelAuditQuery, useProductLayerQuery } from '../../../features/priceLevels/api/priceLevelsApi';
import { levelView, resolveLevel, type LevelKey } from '../../../features/priceLevels/lib/levelRules';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import base from '../../AdminSettingsPage/components/FraudSection.module.css';
import { useModeText } from '../../AdminSettingsPage/platform/useModeText';
import delivery from '../../AdminSettingsPage/platform/Delivery.module.css';
import { LevelEditor } from '../../AdminSettingsPage/platform/priceLevels/LevelEditor';
import { sourceText } from '../../AdminSettingsPage/platform/priceLevels/levelText';
import own from '../../AdminSettingsPage/platform/priceLevels/PriceLevels.module.css';

const KEYS: readonly LevelKey[] = ['deliveryMode', 'visibleCenter', 'visibleAddress', 'markupCapPercent'];

/**
 * Mahsulot kartasidagi «Narx darajasi» (FE-48): global → kategoriya → shu mahsulot zanjiri, mijoz ko'radigan yetkazish
 * (mahsulot og'irligi bilan) va manbasi, «O‘zgartirish» (rejim va summalar — ADMIN, SUPERADMIN; backend
 * `PUT /admin/products/{id}/price-policy`), «Barcha darajalar» sahifasiga havola.
 */
export function ProductLevelCard({ product, categoryName, phone }: { product: AdminProductListItem; categoryName: string | null; phone: boolean }) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const [editing, setEditing] = useState(false);
  const role = useCurrentUserQuery().data?.role;
  const global = useGlobalPolicyQuery().data;
  const tariff = splitTariffs(useElchiTariffsQuery().data ?? []).current;
  const categoryIds = useMemo(() => (product.categoryId ? [product.categoryId] : []), [product.categoryId]);
  const categoryLayer = useCategoryLayersQuery(categoryIds).layers.get(product.categoryId ?? '') ?? null;
  const layerQuery = useProductLayerQuery(product.id);
  const audit = useLevelAuditQuery({ entityType: 'Product', entityId: product.id }, layerQuery.data === null);
  const ownValues = productOwnValues(product.id, layerQuery.data, audit.data);
  const weightGrams = product.weightGrams ?? tariff?.baseWeightGrams ?? 3_000;
  const canEdit = role === 'ADMIN' || role === 'SUPERADMIN';

  if (!global || !tariff || layerQuery.isPending) return null;
  const resolved = resolveLevel(global, categoryLayer, ownValues.values, 'PRODUCT');
  const view = levelView(resolved, ownValues.values, tariff, weightGrams);
  const values = (layer: Partial<PolicyValues> | null) => {
    const list = KEYS.filter((key) => (layer?.[key] ?? null) !== null).map((key) => {
      const value = layer?.[key];
      const text = key === 'deliveryMode' ? modeText(value as DeliveryMode) : key === 'markupCapPercent' ? `+${String(value)}%` : formatMoney(value as number);
      return `${t(`plv.field.${key}` as TranslationKey).toLowerCase()} ${text}`;
    });
    return list.length ? list.join(' · ') : t('plv.card.none');
  };

  return (
    <section className={delivery.card} data-layout={phone ? 'phone' : 'desktop'} aria-labelledby="product-level-title" data-testid="product-level">
      <div className={own.head}>
        <div className={own.headText}>
          <h2 id="product-level-title" className={base.title}>{t('plv.card.title')}</h2>
          <p className={base.desc}>{t('plv.card.desc', { category: categoryName ?? t('plv.uncategorized') })}</p>
        </div>
        {canEdit ? (
          <button type="button" className={`${base.button} ${base.secondary}`} onClick={() => setEditing(true)} data-testid="product-level-edit">
            <Pencil aria-hidden />{t('plv.card.change')}
          </button>
        ) : null}
      </div>
      <dl className={own.chain}>
        <div className={own.chainItem}><dt>{t('pst.dv.global')}</dt><dd>{values(global)}</dd></div>
        <div className={own.chainItem}><dt>{categoryName ?? t('plv.uncategorized')}</dt><dd>{values(categoryLayer)}</dd></div>
        <div className={own.chainItem} data-current><dt>{t('plv.card.this')}</dt><dd data-testid="product-level-own">{values(ownValues.values)}</dd></div>
      </dl>
      <div className={delivery.values} data-testid="product-level-visible">
        <div className={delivery.valueBlock}>
          <p className={delivery.valueLabel}>{t('pst.dv.centerSees')}</p>
          <p className={delivery.valueNumber}>{formatMoney(view.center.value)} <span className={delivery.valueUnit}>{t('pst.unit.sum')}</span></p>
          <p className={delivery.smallNote}>{`${modeText(view.mode.value)} · ${sourceText(t, view.center.source, categoryName)}`}</p>
        </div>
        <div className={delivery.valueBlock}>
          <p className={delivery.valueLabel}>{t('pst.dv.addressSees')}</p>
          <p className={delivery.valueNumber}>{formatMoney(view.address.value)} <span className={delivery.valueUnit}>{t('pst.unit.sum')}</span></p>
          <p className={delivery.smallNote}>{t('plv.card.tariffLine', { tariff: formatMoney(view.tariffAddress), source: sourceText(t, view.address.source, categoryName) })}</p>
        </div>
      </div>
      <p className={delivery.smallNote}>{t('plv.card.markupLine', { value: String(view.markup.value), source: sourceText(t, view.markup.source, categoryName) })}</p>
      <Link to={`/admin/settings/price-levels?level=p:${product.id}`} className={delivery.textLink}>{t('plv.card.all')}<ChevronRight aria-hidden /></Link>
      {editing ? (
        <Dialog open title={t('plv.dialogProduct')} icon={<Layers />} tone="neutral" width={560} onClose={() => setEditing(false)} testId="level-dialog">
          <LevelEditor
            target={{
              kind: 'PRODUCT',
              id: product.id,
              name: product.name,
              meta: [`${String(Math.round(weightGrams / 100) / 10)} ${t('pst.dv.kg')}`, categoryName].filter(Boolean).join(' · '),
              own: ownValues.values,
              category: categoryLayer,
              categoryName,
              weightGrams,
              scheduled: Array.isArray(layerQuery.data?.scheduled) ? layerQuery.data.scheduled : null,
              updatedAt: layerQuery.data?.updatedAt ?? null,
            }}
            global={global}
            tariff={tariff}
            canEdit={canEdit}
            layout={phone ? 'phone' : 'desktop'}
            variant="dialog"
            onClose={() => setEditing(false)}
          />
        </Dialog>
      ) : null}
    </section>
  );
}
