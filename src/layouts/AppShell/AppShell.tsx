import { shortPersonName } from '../../shared/lib/personName';
import { App, Drawer } from 'antd';
import { RefreshCw } from 'lucide-react';
import { Suspense, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { findNavSection, findRoute, getRoleShell } from '../../app/router/routeAccess';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useLogoutMutation } from '../../features/auth/api/useLogoutMutation';
import { ROLE_LABEL_KEYS } from '../../features/auth/lib/roleLabels';
import { UnknownRoleError } from '../../features/auth/lib/unknownRoleError';
import { selectAccountLock, selectAuthUser, selectSessionExpired } from '../../features/auth/model/authSlice';
import { AccountLockDialog } from '../../features/auth/ui/AccountLock/AccountLockDialog';
import { SessionExpiredDialog } from '../../features/auth/ui/SessionExpiredDialog/SessionExpiredDialog';
import { NotificationBell } from '../../features/notifications/ui/NotificationBell/NotificationBell';
import { OperatorBookingsClock, OperatorStateSwitch } from '../../features/operator/ui/OperatorStatusBar';
import { SoftphoneProvider } from '../../features/operator/softphone/SoftphoneProvider';
import { PendingAgreementsDialog } from '../../features/sellerProfile/ui/PendingAgreementsDialog';
import { ChangePasswordDialog } from '../../features/auth/ui/ChangePasswordDialog/ChangePasswordDialog';
import { SupervisorTopStatus } from '../../features/supervisor/ui/SupervisorTopStatus';
import { WarehouseTopStatus } from '../../features/warehouse/ui/WarehouseTopStatus';
import { ConnectionBanner } from '../../shared/ui/ConnectionBanner/ConnectionBanner';
import { ContentErrorBoundary } from '../../shared/ui/ErrorBoundary/ContentErrorBoundary';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../shared/lib/phone';
import { PageBackContext, PageHeaderSlotContext, PageStatusContext, PageTitleContext, type PageBack, type PageStatus } from '../../shared/ui/PageHeader/pageTitle';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { DrawerNav, SideNav, WarehouseRail } from './NavMenu';
import { TopBar, UserMenu, type ShellLayout } from './TopBar';
import { UnknownRoleShell } from './UnknownRoleShell';
import { useShellLayout } from './useShellLayout';
import styles from './AppShell.module.css';

const LAYOUT_CLASS: Record<ShellLayout, string | undefined> = {
  desktop: undefined,
  // Omborchi relsi bilan yuqori qator planshetdagidek: tugmalar 44 px.
  rail: styles.tablet,
  tablet: styles.tablet,
  phone: styles.phone,
};

/**
 * Barcha rollar uchun yagona panel karkasi (FE-01, docs/dizayn/karkas-E.md).
 * Rolga qarab faqat menyu bandlari va `roleShells` ko'rinishi farq qiladi.
 * Sahifa nomi faqat yuqori qatordagi `h1` da — sahifa uni `usePageTitle` orqali beradi.
 */
