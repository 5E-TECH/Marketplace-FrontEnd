import { Megaphone, ReceiptText, Truck, Wallet, Warehouse, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import styles from '../../../../pages/RegisterPage/RegisterPage.module.css';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';

const BENEFITS: ReadonlyArray<{ icon: LucideIcon; title: TranslationKey; text: TranslationKey }> = [
  { icon: Warehouse, title: 'wc.benefit.ownTitle', text: 'wc.benefit.ownText' },
  { icon: Megaphone, title: 'wc.benefit.adsTitle', text: 'wc.benefit.adsText' },
  { icon: Truck, title: 'wc.benefit.deliveryTitle', text: 'wc.benefit.deliveryText' },
  { icon: Wallet, title: 'wc.benefit.priceTitle', text: 'wc.benefit.priceText' },
  { icon: ReceiptText, title: 'wc.benefit.actTitle', text: 'wc.benefit.actText' },
];

/**
 * «Siz tovar berasiz — sotish, yetkazish va pul yig‘ishni platforma bajaradi» (optovik-royxat, -imzo, -yopiq):
 * desktopda navy ustun, telefon va planshetda forma ostida och blok. Pastki izoh sahifaga qarab.
 */
export function GateAside({ tone, brand, note }: { tone: 'navy' | 'light'; brand: ReactNode; note: 'apply' | 'sign' }) {
  const { t } = useTranslation();
  return (
    <aside className={tone === 'navy' ? styles.benefitsNavy : styles.benefitsLight} aria-labelledby="wholesaler-benefits">
      {brand}
      <div className={styles.benefitsBody}>
        <h2 id="wholesaler-benefits" className={styles.benefitsTitle}>{t('wc.benefit.title')}</h2>
        <ul className={styles.benefitList}>
          {BENEFITS.map(({ icon: Icon, title, text }) => (
            <li key={title} className={styles.benefit}>
              <span className={styles.benefitIcon} aria-hidden><Icon size={18} /></span>
              <span className={styles.benefitText}>
                <span className={styles.benefitTitle}>{t(title)}</span>
                <span className={styles.benefitDescription}>{t(text)}</span>
              </span>
            </li>
          ))}
        </ul>
      </div>
      <p className={styles.benefitsNote}>{t(note === 'sign' ? 'wc.benefit.noteSign' : 'wc.benefit.noteApply')}</p>
    </aside>
  );
}
