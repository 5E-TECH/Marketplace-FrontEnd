import { Dropdown } from 'antd';
import { Ban, ChevronDown, CircleMinus, Ellipsis, Package, Plus, Printer, Search, Tag, TriangleAlert, Warehouse } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { compareCells, groupByRack, parseCell, type RackGroup } from '../../../features/skuCells/lib/cellAddress';
import { cellQuantity, isCellOccupied } from '../../../features/skuCells/lib/skuView';
import type { CellsDirectory, WarehouseCell } from '../../../features/skuCells/model/skuCellsTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import styles from '../WarehouseSkuPage.module.css';
import { Skeleton } from './common';
import { dayOf, useCellActions, useCellDescription, type CellAction } from './hooks';


interface CellsTabProps {
  directory: CellsDirectory | undefined;
  isPending: boolean;
  error: unknown;
  lastSuccessAt: number;
  onRetry: () => void;
  phone: boolean;
  selected: string | null;
  onSelect: (code: string) => void;
  onAction: (action: CellAction, cell: WarehouseCell) => void;
  onAdd: () => void;
  onPrintLabels: (codes: string[]) => void;
}

type Filter = 'all' | 'occupied' | 'free' | 'noLabel';


function CellRowMenu({ cell, fromStock, onAction }: { cell: WarehouseCell; fromStock: boolean; onAction: (action: CellAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const actions = useCellActions()(cell, fromStock);
  const label = t('skc.cell.actions', { code: cell.code });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items: actions.flatMap((action) => [
          // Nofaol qilish (dizaynda «O'chirish») — ajratuvchi chiziqdan keyin (xavfli amal alohida).
          ...(action.key === 'deactivate' || action.key === 'activate' ? [{ type: 'divider' as const }] : []),
          {
            key: action.key,
            icon: action.icon,
            danger: action.danger,
            disabled: action.disabled,
            label: action.hint ? <span className={styles.stack}><span>{action.label}</span><span className={styles.small}>{action.hint}</span></span> : action.label,
          },
        ]),
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          setOpen(false);
          window.setTimeout(() => onAction(key as CellAction));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

/** Zona: server (BE-59 `zone`), bo'lmasa manzildan. */
const zoneOf = (cell: WarehouseCell) => cell.zone ?? parseCell(cell.code)?.zone ?? null;

/** Tovar nomlari (qoldiqdan ma'lum) va qolgan SKU soni: «Simsiz quloqchinlar +1 SKU». */
function useProductLine() {
  const { t } = useTranslation();
  return (cell: WarehouseCell) => {
    const names = cell.skus.map((sku) => sku.productName).join(', ');
    const more = cell.skuCount - cell.skus.length;
    return more > 0 ? [names, t('skc.cells.moreSkus', { count: more })].filter(Boolean).join(' ') : names;
  };
}

/**
 * «Yacheykalar» (ombor-yacheykalar): ombor xaritasi va yacheykalar ro'yxati (filtr, zona, qidiruv, amallar). Dona va
 * SKU soni — BE-59 ma'lumotnomasidan; tovar nomlari — qoldiqdagi asosiy yacheykadan. Nofaol yacheyka «Nofaol» bilan.
 */
export function CellsTab({ directory, isPending, error, lastSuccessAt, onRetry, phone, selected, onSelect, onAction, onAdd, onPrintLabels }: CellsTabProps) {
  const { t } = useTranslation();
  const describe = useCellDescription();
  const productLine = useProductLine();
  const [filter, setFilter] = useState<Filter>('all');
  const [zone, setZone] = useState('');
  const [query, setQuery] = useState('');
  const cells = useMemo(() => [...(directory?.items ?? [])].sort((a, b) => compareCells(a.code, b.code)), [directory]);
  const fromStock = directory?.source === 'stock';
  // Yorliq belgisi (taklif §5) — server bersagina; bermasa yorliq holati «—», «Yorliqsiz» filtri yo'q.
  const labels = Boolean(directory?.labels);
  const zones = useMemo(() => [...new Set(cells.map(zoneOf).filter((item): item is string => Boolean(item)))].sort(), [cells]);
  const counts = {
    all: cells.length,
    occupied: cells.filter(isCellOccupied).length,
    free: cells.filter((cell) => !isCellOccupied(cell)).length,
    noLabel: labels ? cells.filter((cell) => !cell.labelPrintedAt).length : 0,
  };
  const unlabelled = labels ? cells.filter((cell) => !cell.labelPrintedAt).map((cell) => cell.code) : [];
  const visible = useMemo(() => {
    const needle = query.trim().toUpperCase();
    return cells.filter((cell) => {
      if (filter === 'occupied' && !isCellOccupied(cell)) return false;
      if (filter === 'free' && isCellOccupied(cell)) return false;
      if (filter === 'noLabel' && cell.labelPrintedAt) return false;
      if (zone && zoneOf(cell) !== zone) return false;
      return !needle || cell.code.includes(needle);
    });
  }, [cells, filter, zone, query]);

  if (!directory) {
    return (
      <>
        <section className={styles.card} aria-labelledby="skc-map-title">
          <div className={styles.cardTitle}><h2 id="skc-map-title">{t('skc.map.loadingTitle')}</h2><span className={styles.sub}>{t('skc.loading')}</span></div>
          {isPending ? <div className={styles.skeletonPanels} role="status" aria-label={t('skc.cells.loadingAria')}><span /><span /><span /></div> : null}
        </section>
        <section className={styles.card} aria-labelledby="skc-cells-title">
          <div className={styles.cardTitle}><h2 id="skc-cells-title">{t('skc.cells.title')}</h2></div>
          {isPending ? <Skeleton rows={5} label={t('skc.cells.loadingAria')} /> : <LoadError error={error} onRetry={onRetry} lastSuccessAt={lastSuccessAt} />}
        </section>
      </>
    );
  }

  const printButton = (
    <button type="button" className={styles.secondary} disabled={!cells.length} onClick={() => onPrintLabels(unlabelled)}>
      <Printer aria-hidden />{unlabelled.length ? t('skc.cells.printCount', { count: unlabelled.length }) : t('skc.cells.print')}
    </button>
  );
  const labelCell = (cell: WarehouseCell, short = false): ReactNode => {
    if (!labels) return <span className={styles.muted}>—</span>;
    if (!cell.labelPrintedAt) return <span className={styles.badge} data-tone="warning"><Tag aria-hidden />{t(short ? 'skc.cells.notPrintedShort' : 'skc.cells.notPrinted')}</span>;
    return <span className={styles.stack}><span>{t('skc.cells.printed')}</span><span className={styles.small}>{dayOf(cell.labelPrintedAt)}</span></span>;
  };
  const stateBadge = (cell: WarehouseCell) => {
    const inactive = cell.isActive ? null : <span className={styles.badge} data-tone="warning"><Ban aria-hidden />{t('skc.cell.inactive')}</span>;
    const state = isCellOccupied(cell)
      ? <span className={styles.badge} data-tone="info"><Package aria-hidden />{t('skc.cell.occupied')}</span>
      : <span className={styles.badge}><CircleMinus aria-hidden />{t('skc.cell.free')}</span>;
    return inactive && !isCellOccupied(cell) ? inactive : <>{state}{inactive}</>;
  };

  return (
    <>
      {cells.length ? (
        <section className={styles.card} aria-labelledby="skc-map-title" data-testid="cells-map">
          <div className={styles.cardTitle}>
            <h2 id="skc-map-title">{t('skc.map.title')}</h2>
            <span className={styles.sub}>{t(phone ? 'skc.map.subPhone' : 'skc.map.sub', { count: cells.length })}</span>
          </div>
          <WarehouseMap cells={cells} phone={phone} selected={selected} labels={labels} onSelect={onSelect} />
          <div className={styles.mapLegend}>
            <span><span className={`${styles.swatch} ${styles.availableColor}`} aria-hidden />{t('skc.map.legendOccupied')} <strong>{counts.occupied}</strong></span>
            <span><span className={`${styles.swatch} ${styles.freeColor}`} aria-hidden />{t('skc.map.legendFree')} <strong>{counts.free}</strong></span>
            {labels ? <span><Tag aria-hidden />{t('skc.map.legendNoLabel')} <strong>{counts.noLabel}</strong></span> : null}
          </div>
          <p className={styles.footnote}>{t(phone ? 'skc.map.notePhone' : 'skc.map.note')}</p>
          {cells.some((cell) => !parseCell(cell.code)) ? (
            <p className={styles.footnote}>{t('skc.map.unparsed', { codes: cells.filter((cell) => !parseCell(cell.code)).map((cell) => cell.code).join(', ') })}</p>
          ) : null}
        </section>
      ) : null}

      <section className={styles.card} aria-labelledby="skc-cells-title" data-testid="cells-list">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2 id="skc-cells-title">{t('skc.cells.title')}</h2>
            {phone ? <span className={styles.sub}>{t('skc.cells.count', { count: cells.length })}</span> : null}
          </div>
          {phone ? null : (
            <div className={styles.headActions}>
              {printButton}
              <button type="button" className={styles.primary} onClick={onAdd}><Plus aria-hidden />{t('skc.cells.add')}</button>
            </div>
          )}
        </div>
        {fromStock ? (
          <div className={styles.alert} role="note" data-testid="cells-server-missing">
            <TriangleAlert aria-hidden />
            <div className={styles.alertBody}>
              <p className={styles.alertTitle}>{t('skc.cells.serverMissingTitle')}</p>
              <p>{t('skc.cells.serverMissingText')}</p>
            </div>
          </div>
        ) : null}
        {phone && cells.length ? <div className={styles.actions}>{printButton}</div> : null}
        {cells.length ? (
          <div className={styles.filters}>
            <div className={styles.chips} role="group" aria-label={t('skc.cells.filterAria')}>
              {([['all', 'skc.cells.all'], ['occupied', 'skc.cells.occupied'], ['free', 'skc.cells.free'], ...(labels ? [['noLabel', 'skc.cells.noLabel']] : [])] as [Filter, 'skc.cells.all'][]).map(([key, label]) => (
                <button key={key} type="button" className={styles.chip} aria-pressed={filter === key} onClick={() => setFilter(key)}>
                  {t(label)}<span className={styles.count}>{counts[key]}</span>
                </button>
              ))}
            </div>
            <div className={styles.filterEnd}>
              <label className={styles.select}>
                {t('skc.cells.zone')}
                <select aria-label={t('skc.cells.zoneAria')} value={zone} onChange={(event) => setZone(event.target.value)}>
                  <option value="">{t('skc.cells.zoneAll')}</option>
                  {zones.map((item) => <option key={item} value={item}>{item}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </label>
              <label className={styles.search}>
                <Search aria-hidden />
                <input type="search" aria-label={t('skc.search.aria')} placeholder={t('skc.cells.searchPlaceholder')} value={query} onChange={(event) => setQuery(event.target.value)} />
              </label>
            </div>
          </div>
        ) : null}

        {!cells.length ? (
          <div className={styles.emptyBlock} data-testid="cells-empty">
            <span aria-hidden><Warehouse /></span>
            <strong>{t('skc.cells.emptyTitle')}</strong>
            <p>{t(phone ? 'skc.cells.emptyTextPhone' : 'skc.cells.emptyText')}</p>
            {phone ? null : <button type="button" className={styles.secondary} onClick={onAdd}><Plus aria-hidden />{t('skc.cells.add')}</button>}
          </div>
        ) : !visible.length ? (
          <p className={styles.columnNote}>{t('skc.cells.noMatch')}</p>
        ) : phone ? (
          <ul className={styles.cards} aria-label={t('skc.cells.listAria')}>
            {visible.map((cell) => (
              <li key={cell.code} data-selected={cell.code === selected ? '' : undefined} data-cell={cell.code}>
                <button type="button" className={styles.cardRow} onClick={() => onSelect(cell.code)}>
                  <span className={styles.line}><span className={styles.strong}>{cell.code}</span>{stateBadge(cell)}</span>
                  <span className={styles.line}>
                    {isCellOccupied(cell)
                      ? <span><strong>{productLine(cell)}</strong><span className={styles.muted}> · {t('skc.pcs', { count: cellQuantity(cell) })}</span></span>
                      : <span className={styles.muted}>{t('skc.cell.freeLower')}</span>}
                  </span>
                  <span className={styles.line}>
                    <span className={styles.small}>{describe(cell.code) ?? ''}</span>
                    {!labels ? null : cell.labelPrintedAt ? <span className={styles.small}>{t('skc.cells.labelOn', { date: dayOf(cell.labelPrintedAt) })}</span> : labelCell(cell)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="cells-table">
              <caption className={styles.visuallyHidden}>{t('skc.cells.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('skc.cells.colCell')}</th>
                  <th scope="col" className={styles.hideTablet}>{t('skc.cells.colState')}</th>
                  <th scope="col">{t('skc.cells.colProduct')}</th>
                  <th scope="col" className={styles.num}>{t('skc.cells.colQty')}</th>
                  <th scope="col">{t('skc.cells.colLabel')}</th>
                  <th scope="col" className={styles.actionsCell}><span className={styles.visuallyHidden}>{t('skc.cells.colActions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((cell) => (
                  <tr key={cell.code} data-cell={cell.code} data-clickable="" data-selected={cell.code === selected ? '' : undefined} onClick={() => onSelect(cell.code)}>
                    <td>
                      <button type="button" className={`${styles.rowButton} ${styles.stack}`} onClick={(event) => { event.stopPropagation(); onSelect(cell.code); }}>
                        <span className={styles.strong}>{cell.code}</span>
                        {describe(cell.code) ? <span className={`${styles.small} ${styles.hideTablet}`}>{describe(cell.code)}</span> : null}
                      </button>
                    </td>
                    <td className={styles.hideTablet}>{stateBadge(cell)}</td>
                    <td>
                      {isCellOccupied(cell) ? (
                        <span className={styles.stack}>
                          {cell.skus.map((sku) => <span key={sku.variantId} className={styles.strong}>{sku.productName}</span>)}
                          {cell.skuCount > cell.skus.length ? <span className={styles.strong}>{t('skc.cells.moreSkus', { count: cell.skuCount - cell.skus.length })}</span> : null}
                          {cell.skus.length ? <span className={styles.small}>{cell.skus.map((sku) => sku.barcode ?? sku.sku ?? '—').join(', ')}</span> : null}
                        </span>
                      ) : <span className={styles.muted}>—</span>}
                    </td>
                    <td className={styles.num}>{isCellOccupied(cell) ? <strong className={styles.strong}>{cellQuantity(cell)}</strong> : <span className={styles.muted}>0</span>}</td>
                    <td>{labelCell(cell)}</td>
                    <td className={styles.actionsCell}><CellRowMenu cell={cell} fromStock={fromStock} onAction={(action) => onAction(action, cell)} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {cells.length ? <p className={styles.footnote}>{t('skc.cells.footnote')}</p> : null}
      </section>
    </>
  );
}

function Tile({ cell, compact, selected, labels, onSelect }: { cell: WarehouseCell; compact: boolean; selected: boolean; labels: boolean; onSelect: (code: string) => void }) {
  const { t } = useTranslation();
  const productLine = useProductLine();
  const occupied = isCellOccupied(cell);
  const quantity = cellQuantity(cell);
  const noLabel = labels && !cell.labelPrintedAt;
  const aria = (occupied ? t('skc.map.tileOccupied', { code: cell.code, name: productLine(cell), count: quantity }) : t('skc.map.tileFree', { code: cell.code }))
    + (noLabel ? t('skc.map.tileNoLabel') : '') + (cell.isActive ? '' : t('skc.map.tileInactive'));
  return (
    <button
      type="button"
      className={`${styles.tile} ${compact ? styles.compactTile : ''}`}
      data-free={occupied ? undefined : ''}
      data-inactive={cell.isActive ? undefined : ''}
      data-selected={selected ? '' : undefined}
      data-cell={cell.code}
      aria-label={aria}
      aria-pressed={selected}
      onClick={() => onSelect(cell.code)}
    >
      <span className={styles.tileTop}>
        <span className={styles.tileCode}>{occupied ? <span className={styles.swatch} aria-hidden /> : null}{cell.code}</span>
        {noLabel ? <Tag aria-hidden /> : null}
      </span>
      {occupied ? (
        <>
          {compact ? null : <span className={styles.tileName}>{cell.skus[0]?.productName ?? t('skc.cells.moreSkus', { count: cell.skuCount })}{cell.skus.length && cell.skuCount > 1 ? ` ${t('skc.map.more', { count: cell.skuCount - 1 })}` : ''}</span>}
          <span className={styles.tileQty}>{t('skc.pcs', { count: quantity })}</span>
        </>
      ) : <span className={styles.tileFree}>{t('skc.cell.freeLower')}</span>}
    </button>
  );
}

/** Xarita: har javon — ustun, qavatlar pastdan yuqoriga (yuqori qavat tepada). Telefonda — ixcham setka, 3 ustundan. */
function WarehouseMap({ cells, phone, selected, labels, onSelect }: { cells: WarehouseCell[]; phone: boolean; selected: string | null; labels: boolean; onSelect: (code: string) => void }) {
  const { t } = useTranslation();
  const racks = groupByRack(cells);
  if (!phone) {
    return (
      <div className={styles.map}>
        {racks.map((rack) => (
          <div key={`${rack.zone}-${rack.rack}`} className={styles.rack} role="group" aria-label={t('skc.map.group', { zone: rack.zone, rack: rack.rack })}>
            <div className={styles.rackHead}><strong>{t('skc.map.zone', { zone: rack.zone })}</strong><span>{t('skc.map.rack', { rack: rack.rack })}</span></div>
            {rack.cells.map((cell) => (
              <div key={cell.code} className={styles.level}>
                <span className={styles.levelNo} aria-hidden>{parseCell(cell.code)?.level}</span>
                <Tile cell={cell} compact={false} selected={cell.code === selected} labels={labels} onSelect={onSelect} />
              </div>
            ))}
            <div className={styles.base} aria-hidden />
          </div>
        ))}
      </div>
    );
  }
  const chunks: RackGroup<WarehouseCell>[][] = [];
  for (let index = 0; index < racks.length; index += 3) chunks.push(racks.slice(index, index + 3));
  return (
    <div className={styles.stack} style={{ gap: 16 }} role="group" aria-label={t('skc.map.aria')}>
      {chunks.map((chunk) => {
        const top = Math.max(...chunk.flatMap((rack) => rack.cells.map((cell) => parseCell(cell.code)?.level ?? 0)));
        const levels = Array.from({ length: top }, (_, index) => top - index);
        const columns = `14px repeat(${chunk.length}, minmax(0, 1fr))`;
        return (
          <div key={chunk.map((rack) => `${rack.zone}${rack.rack}`).join()} className={styles.compactMap} style={{ gridTemplateColumns: columns }}>
            <span />
            {chunk.map((rack) => <span key={`${rack.zone}-${rack.rack}`} className={styles.compactHead}><strong>{t('skc.map.zone', { zone: rack.zone })}</strong>{t('skc.map.rack', { rack: rack.rack })}</span>)}
            {levels.map((level) => (
              <FragmentRow key={level} level={level}>
                {chunk.map((rack) => {
                  const cell = rack.cells.find((item) => parseCell(item.code)?.level === level);
                  return cell ? <Tile key={cell.code} cell={cell} compact selected={cell.code === selected} labels={labels} onSelect={onSelect} /> : <span key={`${rack.zone}-${rack.rack}-${level}`} />;
                })}
              </FragmentRow>
            ))}
            <span />
            {chunk.map((rack) => <span key={`base-${rack.zone}-${rack.rack}`} className={styles.base} style={{ marginLeft: 0 }} aria-hidden />)}
          </div>
        );
      })}
    </div>
  );
}

function FragmentRow({ level, children }: { level: number; children: ReactNode }) {
  return (
    <>
      <span className={styles.levelNo} style={{ alignSelf: 'center' }} aria-hidden>{level}</span>
      {children}
    </>
  );
}
