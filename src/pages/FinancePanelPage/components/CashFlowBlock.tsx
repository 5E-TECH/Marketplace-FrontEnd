import { useState } from 'react';
import { DASH, num, signed } from '../../../features/adminMetrics/lib/format';
import { rangeText } from '../../../features/adminMetrics/lib/period';
import { LoadingLine, PendingNote, SectionCard } from '../../../features/adminMetrics/ui/MetricsParts';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import type { CashFlowView, FlowDay } from '../../../features/financePanel/lib/panelView';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { BarChart, type ChartPoint, type ChartSeries } from '../../../shared/ui/Chart/BarChart';
import { ChartEmpty } from '../../../shared/ui/Chart/ChartState';
import { ChartViewToggle, type ChartView } from '../../../shared/ui/Chart/ChartViewToggle';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../FinancePanelPage.module.css';

interface CashFlowBlockProps {
  view: CashFlowView | null;
  today: string;
  /** Taklif yo'li yo'q (404) — kirim faqat Elchi o'tkazmalaridan, izoh bilan. */
  missing: boolean;
  error: unknown;
  onRetry: () => void;
}

const ddmm = (day: string) => `${day.slice(8, 10)}.${day.slice(5, 7)}`;
const ddmmyyyy = (day: string) => `${ddmm(day)}.${day.slice(0, 4)}`;
const inflowOnly = (inflow: number): Record<string, number> => ({ inflow });

/** Y o'qi va ustun ustidagi qisqa son: «1,3 mln», «252 ming». */
function useCompact() {
  const { t } = useTranslation();
  return (value: number) => {
    const abs = Math.abs(value);
    if (abs >= 1_000_000) return t('sellerHome.millions', { value: Number((value / 1_000_000).toFixed(1)) });
    if (abs >= 1000) return t('sellerHome.thousands', { value: Math.round(value / 1000) });
    return String(value);
  };
}

/**
 * «Kunlik pul oqimi» (moliya-panel №230): har kun kirim va chiqim ustunlari (komponentlar-E §23 grafigi), ko'rinish —
 * «Grafik / Jadval». Taklif API yo'q (404) — faqat Elchi o'tkazmalari (real) va «chiqimlarni server hali bermaydi».
 */
export function CashFlowBlock({ view, today, missing, error, onRetry }: CashFlowBlockProps) {
  const { t } = useTranslation();
  const compact = useCompact();
  const [mode, setMode] = useState<ChartView>('chart');

  const sub = view
    ? view.source === 'panel'
      ? t('fpn.flow.sub', { inflow: num(view.inflow), outflow: num(view.outflow ?? 0), net: signed(view.net ?? 0) })
      : t('fpn.flow.subElchi', { amount: num(view.inflow) })
    : undefined;

  let body;
  if (view) {
    const series: ChartSeries[] = view.source === 'panel'
      ? [
          { key: 'inflow', label: t('fpn.flow.inflow'), tone: 'dark', total: view.inflow },
          { key: 'outflow', label: t('fpn.flow.outflow'), tone: 'light', total: view.outflow ?? 0 },
        ]
      : [{ key: 'inflow', label: t('fpn.flow.inflow'), tone: 'dark', total: view.inflow }];
    // Juft ustunlarda (kirim va chiqim yonma-yon) son ustunlar ustiga sig'maydi — aniq sonlar maslahatda va jadvalda.
    const valueLabel = (value: number) => (view.source === 'panel' || value === 0 ? '' : compact(value));
    const byDay = new Map(view.days.map((day) => [day.day, day]));
    const points = view.days.map((day): ChartPoint => ({
      key: day.day,
      label: ddmm(day.day),
      sub: day.day === today ? t('sellerHome.today') : t(`sellerHome.dayShort${new Date(`${day.day}T00:00:00Z`).getUTCDay()}` as TranslationKey),
      values: view.source === 'panel' ? { inflow: day.inflow, outflow: day.outflow ?? 0 } : inflowOnly(day.inflow),
    }));
    const empty = view.days.every((day) => day.inflow === 0 && !day.outflow);
    const aria = `${t('fpn.flow.chartLabel')}: ${view.days.map((day) => `${ddmm(day.day)} — ${num(day.inflow)}${day.outflow === null ? '' : ` / ${num(day.outflow)}`}`).join('; ')}`;
    const tip = (point: ChartPoint) => {
      const day = byDay.get(point.key);
      if (!day) return null;
      return (
        <span className={styles.tip}>
          <strong>{ddmmyyyy(day.day)}</strong>
          {view.source === 'panel' ? (
            <>
              <span>{t('fpn.flow.tip.inflow', { amount: num(day.inflow) })}</span>
              <span>{t('fpn.flow.tip.outflow', { amount: num(day.outflow ?? 0) })}</span>
              <span>{t('fpn.flow.tip.net', { amount: signed(day.net ?? 0) })}</span>
            </>
          ) : <span>{t('fpn.flow.tip.elchi', { amount: num(day.inflow) })}</span>}
          {day.transfer?.at ? <span>{t('fpn.flow.tip.transfer', { time: tashkentClock(Date.parse(day.transfer.at)), count: day.transfer.orders })}</span> : null}
        </span>
      );
    };
    body = (
      <>
        {missing ? <PendingNote testId="fpn-flow-missing">{t('fpn.flow.missing')}</PendingNote> : null}
        {empty && mode === 'chart' ? (
          <ChartEmpty title={t('fpn.flow.empty')} text={t(view.source === 'panel' ? 'fpn.flow.emptyText' : 'fpn.flow.emptyElchi')} />
        ) : mode === 'chart' ? (
          <div className={styles.chartSlot} data-testid="fpn-flow-chart">
            <BarChart
              series={series}
              points={points}
              ariaLabel={aria}
              height={220}
              headroom={22}
              axisWidth={56}
              axisGap={10}
              barWidth={view.source === 'panel' ? 20 : 28}
              minWidth={view.days.length > 7 ? Math.max(520, view.days.length * 34) : 480}
              formatValue={valueLabel}
              formatTick={compact}
              note={t(view.source === 'panel' ? 'fpn.flow.note' : 'fpn.flow.noteElchi')}
              tooltip={tip}
              slotTestId="fpn-flow-day"
              startAtEnd
            />
          </div>
        ) : (
          <FlowTable view={view} today={today} />
        )}
      </>
    );
  } else if (error) {
    body = <LoadError error={error} onRetry={onRetry} variant="row" title={t('fpn.error.flow')} note={t('fpn.error.note')} />;
  } else {
    body = <LoadingLine />;
  }

  return (
    <SectionCard
      id="fpn-flow-title"
      title={t('fpn.flow.title')}
      sub={sub}
      action={view ? <ChartViewToggle value={mode} onChange={setMode} /> : undefined}
      className={styles.flowSlot}
      testId="fpn-flow"
    >
      {body}
    </SectionCard>
  );
}

