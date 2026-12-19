import { CalendarClock, ChevronDown, Pencil, Search, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { PolicyScheduledChange } from '../../../../features/categories/api/categoryPolicyApi';
import type { LevelSource } from '../../../../features/priceLevels/lib/levelRules';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../../shared/ui/MoneyText/formatMoney';
import type { SettingsLayout } from '../../components/FraudSection';
import base from '../../components/FraudSection.module.css';
import { useModeText } from '../useModeText';
import styles from '../Delivery.module.css';
import { rowName } from './levelText';
import type { LevelRow } from './levelTree';
import own from './PriceLevels.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];
const OWN_KEYS = ['deliveryMode', 'visibleCenter', 'visibleAddress', 'markupCapPercent'] as const;

const kgText = (grams: number) => String(Math.round(grams / 100) / 10);

/** Qayerdan: «o‘zida» (+ yozilgan maydonlar), «Uy-ro‘zg‘ordan» yoki «globaldan». */
function sourceOf(t: Translate, row: LevelRow): { text: string; sub: string | null } {
  if (row.kind === 'GLOBAL') return { text: t('plv.src.own'), sub: null };
  const keys = OWN_KEYS.filter((key) => (row.own?.[key] ?? null) !== null);
  if (keys.length) return { text: t('plv.src.own'), sub: keys.map((key) => t(`plv.field.${key}` as TranslationKey).toLowerCase()).join(', ') };
  const fromCategory = [row.view.mode, row.view.center, row.view.address, row.view.markup].some((field) => field.source === 'category');
  return { text: fromCategory ? t('plv.src.category', { name: row.categoryName ?? '—' }) : t('plv.src.global'), sub: null };
}

/** Rejalashtirilgan o'zgarish yorlig'i: «15.01 dan: Alohida». */
function ScheduledChip({ item }: { item: PolicyScheduledChange }) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const values = item.values;
  const parts = [
    values.deliveryMode ? modeText(values.deliveryMode) : null,
    values.visibleCenter !== undefined && values.visibleCenter !== null ? `${t('plv.field.visibleCenter').toLowerCase()} ${formatMoney(values.visibleCenter)}` : null,
    values.visibleAddress !== undefined && values.visibleAddress !== null ? `${t('plv.field.visibleAddress').toLowerCase()} ${formatMoney(values.visibleAddress)}` : null,
    values.markupCapPercent !== undefined && values.markupCapPercent !== null ? `+${String(values.markupCapPercent)}%` : null,
  ].filter(Boolean);
  const day = tashkentDay(item.effectiveFrom).slice(0, 5);
  return (
    <span className={own.chip} title={tashkentDateTime(item.effectiveFrom)} data-testid="level-scheduled-chip">
      <CalendarClock aria-hidden />{t('plv.scheduledChip', { at: day, change: parts.join(', ') || t('plv.inheritShort') })}
    </span>
  );
}

function cellClass(source: LevelSource, kind: LevelRow['kind']) {
  return kind === 'GLOBAL' || source === 'own' ? own.own : own.inherited;
}

/**
 * «Kategoriya va mahsulot» kartasi (admin-yetkazish): qidiruv, daraxt-jadval (desktop va planshet) yoki ro'yxat
 * (telefon). Qalin — shu darajada yozilgan, kulrang — yuqoridan. Qatorni bosish — tahrir paneli.
 */
