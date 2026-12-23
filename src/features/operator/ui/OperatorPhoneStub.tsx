import { Monitor, Smartphone } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { DotLabel } from '../../../shared/ui/Badge/Badge';
import { DEFAULT_MAX_BOOKINGS, useOperatorLeadsQuery, useOperatorStateQuery } from '../api/operatorQueries';
import styles from './OperatorPhoneStub.module.css';

interface OperatorPhoneStubProps {
  /** Holat kartasidagi qo'shimcha qator: «Bugungi qo‘ng‘iroqlar · 38 ta». */
  extra?: { label: string; value: string } | null;
  /** Kartaning pastidagi izoh. */
  note: string;
  /** Kartalar ostidagi blok (Statistikam — «Bugun» ko'rsatkichlari). */
  children?: ReactNode;
  testId?: string;
  /** FE-50: planshetda «Admin ruxsat bersa planshet va telefondan ham ishlaysiz.» */
  tablet?: boolean;
  /** Kartadan oldingi eslatma (kompyuterda davom etayotgan suhbat). */
  before?: ReactNode;
  cardTestId?: string;
  /** Karta matni (sukut — «Kompyuterda oching»). */
  text?: string;
  /** «Admin ruxsat bersa…» qatori; nazoratchida (FE-32) yo'q — masofaviy ruxsat faqat operatorga. */
  permit?: boolean;
}

/**
 * Telefonda operator sahifalari ochilmaydi (karkas-E 4.7; operator-qongiroqlarim.mobil, operator-statistikam.mobil):
 * «Ish joyi faqat kompyuterda», admin ruxsati haqida izoh, holat va bronlar (holat telefondan o'zgarmaydi). Ruxsatsiz
 * operatorga server telefondan holatni ham bermaydi (BE-78, 403) — u holda holat bloki ko'rsatilmaydi («Oflayn 0/3» deb
 * aldamaymiz).
 */
export function OperatorPhoneStub({ extra, note, children, testId = 'operator-phone', tablet = false, before = null, cardTestId, text, permit = true }: OperatorPhoneStubProps) {
  const { t } = useTranslation();
  const stateQuery = useOperatorStateQuery();
  const leads = useOperatorLeadsQuery();
  const state = stateQuery.data?.state ?? 'OFFLINE';
  const max = stateQuery.data?.maxBookings ?? DEFAULT_MAX_BOOKINGS;
  const bookings = (leads.data ?? []).filter((lead) => lead.status === 'BOOKED').length;
  return (
    <div className={styles.page} data-testid={testId}>
      {before}
      <section className={styles.card} aria-labelledby="operator-phone-only" data-testid={cardTestId}>
        <span className={styles.icon} aria-hidden><Monitor /></span>
        <h2 id="operator-phone-only">{t('oqc.phone.title')}</h2>
        <p>{text ?? t('oqc.phone.text')}</p>
        {permit ? (
          <div className={styles.permit}>
            <Smartphone aria-hidden />
            <p><strong>{t(tablet ? 'orw.blocked.permitTablet' : 'oqc.phone.permit')}</strong> {t('oqc.phone.permitText')}</p>
          </div>
        ) : null}
      </section>
      {stateQuery.isError && !stateQuery.data ? null : (
        <section className={styles.state} aria-label={t('opo.phoneStateLabel')}>
          <div>
            <span>{t('opo.phoneState')}</span>
            <DotLabel tone={state === 'ONLINE' ? 'success' : state === 'BREAK' ? 'warning' : 'neutral'}>
              {t(state === 'ONLINE' ? 'operator.online' : state === 'BREAK' ? 'operator.break' : 'operator.offline')}
            </DotLabel>
          </div>
          <div><span>{t('opo.phoneBookings')}</span><strong>{bookings}/{max}</strong></div>
          {extra ? <div><span>{extra.label}</span><strong>{extra.value}</strong></div> : null}
          <p>{note}</p>
        </section>
      )}
      {children}
    </div>
  );
}
