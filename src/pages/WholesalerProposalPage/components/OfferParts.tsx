import { CircleX, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from '../WholesalerProposalPage.module.css';

/** Forma bo'limi (optovik-taklif kartalari): 20 px ichki joy, sarlavha 16/24 va izoh, o'ngda amal. */
export function OfferSection({ id, sectionId, title, description, action, gap, children }: {
  id: string;
  sectionId?: string;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  /** «Yuborgandan keyin» — 8 px. */
  gap?: 'tight';
  children: ReactNode;
}) {
  return (
    <section className={styles.section} id={sectionId} aria-labelledby={id} data-gap={gap}>
      <div className={styles.sectionHead}>
        <div>
          <h2 id={id}>{title}</h2>
          {description ? <p>{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Maydon: yorliq (majburiy — qizil yulduzcha), boshqaruv, ostida xato, ogohlantirish yoki izoh. */
export function OfferField({ id, label, required, error, warning, hint, children }: {
  id: string;
  label: string;
  required?: boolean;
  error?: string;
  warning?: string;
  hint?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={styles.field}>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{label}{required ? <span aria-hidden> *</span> : null}</label>
      </div>
      {children}
      {error ? <p className={styles.error} id={`${id}-h`}><CircleX aria-hidden /><span>{error}</span></p>
        : warning ? <p className={styles.warning} id={`${id}-h`}><TriangleAlert aria-hidden /><span>{warning}</span></p>
          : hint ? <p className={styles.hint} id={`${id}-h`}>{hint}</p> : null}
    </div>
  );
}

/** Forma ustidagi banner (BAD, shartnoma, rad etilgan nusxa): ikonka, qalin sarlavha, matn, havola. */
export function OfferBanner({ tone, icon: Icon, title, children, action }: { tone: 'warning' | 'danger'; icon: LucideIcon; title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.banner} data-tone={tone} role={tone === 'danger' ? 'alert' : 'status'}>
      <Icon aria-hidden />
      <div>
        <p className={styles.bannerTitle}>{title}</p>
        {children ? <p className={styles.bannerText}>{children}</p> : null}
        {action}
      </div>
    </div>
  );
}
