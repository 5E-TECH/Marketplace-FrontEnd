import { X } from 'lucide-react';
import { Fragment } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { findNavSection, getNavGroups, prefetchRoute } from '../../app/router/routeAccess';
import { BalancePocket } from '../../features/affiliate/ui/BalancePocket';
import type { AppRoute } from '../../app/router/routeManifest';
import type { UserRole } from '../../features/auth/model/authTypes';
import { BRAND } from '../../shared/config/brand';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { LanguageSwitcher } from '../../shared/ui/LanguageSwitcher/LanguageSwitcher';
import styles from './AppShell.module.css';

const BRAND_ICON = '/brand/elchi-app-icon.png';

/** Brend qatori (karkas-E 1.2): ilova belgisi 32 px va nom. */
export function BrandRow({ children }: { children?: React.ReactNode }) {
  return (
    <div className={styles.brand}>
      <img className={styles.brandIcon} src={BRAND_ICON} alt="" width={32} height={32} />
      <span className={styles.brandName}>{BRAND.name}</span>
      {children}
    </div>
  );
}

const noCount = () => null;
const alwaysVisible = () => true;

/** Menyu bandi; jonli soni bo'lsa — o'ngda pill, ekran o'quvchiga to'liq nom («Navbat, 14 ta lid»). */
function NavItem({ route, active, onNavigate }: { route: AppRoute; active: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const useCount = route.useNavCount ?? noCount;
  const useVisible = route.useNavVisible ?? alwaysVisible;
  const badge = useCount();
  // Rol ichidagi guruh bandi (YaTT operator «Kabinetim», FE-57): boshqalarga chiqmaydi.
  if (!useVisible()) return null;
  return (
    <li>
      <Link
        to={route.path}
        className={styles.item}
        aria-current={active ? 'page' : undefined}
        aria-label={badge?.label}
        onPointerEnter={() => prefetchRoute(route.path)}
        onFocus={() => prefetchRoute(route.path)}
        onClick={onNavigate}
      >
        {route.navIcon}
        <span>{t(route.label)}</span>
        {badge ? <span className={styles.navCount} data-testid="nav-count" aria-hidden>{badge.count}</span> : null}
      </Link>
    </li>
  );
}

/** Rol menyusi bandlari (1.3–1.4); admin'da guruh sarlavhalari bilan. */
function NavItems({ role, onNavigate }: { role: UserRole; onNavigate?: () => void }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = findNavSection(pathname)?.path;
  return (
    <div className={styles.menu}>
      {getNavGroups(role, { withAudience: true }).map((group, index) => (
        <Fragment key={group.label ?? index}>
          {group.label ? <p className={styles.groupLabel}>{t(group.label)}</p> : null}
          <ul className={styles.items}>
            {group.routes.map((route) => (
              <NavItem key={route.path} route={route} active={route.path === active} onNavigate={onNavigate} />
            ))}
          </ul>
        </Fragment>
      ))}
    </div>
  );
}

/** Desktop menyusi: 260 px navy ustun. */
export function SideNav({ role }: { role: UserRole }) {
  const { t } = useTranslation();
  return (
    <nav className={styles.nav} aria-label={t('shell.mainMenu')}>
      <BrandRow />
      <NavItems role={role} />
      {role === 'AFFILIATE' ? <BalancePocket /> : null}
    </nav>
  );
}

/** Planshet va telefon chap paneli (4.3): yopish ×, bandlar, pastda til. */
export function DrawerNav({ role, onClose }: { role: UserRole; onClose: () => void }) {
  const { t } = useTranslation();
  return (
    <nav className={styles.drawerNav} aria-label={t('shell.mainMenu')}>
      <BrandRow>
        <button type="button" className={styles.drawerClose} aria-label={t('shell.closeMenu')} onClick={onClose}>
          <X aria-hidden />
        </button>
      </BrandRow>
      <NavItems role={role} onNavigate={onClose} />
      <div className={styles.drawerLanguage}>
        <span className={styles.drawerLanguageLabel}>{t('shell.language')}</span>
        <LanguageSwitcher variant="full" />
      </div>
    </nav>
  );
}

/** Omborchi relsi (5.5): 96 px, band 64 px, ikonka 22 va qisqa yorliq. */
export function WarehouseRail({ role }: { role: UserRole }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const active = findNavSection(pathname)?.path;
  const routes = getNavGroups(role).flatMap(({ routes: groupRoutes }) => groupRoutes);
  return (
    <nav className={styles.rail} aria-label={t('shell.mainMenu')}>
      <div className={styles.railBrand}>
        <img className={styles.brandIcon} src={BRAND_ICON} alt={BRAND.name} width={32} height={32} />
      </div>
      <ul className={styles.railItems}>
        {routes.map((route) => (
          <li key={route.path}>
            <Link
              to={route.path}
              className={styles.railItem}
              aria-current={route.path === active ? 'page' : undefined}
              aria-label={t(route.label)}
              onPointerEnter={() => prefetchRoute(route.path)}
            >
              {route.navIcon}
              <span aria-hidden>{t(route.railLabel ?? route.label)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
