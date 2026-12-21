import { CalendarClock, CircleMinus, Clock, Download, FilePlus, FileText, Hourglass, PackageCheck } from 'lucide-react';
import type { ReactNode } from 'react';
import type { WholesalerAct, WholesalerGroup, WholesalerUpcoming } from '../../../features/returns/model/returnTypes';
import { actTotals } from '../../../features/returns/lib/handoverRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseWholesalerPage.module.css';
import { ActLines } from './ActLines';

function Tile({ label, value, sub, testId }: { label: string; value: number; sub: ReactNode; testId: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.tile} data-testid={testId}>
      <span>{label}</span>
      <span>{value}<span>{t('owh.unit')}</span></span>
      <span>{sub}</span>
    </div>
  );
}

/** Uchta ko‘rsatkich: topshirishga tayyor, keyingi aktga, bugun topshirildi. */
export function SummaryTiles({ acts, ready, upcoming, handedToday }: { acts: readonly WholesalerAct[]; ready: readonly WholesalerGroup[]; upcoming: readonly WholesalerUpcoming[]; handedToday: readonly WholesalerAct[] }) {
  const { t } = useTranslation();
  const lines = [...acts.flatMap((act) => act.lines), ...ready.flatMap((group) => group.lines)];
  const readyTotals = actTotals(lines);
  const wholesalers = new Set([...acts.map((act) => act.wholesalerId), ...ready.map((group) => group.wholesalerId)]).size;
  const nextCount = upcoming.reduce((sum, item) => sum + item.quantity, 0);
  const handedCount = handedToday.reduce((sum, act) => sum + actTotals(act.lines).quantity, 0);
  const lastHanded = handedToday[0] ?? null;
  const readySub = lines.length
    ? acts.length
      ? t('owh.tile.readySub', { acts: acts.length, products: readyTotals.products, wholesalers })
      : t('owh.tile.readyNoAct', { products: readyTotals.products, wholesalers })
    : lastHanded ? t('owh.tile.readyHanded', { id: lastHanded.id }) : t('owh.tile.readyEmpty');
  return (
    <div className={styles.tiles}>
      <Tile label={t('owh.tile.ready')} value={readyTotals.quantity} sub={readySub} testId="wholesaler-tile-ready" />
      <Tile label={t('owh.tile.next')} value={nextCount} sub={upcoming.length ? upcoming.map((item) => t('owh.tile.nextSub', { basis: item.basis })).join(', ') : '—'} testId="wholesaler-tile-next" />
      <Tile
        label={t('owh.tile.handed')}
        value={handedCount}
        sub={lastHanded?.handedAt ? t('owh.tile.handedSub', { id: lastHanded.id, time: tashkentClock(Date.parse(lastHanded.handedAt)) }) : t('owh.tile.handedEmpty')}
        testId="wholesaler-tile-handed"
      />
    </div>
  );
}

/** Akt hali tuzilmagan brak (optovik bo‘yicha): «Akt tayyorlash». */
export function ReadyCard({ group, updatedAt, phone, onCreate }: { group: WholesalerGroup; updatedAt: number; phone: boolean; onCreate: () => void }) {
  const { t } = useTranslation();
  const id = `ready-${group.wholesalerId}`;
  return (
    <section className={shared.card} aria-labelledby={id} data-testid="wholesaler-ready">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id={id}>{t('owh.ready.title', { wholesaler: group.wholesalerName })}</h2>
          <span>{t('owh.ready.sub', { time: tashkentClock(updatedAt) })}</span>
        </div>
        <button type="button" className={shared.primary} onClick={onCreate} data-testid="wholesaler-create">
          <FilePlus aria-hidden />{t('owh.ready.create')}
        </button>
      </div>
      <ActLines lines={group.lines} caption={t('owh.ready.caption', { wholesaler: group.wholesalerName })} phone={phone} compact />
    </section>
  );
}

/** Brak yo‘q kun (holatlar 6). */
export function EmptyReadyCard() {
  const { t } = useTranslation();
  return (
    <section className={shared.card} aria-labelledby="wholesaler-empty" data-testid="wholesaler-empty">
      <div className={shared.cardHead}><div className={shared.cardTitle}><h2 id="wholesaler-empty">{t('owh.tile.ready')}</h2></div></div>
      <div className={styles.emptyRow}>
        <span className={shared.iconCircle}><PackageCheck aria-hidden /></span>
        <div>
          <p>{t('owh.empty.title')}</p>
          <p>{t('owh.empty.text')}</p>
        </div>
      </div>
    </section>
  );
}

