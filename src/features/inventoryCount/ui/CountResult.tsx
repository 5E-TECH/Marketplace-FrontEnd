import { App } from 'antd';
import { Ban, CircleAlert, CircleCheck, FileText, TriangleAlert } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { isoToDots } from '../../../shared/ui/DateInput/dateInput';
import { isMissingRoute } from '../../skuCells/api/skuCellsApi';
import { downloadCountResult } from '../api/inventoryCountApi';
import { correctionOf, formatPercent, lineDifference, signed } from '../lib/countDifference';
import type { CountLine, InventoryCount } from '../model/inventoryCountTypes';
import styles from './InventoryCount.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

interface Group {
  key: string;
  name: string;
  lines: CountLine[];
  net: number;
}

/** Hujjat №286 «Optovik tovari bo‘yicha farq»: optovik bo‘yicha guruh, ichida yacheyka tartibida. */
function groupByWholesaler(lines: readonly CountLine[], fallback: string): Group[] {
  const groups = new Map<string, Group>();
  for (const line of lines) {
    const key = line.wholesalerId ?? line.wholesalerName ?? '';
    const group = groups.get(key) ?? { key, name: line.wholesalerName ?? fallback, lines: [], net: 0 };
    group.lines.push(line);
    group.net += lineDifference(line)?.difference ?? 0;
    groups.set(key, group);
  }
  const byCell = (a: CountLine, b: CountLine) => (a.cell ?? '~').localeCompare(b.cell ?? '~') || a.productName.localeCompare(b.productName);
  return [...groups.values()].map((group) => ({ ...group, lines: group.lines.sort(byCell) })).sort((a, b) => a.name.localeCompare(b.name));
}

function Banner({ tone, icon, title, children, testId }: { tone: 'danger' | 'warning' | 'success' | 'neutral'; icon: ReactNode; title: string; children?: ReactNode; testId: string }) {
  return (
    <div className={styles.banner} data-tone={tone} role="note" data-testid={testId}>
      <div className={styles.bannerBody}>
        {icon}
        <div>
          <p className={styles.bannerTitle}>{title}</p>
          {children ? <p>{children}</p> : null}
        </div>
      </div>
    </div>
  );
}

/** Holat bo‘yicha ogohlantirish: farq > 0,5% (qizil), tasdiq kutilmoqda, tasdiqlandi, farqsiz, bekor qilingan. */
function ResultBanner({ count, t, percent }: { count: InventoryCount; t: Translate; percent: string }) {
  const { summary } = count;
  if (count.status === 'REVIEW' && summary.overThreshold) {
    return <Banner tone="danger" icon={<CircleAlert aria-hidden />} title={t('ivc.result.overTitle', { percent })} testId="count-over">{t('ivc.result.overText')}</Banner>;
  }
  if (count.status === 'REVIEW') {
    return (
      <Banner tone="warning" icon={<TriangleAlert aria-hidden />} title={t('ivc.result.reviewTitle')} testId="count-review">
        {t('ivc.result.reviewText', { percent })}{summary.overLines ? ` ${t('ivc.result.reviewLinesOver')}` : ''}
      </Banner>
    );
  }
  if (count.status === 'COMPLETED' && count.approvedAt) {
    return (
      <Banner tone="success" icon={<CircleCheck aria-hidden />} title={t('ivc.result.approvedTitle')} testId="count-approved">
        {t('ivc.result.approvedText', { name: count.approvedBy?.name ?? '—', date: tashkentDateTime(count.approvedAt), comment: count.approvalComment ?? '' })}
      </Banner>
    );
  }
  if (count.status === 'COMPLETED') {
    return <Banner tone="success" icon={<CircleCheck aria-hidden />} title={t('ivc.result.equalTitle')} testId="count-equal">{t('ivc.result.equalText')}</Banner>;
  }
  if (count.status === 'CANCELLED') {
    return <Banner tone="neutral" icon={<Ban aria-hidden />} title={t('ivc.result.cancelledTitle')} testId="count-cancelled">{count.cancelReason}</Banner>;
  }
  return null;
}

/** Tuzatish ustuni: tasdiq kutilmoqda — taklif «49 → 48 (−1)», tasdiqlangan — «Tuzatildi». */
function Correction({ count, line, t }: { count: InventoryCount; line: CountLine; t: Translate }) {
  const correction = correctionOf(line);
  if (!correction) return <span className={styles.muted}>{t('ivc.result.noFix')}</span>;
  if (line.adjustedAt) return <Badge tone="success" icon={CircleCheck}>{t('ivc.result.fixed')}</Badge>;
  if (count.status !== 'REVIEW') return <span className={styles.muted}>{t('ivc.result.noFix')}</span>;
  return (
    <span className={styles.stack} data-testid="correction">
      <span className={styles.strong}>{t('ivc.result.proposalValue', { from: correction.from, to: correction.to, delta: signed(correction.delta) })}</span>
      <span className={styles.sub}>{t('ivc.result.proposalLabel')}</span>
    </span>
  );
}