export function LevelTree({ layout, rows, query, onQuery, collapsed, onToggle, selected, onSelect, canEditCategories, auditFallback, children }: {
  layout: SettingsLayout;
  rows: readonly LevelRow[];
  query: string;
  onQuery: (value: string) => void;
  collapsed: ReadonlySet<string>;
  onToggle: (key: string) => void;
  selected: string | null;
  onSelect: (row: LevelRow) => void;
  canEditCategories: boolean;
  /** Mahsulot qiymatlari audit jurnalidan tiklangan (server mahsulot qatlamini bermaydi). */
  auditFallback: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const phone = layout === 'phone';

  const nameSub = (row: LevelRow) => {
    const parts: string[] = [];
    if (row.kind === 'GLOBAL' && row.updatedAt) parts.push(t('plv.since', { at: tashkentDay(row.updatedAt) }));
    if (row.kind === 'CATEGORY' || row.kind === 'GROUP') {
      if (row.childCount) parts.push(t('plv.children', { count: row.childCount }));
      parts.push(t('plv.products', { count: row.productCount }));
    }
    if (row.kind === 'PRODUCT') {
      parts.push(`${kgText(row.weightGrams)} ${t('pst.dv.kg')}`);
      if (row.status && row.status !== 'ACTIVE') parts.push(t(`status.product.${row.status}` as TranslationKey).toLowerCase());
    }
    return parts.join(' · ');
  };
  const editable = (row: LevelRow) => row.kind === 'PRODUCT' || row.kind === 'GLOBAL' || row.kind === 'CATEGORY';
  const editLabel = (row: LevelRow) => t(row.kind === 'CATEGORY' && !canEditCategories ? 'plv.view' : 'plv.editRow', { name: rowName(t, row) });
  const toggle = (row: LevelRow) => (row.kind === 'CATEGORY' || row.kind === 'GROUP') && (row.productCount > 0 || row.childCount > 0) ? (
    <button
      type="button"
      className={own.toggle}
      aria-expanded={!collapsed.has(row.key)}
      aria-label={t(collapsed.has(row.key) ? 'plv.expand' : 'plv.collapse', { name: rowName(t, row) })}
      onClick={(event) => { event.stopPropagation(); onToggle(row.key); }}
    >
      <ChevronDown aria-hidden />
    </button>
  ) : <span className={own.togglePad} aria-hidden />;
  const stored = (row: LevelRow) => (row.view.storedAddress !== null ? (
    <span className={own.warn} title={t('plv.storedTitle')}><TriangleAlert aria-hidden />{t('plv.stored', { amount: formatMoney(row.view.storedAddress) })}</span>
  ) : null);
  const sub = (row: LevelRow) => {
    const text = nameSub(row);
    return text || row.scheduled.length ? (
      <span className={own.nameSub}>
        {text ? <span>{text}</span> : null}
        {row.scheduled.map((item) => <ScheduledChip key={item.effectiveFrom} item={item} />)}
      </span>
    ) : null;
  };

  const table = (
    <div className={own.tableBox}>
      <table className={own.table} data-layout={layout} data-testid="level-tree">
        <colgroup>
          <col />
          <col className={own.colMode} />
          <col className={own.colCenter} />
          <col className={own.colAddress} />
          <col className={own.colMarkup} />
          {layout === 'tablet' ? null : <col className={own.colSource} />}
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{layout === 'tablet' ? t('plv.col.levelSource') : t('pst.dv.level')}</th>
            <th scope="col">{t('pst.mode')}</th>
            <th scope="col" className={own.num}>{t('pst.dv.center')}</th>
            <th scope="col" className={own.num}>{t('pst.dv.address')}</th>
            <th scope="col" className={own.num}>{t('plv.col.markup')}</th>
            {layout === 'tablet' ? null : <th scope="col">{t('plv.col.source')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const source = sourceOf(t, row);
            return (
              <tr
                key={row.key}
                data-kind={row.kind}
                data-row={row.key}
                data-selected={selected === row.key || undefined}
                onClick={editable(row) ? () => onSelect(row) : undefined}
              >
                <td>
                  <div className={own.nameCell} style={{ paddingLeft: `${String(row.depth * 22)}px` }}>
                    {row.kind === 'PRODUCT' || row.kind === 'GLOBAL' ? <span className={own.togglePad} aria-hidden /> : toggle(row)}
                    <span className={own.nameText}>
                      {/* Qator nomi — tahrir tugmasi (klaviatura va ekran o'quvchi uchun; dizaynda alohida ustun yo'q). */}
                      {editable(row) ? (
                        <button
                          type="button"
                          className={`${own.name} ${own.nameButton}`}
                          data-kind={row.kind}
                          aria-label={editLabel(row)}
                          onClick={(event) => { event.stopPropagation(); onSelect(row); }}
                          data-testid={`level-edit-${row.key}`}
                        >
                          {rowName(t, row)}
                        </button>
                      ) : <span className={own.name} data-kind={row.kind}>{rowName(t, row)}</span>}
                      {sub(row)}
                      {layout === 'tablet' && row.kind !== 'GROUP' ? <span className={own.sourceSub}>{source.text}{source.sub ? ` · ${source.sub}` : ''}</span> : null}
                    </span>
                  </div>
                </td>
                <td className={cellClass(row.view.mode.source, row.kind)}>{modeText(row.view.mode.value)}</td>
                <td className={`${own.num} ${cellClass(row.view.center.source, row.kind)}`}>{formatMoney(row.view.center.value)}</td>
                <td className={`${own.num} ${cellClass(row.view.address.source, row.kind)}`}>
                  {formatMoney(row.view.address.value)}
                  {stored(row) ? <span className={own.cellSub}>{stored(row)}</span> : null}
                </td>
                <td className={`${own.num} ${cellClass(row.view.markup.source, row.kind)}`}>{`+${String(row.view.markup.value)}%`}</td>
                {layout === 'tablet' ? null : (
                  <td className={row.kind === 'GLOBAL' || source.sub ? own.own : own.inherited}>
                    {row.kind === 'GROUP' ? t('plv.src.global') : source.text}
                    {source.sub ? <span className={own.sourceSub}>{source.sub}</span> : null}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const list = (
    <ul className={own.list} data-testid="level-tree">
      {rows.map((row) => {
        const source = sourceOf(t, row);
        const line = t('plv.phoneLine', {
          mode: modeText(row.view.mode.value),
          center: formatMoney(row.view.center.value),
          address: formatMoney(row.view.address.value),
          markup: String(row.view.markup.value),
        });
        return (
          <li key={row.key} className={own.item} data-kind={row.kind} data-row={row.key} data-selected={selected === row.key || undefined} style={{ paddingLeft: `${String(16 + row.depth * 12)}px` }}>
            {/* Mahsulot va global qatorida ham strelka joyi — nom ota daraja nomidan o'ngda (dizayn: telefon ro'yxati). */}
            {row.kind === 'CATEGORY' || row.kind === 'GROUP' ? toggle(row) : <span className={own.togglePad} aria-hidden />}
            <div className={own.itemBody}>
              <span className={own.name}>{rowName(t, row)}</span>
              <span className={`${own.itemLine} ${source.sub || row.kind === 'GLOBAL' ? own.own : own.inherited}`}>{line}</span>
              <span className={own.itemSource}>
                <span>{[row.kind === 'GROUP' ? t('plv.src.global') : source.sub ? `${source.text} — ${source.sub}` : source.text, nameSub(row)].filter(Boolean).join(' · ')}</span>
                {stored(row)}
                {row.scheduled.map((item) => <ScheduledChip key={item.effectiveFrom} item={item} />)}
              </span>
            </div>
            {editable(row) ? (
              <button type="button" className={own.edit} aria-label={editLabel(row)} onClick={() => onSelect(row)} data-testid={`level-edit-${row.key}`}>
                <Pencil aria-hidden />
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );

  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="levels-tree-title" data-testid="levels-tree-card">
      <div className={own.head}>
        <div className={own.headText}>
          <h2 id="levels-tree-title" className={base.title}>{t('plv.tree.title')}</h2>
          <p className={base.desc}>{t(phone ? 'plv.tree.descPhone' : 'plv.tree.desc')}</p>
        </div>
        <label className={own.search}>
          <Search aria-hidden />
          <span className={base.srOnly}>{t('plv.search')}</span>
          <input type="search" className={own.searchInput} value={query} placeholder={t('plv.search')} onChange={(event) => onQuery(event.target.value)} data-testid="level-search" />
        </label>
      </div>
      {children}
      {phone ? <p className={own.note}>{t('plv.phoneHint')}</p> : null}
      {rows.length ? (phone ? list : table) : <p className={own.empty} role="status">{t('plv.searchEmpty', { query: query.trim() })}</p>}
      <p className={own.note}>{t('plv.legend')}</p>
      {auditFallback ? <p className={own.note} data-testid="level-audit-fallback">{t('plv.auditFallback')}</p> : null}
    </section>
  );
}
