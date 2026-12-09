import { ArrowRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../../app/store/hooks';
import { selectAuthUser } from '../../../features/auth/model/authSlice';
import { userCode } from '../../../features/staff/model/staffRules';
import type { LeadTransfer, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import styles from '../SupervisorRedListPage.module.css';

interface TransfersTodayProps {
  items: readonly LeadTransfer[] | undefined;
  failed: boolean;
  operators: ReadonlyMap<string, QueueOperator>;
  phone: boolean;
}

/**
 * «Bugun boshqa operatorga o‘tkazilgan — 2 ta lid» (BE-35 `GET /supervisor/transfers?date=`): vaqt, lid, kimdan → kimga
 * (sabab), kim o'tkazdi. Ismlar — taklif maydonlari, kelmasa `queue-summary` yoki «U-…» kodi.
 */
export function TransfersToday({ items, failed, operators, phone }: TransfersTodayProps) {
  const { t } = useTranslation();
  const me = useAppSelector(selectAuthUser);
  const rows = items ?? [];
  const nameOf = (id: string | null, name: string | null | undefined) => name || (id ? operators.get(id)?.name ?? userCode(id) : t('rl.tr.queue'));
  const actorOf = (row: LeadTransfer) => row.actorName || (me && row.actorId === me.id ? shortPersonName(me.name) : userCode(row.actorId));
  const leadHref = (id: string) => `/supervisor/leads/${encodeURIComponent(id)}`;
  const empty = failed ? t('rl.tr.error') : items && !rows.length ? t('rl.tr.empty') : null;

  if (phone) {
    return (
      <section className={styles.phoneTransfersArea} aria-labelledby="rl-transfers" data-testid="red-transfers">
        <div className={styles.phoneSectionHead}>
          <h2 id="rl-transfers">{t('rl.tr.titleShort', { count: rows.length })}</h2>
          <span>{t('rl.tr.textShort')}</span>
        </div>
        <div className={styles.phoneTransfersCard}>
        {empty ? <p className={styles.panelHint}>{empty}</p> : (
          <ul className={styles.phoneTransfers} aria-label={t('rl.tr.caption')}>
            {rows.map((row) => (
              <li key={`${row.leadId}-${row.at}`}>
                <span>{t('rl.tr.lead', { id: leadNumber(row.leadId), time: tashkentClock(Date.parse(row.at)) })}</span>
                <span>
                  {nameOf(row.fromOperatorId, row.fromOperatorName)}{row.reason ? ` (${row.reason})` : ''} → <strong>{nameOf(row.toOperatorId, row.toOperatorName)}</strong>
                </span>
              </li>
            ))}
          </ul>
        )}
        </div>
      </section>
    );
  }

  return (
    <section className={`${styles.card} ${styles.transfers}`} aria-labelledby="rl-transfers" data-testid="red-transfers">
      <div className={styles.panelHead}>
        <h2 id="rl-transfers">{t('rl.tr.title', { count: rows.length })}</h2>
        <span>{t('rl.tr.text')}</span>
      </div>
      {empty ? <p className={styles.panelHint}>{empty}</p> : (
        <div className={styles.tableScroll}>
          <table className={styles.table}>
            <caption className={styles.visuallyHidden}>{t('rl.tr.caption')}</caption>
            <thead>
              <tr>
                <th scope="col" className={styles.colTime}>{t('rl.tr.col.time')}</th>
                <th scope="col" className={styles.colLead}>{t('rl.tr.col.lead')}</th>
                <th scope="col">{t('rl.tr.col.move')}</th>
                <th scope="col">{t('rl.tr.col.actor')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={`${row.leadId}-${row.at}`} data-testid="red-transfer-row">
                  <td className={styles.tabular}>{tashkentClock(Date.parse(row.at))}</td>
                  <td><Link to={leadHref(row.leadId)} className={styles.leadLink}>{leadNumber(row.leadId)}</Link></td>
                  <td>
                    <span className={styles.move}>
                      <span className={styles.cellStack}>
                        <span className={styles.cellMain}>{nameOf(row.fromOperatorId, row.fromOperatorName)}</span>
                        {row.reason ? <span className={styles.cellSub}>{row.reason}</span> : null}
                      </span>
                      <ArrowRight aria-hidden />
                      <strong>{nameOf(row.toOperatorId, row.toOperatorName)}</strong>
                    </span>
                  </td>
                  <td>{actorOf(row)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
