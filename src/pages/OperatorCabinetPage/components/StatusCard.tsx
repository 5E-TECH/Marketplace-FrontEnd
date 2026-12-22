import { CircleCheck, FileText } from 'lucide-react';
import { useState } from 'react';
import { useOperatorContractQuery } from '../../../features/operatorMarket/api/operatorMarketQueries';
import { last4 } from '../../../features/operatorMarket/lib/marketRules';
import type { IndependentOperator } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { OperatorContractDialog } from '../../../features/operatorMarket/ui/OperatorContract';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import bal from '../../AffiliateBalancePage/AffiliateBalancePage.module.css';
import styles from '../OperatorCabinetPage.module.css';
import { MissingBlock } from './MissingBlock';

/**
 * «Holat va shartnoma»: faol YaTT operator, rekvizitlar (JShShIR va hisob — oxirgi 4 raqam) va qabul qilingan shartnoma
 * versiyasi; «Shartnoma» — to'liq matn oynasi. Ariza ma'lumoti kelmasa (server bermaydi) — halol izoh.
 */
export function StatusCard({ me, missing }: { me: IndependentOperator | undefined; missing: boolean }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const contract = useOperatorContractQuery(open);
  const contractMissing = open && contract.isError;
  return (
    <section className={`${bal.card} ${styles.status}`} aria-labelledby="omk-status" data-testid="cabinet-status">
      <div className={styles.statusTop}>
        <div className={styles.statusWho}>
          <h2 id="omk-status" className={bal.h2}>{t('omk.cab.statusTitle')}</h2>
          {me ? <p className={styles.statusSub}>{t('omk.cab.statusSub', { name: `${me.details.lastName} ${me.details.firstName}`.trim(), tin: me.details.tin })}</p> : null}
        </div>
        {me ? <Badge tone="success" icon={CircleCheck}>{t('omk.cab.active')}</Badge> : null}
      </div>
      {missing ? (
        <MissingBlock title={t('omk.cab.statusMissing')} text={t('omk.cab.statusMissingText')} testId="cabinet-status-missing" />
      ) : me ? (
        <dl className={styles.statusFacts}>
          <div><dt>{t('omk.facts.pinfl')}</dt><dd>{last4(me.details.pinfl)}</dd></div>
          <div><dt>{t('omk.facts.certificate')}</dt><dd>{t('omk.facts.certificateValue', { number: me.details.certificateNumber, date: me.details.certificateDate.split('-').reverse().join('.') })}</dd></div>
          <div><dt>{t('omk.facts.payout')}</dt><dd>{t('omk.cab.payoutValue', { bank: me.details.bankName, last4: me.details.bankAccount.slice(-4) })}</dd></div>
          <div>
            <dt>{t('omk.facts.contract')}</dt>
            <dd>
              {me.contractVersion ? t('omk.cab.contractValue', { version: me.contractVersion, date: me.contractAcceptedAt ? tashkentDateTime(me.contractAcceptedAt).slice(0, 10) : '—' }) : '—'}
              {' '}
              <button type="button" className={bal.inlineLink} onClick={() => setOpen(true)} data-testid="cabinet-contract-open">
                <FileText aria-hidden />{t('omk.cab.contractOpen')}
              </button>
            </dd>
          </div>
        </dl>
      ) : (
        <span className={bal.skeleton} data-size="side" aria-label={t('omk.loading')} />
      )}
      {contractMissing ? <MissingBlock title={t('omk.contract.missingTitle')} text={t('omk.contract.missingText')} /> : null}
      <OperatorContractDialog document={open && contract.data ? contract.data : null} onClose={() => setOpen(false)} />
    </section>
  );
}
