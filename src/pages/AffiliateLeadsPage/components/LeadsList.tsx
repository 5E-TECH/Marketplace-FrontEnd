import { ChevronDown, ChevronRight } from 'lucide-react';
import type { KeyboardEvent, ReactNode } from 'react';
import { dayLabel, clockOf, leadNote, orderNote } from '../../../features/affiliateLeads/lib/leadView';
import type { SellerLead } from '../../../features/affiliateLeads/model/sellerLeadsTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LeadBadge, LeadStatusCell, MoneyCell, OrderBadge, OrderCell } from './LeadCells';
import { leadLabel, noteText } from './leadFormat';
import styles from '../AffiliateLeadsPage.module.css';

interface ListProps {
  items: readonly SellerLead[];
  today: string;
  now: number;
  fresh: ReadonlySet<string>;
  selected: string | null;
  onOpen: (lead: SellerLead) => void;
}

/** Mijoz: «****4567»; tekshiruvdagi arizada — «yashirin». */
function Customer({ lead }: { lead: SellerLead }) {
  const { t } = useTranslation();
  if (lead.underReview) return <span>{t('sl.customer.hidden')}</span>;
  return <span className={styles.phone}>{lead.phoneLast4 || '—'}</span>;
}

/** Keldi: «14:32 / bugun» yoki «19:26 / 13.01.2027». */
function Came({ iso, today }: { iso: string; today: string }) {
  const { t } = useTranslation();
  const day = dayLabel(iso, today);
  return (
    <span className={styles.when}>
      <strong>{clockOf(iso)}</strong>
      <span className={styles.muted}>{day.today ? t('sl.today') : day.date}</span>
    </span>
  );
}

/**
 * Jadval (sotuvchi-lidlar): Keldi · Lid · Sahifa · sub1 · Mijoz · Lid holati · Buyurtma · Haq · ›. Planshetda
 * (container < 920) Keldi, sub1 va Mijoz yashirinadi: vaqt «Lid» ostida, sub1 — «Sahifa» ostida.
 */
