import { CircleAlert, CircleCheck, Coins, Download, EllipsisVertical, Hourglass, Info } from 'lucide-react';
import {
  dayTotals,
  fullDay,
  kilograms,
  latest,
  lateWarning,
  minusFormula,
  money,
  moneyOrDash,
  openDiffFormula,
  panelKind,
  panelReason,
  shortDay,
  signed,
  transferTime,
  waitingFormula,
  type TotalsCells,
} from '../../../features/financeReconciliation/lib/reconView';
import type { CodDailyCheck, DayEntry, RemittanceDay, RemittanceItem, TariffNote } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import styles from '../FinanceReconciliationPage.module.css';
import { dayClock, orderLabel } from './reconFormat';

/** Izoh ikonkalari (dizayn): tarif — Info, FIFO — Coins, kutilmoqda — Hourglass, «mavjud»ga o'tdi — CircleCheck. */
const NOTE_ICONS = { tariff: <Info aria-hidden />, fifo: <Coins aria-hidden />, wait: <Hourglass aria-hidden />, released: <CircleCheck aria-hidden /> } as const;

interface DayPanelProps {
  entry: DayEntry;
  phone: boolean;
  tariff: TariffNote | null | undefined;
  cod: CodDailyCheck | null | undefined;
  /** Qutidagi buyurtmalar: farqli (yoki hal qilingan, qisman, kutilmoqda) posilkalar. */
  problems: readonly RemittanceItem[];
  /** Joriy sahifadagi posilkalar — kun `transferAt` i `null` bo'lsa o'tkazma vaqti shulardan. */
  pageItems: readonly RemittanceItem[];
  /** Kechikkan posilkalarning eng kattasi (kun). */
  lateDays: number | null;
  onExport: () => void;
  onActions: () => void;
}

const joinList = (items: readonly string[], locale: string) => {
  try {
    return new Intl.ListFormat(locale, { type: 'conjunction' }).format(items);
  } catch {
    return items.join(', ');
  }
};

/**
 * Tanlangan kun (moliya-sverka №3): sarlavha (farq sababi bilan), meta, «Kun eksporti», «Ochiq farq» /
 * «Kutilmoqda» / «Keyingi o'tkazmada» qutisi, «Kun jami» (tizim, o'tkazmaga kirmaganlar, Elchi, farq) va izohlar.
 * Hamma ochiq posilka kechikkan kunda — faqat kechikkan ogohlantirishi (holatlar №5); aralash kunda (farq yoki
 * kechikmagan posilka ham bor) ogohlantirish kun paneli bilan birga chiqadi.
 */
