import { Image as ImageIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import type { StockMovementType } from '../../../features/wholesalerCabinet/model/stockTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { MOVEMENT_TONE } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';

export type TagTone = 'success' | 'info' | 'warning' | 'danger' | 'neutral';

/** Kichik belgi (22 px, radius 6): harakat turi va «tugagan». */
export function Tag({ tone, children }: { tone: TagTone; children: ReactNode }) {
  return <span className={styles.tag} data-tone={tone}>{children}</span>;
}

export function MoveTag({ type }: { type: StockMovementType }) {
  const { t } = useTranslation();
  return <Tag tone={MOVEMENT_TONE[type]}>{t(`wc.stock.move.${type}` as TranslationKey)}</Tag>;
}

/** Bo'lim sarlavhasi: nom va izoh (13/18). */
export function SectionHead({ id, title, sub }: { id: string; title: string; sub?: ReactNode }) {
  return (
    <div className={styles.head}>
      <div>
        <h2 id={id}>{title}</h2>
        {sub ? <p>{sub}</p> : null}
      </div>
    </div>
  );
}

export function Thumb({ src }: { src: string | null }) {
  return (
    <span className={styles.thumb} aria-hidden>
      <ImageIcon />
      {src ? <img src={src} alt="" loading="lazy" /> : null}
    </span>
  );
}

export interface KpiView {
  label: string;
  value: number | null;
  sub: string;
}

/** 4 ko'rsatkich: qiymat 28/36 + «dona», ostida izoh. `null` — skelet (holatlar 1.6). */
export function Kpis({ items }: { items: readonly KpiView[] | null }) {
  const { t } = useTranslation();
  if (!items) {
    return (
      <div className={styles.kpis} aria-hidden data-testid="stock-kpis-loading">
        {[0, 1, 2, 3].map((index) => (
          <div key={index} className={styles.kpi} data-skeleton>
            <span className={styles.bar} style={{ width: 96 }} />
            <span className={styles.bar} data-tall style={{ width: 110 }} />
            <span className={styles.bar} style={{ width: 120 }} />
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className={styles.kpis} data-testid="stock-kpis">
      {items.map((item) => (
        <div key={item.label} className={styles.kpi}>
          <span className={styles.kpiLabel}>{item.label}</span>
          <span className={styles.kpiValue}>
            {item.value === null ? t('wc.stock.dash') : <>{item.value}<span>{`\u00a0${t('wc.stock.unit')}`}</span></>}
          </span>
          <span className={styles.kpiSub}>{item.sub}</span>
        </div>
      ))}
    </div>
  );
}
