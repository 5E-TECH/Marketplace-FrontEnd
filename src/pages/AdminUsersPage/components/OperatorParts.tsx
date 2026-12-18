import { Dropdown } from 'antd';
import { Ban, Ellipsis, Headset, KeyRound, ShieldCheck, UserRound, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { presenceParts, statsText } from '../../../features/staff/lib/operatorFormat';
import { phonePlace, phoneText } from '../../../features/staff/model/operatorPhone';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { OperatorRow, Presence } from '../model/operatorTeam';
import styles from './OperatorsTab.module.css';

export type OperatorAction = 'phone' | 'team' | 'card' | 'password' | 'block' | 'unblock';

/** Nuqta + so'z (Onlayn, Tanaffus, Oflayn; ichki raqam, mobil, Biriktirilmagan). */
export function Dot({ tone, children }: { tone: 'success' | 'warning' | 'muted' | 'danger'; children: string }) {
  return <span className={styles.dot} data-tone={tone}>{children}</span>;
}

const PRESENCE_TONE: Record<Exclude<Presence, 'BLOCKED'>, 'success' | 'warning' | 'muted'> = { ONLINE: 'success', BREAK: 'warning', OFFLINE: 'muted' };

/** «Hozir»: holat va qachondan; bloklangan — belgi va «Blokdan chiqarish». `split` — planshetda ikki qator. */
export function PresenceCell({ row, split = false, onUnblock }: { row: OperatorRow; split?: boolean; onUnblock?: () => void }) {
  const { t } = useTranslation();
  if (row.presence === 'BLOCKED') {
    return (
      <span className={styles.blockedCell}>
        <Badge tone="danger" icon={Ban}>{t('staff.status.blocked')}</Badge>
        {onUnblock ? <button type="button" className={styles.linkButton} onClick={onUnblock}>{t('staff.unblock')}</button> : null}
      </span>
    );
  }
  const { since, detail } = presenceParts(row.user, row.live, t);
  // Planshetda onlayn — ikki qator («13:15 dan» va «suhbatda 01:12 · L-1284»); tanaffus va oflayn — bitta.
  const lines = split && row.presence === 'ONLINE' ? [since, detail] : [[since, detail].filter(Boolean).join(' · ')];
  return (
    <span className={styles.presence}>
      <Dot tone={PRESENCE_TONE[row.presence]}>{t(`staff.ops.state.${row.presence}`)}</Dot>
      {lines.filter(Boolean).map((line) => <span key={line} className={styles.presenceLine}>{line}</span>)}
    </span>
  );
}

/**
 * «Telefon» (dizayndagi «Softfon hisobi» ustuni o'rnida, BE-15): raqam chipi va tur; biriktirilmagan — qizil nuqta
 * («Qo‘ng‘iroq» tugmasi chiqmaydi). `withPlace` — planshetda ish joyi shu ustun ostida.
 */
export function PhoneCell({ row, withPlace = false }: { row: OperatorRow; withPlace?: boolean }) {
  const { t } = useTranslation();
  const { phone } = row;
  if (phone === undefined) return <span className={styles.muted}>—</span>;
  if (phone === null) return <Dot tone="danger">{t('oph.none')}</Dot>;
  return (
    <span className={styles.phoneStack}>
      <span className={styles.phoneLine}>
        <span className={styles.account}>{phoneText(phone)}</span>
        <Dot tone="success">{t(`oph.kindLower.${phone.kind}`)}</Dot>
      </span>
      {withPlace ? <span className={styles.sub}>{row.user.isBlocked ? '—' : t(`oph.place.${phonePlace(phone.kind)}`)}</span> : null}
    </span>
  );
}

/** «Ish joyi»: telefon turidan — ofis (ichki raqam: SIP telefon yoki softfon) yoki masofadan (mobil). */
export function PlaceCell({ row }: { row: OperatorRow }) {
  const { t } = useTranslation();
  const { phone } = row;
  if (!phone || row.user.isBlocked) return <span className={styles.muted}>—</span>;
  const place = phonePlace(phone.kind);
  return (
    <span className={styles.stack}>
      <span className={styles.main}>{t(`oph.place.${place}`)}</span>
      <span className={styles.sub}>{t(`oph.placeSub.${place}`)}</span>
    </span>
  );
}

export function StatsCell({ row }: { row: OperatorRow }) {
  const { t } = useTranslation();
  if (!row.stats || row.user.isBlocked) return <span className={styles.muted}>—</span>;
  const text = statsText(row.stats, t);
  return (
    <span className={styles.stack}>
      <span className={styles.statsMain}>{text.main}</span>
      <span className={styles.statsSub}>{text.sub}</span>
    </span>
  );
}

/** Qator menyusi (admin-operatorlar-jamoasi.holatlar «Qator menyusi»): telefon, jamoa, karta, parol; bloklash — oxirida. */
export function OperatorRowMenu({ label, blocked, onAction }: { label: string; blocked: boolean; onAction: (action: OperatorAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const items = [
    { key: 'phone', icon: <Headset aria-hidden />, label: t('oph.menu') },
    { key: 'team', icon: <UsersRound aria-hidden />, label: t('staff.ops.menu.team') },
    { key: 'card', icon: <UserRound aria-hidden />, label: t('staff.ops.menu.card') },
    { key: 'password', icon: <KeyRound aria-hidden />, label: t('staff.menu.password') },
    { type: 'divider' as const },
    blocked
      ? { key: 'unblock', icon: <ShieldCheck aria-hidden />, label: t('staff.menu.unblock') }
      : { key: 'block', icon: <Ban aria-hidden />, label: t('staff.menu.block'), danger: true },
  ];
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={`${rowMenu.root} ${styles.menu}`}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          setOpen(false);
          window.setTimeout(() => onAction(key as OperatorAction));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}