export function DayPanel({ entry, phone, tariff, cod, problems, pageItems, lateDays, onExport, onActions }: DayPanelProps) {
  const { t, locale } = useTranslation();
  const kind = panelKind(entry);
  const orders = problems.map(orderLabel);

  if (kind === 'late' && entry.kind === 'remittance') {
    return (
      <section className={styles.daySection} aria-labelledby="frc-panel-h">
        <div className={styles.panelHead}>
          <div className={styles.panelTitle}>
            <h2 id="frc-panel-h">{t('frc.panel.late', { amount: money(entry.data.lateAmount ?? 0) })}</h2>
          </div>
          {phone ? <ActionsButton onClick={onActions} /> : null}
        </div>
        <LateNote day={entry.data} lateDays={lateDays} />
      </section>
    );
  }

  let title: string;
  let meta: string[];
  let box: { tone?: 'warning' | 'neutral'; label: string; amount: number; formula: string; orders: string } | null = null;
  const notes: Array<{ key: string; icon: keyof typeof NOTE_ICONS; text: string; tone?: 'success' }> = [];
  const tariffText = tariff && tariff.center !== null && tariff.door !== null && tariff.baseWeightGrams !== null && tariff.refusalFee !== null
    ? t('frc.note.tariff', { center: money(tariff.center), door: money(tariff.door), weight: kilograms(tariff.baseWeightGrams), refusal: money(tariff.refusalFee) })
    : t('frc.note.tariffShort');
  // Qisman/kutilmoqda kunida tarif izohi yo'q (dizayn holatlar №3): u yerda gap taqsimot haqida.
  if (entry.kind === 'awaiting' || (kind !== 'partial' && kind !== 'pending')) notes.push({ key: 'tariff', icon: 'tariff', text: tariffText });

  if (entry.kind === 'awaiting') {
    const day = entry.data;
    title = t(day.missed ? 'frc.panel.missed' : 'frc.panel.awaiting', { day: shortDay(day.day), amount: money(day.expectedTotal) });
    meta = [t('frc.meta.awaiting', { day: shortDay(day.finishedOn), count: day.orders, delivered: day.delivered, refused: day.refused })];
    box = {
      tone: 'warning',
      label: t('frc.box.awaiting'),
      amount: day.expectedTotal,
      // Fakt yetishmasa backend `collected`/`elchiFee` ni null beradi — «—» (0 emas).
      formula: `${moneyOrDash(day.collected)} − ${moneyOrDash(day.elchiFee)} − ${money(day.refusalFee)}`,
      orders: t('frc.box.parcels', { count: day.orders, orders: shortDay(day.finishedOn) }),
    };
    notes.push({ key: 'held', icon: 'wait', text: t('frc.note.held', { count: day.delivered }) });
  } else {
    const day = entry.data;
    const at = transferTime(day, pageItems);
    const label = shortDay(day.day);
    const waiting = kind === 'partial' || kind === 'pending';
    if (kind === 'diff') {
      title = t('frc.panel.diff', { day: label, count: day.diffCount, reason: t(`frc.panel.reason.${panelReason(day)}`, { amount: money(Math.abs(day.openDiff)) }) });
    } else if (kind === 'partial') {
      title = t('frc.panel.partial', { day: label, amount: money(day.partialRemaining ?? 0) });
    } else if (kind === 'pending') {
      title = t('frc.panel.pending', { day: label, count: day.pendingCount });
    } else if (kind === 'resolved') {
      title = t('frc.panel.resolved', { day: label });
    } else {
      title = t('frc.panel.matched', { day: label });
    }
    const closed = kind === 'resolved' ? latest(problems.map((item) => item.resolution?.at)) : null;
    meta = [
      at ? t('frc.meta.transfer', { time: tashkentDateTime(at) }) : null,
      t('frc.meta.source'),
      cod?.alertedAt ? t('frc.meta.alert', { time: tashkentClock(Date.parse(cod.alertedAt)) }) : null,
      closed ? t('frc.meta.closed', { time: tashkentClock(Date.parse(closed)) }) : null,
    ].filter((part): part is string => Boolean(part));

    if (kind === 'diff') {
      // Formula faqat ochiq MISMATCH qatorlaridan (BE-25): o'tkazmaga kirmagan va qisman posilkalar `openDiff` ga kirmaydi.
      const formula = openDiffFormula(day, problems);
      box = {
        label: t('frc.box.open'),
        amount: day.openDiff,
        formula: formula ? minusFormula(formula.elchi, formula.system) : '',
        orders: orders.length ? t('frc.box.parcels', { count: day.diffCount, orders: orders.join(', ') }) : t('frc.box.parcelsCount', { count: day.diffCount }),
      };
    } else if (kind === 'resolved') {
      const settled = problems.reduce((sum, item) => sum + (item.diff ?? 0), 0);
      box = {
        tone: 'neutral',
        label: t('frc.box.open'),
        amount: 0,
        formula: orders.length ? t('frc.box.resolved', { amount: signed(settled), orders: orders.join(', ') }) : '',
        orders: orders.length ? t('frc.box.parcels', { count: day.resolvedCount, orders: orders.join(', ') }) : t('frc.box.parcelsCount', { count: day.resolvedCount }),
      };
    } else if (waiting) {
      const remaining = day.partialRemaining ?? Math.max(0, day.systemTotal - day.elchiTotal);
      const count = (day.partialCount ?? 0) + day.pendingCount;
      const formula = waitingFormula(day, remaining);
      box = {
        tone: 'warning',
        label: t('frc.box.next'),
        amount: remaining,
        formula: formula ? minusFormula(formula.system, formula.elchi) : '',
        orders: orders.length ? t('frc.box.parcels', { count, orders: orders.join(', ') }) : t('frc.box.parcelsCount', { count }),
      };
    }

    notes.push({ key: 'fifo', icon: 'fifo', text: t('frc.note.fifo') });
    if (waiting) notes.push({ key: 'partial', icon: 'wait', text: t('frc.note.partialOk') });
    if (day.releasedCount !== undefined) {
      notes.push(waiting && orders.length
        ? { key: 'released', icon: 'released', tone: 'success', text: t('frc.note.releasedPartial', { count: day.releasedCount, orders: joinList(orders, locale) }) }
        : { key: 'released', icon: 'released', tone: 'success', text: t('frc.note.released', { count: day.releasedCount }) });
    }
  }

  return (
    <section className={styles.daySection} aria-labelledby="frc-panel-h">
      <div className={styles.panelHead}>
        <div className={styles.panelTitle}>
          <h2 id="frc-panel-h">{title}</h2>
          {meta.length ? <p>{meta.join(' · ')}</p> : null}
        </div>
        {phone ? (
          <ActionsButton onClick={onActions} />
        ) : (
          <div className={styles.panelActions}>
            <button type="button" className={styles.button} aria-haspopup="dialog" onClick={onExport}><Download aria-hidden />{t('frc.export.button')}</button>
          </div>
        )}
      </div>
      {lateWarning(entry) && entry.kind === 'remittance' ? <LateNote day={entry.data} lateDays={lateDays} /> : null}
      <div className={styles.summary}>
        {box ? (
          <div className={styles.box} data-tone={box.tone}>
            <div className={styles.boxMain}>
              <span className={styles.boxLabel}>{box.label}</span>
              <span className={styles.boxAmount}>{box.tone === 'warning' ? money(box.amount) : signed(box.amount)}<small>&nbsp;{t('frc.som')}</small></span>
              {box.formula ? <span className={styles.boxFormula}>{box.formula}</span> : null}
            </div>
            <span className={styles.boxOrders}>{box.orders}</span>
          </div>
        ) : null}
        <DayTotals entry={entry} phone={phone} transferAt={entry.kind === 'remittance' ? transferTime(entry.data, pageItems) : null} />
      </div>
      <div className={styles.notes}>
        {notes.map((note) => (
          <p key={note.key} data-tone={note.tone}>{NOTE_ICONS[note.icon]}<span>{note.text}</span></p>
        ))}
      </div>
    </section>
  );
}