/** Keyingi aktga: qabuli yakunlanmagan postavka braki va saralanayotgan qaytganlar. */
export function NextCard({ upcoming, sortingReturns }: { upcoming: readonly WholesalerUpcoming[]; sortingReturns: number }) {
  const { t } = useTranslation();
  const total = upcoming.reduce((sum, item) => sum + item.quantity, 0);
  return (
    <section className={shared.card} aria-labelledby="wholesaler-next" data-testid="wholesaler-next">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}><h2 id="wholesaler-next">{t('owh.next.title')}</h2></div>
        <span className={styles.bigCount}><span>{total}</span><span>{t('owh.unit')}</span></span>
      </div>
      <ul className={styles.nextList} aria-label={t('owh.next.title')}>
        {upcoming.map((item) => (
          <li key={`${item.basis}-${item.productName}`}>
            <span className={shared.stack}>
              <span>{t('owh.next.item', { product: item.productName, count: item.quantity })}</span>
              <span>{t('owh.next.itemSub', { basis: item.basis })}</span>
            </span>
            <Badge tone="warning" icon={Clock}>{t('owh.next.receiving')}</Badge>
          </li>
        ))}
        <li>
          <span className={shared.stack}>
            <span>{t('owh.next.returns')}</span>
            <span>{sortingReturns ? t('owh.next.returnsSorting', { count: sortingReturns }) : t('owh.next.returnsNone')}</span>
          </span>
          <span className={styles.nextEnd}>{sortingReturns ? t('owh.next.parcels', { count: sortingReturns }) : t('owh.pieces', { count: 0 })}</span>
        </li>
      </ul>
      <p className={styles.note}>{t('owh.next.note')}</p>
    </section>
  );
}

/**
 * «Qaytarib olish»: 90 kun sotilmagan tovar — 2-bosqich (faqat ma’lumot); optovik so‘ragan partiya (`RR-…`) esa endi
 * tayyor ro‘yxatga tushadi — `lotReturn` shu dona (tayyor qatorlar va imzo kutayotgan aktlardagi).
 */
export function TakeBackCard({ lotReturn }: { lotReturn: number }) {
  const { t } = useTranslation();
  return (
    <section className={shared.card} aria-labelledby="wholesaler-takeback">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}><h2 id="wholesaler-takeback">{t('owh.back.title')}</h2></div>
        <div className={shared.chips}><Badge tone="neutral" icon={CircleMinus}>{t('owh.back.stage')}</Badge></div>
      </div>
      <div className={styles.emptyRow} data-align="start">
        <span className={shared.iconCircle}><Hourglass aria-hidden /></span>
        <div>
          <p>{t('owh.back.unsold')}</p>
          <p>{t('owh.back.unsoldText')}</p>
        </div>
      </div>
      <p className={styles.iconNote} data-testid="wholesaler-takeback-requests"><CalendarClock aria-hidden /><span>{t('owh.back.requested', { count: lotReturn })}</span></p>
    </section>
  );
}

/** Topshirilgan aktlar (oxirgi 30 kun): PDF bilan; akt raqami — kartani ochadi (imzoli skan yuklash); bo‘sh — birinchi akt imzolangach to‘ladi. */
export function HandedCard({ handed, pending, onPdf, onOpen }: { handed: readonly WholesalerAct[]; pending: string | null; onPdf: (act: WholesalerAct) => void; onOpen: (act: WholesalerAct) => void }) {
  const { t } = useTranslation();
  return (
    <section className={shared.card} aria-labelledby="wholesaler-handed" data-testid="wholesaler-handed">
      <div className={shared.cardHead}><div className={shared.cardTitle}><h2 id="wholesaler-handed">{t('owh.list.title')}</h2></div></div>
      {handed.length ? (
        <div className={shared.scroll}>
          <table className={shared.table}>
            <caption className={shared.visuallyHidden}>{t('owh.list.title')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('owh.list.act')}</th>
                <th scope="col">{t('owh.list.wholesaler')}</th>
                <th scope="col">{t('owh.list.at')}</th>
                <th scope="col" className={shared.num}>{t('owh.list.goods')}</th>
                <th scope="col" className={shared.num}>{t('owh.list.pdf')}</th>
              </tr>
            </thead>
            <tbody>
              {handed.map((act) => (
                <tr key={act.id} data-testid={`wholesaler-handed-${act.number}`}>
                  <td>
                    <span className={shared.stack}>
                      <button type="button" className={styles.actLink} onClick={() => onOpen(act)} aria-label={t('owh.list.openAria', { id: act.number })}>{act.number}</button>
                      <span>{act.signedScan ? t('owh.list.scanDone') : t('owh.list.scanMissing')}</span>
                    </span>
                  </td>
                  <td>{act.wholesalerName}</td>
                  <td>{act.handedAt ? tashkentDateTime(act.handedAt) : '—'}</td>
                  <td className={shared.num}>{t('owh.pieces', { count: act.totalQuantity })}</td>
                  <td className={shared.num}>
                    <button type="button" className={shared.linkButton} data-touch aria-label={t('owh.list.pdfAria', { id: act.id })} onClick={() => onPdf(act)}>{t('owh.list.pdf')}<Download aria-hidden /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={styles.emptyRow}>
          <span className={shared.iconCircle}><FileText aria-hidden /></span>
          <div>
            <p>{t('owh.list.empty')}</p>
            <p>{pending ? t('owh.list.emptyPending', { id: pending }) : t('owh.list.emptyText')}</p>
          </div>
        </div>
      )}
    </section>
  );
}
