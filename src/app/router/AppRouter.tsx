import { lazy, Suspense, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { ProtectedRoute } from '../../features/auth/ui/ProtectedRoute/ProtectedRoute';
import { PublicOnlyRoute } from '../../features/auth/ui/PublicOnlyRoute/PublicOnlyRoute';
import { SeoManager } from '../../shared/seo/SeoManager';
import { useAppSelector } from '../store/hooks';
import { selectAuthUser, selectIsAuthenticated } from '../../features/auth/model/authSlice';
import { useSmsLogin } from '../../features/auth/api/loginOptions';
import { OperatorGate } from '../../features/operatorMarket/ui/OperatorGate';
import { WholesalerGate } from '../../features/wholesalerCabinet/ui/CabinetGate';
import { cabinetGateRoutes, documentRoutes } from './routeManifest';
import { getRoleHome, pageRoutes } from './routeAccess';
import { RequireRole } from './RequireRole';

const AppShell = lazy(() => import('../../layouts/AppShell/AppShell'));
const LoginPage = lazy(() => import('../../pages/LoginPage/LoginPage'));
const RegisterPage = lazy(() => import('../../pages/RegisterPage/RegisterPage'));
const NotFoundPage = lazy(() => import('../../pages/NotFoundPage/NotFoundPage'));
const AccountBlockedPage = lazy(() => import('../../pages/AccountBlockedPage/AccountBlockedPage'));
const WholesalerSignUpPage = lazy(() => import('../../pages/WholesalerRegisterPage/WholesalerSignUpPage'));
const OperatorRegisterPage = lazy(() => import('../../pages/OperatorRegisterPage/OperatorRegisterPage'));
const RegistrationClosedPage = lazy(() => import('../../pages/RegistrationClosedPage/RegistrationClosedPage'));
const SharedUiTestPage = import.meta.env.DEV
  ? lazy(() => import('../../pages/__test__/SharedUiTestPage'))
  : null;

// Har sahifa uchun bitta lazy komponent: preload (`prefetchRoute`) bilan bir xil import.
const pages = new Map([...pageRoutes, ...documentRoutes, ...cabinetGateRoutes].map((route) => [route.path, lazy(route.load)]));

/** `/` — rolning o'z bosh sahifasi. */
function RoleHomeRedirect() {
  const role = useAppSelector(selectAuthUser)?.role;
  return <Navigate to={role ? getRoleHome(role) : '/login'} replace />;
}

/**
 * SMS kod bilan kirish o'chiq (FE-107): SMS bilan ro'yxat sahifalari yopiq — kirmagan foydalanuvchiga sabab va kirish
 * sahifasiga yo'l. Ro'yxatdan keyin sessiya ochilgan (optovik hujjatlari, YaTT «Arizam») — sahifa ochiq qoladi.
 */
function SmsRegistrationGate({ children }: { children: ReactNode }) {
  const smsLogin = useSmsLogin();
  const authenticated = useAppSelector(selectIsAuthenticated);
  return smsLogin || authenticated ? children : <RegistrationClosedPage />;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <SeoManager />
      <Suspense fallback={<PageLoader />}>
        <Routes>
          {SharedUiTestPage ? (
            <Route path="__test__/shared-ui" element={<SharedUiTestPage />} />
          ) : null}
          <Route element={<PublicOnlyRoute />}>
            <Route path="login" element={<LoginPage />} />
            <Route path="register" element={<SmsRegistrationGate><RegisterPage /></SmsRegistrationGate>} />
          </Route>
          {/* Optovik arizasi (FE-23, optovik-royxat): SMS → rekvizitlar → shartnoma; sessiya ochilgach shu sahifada hujjatlar qadami. */}
          <Route path="register/wholesaler" element={<SmsRegistrationGate><WholesalerSignUpPage /></SmsRegistrationGate>} />
          {/* YaTT operator arizasi (FE-57): SMS → shaxs, YaTT va bank → shartnoma; sessiya ochilgach «Arizam» (Tekshiruvda). */}
          <Route path="register/operator" element={<SmsRegistrationGate><OperatorRegisterPage /></SmsRegistrationGate>} />
          {/* Hisob yopilgan (FE-15): sessiya yo'q, karkassiz — `ACCOUNT_BLOCKED_PATH`. */}
          <Route path="account-blocked" element={<AccountBlockedPage />} />

          {/* Kirmagan foydalanuvchi har qanday manzildan login'ga; kirgani — panel ichida 404. */}
          <Route element={<ProtectedRoute />}>
            {[...documentRoutes, ...cabinetGateRoutes].map((route) => {
              const Page = pages.get(route.path);
              return Page ? <Route key={route.path} path={route.path} element={<RequireRole route={route}><Page /></RequireRole>} /> : null;
            })}
            {/* Optovik: kabinet yopiq bo'lsa (ro'yxat, imzo, tekshiruv) karkassiz sahifaga (FE-23); boshqa rollarga ta'sirsiz. */}
            {/* YaTT operator (FE-57): tasdiqlanmaguncha yoki yangi shartnoma qabul qilinmaguncha — «Arizam» (shtatdagiga ta'sirsiz). */}
            <Route element={<WholesalerGate><OperatorGate><AppShell /></OperatorGate></WholesalerGate>}>
              <Route index element={<RoleHomeRedirect />} />
              {pageRoutes.map((route) => {
                const Page = pages.get(route.path);
                return Page ? (
                  <Route
                    key={route.path}
                    path={route.path}
                    element={<RequireRole route={route}><Page /></RequireRole>}
                  />
                ) : null;
              })}
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Routes>
      </Suspense>
    </BrowserRouter>
  );
}
