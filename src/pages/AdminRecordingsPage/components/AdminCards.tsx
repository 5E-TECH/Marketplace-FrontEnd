import { isAxiosError } from 'axios';
import { ChevronRight, Info } from 'lucide-react';
import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { useCallAuditTrailQuery, useRecordingRetentionQuery } from '../../../features/adminRecordings/api/adminRecordingsQueries';
import { selectAuthUser } from '../../../features/auth/model/authSlice';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import type { CallView } from '../../SupervisorRecordingsPage/model/callView';
import { usePlayback } from '../../SupervisorRecordingsPage/model/playback';
import base from '../../SupervisorRecordingsPage/SupervisorRecordingsPage.module.css';
import styles from '../AdminRecordingsPage.module.css';
import { AUDIT_HREF, historyRowsOf } from '../model/historyRows';

const TELEPHONY_HREF = '/admin/settings/telephony';

/**
 * «Saqlash va ruxsat» (admin-yozuvlar): saqlash muddati va nizoli yozuv muddati — serverdagi sozlamadan
 * (BE-52 `GET /calls/recording-retention`: `retentionDays`, `disputeKeepDays`), joyi, kim tinglaydi va yuklab olish
 * qoidasi (TEL-6, TEL-7). Sozlama ochilmasa — muddat o'rnida «—» va izoh. Telefonda qatorlar ustun bo'lib,
 * «Telefoniya sozlamalari» — kartaning pastida.
 */
export function StorageCard({ phone = false }: { phone?: boolean }) {
  const { t } = useTranslation();
  const setting = useRecordingRetentionQuery();
  const link = <Link to={TELEPHONY_HREF} className={base.headLink}>{t('arec.s.settings')}<ChevronRight aria-hidden /></Link>;
  const data = setting.data;
  const disputeDays = data?.disputeKeepDays;
  let disputedValue = '—';
  if (disputeDays) disputedValue = disputeDays === 365 ? t('arec.s.disputedValue') : t('arec.s.days', { days: disputeDays });
  const rows: Array<[string, string, string?]> = [
    [t('arec.s.kept'), data ? t('arec.s.keptValue', { days: data.retentionDays }) : '—', setting.isError ? t('arec.s.failed') : t('arec.s.keptSub')],
    [t('arec.s.disputed'), disputedValue, t('arec.s.disputedSub')],
    [t('arec.s.where'), t('arec.s.whereValue')],
    [t('arec.s.who'), t('arec.s.whoValue')],
    [t('arec.s.download'), t('arec.s.downloadValue')],
  ];
  return (
    <section className={base.card} aria-labelledby="call-storage-title" data-testid="call-storage" aria-busy={setting.isPending || undefined}>
      <div className={base.cardHead}>
        <h2 id="call-storage-title" className={base.cardTitle}>{t('arec.s.title')}</h2>
        {phone ? null : link}
      </div>
      <dl className={`${base.facts} ${phone ? styles.stack : styles.storage}`}>
        {rows.map(([term, value, sub]) => (
          <div key={term}>
            <dt>{term}</dt>
            <dd>{value}{sub ? <small>{sub}</small> : null}</dd>
          </div>
        ))}
      </dl>
      {phone ? <div className={styles.footLink}>{link}</div> : null}
    </section>
  );
}

/** «14:37» bugun, aks holda «11.01, 14:37». */
function whenText(at: number, today: string): string {
  return tashkentDate(at) === today ? tashkentClock(at) : `${tashkentDay(at).slice(0, 5)}, ${tashkentClock(at)}`;
}

/**
 * «Yozuv tarixi» (admin-yozuvlar): audit jurnalidan — kim tingladi, yuklab oldi, nizoli deb belgiladi
 * (`GET /admin/audit?entityType=Call&entityId=`), boshida — yozuv saqlangani (tizim). Admin o'zi tinglayotgan bo'lsa
 * «Tinglamoqda · … (siz)». Audit ochilmasa — xato va qayta urinish; sahifaning qolgani ishlayveradi.
 */
export function HistoryCard({ view, now }: { view: CallView; now: number }) {
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const playback = usePlayback();
  const query = useCallAuditTrailQuery(view.id);
  const auditAt = playback?.auditAt ?? null;
  const { refetch } = query;
  // Tinglash havolasi olindi (audit yozildi) — tarix darhol yangilanadi.
  useEffect(() => {
    if (auditAt) void refetch();
  }, [auditAt, refetch]);

  const today = tashkentDate(now);
  const status = isAxiosError(query.error) ? query.error.response?.status : undefined;
  const rows = historyRowsOf(t, view, query.data ?? [], user?.id ?? null, Boolean(playback?.playing));

  let body;
  if (query.isPending) {
    body = <div className={styles.bones}><span className={base.bone} /><span className={base.bone} /><span className={base.bone} /></div>;
  } else if (query.isError && status !== 403 && status !== 404) {
    body = <LoadError variant="row" error={query.error} onRetry={() => void refetch()} title={t('arec.h.failed')} />;
  } else {
    body = (
      <>
        {rows.length ? (
          <ol className={styles.history} data-testid="call-history-rows">
            {rows.map((row) => (
              <li key={row.key}>
                <span className={styles.historyTime}>{whenText(row.at, today)}</span>
                <span className={styles.historyBody}>
                  <span className={styles.historyTitle}>{row.title}</span>
                  <span className={styles.historySub}>{row.sub}</span>
                </span>
              </li>
            ))}
          </ol>
        ) : <p className={base.muted}>{t('arec.h.empty')}</p>}
        {query.isError ? <p className={base.note}><Info aria-hidden /><span>{t('arec.h.unavailable')}</span></p> : null}
      </>
    );
  }

  return (
    <section className={base.card} aria-labelledby="call-history-title" data-testid="call-record-history">
      <div className={base.cardHead}>
        <div className={styles.headText}>
          <h2 id="call-history-title" className={base.cardTitle}>{t('arec.h.title')}</h2>
          <p className={styles.headSub}>{t('arec.h.sub')}</p>
        </div>
        <Link to={AUDIT_HREF} className={base.headLink}>{t('arec.h.audit')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
    </section>
  );
}
