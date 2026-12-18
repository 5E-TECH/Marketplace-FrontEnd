import { Dropdown, type MenuProps } from 'antd';
import { Ban, Ellipsis, LockOpen, ShieldAlert, User } from 'lucide-react';
import type { MouseEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { HOLD_META } from '../../../features/adminFraud/lib/fraudLabels';
import { dayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FeeHold } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { lookupOr } from '../../../shared/lib/lookup';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { UNKNOWN_STATUS } from '../../../shared/ui/StatusBadge/statusConfig';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import {
  amountCell,
  heldByName,
  heldLine,
  holdLead,
  holdUrgent,
  incidentHref,
  reasonShort,
  ruleText,
  sellerHref,
  sellerLine,
  sellerName,
  termCell,
} from '../model/feeText';
import type { FeeDialogKind } from '../model/useFeeDecision';
import styles from '../AdminFeeHoldsPage.module.css';

/** Qator menyusi: Haqni qo‘yib yuborish · Bekor qilish · — · Hodisani ochish · Sotuvchi kartasi. */
function RowMenu({ hold, onAction }: { hold: FeeHold; onAction: (kind: FeeDialogKind, hold: FeeHold) => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const held = hold.status === 'HELD';
  const seller = sellerHref(hold);
  const items: MenuProps['items'] = [
    { key: 'release', icon: <LockOpen />, label: t('fh.menu.release'), disabled: !held || !hold.incidentId },
    { key: 'cancel', icon: <Ban />, label: t('fh.menu.cancel'), danger: true, disabled: !held },
    { type: 'divider' },
    { key: 'incident', icon: <ShieldAlert />, label: t('fh.menu.incident'), disabled: !hold.incidentId },
    { key: 'seller', icon: <User />, label: t('fh.menu.seller'), disabled: !seller },
  ];
  const label = t('fh.row.actions', { lead: holdLead(hold) });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      menu={{
        items,
        onClick: ({ key, domEvent }) => {
          domEvent.stopPropagation();
          // Menyu yopilgach oyna ochiladi — fokus oynaga o'tadi.
          window.setTimeout(() => {
            if (key === 'release' || key === 'cancel') onAction(key, hold);
            else if (key === 'incident' && hold.incidentId) void navigate(incidentHref(hold.incidentId));
            else if (key === 'seller' && seller) void navigate(seller);
          });
        },
      }}
    >
      <button type="button" className={styles.menuButton} aria-label={label} title={label} aria-haspopup="menu" onClick={(event) => event.stopPropagation()} data-testid={`fee-menu-${hold.leadId}`}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

interface TableProps {
  items: readonly FeeHold[];
  selected: string | null;
  now: number;
  onSelect: (hold: FeeHold) => void;
  onAction: (kind: FeeDialogKind, hold: FeeHold) => void;
}

/**
 * Jadval (desktop va planshet): «Lid va sotuvchi · Sabab · Muddat · Summa · Holat · Amallar». «Summa» ro'yxat
 * kartasi tor bo'lsa (tafsilot yonida) yashiriladi, planshetda «Amallar» ham — amallar tafsilotda.
 */
export function FeeTable({ items, selected, now, onSelect, onAction }: TableProps) {
  const { t } = useTranslation();
  const select = (event: MouseEvent, hold: FeeHold) => {
    if ((event.target as HTMLElement).closest('button, a')) return;
    onSelect(hold);
  };
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`}>
        <caption>{t('fh.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('fh.col.lead')}</th>
            <th scope="col">{t('fh.col.reason')}</th>
            <th scope="col">{t('fh.col.term')}</th>
            <th scope="col" data-num className={styles.colAmount}>{t('fh.col.amount')}</th>
            <th scope="col">{t('fh.col.status')}</th>
            <th scope="col" className={styles.colActions}><span className={ui.visuallyHidden}>{t('fh.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((hold) => {
            const term = termCell(hold, now, t);
            const amount = amountCell(hold, t);
            const meta = lookupOr(HOLD_META, hold.status, UNKNOWN_STATUS);
            const current = hold.leadId === selected;
            return (
              <tr key={hold.leadId} data-selected={current || undefined} onClick={(event) => select(event, hold)} data-testid={`fee-row-${hold.leadId}`}>
                <td>
                  <span className={ui.cellStack}>
                    <button type="button" className={styles.rowLead} aria-pressed={current} onClick={() => onSelect(hold)}>{holdLead(hold)}</button>
                    <span className={`${ui.cellSub} ${styles.wide}`}>{sellerLine(hold)}</span>
                    <span className={`${ui.cellSub} ${styles.narrow}`}>{sellerName(hold)}</span>
                  </span>
                </td>
                <td>
                  <span className={ui.cellStack}>
                    <span className={styles.cellText}>{ruleText(hold, t)}</span>
                    <span className={`${ui.cellSub} ${styles.wide}`}>{heldLine(hold, t)}</span>
                    <span className={`${ui.cellSub} ${styles.narrow}`}>{reasonShort(hold, t)}</span>
                  </span>
                </td>
                <td>
                  <span className={ui.cellStack}>
                    <span className={styles.cellStrong} data-danger={term.tone === 'danger' || undefined}>{term.main}</span>
                    <span className={ui.cellSub} data-danger={term.tone === 'danger' || undefined}>{term.sub}</span>
                  </span>
                </td>
                <td data-num className={styles.colAmount}>
                  <span className={`${ui.cellStack} ${styles.amount}`}>
                    <span className={styles.cellStrong}>{amount.main}</span>
                    <span className={ui.cellSub}>{amount.sub}</span>
                  </span>
                </td>
                <td><Badge tone={meta.tone} icon={meta.icon}>{t(`fh.status.${hold.status}`) || t('status.unknown')}</Badge></td>
                <td className={styles.colActions}>
                  <span className={styles.rowActions}>
                    {holdUrgent(hold, now) ? (
                      <button type="button" className={styles.decideButton} onClick={() => onSelect(hold)}>{t('fh.row.decide')}</button>
                    ) : null}
                    <RowMenu hold={hold} onAction={onAction} />
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon (R5): kartalar — bosilsa tafsilot sahifasi (`/admin/fraud/fees/:leadId`). */
export function FeeCards({ items, total, now }: { items: readonly FeeHold[]; total: number; now: number }) {
  const { t } = useTranslation();
  return (
    <div className={styles.cards}>
      <ul aria-label={t('fh.caption')}>
        {items.map((hold) => {
          const meta = lookupOr(HOLD_META, hold.status, UNKNOWN_STATUS);
          const term = termCell(hold, now, t);
          const lead = holdLead(hold);
          return (
            <li key={hold.leadId}>
              <Link to={`/admin/fraud/fees/${encodeURIComponent(hold.leadId)}`} className={styles.card} aria-label={t('fh.card.aria', { lead, name: sellerName(hold) })} data-testid={`fee-card-${hold.leadId}`}>
                <span className={styles.cardTop}>
                  <span className={styles.cardLead}>{lead}</span>
                  <Badge tone={meta.tone} icon={meta.icon}>{t(`fh.status.${hold.status}`) || t('status.unknown')}</Badge>
                </span>
                <span className={styles.cardWho}><strong>{sellerName(hold)}</strong> · {ruleText(hold, t)}</span>
                <span className={styles.cardBottom}>
                  <span className={styles.cardMeta}>{t('fh.card.meta', { time: dayClock(hold.heldAt), who: heldByName(hold, t), term: hold.status === 'HELD' ? term.main : '—' })}</span>
                  <span className={styles.cardAmount}>
                    <span>{t('fh.amount.label')}</span>
                    <strong>{amountCell(hold, t).main}</strong>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      <p className={styles.cardsFoot} role="status">
        {items.length >= total ? t('fh.shown', { shown: items.length, total }) : t('fh.shownPart', { shown: items.length, total })}
      </p>
    </div>
  );
}