/** Kechikkan ogohlantirishi (holatlar №5): «N posilka puli K kundan beri kelmagan — summa» va keyingi qadam. */
function LateNote({ day, lateDays }: { day: RemittanceDay; lateDays: number | null }) {
  const { t } = useTranslation();
  return (
    <div className={styles.note} data-tone="danger" role="alert">
      <CircleAlert aria-hidden />
      <div>
        <p>{t('frc.meta.late', { count: day.lateCount ?? 0, days: lateDays ?? 2, amount: money(day.lateAmount ?? 0) })}</p>
        <p>{t('frc.meta.lateAction')}</p>
      </div>
    </div>
  );
}

function ActionsButton({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation();
  return (
    <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('frc.panel.actions')} title={t('frc.panel.actions')} onClick={onClick}>
      <EllipsisVertical aria-hidden />
    </button>
  );
}

type Cell = { value: string; tone?: 'danger'; sub?: string };
type TotalRow = { key: string; title: string; sub: string; cells: [Cell, Cell, Cell, Cell] };

const dash: Cell = { value: '—' };
const plain = (value: number | null | undefined): Cell => (value === null || value === undefined ? dash : { value: money(value) });
const delta = (value: number | null): Cell => (value === null ? dash : value === 0 ? { value: '0' } : { value: signed(value), tone: 'danger' });
const cells = (values: TotalsCells): [Cell, Cell, Cell, Cell] => [plain(values[0]), plain(values[1]), plain(values[2]), plain(values[3])];

