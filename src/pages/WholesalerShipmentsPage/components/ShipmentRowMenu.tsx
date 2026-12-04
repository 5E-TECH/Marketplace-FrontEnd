import { Dropdown } from 'antd';
import { CircleX, Ellipsis, Eye, FileText, Pencil, Truck } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { ShipmentAction } from '../model/shipmentRows';
import styles from '../WholesalerShipmentsPage.module.css';

const ICONS: Record<ShipmentAction, ReactNode> = {
  open: <Eye aria-hidden />,
  edit: <Pencil aria-hidden />,
  sent: <Truck aria-hidden />,
  cancel: <CircleX aria-hidden />,
  act: <FileText aria-hidden />,
};

/**
 * Qator menyusi «⋯» (optovik-postavkalar holatlar 2): e'lon qilingan — ochish, tahrirlash, «Jo'natdim», bekor
 * (qizil, oxirida); qabul qilingan — ochish va akt PDF. Ochiq menyu qatorni belgilaydi.
 */
export function ShipmentRowMenu({ number, actions, open, onOpenChange, onAction }: {
  number: string;
  actions: readonly ShipmentAction[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAction: (action: ShipmentAction) => void;
}) {
  const { t } = useTranslation();
  const label = t('wc.ship.menu', { number });
  const items = actions.flatMap((action) => [
    ...(action === 'cancel' ? [{ type: 'divider' as const }] : []),
    { key: action, icon: ICONS[action], danger: action === 'cancel', label: t(`wc.ship.menu.${action}`) },
  ]);
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={onOpenChange}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          onOpenChange(false);
          // Menyu yopilgach oyna ochiladi — aks holda birinchi Escape menyuga ketadi.
          window.setTimeout(() => onAction(key as ShipmentAction));
        },
      }}
    >
      <button type="button" className={styles.menuButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}
