import { ChevronRight, Info, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { AdminLeadCard } from '../../../features/adminLeads/model/adminLeadTypes';
import type { LeadStatus } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import type { CallView } from '../model/callView';
import styles from '../SupervisorRecordingsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

interface LeadPanelProps {
  view: CallView;
  card: AdminLeadCard | null;
  loading: boolean;
  failed: boolean;
  leadHref: string;
}

const clock = (value: string | number | null | undefined) => {
  const time = typeof value === 'number' ? value : value ? Date.parse(value) : Number.NaN;
  return Number.isNaN(time) ? '—' : tashkentClock(time);
};

/** Shu qo'ng'iroqqa tegishli urinish (`attempts[].call.id`): izoh va natija shundan. */
function attemptOf(card: AdminLeadCard | null, callId: string) {
  return card?.attempts?.find((attempt) => attempt.call?.id === callId) ?? null;
}

function Skeleton() {
  return <><span className={styles.bone} /><span className={styles.bone} /><span className={styles.bone} /></>;
}

/**
 * «Lid va buyurtma» (nazoratchi-yozuvlar): mijoz va viloyat, telefon yashirin (nazoratchiga), manba (sahifa kodi va
 * sotuvchi), mahsulot, shu qo'ng'iroq natijasi, manzil, izoh va mijozga aytiladigan summa — operator to'g'ri summa
 * aytganini yozuvdan tekshirish uchun.
 */
export function LeadOrderCard({ view, card, loading, failed, leadHref, phoneNote }: LeadPanelProps & { phoneNote?: string }) {
  const { t } = useTranslation();
  const { call } = view;
  const attempt = attemptOf(card, call.id);
  const outcome = call.outcome ?? attempt?.outcome ?? null;
  const address = card?.address ?? null;
  const code = card?.stream?.code ?? null;
  const seller = card?.affiliateName ?? card?.stream?.affiliateName ?? null;
  const price = card?.price ?? null;
  const sum = (amount: number) => t('nrec.sum', { amount: formatMoneyNbsp(amount) });

  const rows: Array<[string, ReactNode, ReactNode?]> = card ? [
    [t('nrec.l.customer'), [card.customerName || call.customerName, address?.regionName].filter(Boolean).join(' · '), t('nrec.l.fromForm')],
    [t('nrec.l.phone'), <span className={styles.hidden}><Lock aria-hidden />{phoneNote ?? t('nrec.l.phoneHidden')}</span>],
    [
      t('nrec.l.source'),
      <span className={styles.withCode}>{t(`nrec.l.source.${card.source}`)}{code ? <span className={styles.code}>{code}</span> : null}</span>,
      [seller, t('nrec.l.applied', { time: clock(card.createdAt) })].filter(Boolean).join(' · '),
    ],
    [t('nrec.l.product'), card.product?.name || call.productName || '—'],
    [t('nrec.l.result'), outcome ? t(`opw.outcome.${outcome}`) : <span className={styles.factsNote}>{t('nrec.l.resultNone')}</span>],
    [t('nrec.l.address'), address ? [address.districtName || address.regionName, address.addressLine, t(`nrec.l.where.${address.whereDeliver}`)].filter(Boolean).join(' · ') : '—'],
    ...(attempt?.comment ? [[t('nrec.l.comment'), `«${attempt.comment}»`] as [string, ReactNode]] : []),
  ] : [];

  return (
    <section className={styles.card} aria-labelledby="call-lead-title" data-testid="call-lead">
      <div className={styles.cardHead}>
        <h2 id="call-lead-title" className={styles.cardTitle}>{t('nrec.l.title')}</h2>
        <Link to={leadHref} className={styles.headLink}>{t('nrec.l.card')}<ChevronRight aria-hidden /></Link>
      </div>
      {card ? (
        <>
          <dl className={styles.facts} data-narrow>
            {rows.map(([term, value, sub]) => (
              <div key={term}>
                <dt>{term}</dt>
                <dd>{value}{sub ? <small>{sub}</small> : null}</dd>
              </div>
            ))}
          </dl>
          {price ? (
            <div className={styles.money}>
              <p className={styles.moneyTitle}>{t('nrec.l.money')}</p>
              <dl className={styles.facts}>
                <div><dt>{t('nrec.l.goods')}</dt><dd>{sum(price.subtotal)}</dd></div>
                <div><dt>{t(`nrec.l.delivery.${price.whereDeliver}`)}</dt><dd>{sum(price.deliveryFee)}</dd></div>
                <div><dt>{t('nrec.l.total')}</dt><dd>{sum(price.totalAmount)}</dd></div>
              </dl>
            </div>
          ) : null}
          {price ? <p className={styles.note}><Info aria-hidden /><span>{t('nrec.l.moneyNote')}</span></p> : null}
        </>
      ) : loading ? <Skeleton /> : <p className={styles.muted}>{failed ? t('nrec.l.failed') : '—'}</p>}
      {/* Telefon (holatlar 17): «Lid kartasi ›» kartaning pastida. */}
      <Link to={leadHref} className={styles.footLink}>{t('nrec.l.card')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

interface HistoryItem {
  at: number;
  title: string;
  sub?: string | null;
  badge?: LeadStatus | null;
}

/**
 * Lid tarixi: keldi (sahifa kodi), bron, urinishlar (suhbat davomiyligi, «shu yozuv»), buyurtma yaratildi. Urinish —
 * backend tarixidagi «Bronda → …» o'tishi; `attempts` tartibi bilan juftlanadi.
 */
function historyItems(t: Translate, card: AdminLeadCard, callId: string): HistoryItem[] {
  const attempts = card.attempts ?? [];
  const items: HistoryItem[] = [];
  let index = 0;
  for (const entry of card.history ?? []) {
    const at = Date.parse(entry.at);
    if (entry.fromStatus === null || entry.fromStatus === undefined) {
      const code = card.stream?.code;
      items.push({ at, title: t('nrec.h.created'), sub: code ? t('nrec.h.page', { code }) : null, badge: 'NEW' });
    } else if (entry.toStatus === 'BOOKED') {
      items.push({ at, title: t('nrec.h.booked'), sub: entry.actor, badge: 'BOOKED' });
    } else if (entry.fromStatus === 'BOOKED') {
      const attempt = attempts[index];
      index += 1;
      const seconds = attempt?.call?.durationSeconds ?? null;
      const parts = [
        seconds ? t('nrec.h.talk', { time: formatAudioTime(seconds) }) : attempt ? t(`opw.outcome.${attempt.outcome}`) : null,
        attempt?.call?.id === callId ? t('nrec.h.thisCall') : null,
      ];
      // Tasdiqlangan urinish belgisi «Buyurtma yaratildi» qatorida turadi.
      const ordered = entry.toStatus === 'CONFIRMED' && Boolean(card.order);
      // Urinish vaqti — qo'ng'iroq boshlangan payt (natija kiritilgan emas): «13:51 · 1-urinish».
      const started = attempt?.call?.startedAt ? Date.parse(attempt.call.startedAt) : Number.NaN;
      items.push({ at: Number.isNaN(started) ? at : started, title: t('nrec.h.attempt', { number: index }), sub: parts.filter(Boolean).join(' · '), badge: ordered ? null : entry.toStatus });
    } else {
      items.push({ at, title: t('nrec.h.status'), sub: [entry.actor, entry.note].filter(Boolean).join(' · '), badge: entry.toStatus });
    }
  }
  if (card.order) items.push({ at: Date.parse(card.order.createdAt), title: t('nrec.h.order'), badge: 'CONFIRMED' });
  return items.filter((item) => !Number.isNaN(item.at)).sort((a, b) => a.at - b.at);
}

export function LeadHistoryCard({ view, card, loading, failed }: Omit<LeadPanelProps, 'leadHref'>) {
  const { t } = useTranslation();
  const items = card ? historyItems(t, card, view.id) : [];
  return (
    <section className={styles.card} aria-labelledby="call-history-title" data-testid="call-history">
      <div className={styles.cardHead}>
        <h2 id="call-history-title" className={styles.cardTitle}>{t('nrec.h.title')}</h2>
      </div>
      {card ? (
        <ol className={styles.timeline}>
          {items.map((item, index) => (
            <li key={`${item.at}-${index}`}>
              <span className={styles.timelineTime}>{clock(item.at)}</span>
              <span className={styles.timelineDot} aria-hidden><span /></span>
              {index < items.length - 1 ? <span className={styles.timelineLine} aria-hidden /> : null}
              <span className={styles.timelineBody}>
                <span className={styles.timelineTitle}>{item.title}</span>
                {item.sub ? <span className={styles.timelineSub}>{item.sub}</span> : null}
                {item.badge ? <span><StatusBadge family="lead" code={item.badge} /></span> : null}
              </span>
            </li>
          ))}
        </ol>
      ) : loading ? <Skeleton /> : <p className={styles.muted}>{failed ? t('nrec.l.failed') : '—'}</p>}
    </section>
  );
}

