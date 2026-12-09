import { Dropdown } from 'antd';
import { AudioLines, Ellipsis, EllipsisVertical, HandCoins, Power } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import styles from '../SupervisorOperatorProfilePage.module.css';

export interface ProfileMenuProps {
  name: string;
  phone: boolean;
  /** Varaq tavsifi (telefon): «Onlayn · 13:15 dan · bronlari 1/5». */
  summary: string;
  recordingsHref: string;
  /** Oflayn operator holatini nazoratchi o'zgartirmaydi (FE-11 qoidasi). */
  stateDisabled: boolean;
  /** Bonus so'rovi: ochiq hodisa yo'q yoki so'rov allaqachon kutilmoqda — sabab izohi. */
  bonusBlocked: string | null;
  onState: () => void;
  onBonus: () => void;
}

/**
 * ⋯ «{ism} amallari» (holatlar 3): qo'ng'iroq yozuvlari, holatini o'zgartirish, ajratgich, bonusni qaytarishni
 * so'rash. Desktop va planshetda — 280 px menyu, telefonda — pastdan varaq.
 */
export function ProfileMenu({ name, phone, summary, recordingsHref, stateDisabled, bonusBlocked, onState, onBonus }: ProfileMenuProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const label = t('so.row.actions', { name });

  if (phone) {
    return (
      <>
        <button type="button" className={styles.iconButton} data-bordered aria-haspopup="dialog" aria-label={label} title={label} onClick={() => setOpen(true)} data-testid="profile-menu">
          <EllipsisVertical aria-hidden />
        </button>
        {open ? (
          <Dialog open title={t('so.d.sheetTitle', { name })} description={summary} icon={<EllipsisVertical />} tone="neutral" onClose={() => setOpen(false)} testId="profile-actions-sheet">
            <ul className={styles.sheetMenu} role="menu">
              <li role="none"><Link role="menuitem" to={recordingsHref}><AudioLines aria-hidden />{t('so.menu.recordings')}</Link></li>
              <li role="none">
                <button type="button" role="menuitem" disabled={stateDisabled} onClick={() => { setOpen(false); onState(); }}><Power aria-hidden />{t('so.menu.state')}</button>
              </li>
              <li role="separator" />
              <li role="none">
                <button type="button" role="menuitem" disabled={Boolean(bonusBlocked)} title={bonusBlocked ?? undefined} onClick={() => { setOpen(false); onBonus(); }}>
                  <HandCoins aria-hidden />{t('opr.menu.bonus')}
                </button>
              </li>
            </ul>
          </Dialog>
        ) : null}
      </>
    );
  }

  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={`${rowMenu.root} ${styles.menuRoot}`}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items: [
          { key: 'recordings', icon: <AudioLines aria-hidden />, label: t('so.menu.recordings') },
          { key: 'state', icon: <Power aria-hidden />, label: t('so.menu.state'), disabled: stateDisabled },
          { type: 'divider' },
          { key: 'bonus', icon: <HandCoins aria-hidden />, label: <span title={bonusBlocked ?? undefined}>{t('opr.menu.bonus')}</span>, disabled: Boolean(bonusBlocked) },
        ],
        onClick: ({ key }) => {
          setOpen(false);
          if (key === 'recordings') void navigate(recordingsHref);
          // Menyu yopilib bo'lgach oyna ochiladi (fokus oynaga o'tadi).
          if (key === 'state') window.setTimeout(onState);
          if (key === 'bonus') window.setTimeout(onBonus);
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} data-testid="profile-menu">
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}
