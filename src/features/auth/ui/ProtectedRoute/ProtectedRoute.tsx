import { useQueryClient } from '@tanstack/react-query';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAppDispatch, useAppSelector } from '../../../../app/store/hooks';
import {
  continuedOnThisDevice, loggedOut, selectAccountLock, selectAuthUser, selectIsAuthenticated, selectManualLogout, selectRoleChange, selectSessionExpired,
  selectSessionReplaced,
} from '../../model/authSlice';
import { useCurrentUserQuery } from '../../api/useCurrentUserQuery';
import { PageLoader } from '../../../../shared/ui/PageLoader/PageLoader';
import { ContentState } from '../../../../shared/ui/ContentState/ContentState';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { ACCOUNT_BLOCKED_PATH } from '../../lib/accountLock';
import { canAccessCabinet } from '../../lib/cabinetAccess';
import { UnknownRoleError } from '../../lib/unknownRoleError';
import { useLogoutMutation } from '../../api/useLogoutMutation';
import { ChangePasswordDialog } from '../ChangePasswordDialog/ChangePasswordDialog';
import { RoleChangedScreen } from '../RoleChanged/RoleChangedScreen';
import { SessionReplacedScreen } from '../SessionReplaced/SessionReplacedScreen';

export function ProtectedRoute() {
  const { t } = useTranslation();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const manualLogout = useAppSelector(selectManualLogout);
  // Sessiya tugagan: sahifa joyida, ustida qayta kirish oynasi (AppShell) — login'ga otilmaydi.
  const sessionExpired = useAppSelector(selectSessionExpired);
  // Hisob yopildi (FE-15): sahifa ochiq bo'lsa — ustida oyna (AppShell), profil hali yo'q bo'lsa — karkassiz sahifa.
  const accountLock = useAppSelector(selectAccountLock);
  const roleChange = useAppSelector(selectRoleChange);
  // Boshqa qurilmadan kirildi (FE-69): sahifa o'rniga karkassiz tushuntirish.
  const sessionReplaced = useAppSelector(selectSessionReplaced);
  const user = useAppSelector(selectAuthUser);
  const dispatch = useAppDispatch();
  const queryClient = useQueryClient();
  const location = useLocation();
  const currentUserQuery = useCurrentUserQuery();
  const logoutMutation = useLogoutMutation();

  if (accountLock && !user) return <Navigate to={ACCOUNT_BLOCKED_PATH} replace />;

  if (sessionReplaced) {
    return (
      <SessionReplacedScreen
        info={sessionReplaced}
        user={user}
        onSignOut={() => {
          queryClient.clear();
          dispatch(loggedOut({ manual: true }));
        }}
        // Sahifa va kesh joyida — ustida qayta kirish oynasi (umumiy-sessiya 2); foydalanuvchi noma'lum — kirish sahifasi.
        onContinue={() => dispatch(continuedOnThisDevice())}
      />
    );
  }

  if (!isAuthenticated && !sessionExpired && !accountLock) {
    // Qo'lda chiqishda qaytish manzili saqlanmaydi (keyingi kirgan boshqa odam bo'lishi mumkin).
    return <Navigate to="/login" replace state={manualLogout ? null : { from: location }} />;
  }

  if (currentUserQuery.isPending) {
    return <PageLoader />;
  }

  // Backend bilmagan rol (masalan, eski SELLER): karkas o'zi menyusiz «Noma’lum rol»
  // holatini, sabab va chiqish yo'lini ko'rsatadi (umumiy-403, FE-01 TC3).
  if (currentUserQuery.error instanceof UnknownRoleError) {
    return <Outlet />;
  }

  if (currentUserQuery.isError) {
    return (
      <ContentState
        state="error"
        description={t('auth.profileLoadError')}
        onAction={() => void currentUserQuery.refetch()}
      />
    );
  }

  if (!canAccessCabinet(currentUserQuery.data)) {
    return (
      <ContentState
        state="forbidden"
        title={t('auth.accountUnavailableTitle')}
        description={t('auth.accountUnavailableDescription')}
        actionLabel={t('auth.switchAccount')}
        onAction={() => logoutMutation.mutate()}
      />
    );
  }

  // O'sha odam qayta kirdi, roli boshqa (umumiy-sessiya 9): eski rol sahifasi o'rniga karkassiz «Rolingiz o‘zgardi».
  if (roleChange && user?.role === roleChange.after) return <RoleChangedScreen user={user} before={roleChange.before} />;

  // BE-140 (FE-107): vaqtinchalik parol — server boshqa yo'llarni 403 `PASSWORD_CHANGE_REQUIRED` bilan yopadi, kabinet
  // (va optovik shartnomasi) o'rniga yopilmaydigan «Yangi parol o‘rnating» oynasi.
  if (currentUserQuery.data?.mustChangePassword) return <ChangePasswordDialog />;

  return <Outlet />;
}
