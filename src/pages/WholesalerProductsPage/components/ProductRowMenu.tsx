import { Dropdown } from 'antd';
import { CircleX, Copy, Ellipsis, Eye, PackagePlus, Pencil, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import styles from '../WholesalerProductsPage.module.css';

export type ProductAction = 'open' | 'continue' | 'copy' | 'delete' | 'fix' | 'reason' | 'shipment';

const ICONS: Record<ProductAction, ReactNode> = {
  open: <Eye aria-hidden />,
  continue: <Pencil aria-hidden />,
  copy: <Copy aria-hidden />,
  delete: <Trash2 aria-hidden />,
  fix: <Pencil aria-hidden />,
  reason: <CircleX aria-hidden />,
  shipment: <PackagePlus aria-hidden />,
};

/**
 * Qator menyusi «⋯» (optovik-mahsulotlar holatlar 2.3): qoralama — davom ettirish, nusxa, o'chirish; rad etilgan —
 * sabab va yangi taklif; faol — postavka arizasi. O'chirish — oxirida, qizil.
 */
export function ProductRowMenu({ name, actions, onAction }: { name: string; actions: readonly ProductAction[]; onAction: (action: ProductAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t('wc.products.menu', { name });
  const items = actions.flatMap((action) => [
    ...(action === 'delete' && actions.length > 1 ? [{ type: 'divider' as const }] : []),
    { key: action, icon: ICONS[action], danger: action === 'delete', label: t(`wc.products.menu.${action}` as TranslationKey) },
  ]);
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          setOpen(false);
          // Menyu yopilgach oyna ochiladi — aks holda birinchi Escape menyuga ketadi.
          window.setTimeout(() => onAction(key as ProductAction));
        },
      }}
    >
      <button type="button" className={styles.menuButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}