/** «Kun jami, so‘m» (TC3): tizim hisobi, Elchi hisobi va farq (Elchi − tizim). */
function DayTotals({ entry, phone, transferAt }: { entry: DayEntry; phone: boolean; transferAt: string | null }) {
  const { t } = useTranslation();
  const rows: TotalRow[] = entry.kind === 'awaiting'
    ? [
      { key: 'system', title: t('frc.totals.system'), sub: t('frc.totals.systemSub'), cells: [plain(entry.data.collected), plain(entry.data.elchiFee), plain(entry.data.refusalFee), plain(entry.data.expectedTotal)] },
      { key: 'elchi', title: t('frc.totals.elchi'), sub: t('frc.totals.elchiNone'), cells: [dash, dash, dash, dash] },
      { key: 'diff', title: t('frc.totals.diff'), sub: t('frc.totals.diffLater'), cells: [dash, dash, dash, dash] },
    ]
    : remittanceRows(entry.data, transferAt, t);

  const heads = [t('frc.totals.collected'), t('frc.totals.fee'), t('frc.totals.refusal'), t('frc.totals.transfer')];

  if (phone) {
    return (
      <div className={styles.totals}>
        <p className={styles.caption}>{t('frc.totals.title')}</p>
        <ul className={styles.totalCards} aria-label={t('frc.totals.aria')}>
          {rows.map((row) => (
            <li key={row.key} className={styles.totalCard}>
              <span className={styles.stack}>
                <span className={styles.totalCardTitle}>{row.title}</span>
                <span className={styles.stackSub}>{row.sub}</span>
              </span>
              <dl className={styles.grid}>
                {row.cells.map((cell, index) => (
                  <div key={heads[index]}>
                    <dt>{heads[index]}</dt>
                    <dd>{cell.tone ? <span className={styles.dangerText}>{cell.value}</span> : cell.value}{cell.sub ? <small>{cell.sub}</small> : null}</dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  return (
    <div className={styles.totals}>
      <table className={styles.table}>
        <caption className={styles.caption}>{t('frc.totals.title')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('frc.totals.account')}</th>
            {heads.map((head) => <th key={head} scope="col" className={styles.right}>{head}</th>)}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                <span className={styles.stack}>
                  <span className={styles.stackMain}>{row.title}</span>
                  <span className={styles.stackSub}>{row.sub}</span>
                </span>
              </th>
              {row.cells.map((cell, index) => (
                <td key={heads[index]} className={styles.right}>
                  {cell.sub ? (
                    <span className={styles.stackEnd}>
                      <span className={cell.tone ? styles.dangerText : styles.stackMain}>{cell.value}</span>
                      <span className={styles.stackSub}>{cell.sub}</span>
                    </span>
                  ) : cell.tone ? <span className={styles.dangerText}>{cell.value}</span> : cell.value}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function remittanceRows(day: RemittanceDay, transferAt: string | null, t: ReturnType<typeof useTranslation>['t']): TotalRow[] {
  const totals = dayTotals(day);
  const transferDiff = totals.diff[3];
  // O'tkazma farqi faqat kutilayotgan qismdan bo'lsa (qisman, ochiq farq yo'q) — qizil emas, «kutilmoqda».
  const transfer: Cell = transferDiff !== null && transferDiff !== 0 && totals.transferPending
    ? { value: signed(transferDiff), sub: t('frc.totals.pendingMark') }
    : delta(transferDiff);
  return [
    {
      key: 'system',
      title: t('frc.totals.system'),
      sub: t(totals.notIncluded ? 'frc.totals.systemSubIncluded' : 'frc.totals.systemSub'),
      cells: cells(totals.system),
    },
    ...(totals.notIncluded ? [{
      key: 'notIncluded',
      title: t('frc.totals.notIncluded', { count: totals.notIncluded.count }),
      sub: t('frc.totals.notIncludedSub'),
      cells: cells(totals.notIncluded.cells),
    }] : []),
    {
      key: 'elchi',
      title: t('frc.totals.elchi'),
      sub: transferAt ? t('frc.totals.elchiSub', { time: dayClock(transferAt) }) : fullDay(day.day),
      cells: cells(totals.elchi),
    },
    {
      key: 'diff',
      title: t('frc.totals.diff'),
      sub: t('frc.totals.diffSub'),
      cells: [delta(totals.diff[0]), delta(totals.diff[1]), delta(totals.diff[2]), transfer],
    },
  ];
}
