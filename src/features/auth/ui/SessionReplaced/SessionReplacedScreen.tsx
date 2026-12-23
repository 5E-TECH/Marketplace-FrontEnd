import { LogOut, MonitorSmartphone, ShieldAlert } from 'lucide-react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../../shared/lib/personName';
import { formatUzPhone } from '../../../../shared/lib/phone';
import { BareButton, BareFacts, BareLayout, BareNote } from '../../../../shared/ui/BareLayout/BareLayout';
import { lastLoginText } from '../../../staff/lib/staffFormat';
import { deviceTitle, type SessionReplaced } from '../../lib/boundDevice';
import { ROLE_LABEL_KEYS } from '../../lib/roleLabels';
import type { AuthUser } from '../../model/authTypes';

interface SessionReplacedScreenProps {
  info: SessionReplaced;
  /** Sessiya egasi; noma'lum bo'lsa «Hisob» qatori chiqmaydi. */
  user: AuthUser | null;
  onSignOut: () => void;
  onContinue: () => void;
}

/**
 * Karkassiz «Hisobingizga boshqa qurilmadan kirildi» (umumiy-sessiya 11, TEL-10; taklif BE-94 `SESSION_REPLACED`):
 * kim, yangi kirish (qurilma va vaqt — server bermasa qator yo'q), operatorda bronlar 10 daqiqada navbatga qaytishi,
 * «Bu siz bo‘lmasangiz» ogohlantirishi. «Shu qurilmada davom etish» — qayta kirish oynasi (boshqa qurilma chiqadi).
 */
export function SessionReplacedScreen({ info, user, onSignOut, onContinue }: SessionReplacedScreenProps) {
  const { t } = useTranslation();
  const who = user ? [user.name.trim() ? shortPersonName(user.name) : formatUzPhone(user.phone), t(ROLE_LABEL_KEYS[user.role])].join(' · ') : null;
  const device = info.device ? deviceTitle(info.device, t) : null;
  const when = info.at ? lastLoginText(info.at, t) : null;
  const newLogin = device && when ? t('dvb.replaced.newLoginValue', { device, when }) : device ?? when;
  const rows = [
    { key: 'account', label: t('dvb.replaced.account'), value: who },
    { key: 'login', label: t('dvb.replaced.newLogin'), value: newLogin },
    // 5-qoida: bron 10 daqiqa — natija kiritilmasa navbatga qaytadi.
    { key: 'bookings', label: t('dvb.replaced.bookings'), value: user?.role === 'OPERATOR_LEAD' ? t('dvb.replaced.bookingsValue') : null },
  ].filter((row): row is { key: string; label: string; value: string } => Boolean(row.value));

  return (
    <BareLayout
      icon={<MonitorSmartphone />}
      tone="warning"
      title={t('dvb.replaced.title')}
      lead={t('dvb.replaced.lead')}
      actions={[
        <BareButton key="out" icon={<LogOut aria-hidden />} onClick={onSignOut}>{t('dvb.replaced.signOut')}</BareButton>,
        <BareButton key="here" primary onClick={onContinue}>{t('dvb.replaced.continue')}</BareButton>,
      ]}
      testId="session-replaced"
    >
      {rows.length ? <BareFacts items={rows} /> : null}
      <BareNote icon={<ShieldAlert />} title={t('dvb.replaced.noteTitle')}>{t('dvb.replaced.noteText')}</BareNote>
    </BareLayout>
  );
}
