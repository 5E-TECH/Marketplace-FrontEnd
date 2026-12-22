import { CalendarClock, FileSignature, Headset, ShieldCheck, Wallet, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { useAppSelector } from '../../../app/store/hooks';
import styles from '../../../pages/RegisterPage/RegisterPage.module.css';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { AuthLayout } from '../../../shared/ui/AuthLayout/AuthLayout';
import { useLogoutMutation } from '../../auth/api/useLogoutMutation';
import { selectAuthUser } from '../../auth/model/authSlice';

const BENEFITS: ReadonlyArray<{ icon: LucideIcon; title: TranslationKey; text: TranslationKey }> = [
  { icon: Headset, title: 'omk.benefit.homeTitle', text: 'omk.benefit.homeText' },
  { icon: CalendarClock, title: 'omk.benefit.scheduleTitle', text: 'omk.benefit.scheduleText' },
  { icon: Wallet, title: 'omk.benefit.feeTitle', text: 'omk.benefit.feeText' },
  { icon: FileSignature, title: 'omk.benefit.contractTitle', text: 'omk.benefit.contractText' },
  { icon: ShieldCheck, title: 'omk.benefit.checkTitle', text: 'omk.benefit.checkText' },
];

/** «Uydan operator bo‘lib ishlang»: desktopda navy ustun, telefon va planshetda forma ostida och blok (optovik darvozasidek). */
function OperatorAside({ tone, brand }: { tone: 'navy' | 'light'; brand: ReactNode }) {
  const { t } = useTranslation();
  return (
    <aside className={tone === 'navy' ? styles.benefitsNavy : styles.benefitsLight} aria-labelledby="operator-benefits">
      {brand}
      <div className={styles.benefitsBody}>
        <h2 id="operator-benefits" className={styles.benefitsTitle}>{t('omk.benefit.title')}</h2>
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
      <p className={styles.benefitsNote}>{t('omk.benefit.note')}</p>
    </aside>
  );
}

/** Karkassiz YaTT operator sahifasi (ro'yxat, «Arizam»): navy ustun + forma ustuni; kirgan bo'lsa chip va «Chiqish». */
export function OperatorGateShell({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const logout = useLogoutMutation();
  return (
    <AuthLayout
      renderAside={(tone, brand) => <OperatorAside tone={tone} brand={brand} />}
      account={user ? { name: user.name || user.phone, caption: t('omk.gate.role'), logoutLabel: t('omk.gate.logout'), onLogout: () => logout.mutate() } : undefined}
    >
      {children}
    </AuthLayout>
  );
}
