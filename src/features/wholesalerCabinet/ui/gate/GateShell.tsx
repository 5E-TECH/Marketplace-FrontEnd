import type { ReactNode } from 'react';
import { useAppSelector } from '../../../../app/store/hooks';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { AuthLayout } from '../../../../shared/ui/AuthLayout/AuthLayout';
import { useLogoutMutation } from '../../../auth/api/useLogoutMutation';
import { selectAuthUser } from '../../../auth/model/authSlice';
import { GateAside } from './GateAside';

interface GateShellProps {
  note: 'apply' | 'sign';
  /** Chipdagi nom: kompaniya (profil) — bo'lmasa hisob nomi. */
  name?: string;
  /** «Chiqish» o'rniga (imzo: «Imzolamasdan chiqasizmi?» oynasi). */
  onLogout?: () => void;
  children: ReactNode;
}

/** Karkassiz optovik sahifasi: navy ustun + 400/480 px ustun; kirgan bo'lsa yuqorida chip va «Chiqish». */
export function GateShell({ note, name, onLogout, children }: GateShellProps) {
  const { t } = useTranslation();
  const user = useAppSelector(selectAuthUser);
  const logout = useLogoutMutation();
  return (
    <AuthLayout
      renderAside={(tone, brand) => <GateAside tone={tone} brand={brand} note={note} />}
      account={
        user
          ? {
              name: name || user.name || user.phone,
              caption: t('wc.gate.roleLabel'),
              logoutLabel: t('wc.gate.logout'),
              onLogout: onLogout ?? (() => logout.mutate()),
            }
          : undefined
      }
    >
      {children}
    </AuthLayout>
  );
}
