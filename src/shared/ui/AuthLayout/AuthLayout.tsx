import { LogOut } from 'lucide-react';
import type { ReactNode } from 'react';
import { BRAND } from '../../config/brand';
import { initials } from '../../lib/initials';
import { useMediaQuery } from '../../lib/useMediaQuery';
import { LanguageSwitcher } from '../LanguageSwitcher/LanguageSwitcher';
import styles from './AuthLayout.module.css';

const BRAND_ICON = '/brand/elchi-app-icon.png';

interface AuthLayoutProps {
  /**
   * Yon blok: desktop'da chapdagi navy ustun (`brand` bilan), telefonda forma
   * ostidagi och blok (umumiy-kirish, sotuvchi-royxat).
   */
  renderAside: (tone: 'navy' | 'light', brand: ReactNode) => ReactNode;
  children: ReactNode;
  /** Planshetda forma bo'sh joy markazida (umumiy-kirish.planshet, umumiy-2fa); sukut — tepada (sotuvchi-royxat). */
  centered?: boolean;
  /**
   * Kirgan foydalanuvchi (optovik-imzo, optovik-yopiq): desktopda til yonida chip va «Chiqish», telefon va planshetda
   * navy qatorda 44 px chiqish belgisi.
   */
  account?: AuthAccount;
}

export interface AuthAccount {
  name: string;
  caption: string;
  logoutLabel: string;
  onLogout: () => void;
}

/** Kirish va ro'yxat sahifalari karkasi: navy ustun + markazdagi 400 px forma. */
export function AuthLayout({ renderAside, children, centered = false, account }: AuthLayoutProps) {
  // Telefon va planshet (< 1024): tepada navy qator (56 / 64 px), forma, ostida och blok — .mobil, .planshet.
  const compact = useMediaQuery('(max-width: 1023.98px)');
  const phone = useMediaQuery('(max-width: 767.98px)');

  if (compact) {
    return (
      <div className={[styles.phonePage, phone ? '' : styles.tabletPage, centered ? styles.centered : ''].filter(Boolean).join(' ')} data-auth-layout={phone ? 'phone' : 'tablet'}>
        <header className={styles.phoneHeader}>
          <span className={styles.brand}>
            <img src={BRAND_ICON} alt="" width={32} height={32} />
            <span>{BRAND.name}</span>
          </span>
          <span className={styles.phoneTools}>
            <LanguageSwitcher className={styles.navyLanguage} />
            {account ? (
              <button type="button" className={styles.navyLogout} aria-label={account.logoutLabel} onClick={account.onLogout}>
                <LogOut size={20} aria-hidden />
              </button>
            ) : null}
          </span>
        </header>
        <main className={styles.phoneMain}>{children}</main>
        {renderAside('light', null)}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {renderAside(
        'navy',
        <span className={`${styles.brand} ${styles.asideBrand}`}>
          <img src={BRAND_ICON} alt="" width={36} height={36} />
          <span>{BRAND.name}</span>
        </span>,
      )}
      <main className={styles.main}>
        <div className={styles.toolbar}>
          <LanguageSwitcher />
          {account ? (
            <>
              <span className={styles.toolbarDivider} aria-hidden />
              <span className={styles.account}>
                <span className={styles.accountAvatar} aria-hidden>{initials(account.name)}</span>
                <span className={styles.accountText}>
                  <span className={styles.accountName}>{account.name}</span>
                  <span className={styles.accountCaption}>{account.caption}</span>
                </span>
              </span>
              <button type="button" className={styles.logout} onClick={account.onLogout}>
                <LogOut size={16} aria-hidden />
                {account.logoutLabel}
              </button>
            </>
          ) : null}
        </div>
        <div className={styles.center}>{children}</div>
      </main>
    </div>
  );
}
