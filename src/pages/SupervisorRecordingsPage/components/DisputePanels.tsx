import { ChevronLeft, Headphones, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import type { AdminLeadCard } from '../../../features/adminLeads/model/adminLeadTypes';
import { ROLE_LABEL_KEYS } from '../../../features/auth/lib/roleLabels';
import { selectAuthUser } from '../../../features/auth/model/authSlice';
import type { CallDispute } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { statusKey } from '../../../shared/ui/StatusBadge/statusConfig';
import type { CallView } from '../model/callView';
import styles from '../SupervisorRecordingsPage.module.css';

/** «14.01, 11:20» — yil yozilmaydi (holatlar 12 «Belgiladi»). */
function shortDateTime(value: string): string {
  const time = Date.parse(value);
  if (Number.isNaN(time)) return '—';
  return `${tashkentDay(time).slice(0, 5)}, ${tashkentClock(time)}`;
}

/**
 * Nizoli yozuv (nazoratchi-yozuvlar.holatlar 12, 31; admin-yozuvlar): kim yoki nima belgilagan va qachon (BE-52
 * `retention.dispute`: admin — qo'lda, aks holda tizim: qaytarish so'rovi, buyurtma nizosi, Elchi ziddiyati,
 * firibgarlik), sabab (izoh), buyurtma va saqlash muddati. Backend kim belgilaganini bermaydi — admin sahifasi ismni
 * audit jurnalidan oladi (`by`), nazoratchida «Admin». Nizo belgisini faqat admin oladi.
 */
export function DisputeFacts({ view, dispute, card, leadHref, by = null }: { view: CallView; dispute: CallDispute; card: AdminLeadCard | null; leadHref: string; by?: string | null }) {
  const { t } = useTranslation();
  const kept = view.keptUntil === null ? null : tashkentDay(view.keptUntil);
  const admin = dispute.reason === 'ADMIN';
  const who = admin ? by ?? t('nrec.p.d.admin') : t('nrec.p.d.system');
  const reason = admin
    ? dispute.note ?? '—'
    : [t(`nrec.p.d.source.${dispute.reason}`), dispute.note].filter(Boolean).join(' — ');
  const order = card?.order ?? null;
  const orderText = order
    ? [t(statusKey('order', order.status)), order.status === 'CONFIRMED' ? tashkentDay(order.createdAt) : null].filter(Boolean).join(' · ')
    : view.result ? t(statusKey('lead', view.result)) : null;
  let keptValue: string;
  if (kept === null) keptValue = t('nrec.p.d.keptNone');
  else if (view.keptByDispute) keptValue = t('nrec.p.d.keptValue', { date: kept });
  else keptValue = t('nrec.p.d.keptPlain', { date: kept });
  return (
    <div className={styles.disputeBox} data-testid="call-dispute-facts" data-reason={dispute.reason}>
      <dl className={styles.facts} data-narrow>
        <div><dt>{t('nrec.p.d.by')}</dt><dd>{`${who} · ${shortDateTime(dispute.at)}`}</dd></div>
        <div><dt>{t('nrec.p.d.reason')}</dt><dd>{reason}</dd></div>
        <div>
          <dt>{t('nrec.p.d.order')}</dt>
          <dd><Link to={leadHref} className={styles.leadLink}>{view.lead}</Link>{orderText ? ` · ${orderText}` : null}</dd>
        </div>
        <div>
          <dt>{t('nrec.p.d.kept')}</dt>
          <dd>{keptValue}{view.keptByDispute ? <small>{t('nrec.p.d.keptSub')}</small> : null}</dd>
        </div>
      </dl>
    </div>
  );
}

interface DownloadDeniedProps {
  callId: string;
  view: CallView | null;
  /** Urinish vaqti (server javobi yoki so'rov yuborilgan vaqt). */
  at: number;
  onListen: () => void;
  onBack: () => void;
}

/**
 * Ruxsatsiz (403, audit) — nazoratchi yuklab olish havolasini ochdi (nazoratchi-yozuvlar.holatlar 13, 32; TEL-7,
 * QA-03 TC3): karkas va menyu joyida, urinish audit jurnalida (`call.recording.denied`), yozuvni tinglash mumkin.
 */
export function DownloadDenied({ callId, view, at, onListen, onBack }: DownloadDeniedProps) {
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const record = view ? [view.lead, view.call.operatorName, tashkentClock(view.at)].filter(Boolean).join(' · ') : `#${callId}`;
  const account = user ? `${shortPersonName(user.name) || user.name} · ${t(ROLE_LABEL_KEYS[user.role])}` : '—';
  return (
    <section className={styles.denied} aria-labelledby="download-denied-title" role="alert" data-testid="download-denied">
      <span className={styles.deniedIcon} aria-hidden><Lock /></span>
      <p className={styles.deniedCode}>{t('nrec.x.code')}</p>
      <h2 id="download-denied-title" className={styles.deniedTitle}>{t('nrec.x.title')}</h2>
      <p className={styles.deniedText}>{t('nrec.x.text')}</p>
      <div className={styles.deniedFacts}>
        <dl className={styles.facts} data-short>
          <div><dt>{t('nrec.x.record')}</dt><dd>{record}</dd></div>
          <div><dt>{t('nrec.x.account')}</dt><dd>{account}</dd></div>
          <div><dt>{t('nrec.x.time')}</dt><dd>{tashkentDateTime(at)}</dd></div>
        </dl>
      </div>
      <div className={styles.deniedActions}>
        <button type="button" className={styles.primaryButton} onClick={onListen} data-testid="download-denied-listen"><Headphones aria-hidden />{t('nrec.x.listen')}</button>
        <button type="button" className={styles.ghostButton} onClick={onBack}><ChevronLeft aria-hidden />{t('nrec.x.back')}</button>
      </div>
    </section>
  );
}