/** Jadval: yangi kun tepada, «Jami, N kun» bilan; taklif yo'q bo'lsa — faqat Elchi o'tkazmasi ustunlari. */
function FlowTable({ view, today }: { view: CashFlowView; today: string }) {
  const { t } = useTranslation();
  const rows = [...view.days].reverse();
  const panel = view.source === 'panel';
  const cell = (value: number | null | undefined) => (value === null || value === undefined ? DASH : num(value));
  const transfer = (day: FlowDay) => (day.transfer?.at
    ? t('fpn.flow.transferAt', { time: tashkentClock(Date.parse(day.transfer.at)), count: day.transfer.orders })
    : t('fpn.flow.noTransfer'));
  return (
    <div className={shared.tableWrap}>
      <table className={shared.table} data-compact data-testid="fpn-flow-table">
        <caption>{t('fpn.flow.tableLabel', { range: rangeText(view.range.from, view.range.to) })}</caption>
        <thead>
          <tr>
            <th scope="col">{t('fpn.flow.col.day')}</th>
            <th scope="col" data-num>{t('fpn.flow.col.elchi')}</th>
            {panel ? (
              <>
                <th scope="col" data-num>{t('fpn.flow.col.otherIn')}</th>
                <th scope="col" data-num>{t('fpn.flow.col.affiliates')}</th>
                <th scope="col" data-num>{t('fpn.flow.col.wholesalers')}</th>
                <th scope="col" data-num>{t('fpn.flow.col.otherOut')}</th>
                <th scope="col" data-num>{t('fpn.flow.col.net')}</th>
              </>
            ) : null}
            <th scope="col">{t('fpn.flow.col.transfer')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((day) => (
            <tr key={day.day} data-day={day.day}>
              <td>{ddmmyyyy(day.day)}{day.day === today ? <span className={shared.muted}> · {t('sellerHome.today')}</span> : null}</td>
              <td data-num>{panel ? cell(day.row?.inflow.elchi ?? 0) : cell(day.inflow)}</td>
              {panel ? (
                <>
                  <td data-num>{cell(day.row?.inflow.other ?? 0)}</td>
                  <td data-num>{cell(day.row?.outflow.affiliatePayouts ?? 0)}</td>
                  <td data-num>{cell(day.row?.outflow.wholesalerPayouts ?? 0)}</td>
                  <td data-num>{cell(day.row?.outflow.other ?? 0)}</td>
                  <td data-num>{signed(day.net ?? 0)}</td>
                </>
              ) : null}
              <td className={shared.muted}>{transfer(day)}</td>
            </tr>
          ))}
          <tr data-total data-day="total">
            <td>{t('fpn.flow.total', { count: view.days.length })}</td>
            <td data-num>{cell(view.totals ? view.totals.inflow.elchi : view.inflow)}</td>
            {view.totals ? (
              <>
                <td data-num>{cell(view.totals.inflow.other)}</td>
                <td data-num>{cell(view.totals.outflow.affiliatePayouts)}</td>
                <td data-num>{cell(view.totals.outflow.wholesalerPayouts)}</td>
                <td data-num>{cell(view.totals.outflow.other)}</td>
                <td data-num>{signed(view.totals.net)}</td>
              </>
            ) : null}
            <td />
          </tr>
        </tbody>
      </table>
    </div>
  );
}