export default function AppShell() {
  const { message } = App.useApp();
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const user = useAppSelector(selectAuthUser);
  const sessionExpired = useAppSelector(selectSessionExpired);
  const accountLock = useAppSelector(selectAccountLock);
  const currentUserQuery = useCurrentUserQuery();
  const logoutMutation = useLogoutMutation();
  const shell = user ? getRoleShell(user.role) : null;
  const route = findRoute(pathname);
  // FE-32: nazoratchi operator ish joyida — yuqori qator operatornikidek (holat, softfon, bronlar), ko'rinish ham
  // operator ish joyidek (desktop 1280 dan): uch ustunli ish joyi chap menyu bilan torayib qolmasin.
  // Faqat marshrut nazoratchiga ochiq bo'lsa: qaror «yo'q» (`VITE_SUPERVISOR_WORKSPACE=false`) da `/operator` 403 —
  // u yerda holat, bronlar va softfon (`/operator/*` so'rovlari) ham bo'lmaydi.
  const supervisorDesk = user?.role === 'SUPERVISOR' && Boolean(route?.path.startsWith('/operator')) && Boolean(route?.roles.includes('SUPERVISOR'));
  const desk = user?.role === 'OPERATOR_LEAD' || supervisorDesk;
  const layout = useShellLayout(supervisorDesk ? 'workspace' : shell?.variant);
  const [pageTitle, setPageTitle] = useState<string | null>(null);
  const [pageStatus, setPageStatus] = useState<PageStatus | null>(null);
  const [pageBack, setPageBack] = useState<PageBack | 'none' | null>(null);
  const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
  // Panel qaysi manzilda ochilgan bo'lsa, faqat o'sha yerda ochiq: boshqa sahifaga o'tganda o'zi yopiladi.
  const [drawerPath, setDrawerPath] = useState<string | null>(null);

  const handleLogout = () => {
    logoutMutation.mutate(undefined, {
      onError: () => void message.warning(t('auth.localSessionCleared')),
    });
  };

  if (currentUserQuery.error instanceof UnknownRoleError) {
    return (
      <UnknownRoleShell
        error={currentUserQuery.error}
        checkedAt={currentUserQuery.errorUpdatedAt}
        onRecheck={() => void currentUserQuery.refetch()}
        onLogout={handleLogout}
      />
    );
  }

  if (!user || !shell) return <PageLoader />;

  const section = route?.section ? findNavSection(pathname) : undefined;
  const back = pageBack === 'none' ? undefined : pageBack ?? (section ? { path: section.path, label: t(section.label) } : undefined);
  const title = pageTitle ?? (route ? t(route.label) : '');
  const usesDrawer = layout === 'tablet' || layout === 'phone';
  const touch = layout !== 'desktop';
  const closeDrawer = () => setDrawerPath(null);

  const shellView = (
    <div
      className={`${styles.shell} ${LAYOUT_CLASS[layout] ?? ''}`.trim()}
      data-testid={shell.area === 'admin' ? 'admin-layout' : 'app-layout'}
      data-shell={shell.variant}
      data-layout={layout}
    >
      {layout === 'desktop' ? <SideNav role={user.role} /> : null}
      {layout === 'rail' ? <WarehouseRail role={user.role} /> : null}
      {usesDrawer ? (
        <Drawer
          placement="left"
          size="min(296px, 86%)"
          open={drawerPath === pathname}
          onClose={closeDrawer}
          closable={false}
          rootClassName={styles.drawerRoot}
        >
          <DrawerNav role={user.role} onClose={closeDrawer} />
        </Drawer>
      ) : null}

      <div className={styles.column}>
        <TopBar
          layout={layout}
          title={title}
          back={back}
          onMenuOpen={usesDrawer ? () => setDrawerPath(pathname) : undefined}
          afterTitle={desk ? (layout === 'desktop' ? (
            <>
              <OperatorStateSwitch supervisor={supervisorDesk} />
              {/* Operator sahifasi boshqaruvi (Statistikam «Davr:» — operator-statistikam, karkas-E 3.2). */}
              <span ref={setHeaderSlot} className={styles.headerSlot} />
            </>
          ) : undefined) : (
            <>
              {/* Sahifa boshqaruvi (desktop): «Davr:» pilli va hokazo — `usePageHeaderSlot`. */}
              {layout === 'desktop' ? <span ref={setHeaderSlot} className={styles.headerSlot} /> : null}
              {pageStatus ? <PageStatusLine status={pageStatus} /> : null}
            </>
          )}
          // Nazoratchi telefonda holatni o'zgartirmaydi (nazoratchi-ish-joyi.mobil) — yuqori qatorda faqat qo'ng'iroqcha va avatar.
          beforeTools={desk ? (layout === 'desktop' ? <OperatorBookingsClock /> : supervisorDesk && layout === 'phone' ? undefined : <OperatorStateSwitch compact supervisor={supervisorDesk} />) : user.role === 'WAREHOUSE' ? <WarehouseTopStatus /> : user.role === 'SUPERVISOR' ? <SupervisorTopStatus clock={layout === 'desktop'} /> : undefined}
          bell={<NotificationBell role={user.role} layout={layout} />}
          user={
            <UserMenu
              // Yangi sotuvchida ism yo'q (ro'yxat faqat telefon bilan, FE-04) — Profilda kiritadi.
              name={user.name.trim() && user.role !== 'WHOLESALER' ? shortPersonName(user.name) : user.name.trim() || formatUzPhone(user.phone)}
              roleLabel={t(ROLE_LABEL_KEYS[user.role])}
              touch={touch}
              profilePath={shell.profilePath}
              onLogout={handleLogout}
            />
          }
        />
        {/* Operator, planshet (operator-softfon.planshet, operator-karkas.planshet): «Softfon · Bronlarim · soat» sarlavha ostida alohida qatorda. */}
        {desk && layout === 'tablet' ? <div className={styles.subBar}><OperatorBookingsClock row /></div> : null}
        <ConnectionBanner />
        {/* FE-107: vaqtinchalik parol bilan kirgan — sotuvchida oferta oynasidan keyin, boshqalarda darhol yangi parol. */}
        {accountLock ? <AccountLockDialog lock={accountLock} /> : sessionExpired ? <SessionExpiredDialog panelName={title} />
          : user.role === 'AFFILIATE' ? <PendingAgreementsDialog fallback={user.mustChangePassword ? <ChangePasswordDialog /> : null} />
            : user.mustChangePassword ? <ChangePasswordDialog /> : null}
        <main className={styles.main} data-app-main>
          <PageTitleContext value={setPageTitle}>
            <PageBackContext value={setPageBack}>
            <PageStatusContext value={setPageStatus}>
              <PageHeaderSlotContext value={layout === 'desktop' ? headerSlot : null}>
                {/* Telefonda yuqori qator 56 px — sahifa holati mazmun tepasida. */}
                {layout === 'phone' && pageStatus ? <PageStatusLine status={pageStatus} /> : null}
                {/* Sahifa ichidagi kutilmagan xato — faqat mazmun joyida xato holati; menyu va yuqori qator qoladi. */}
                <ContentErrorBoundary resetKey={pathname}>
                  <Suspense fallback={<PageLoader compact />}>
                    <Outlet />
                  </Suspense>
                </ContentErrorBoundary>
              </PageHeaderSlotContext>
            </PageStatusContext>
            </PageBackContext>
          </PageTitleContext>
        </main>
      </div>
    </div>
  );
  // Operator softfoni (FE-10) butun panelda: sahifadan sahifaga o'tganda aloqa uzilmaydi, yuqori qatorda holati.
  // Nazoratchida — faqat ish joyida (FE-32): nazorat sahifalarida softfon ham, mikrofon so'rovi ham yo'q.
  return desk ? <SoftphoneProvider>{shellView}</SoftphoneProvider> : shellView;
}

/** «Statistika har soatda yangilanadi · 14:00» (sotuvchi-bosh yuqori qatori). */
function PageStatusLine({ status }: { status: PageStatus }) {
  return (
    <span className={styles.pageStatus} role="status">
      <RefreshCw size={14} aria-hidden />
      {status.label} · <strong>{status.value}</strong>
    </span>
  );
}