interface CountResultProps {
  count: InventoryCount;
  phone: boolean;
  /** Admin: «Farqni tasdiqlash» va hokazo — jadval sarlavhasi yonida. */
  actions?: ReactNode;
}

/**
 * Inventarizatsiya natijasi (ombor-inventarizatsiya «farq > 0,5%», «yakunlandi»; hujjat-inventarizatsiya №286):
 * tizimda / sanaldi / farq, OMB-7 ogohlantirishi, optovik bo‘yicha farq jadvali va server PDF i.
 */
export function CountResult({ count, phone, actions }: CountResultProps) {
  const { t, language } = useTranslation();
  const { notification } = App.useApp();
  const [onlyDiff, setOnlyDiff] = useState(count.status === 'REVIEW');
  const [downloading, setDownloading] = useState(false);
  const { summary } = count;
  const percentText = summary.percent === null ? '—' : formatPercent(summary.percent, language, summary.overThreshold);
  const groups = useMemo(() => {
    const lines = onlyDiff ? count.lines.filter((line) => (lineDifference(line)?.difference ?? 0) !== 0) : count.lines;
    return groupByWholesaler(lines, t('ivc.result.noWholesaler'));
  }, [count.lines, onlyDiff, t]);
  const finished = count.status === 'REVIEW' || count.status === 'COMPLETED';

  const download = async () => {
    setDownloading(true);
    try {
      await downloadCountResult(count);
    } catch (error) {
      if (isMissingRoute(error)) notification.warning({ title: t('ivc.result.pdfMissing'), placement: phone ? 'top' : 'bottomRight' });
      else notification.error({ title: t('ivc.result.pdfError'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' });
    } finally {
      setDownloading(false);
    }
  };

  const percentCell = (line: CountLine) => {
    const diff = lineDifference(line);
    if (!diff) return <span className={styles.muted}>—</span>;
    const text = diff.percent === null ? '—' : formatPercent(diff.percent, language, diff.over);
    return <span className={diff.over ? styles.danger : undefined} data-over={diff.over || undefined}>{text}</span>;
  };
  const differenceCell = (line: CountLine) => {
    const diff = lineDifference(line);
    if (!diff) return <span className={styles.muted}>—</span>;
    return <span className={diff.difference < 0 ? styles.danger : diff.difference > 0 ? styles.warn : undefined}>{signed(diff.difference)}</span>;
  };
  const groupLabel = (group: Group) =>
    [group.name, t('ivc.result.groupItems', { count: group.lines.length }), group.net ? t('ivc.result.groupDiff', { value: signed(group.net) }) : null].filter(Boolean).join(' · ');

  const kpis: { key: string; label: string; value: string; sub: string; tone?: 'danger' | 'warning' }[] = [
    { key: 'expected', label: t('ivc.result.expected'), value: String(summary.expectedTotal), sub: t('ivc.skus', { count: summary.lines }) },
    { key: 'counted', label: t('ivc.result.counted'), value: String(summary.countedTotal), sub: t('ivc.progressValue', { counted: summary.counted, lines: summary.lines }) },
    {
      key: 'difference', label: t('ivc.result.difference'), value: signed(summary.netDifference),
      tone: summary.differenceLines ? (summary.overThreshold ? 'danger' : 'warning') : undefined,
      sub: summary.differenceLines ? t('ivc.result.differenceSub', { count: summary.differenceLines }) : t('ivc.result.noDifferenceSub'),
    },
    { key: 'percent', label: t('ivc.result.percent'), value: percentText, tone: summary.overThreshold ? 'danger' : undefined, sub: t('ivc.result.percentSub') },
  ];

  return (
    <>
      <ResultBanner count={count} t={t} percent={percentText} />
      {finished ? (
        <div className={styles.kpis} data-testid="count-kpis">
          {kpis.map((kpi) => (
            <div key={kpi.key} className={styles.kpi} data-kpi={kpi.key}>
              <span className={styles.kpiLabel}>{kpi.label}</span>
              <span className={styles.kpiValue} data-tone={kpi.tone}>{kpi.value}{kpi.key === 'percent' ? null : <span> {t('inb.unit')}</span>}</span>
              <span className={styles.kpiSub}>{kpi.sub}</span>
            </div>
          ))}
        </div>
      ) : null}
      <section className={styles.card} data-testid="count-result">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2>{t('ivc.result.title')}</h2>
            <span>{t('ivc.result.sub', { number: count.number, date: isoToDots(count.plannedFor), count: summary.lines })}</span>
          </div>
          <div className={styles.headActions}>
            {finished ? (
              <button type="button" className={styles.secondary} disabled={downloading} onClick={() => void download()} data-testid="count-pdf">
                <FileText aria-hidden />{t('ivc.result.pdf')}
              </button>
            ) : null}
            {actions}
          </div>
        </div>
        {finished ? (
          <div className={styles.chips} role="tablist" aria-label={t('ivc.result.filterAria')}>
            {([false, true] as const).map((value) => (
              <button key={String(value)} type="button" role="tab" className={styles.chip} aria-selected={onlyDiff === value} onClick={() => setOnlyDiff(value)}>
                {t(value ? 'ivc.result.withDiff' : 'ivc.result.all')}
                <span className={styles.count}>{value ? summary.differenceLines : summary.lines}</span>
              </button>
            ))}
          </div>
        ) : null}
        {!groups.length ? <p className={styles.empty}>{t('ivc.result.empty')}</p> : phone ? (
          <div>
            {groups.map((group) => (
              <div key={group.key}>
                <p className={styles.groupTitle}>{groupLabel(group)}</p>
                <ul className={styles.cards}>
                  {group.lines.map((line) => {
                    const diff = lineDifference(line);
                    return (
                      <li key={line.variantId} data-line={line.sku ?? line.variantId} data-over={diff?.over || undefined}>
                        <div className={styles.cardRow}>
                          <span className={styles.stack}>
                            <span className={styles.strong}>{line.productName}</span>
                            <span className={styles.sub}>{[line.sku, line.cell].filter(Boolean).join(' · ')}</span>
                          </span>
                          {percentCell(line)}
                        </div>
                        <div className={styles.numbers}>
                          <span>{t('ivc.result.expected')}<strong>{line.expected ?? '—'}</strong></span>
                          <span>{t('ivc.result.counted')}<strong>{line.counted ?? '—'}</strong></span>
                          <span>{t('ivc.result.difference')}<strong data-tone={diff && diff.difference < 0 ? 'danger' : diff && diff.difference > 0 ? 'warning' : undefined}>{diff ? signed(diff.difference) : '—'}</strong></span>
                        </div>
                        {correctionOf(line) ? <Correction count={count} line={line} t={t} /> : null}
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))}
          </div>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table} data-testid="count-lines">
              <thead>
                <tr>
                  <th>{t('ivc.col.product')}</th>
                  <th>{t('ivc.col.cell')}</th>
                  <th className={styles.num}>{t('ivc.result.expected')}</th>
                  <th className={styles.num}>{t('ivc.result.counted')}</th>
                  <th className={styles.num}>{t('ivc.col.difference')}</th>
                  <th className={styles.num}>{t('ivc.col.percent')}</th>
                  <th>{t('ivc.result.fix')}</th>
                </tr>
              </thead>
              {groups.map((group) => (
                <tbody key={group.key}>
                  <tr data-group>
                    <td colSpan={7}>{groupLabel(group)}</td>
                  </tr>
                  {group.lines.map((line) => (
                    <tr key={line.variantId} data-line={line.sku ?? line.variantId} data-over={lineDifference(line)?.over || undefined}>
                      <td>
                        <span className={styles.stack}>
                          <span className={styles.strong}>{line.productName}</span>
                          <span className={styles.sub}>{[line.sku, line.barcode].filter(Boolean).join(' · ') || '—'}</span>
                        </span>
                      </td>
                      <td>{line.cell ?? '—'}</td>
                      <td className={styles.num}>{line.expected ?? '—'}</td>
                      <td className={styles.num}>{line.counted ?? '—'}</td>
                      <td className={styles.num}>{differenceCell(line)}</td>
                      <td className={styles.num}>{percentCell(line)}</td>
                      <td><Correction count={count} line={line} t={t} /></td>
                    </tr>
                  ))}
                </tbody>
              ))}
            </table>
          </div>
        )}
        <p className={styles.meta}>
          {count.finishedAt ? <span>{t('ivc.result.counter', { name: count.finishedBy?.name ?? count.startedBy?.name ?? '—', date: tashkentDateTime(count.finishedAt) })}</span> : null}
          {count.approvedAt ? <span>{t('ivc.result.approver', { name: count.approvedBy?.name ?? '—', date: tashkentDateTime(count.approvedAt) })}</span> : null}
        </p>
      </section>
    </>
  );
}
