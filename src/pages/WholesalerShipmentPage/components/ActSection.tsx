import type { ReactNode } from 'react';
import type { ShipmentItem } from '../../../features/inbound/model/inboundTypes';
import type { ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { actCounts, differenceShort, differenceText, isoDay, signed } from '../model/shipmentCard';
import styles from '../WholesalerShipmentPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

export function SectionHead({ title, sub, badge }: { title: string; sub?: string | null; badge?: ReactNode }) {
  return (
    <div className={styles.sectionHead}>
      <div className={styles.sectionTitle}>
        <h2>{title}</h2>
        {sub ? <span>{sub}</span> : null}
      </div>
      {badge ? <div className={styles.sectionBadge}>{badge}</div> : null}
    </div>
  );
}

/** «Partiya va muddat»: partiya (kelmasa — postavka raqami) va muddat. */
function lotText(t: Translate, item: ShipmentItem) {
  if (!item.expiryTracked) return t('wc.shipCard.act.noExpiry');
  return item.expiryDate ? t('wc.shipCard.act.expiry', { date: isoDay(item.expiryDate) }) : t('wc.shipCard.act.expiryUnknown');
}

const Bad = ({ value, text }: { value: number; text?: string }) => (value !== 0 ? <span className={styles.bad}>{text ?? value}</span> : <>{text ?? value}</>);

/**
 * Qabul akti (optovik-postavka-karta, holatlar 2–3): e'lon / qabul / brak, ulush chizig'i, farq izohi, qatorlar
 * jadvali (telefonda — alohida «Qatorlar» ro'yxati), kim qabul qilgani va akt vaqti.
 */
export function ActSection({ shipment, phone }: { shipment: ShipmentCardView; phone: boolean }) {
  const { t } = useTranslation();
  const counts = actCounts(shipment);
  const difference = differenceText(t, counts);
  const discrepancy = shipment.status === 'DISCREPANCY';
  const actAt = shipment.actAt ?? shipment.receivedAt;
  const date = actAt ? tashkentDay(actAt) : '—';
  const receiver = shipment.receivedBy?.name ? shortPersonName(shipment.receivedBy.name) : null;
  const segments = [
    { kind: 'accepted', value: counts.accepted },
    { kind: 'defect', value: counts.defect },
    { kind: 'missing', value: counts.missing },
  ].filter((segment) => segment.value > 0);
  return (
    <section className={cabinet.card} data-testid="shipment-act">
      <SectionHead
        title={t('wc.shipCard.act.title')}
        sub={t(discrepancy ? 'wc.shipCard.act.subDiff' : 'wc.shipCard.act.subClean', { date })}
        badge={discrepancy ? <StatusBadge family="shipment" code="DISCREPANCY" /> : null}
      />
      <div className={styles.kpis}>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>{t('wc.shipCard.kpi.declared')}</span>
          <span className={styles.kpiValue}>{counts.declared}<span>{t('wc.shipCard.kpi.unit')}</span></span>
          <span className={styles.kpiSub}>{t('wc.shipCard.kpi.declaredSub')}</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>{t('wc.shipCard.kpi.accepted')}</span>
          <span className={styles.kpiValue}>{counts.accepted}<span>{t('wc.shipCard.kpi.unit')}</span></span>
          <span className={styles.kpiSub}>{t('wc.shipCard.kpi.acceptedSub')}</span>
        </div>
        <div className={styles.kpi}>
          <span className={styles.kpiLabel}>{t('wc.shipCard.kpi.defect')}</span>
          <span className={styles.kpiValue}>{counts.defect}<span>{t('wc.shipCard.kpi.unit')}</span></span>
          <span className={styles.kpiSub}>{t(counts.defect > 0 ? 'wc.shipCard.kpi.defectSub' : 'wc.shipCard.kpi.noDefect')}</span>
        </div>
      </div>
      {segments.length > 1 ? (
        <div className={styles.barBlock}>
          <div className={styles.bar} role="img" aria-label={t('wc.shipCard.bar.label', { accepted: counts.accepted, defect: counts.defect, missing: counts.missing })}>
            {segments.map((segment) => <span key={segment.kind} data-kind={segment.kind} style={{ flex: `${segment.value} 1 0` }} />)}
          </div>
          <ul className={styles.legend} aria-hidden>
            {segments.map((segment) => (
              <li key={segment.kind}>
                <span className={styles.swatch} data-kind={segment.kind} />
                {t(`wc.shipCard.bar.${segment.kind as 'accepted' | 'defect' | 'missing'}`, { count: segment.value })}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      <p className={styles.diff} data-tone={difference.tone}><strong>{difference.title}</strong> {difference.text}</p>
      {phone ? null : (
        <div className={cabinet.tableWrap}>
          <table className={cabinet.table}>
            <caption className={cabinet.visuallyHidden}>{t('wc.shipCard.act.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('wc.shipCard.col.product')}</th>
                <th scope="col">{t('wc.shipCard.col.lot')}</th>
                <th scope="col" data-end>{t('wc.shipCard.col.declared')}</th>
                <th scope="col" data-end>{t('wc.shipCard.col.accepted')}</th>
                <th scope="col" data-end>{t('wc.shipCard.col.defect')}</th>
                <th scope="col" data-end>{t('wc.shipCard.col.diff')}</th>
              </tr>
            </thead>
            <tbody>
              {shipment.items.map((item) => {
                const row = actCounts(item);
                return (
                  <tr key={item.id}>
                    <td>
                      <span className={cabinet.cellStack}>
                        <span className={cabinet.cellName}>{item.productName}</span>
                        {item.barcode ? <span className={cabinet.cellSub}>{t('wc.shipCard.act.barcode', { code: item.barcode })}</span> : null}
                      </span>
                    </td>
                    <td>
                      <span className={cabinet.cellStack}>
                        <span className={styles.lotName}>{item.batch ?? shipment.number}</span>
                        <span className={cabinet.cellSub}>{lotText(t, item)}</span>
                      </span>
                    </td>
                    <td data-end>{row.declared}</td>
                    <td data-end>{row.accepted}</td>
                    <td data-end><Bad value={row.defect} /></td>
                    <td data-end><Bad value={row.diff} text={signed(row.diff)} /></td>
                  </tr>
                );
              })}
              <tr className={styles.totalRow}>
                <td>{t('wc.shipCard.total')}</td>
                <td />
                <td data-end>{counts.declared}</td>
                <td data-end>{counts.accepted}</td>
                <td data-end><Bad value={counts.defect} /></td>
                <td data-end><Bad value={counts.diff} text={signed(counts.diff)} /></td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
      <dl className={styles.meta}>
        <div><dt>{t('wc.shipCard.act.by')}</dt><dd>{receiver ? t('wc.shipCard.act.byValue', { name: receiver }) : '—'}</dd></div>
        <div><dt>{t('wc.shipCard.act.at')}</dt><dd>{actAt ? tashkentDateTime(actAt) : '—'}</dd></div>
        {shipment.receiveComment ? <div><dt>{t('wc.shipCard.act.comment')}</dt><dd>«{shipment.receiveComment}»</dd></div> : null}
      </dl>
      <p className={styles.note}>{t('wc.shipCard.act.note')}</p>
    </section>
  );
}

/** Telefon: akt qatorlari ro'yxat ko'rinishida — «63 · 61 · 2», partiya va farq (optovik-postavka-karta.mobil). */
export function PhoneLines({ shipment }: { shipment: ShipmentCardView }) {
  const { t } = useTranslation();
  return (
    <section className={cabinet.card} data-testid="shipment-lines">
      <SectionHead title={t('wc.shipCard.lines.title')} sub={t('wc.shipCard.lines.phoneSub')} />
      {shipment.items.map((item) => {
        const row = actCounts(item);
        return (
          <dl className={styles.facts} key={item.id}>
            <div><dt className={styles.factsName}>{item.productName}</dt><dd>{`${row.declared} · ${row.accepted} · ${row.defect}`}</dd></div>
            <div><dt>{t('wc.shipCard.lines.lot')}</dt><dd>{`${item.batch ?? shipment.number} · ${lotText(t, item)}`}</dd></div>
            <div><dt>{t('wc.shipCard.lines.diff')}</dt><dd>{differenceShort(t, row)}</dd></div>
          </dl>
        );
      })}
    </section>
  );
}

/** Qabulgacha (va bekor qilingan) qatorlar (holatlar 1): mahsulot, shtrix-kod, e'lon; qabul va brak — «—». */
export function DeclaredLines({ shipment, phone, cancelled }: { shipment: ShipmentCardView; phone: boolean; cancelled: boolean }) {
  const { t } = useTranslation();
  const sub = t(cancelled ? 'wc.shipCard.step.notExpected' : 'wc.shipCard.lines.sub');
  if (phone) {
    return (
      <section className={cabinet.card} data-testid="shipment-lines">
        <SectionHead title={t('wc.shipCard.lines.title')} sub={sub} />
        <dl className={styles.facts}>
          {shipment.items.map((item) => (
            <div key={item.id}><dt className={styles.factsName}>{item.productName}</dt><dd>{t('wc.ship.units', { count: item.declared })}</dd></div>
          ))}
        </dl>
      </section>
    );
  }
  return (
    <section className={cabinet.card} data-testid="shipment-lines">
      <SectionHead title={t('wc.shipCard.lines.title')} sub={sub} />
      <div className={cabinet.tableWrap}>
        <table className={cabinet.table}>
          <caption className={cabinet.visuallyHidden}>{t('wc.shipCard.lines.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('wc.shipCard.col.product')}</th>
              <th scope="col">{t('wc.shipCard.col.barcode')}</th>
              <th scope="col" data-end>{t('wc.shipCard.col.declared')}</th>
              <th scope="col" data-end>{t('wc.shipCard.col.accepted')}</th>
              <th scope="col" data-end>{t('wc.shipCard.col.defect')}</th>
            </tr>
          </thead>
          <tbody>
            {shipment.items.map((item) => (
              <tr key={item.id}>
                <td>{item.productName}</td>
                <td className={cabinet.tabular}>{item.barcode ?? '—'}</td>
                <td data-end>{item.declared}</td>
                <td data-end>—</td>
                <td data-end>—</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