export function LeadsTable({ items, today, now, fresh, selected, onOpen }: ListProps) {
  const { t } = useTranslation();
  const open = (lead: SellerLead) => {
    if (!lead.underReview) onOpen(lead);
  };
  const onKey = (event: KeyboardEvent, lead: SellerLead) => {
    if (event.key === 'Enter') open(lead);
  };
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption>{t('sl.table.caption')}</caption>
        <thead>
          <tr>
            <th data-col="came" scope="col">{t('sl.col.came')}</th>
            <th scope="col">{t('sl.col.lead')}</th>
            <th scope="col">{t('sl.col.page')}</th>
            <th data-col="sub1" scope="col">sub1</th>
            <th data-col="customer" scope="col">{t('sl.col.customer')}</th>
            <th scope="col">{t('sl.col.status')}</th>
            <th scope="col">{t('sl.col.order')}</th>
            <th scope="col" data-align="right">{t('sl.col.fee')}</th>
            <th scope="col"><span className={styles.visuallyHidden}>{t('sl.col.open')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((lead) => {
            const label = leadLabel(lead);
            const day = dayLabel(lead.createdAt, today);
            return (
              <tr
                key={lead.id}
                data-testid="lead-row"
                data-fresh={fresh.has(lead.id) || undefined}
                data-review={lead.underReview || undefined}
                aria-selected={selected === lead.id}
                onClick={() => open(lead)}
              >
                <td data-col="came"><Came iso={lead.createdAt} today={today} /></td>
                <td>
                  {lead.underReview ? <span className={styles.dash}>—</span> : (
                    <button type="button" className={styles.leadLink} onClick={(event) => { event.stopPropagation(); open(lead); }} onKeyDown={(event) => onKey(event, lead)}>
                      {label}
                    </button>
                  )}
                  {lead.source === 'API' ? <span className={styles.apiMark}>API</span> : null}
                  <span className={`${styles.tabletOnly} ${styles.muted}`}>{clockOf(lead.createdAt)} · {day.today ? t('sl.today') : day.date}</span>
                </td>
                <td>
                  <span className={styles.chip}>{lead.streamCode || '—'}</span>
                  <span className={`${styles.tabletOnly} ${styles.muted}`}>{lead.subs[0] ?? t('sl.noSub')}</span>
                </td>
                <td data-col="sub1">{lead.subs[0] ? <span className={styles.sub}>{lead.subs[0]}</span> : <span className={styles.dash}>—</span>}</td>
                <td data-col="customer"><Customer lead={lead} /></td>
                <td><LeadStatusCell lead={lead} today={today} now={now} /></td>
                <td><OrderCell lead={lead} today={today} /></td>
                <td data-align="right"><MoneyCell lead={lead} /></td>
                <td>
                  {lead.underReview ? null : (
                    <button type="button" className={styles.open} aria-label={t('sl.openLead', { lead: label })} onClick={(event) => { event.stopPropagation(); open(lead); }}>
                      <ChevronRight aria-hidden />
                    </button>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon (sotuvchi-lidlar.mobil): lid kartasi — raqam va holat, izoh, buyurtma, sahifa · sub1 · vaqt va haq. */
export function LeadCards({ items, today, now, fresh, onOpen, more }: Omit<ListProps, 'selected'> & { more: ReactNode }) {
  const { t } = useTranslation();
  return (
    <>
      <ul className={styles.cards} aria-label={t('sl.table.caption')}>
        {items.map((lead) => {
          const label = leadLabel(lead);
          const note = noteText(t, leadNote(lead, today, now));
          const order = noteText(t, orderNote(lead, today));
          const day = dayLabel(lead.createdAt, today);
          const when = day.today ? t('sl.note.today', { time: clockOf(lead.createdAt) }) : t('sl.note.date', { date: day.date.slice(0, 5), time: clockOf(lead.createdAt) });
          const meta = [lead.streamCode, lead.subs[0] ?? t('sl.noSub'), when].join(' · ');
          return (
            <li key={lead.id}>
              <button
                type="button"
                className={styles.cardLink}
                data-testid="lead-card"
                data-fresh={fresh.has(lead.id) || undefined}
                data-review={lead.underReview || undefined}
                aria-label={lead.underReview ? undefined : t('sl.card.open', { lead: label, status: t(`status.lead.${lead.status}`) })}
                onClick={() => (lead.underReview ? undefined : onOpen(lead))}
              >
                <span className={styles.cardTop}>
                  <strong>{lead.underReview ? t('sl.review.card') : label}{lead.source === 'API' ? <span className={styles.apiMark}>API</span> : null}</strong>
                  <LeadBadge lead={lead} />
                </span>
                {lead.orderStatus ? (
                  <span className={styles.cardOrder}>
                    {t('sl.card.order')}
                    <OrderBadge status={lead.orderStatus} />
                    {order ? <span>{order}</span> : null}
                  </span>
                ) : note ? <span className={styles.cardNote}>{note}</span> : null}
                <span className={styles.cardFoot}>
                  <span>{lead.underReview ? `${lead.streamCode} · ${t('sl.customer.hidden')} · ${when}` : meta}</span>
                  <MoneyCell lead={lead} compact />
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {more}
    </>
  );
}

/** Telefon: «Yana 10 ta lid» va «10 / 62 ta lid ko‘rsatildi». */
export function MoreButton({ shown, total, step, onMore, loading }: { shown: number; total: number; step: number; onMore: () => void; loading: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.more}>
      {shown < total ? (
        <button type="button" className={styles.moreButton} onClick={onMore} disabled={loading}>
          <ChevronDown aria-hidden />
          {t('sl.more', { count: Math.min(step, total - shown) })}
        </button>
      ) : null}
      <p className={styles.moreCount} role="status">{t('sl.shown', { shown, total })}</p>
    </div>
  );
}
