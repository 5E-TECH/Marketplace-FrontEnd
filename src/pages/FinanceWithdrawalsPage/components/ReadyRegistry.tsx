import { Dropdown, type MenuProps } from 'antd';
import { Check, CircleX, Ellipsis, ScrollText } from 'lucide-react';
import { useCallback, useState } from 'react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { cardLabel, isOverdue, money, paidBlock, payDeadline, sum } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { WithdrawalDecision } from '../model/useWithdrawalDecision';
import type { WithdrawalEnv } from '../model/useWithdrawalEnv';
import { dayClock, duration } from '../../../features/financeWithdrawals/lib/withdrawalText';
import styles from '../FinanceWithdrawalsPage.module.css';
import { StateChip } from './WithdrawalBits';

/**
 * Reestr kartasi tor bo'lsa jadval o'rniga qator kartalari: 7 ustunli jadval ~1000 px dan torda sig'maydi (planshet);
 * telefon kengligida (≤ 560 px) — summalar kulrang qutida, holat belgisi bilan (moliya-yechish.mobil).
 */
const NARROW = 1000;
const COMPACT = 560;
type Mode = 'table' | 'cards' | 'compact';

function useNarrow() {
  const [mode, setMode] = useState<Mode>('table');
  const ref = useCallback((node: HTMLElement | null) => {
    if (!node) return undefined;
    const measure = () => setMode(node.clientWidth < COMPACT ? 'compact' : node.clientWidth < NARROW ? 'cards' : 'table');
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    measure();
    return () => observer.disconnect();
  }, []);
  return [ref, mode] as const;
}

interface RegistryProps {
  items: readonly Withdrawal[];
  env: WithdrawalEnv;
  decision: WithdrawalDecision;
}

/** ⋯ menyusi: «To‘landi» · «To‘lov o‘tmadi» · audit yozuvlari (moliyaga hali yopiq — taklif §5). */
function RowMenu({ item, blocked, env, decision }: { item: Withdrawal; blocked: boolean; env: WithdrawalEnv; decision: WithdrawalDecision }) {
  const { t } = useTranslation();
  const items: MenuProps['items'] = [
    { key: 'paid', icon: <Check />, label: t('mwd.action.paid'), disabled: blocked || !env.canAct },
    { key: 'failed', icon: <CircleX />, label: t('mwd.action.failed'), danger: true, disabled: !env.canAct },
    { type: 'divider' },
    { key: 'audit', icon: <ScrollText />, label: <span title={t('mwd.action.auditHint')}>{t('mwd.action.audit')}</span>, disabled: true },
  ];
  const label = t('mwd.ready.more', { name: env.shortName(item) });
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
            if (key === 'paid' || key === 'failed') decision.open(key, item);
          });
        },
      }}
    >
      <button type="button" className={styles.menuButton} aria-label={label} title={label} aria-haspopup="menu" data-testid={`ready-menu-${item.id}`}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

/**
 * «To‘lovga tayyor» (moliya-yechish, bank reestri): tasdiqlangan, qo'lda to'lanadigan so'rovlar — summa, soliq,
 * kartaga, kim tasdiqladi, 24 soatlik muddat; «To‘landi deb belgilash» va ⋯ menyusi. CSV yuklab olish FE-20 dan
 * olib tashlangan (bank formati TZ da yo'q).
 */
export function ReadyRegistry({ items, env, decision }: RegistryProps) {
  const { t } = useTranslation();
  const [ref, mode] = useNarrow();
  const total = { amount: sum(items, (item) => item.amount), tax: sum(items, (item) => item.taxAmount), net: sum(items, (item) => item.netAmount) };

  const rowInfo = (item: Withdrawal) => {
    const last = item.approvals[item.approvals.length - 1];
    const deadline = payDeadline(item);
    const late = isOverdue(item, env.now);
    const card = cardLabel(item);
    const block = paidBlock(item, { seller: env.seller(item), available: item.available ?? null });
    return {
      sub: card ? t('mwd.ready.sub', { card, time: dayClock(item.createdAt) }) : t('mwd.ready.subNoCard', { time: dayClock(item.createdAt) }),
      by: last ? env.staff(String(last.approvedBy), last.approvedByName) : '—',
      byAt: last ? dayClock(last.approvedAt) : '',
      due: t('mwd.ready.due', { deadline: dayClock(deadline) }),
      left: late ? t('mwd.ready.late', { late: duration(env.now - deadline, t) }) : t('mwd.ready.left', { left: duration(deadline - env.now, t) }),
      late,
      block,
    };
  };

  const paidButton = (item: Withdrawal, block: ReturnType<typeof paidBlock>) => (
    <button
      type="button"
      className={styles.smallButton}
      data-tone="action"
      disabled={Boolean(block) || !env.canAct || decision.saving}
      title={block && block !== 'status' ? t(`mwd.paidBlock.${block}`) : undefined}
      onClick={() => decision.open('paid', item)}
      data-testid={`ready-paid-${item.id}`}
    >
      <Check aria-hidden />
      {t('mwd.action.paid')}
    </button>
  );

  let body;
  if (!items.length) {
    body = null;
  } else if (mode === 'compact') {
    body = (
      <ul className={styles.readyCards} aria-label={t('mwd.ready.table')}>
        {items.map((item) => {
          const info = rowInfo(item);
          return (
            <li key={item.id} className={styles.readyCard} data-compact data-testid={`ready-row-${item.id}`}>
              <div className={styles.readyName}>
                <strong>{env.shortName(item)}</strong>
                <StateChip state="approved" t={t} />
                <span className={styles.sub}>{info.sub}</span>
              </div>
              <dl className={styles.readyBox}>
                <div><dt>{t('mwd.ready.box.amount')}</dt><dd>{money(item.amount)} {t('mwd.detail.som')}</dd></div>
                <div><dt>{t('mwd.detail.tax')}</dt><dd>{money(-item.taxAmount)} {t('mwd.detail.som')}</dd></div>
                <div><dt>{t('mwd.ready.box.net')}</dt><dd><b>{money(item.netAmount)} {t('mwd.detail.som')}</b></dd></div>
              </dl>
              <p className={styles.readyMeta} data-plain>
                <span>{t('mwd.ready.col.by')} <strong>{info.by}, {info.byAt}</strong></span>
                <span>{t('mwd.ready.payBy')} <strong>{info.due}</strong> · <span data-danger={info.late || undefined}>{info.left}</span></span>
              </p>
              {info.block && info.block !== 'status' ? <p className={styles.blocked}>{t(`mwd.paidBlock.${info.block}`)}</p> : null}
              <div className={styles.readyActions} data-wide>
                {paidButton(item, info.block)}
                <RowMenu item={item} blocked={Boolean(info.block)} env={env} decision={decision} />
              </div>
            </li>
          );
        })}
      </ul>
    );
  } else if (mode === 'cards') {
    body = (
      <>
        <ul className={styles.readyCards} aria-label={t('mwd.ready.table')}>
          {items.map((item) => {
            const info = rowInfo(item);
            return (
              <li key={item.id} className={styles.readyCard} data-testid={`ready-row-${item.id}`}>
                <div className={styles.readyTop}>
                  <div>
                    <strong>{env.shortName(item)}</strong>
                    <span className={styles.sub}>{info.sub}</span>
                  </div>
                  <div>
                    <strong>{t('mwd.dlg.net')} {money(item.netAmount)} {t('mwd.detail.som')}</strong>
                    <span className={styles.sub}>{money(item.amount)} · {t('mwd.detail.tax')} {money(-item.taxAmount)}</span>
                  </div>
                </div>
                <p className={styles.readyMeta}>
                  {t('mwd.ready.col.by')} <strong>{info.by}, {info.byAt}</strong> · {info.due} · <span data-danger={info.late || undefined}>{info.left}</span>
                </p>
                {info.block && info.block !== 'status' ? <p className={styles.blocked}>{t(`mwd.paidBlock.${info.block}`)}</p> : null}
                <div className={styles.readyActions}>
                  {paidButton(item, info.block)}
                  <RowMenu item={item} blocked={Boolean(info.block)} env={env} decision={decision} />
                </div>
              </li>
            );
          })}
        </ul>
        <div className={styles.readyTotal}>
          <strong>{t('mwd.ready.total', { count: items.length })}</strong>
          <span>{money(total.amount)} · {t('mwd.detail.tax')} {money(-total.tax)} · {t('mwd.dlg.bulk.net')} <b>{money(total.net)} {t('mwd.detail.som')}</b></span>
        </div>
      </>
    );
  } else {
    body = (
      <div className={ui.tableWrap}>
        <table className={`${ui.table} ${styles.readyTable}`} data-testid="ready-table">
          <caption>{t('mwd.ready.table')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('mwd.ready.col.seller')}</th>
              <th scope="col" data-num>{t('mwd.ready.col.amount')}</th>
              <th scope="col" data-num>{t('mwd.ready.col.tax')}</th>
              <th scope="col" data-num>{t('mwd.ready.col.net')}</th>
              <th scope="col">{t('mwd.ready.col.by')}</th>
              <th scope="col">{t('mwd.ready.col.due')}</th>
              <th scope="col"><span className={ui.visuallyHidden}>{t('mwd.ready.col.actions')}</span></th>
            </tr>
          </thead>
          <tbody>
            {items.map((item) => {
              const info = rowInfo(item);
              return (
                <tr key={item.id} data-testid={`ready-row-${item.id}`}>
                  <td>
                    <span className={ui.cellStack}>
                      <span className={ui.cellMain}>{env.shortName(item)}</span>
                      <span className={styles.sub}>{info.sub}</span>
                    </span>
                  </td>
                  <td data-num>{money(item.amount)}</td>
                  <td data-num>{money(-item.taxAmount)}</td>
                  <td data-num><strong>{money(item.netAmount)}</strong></td>
                  <td>
                    <span className={ui.cellStack}>
                      <span>{info.by}</span>
                      <span className={styles.sub}>{info.byAt}</span>
                    </span>
                  </td>
                  <td>
                    <span className={ui.cellStack}>
                      <span>{info.due}</span>
                      <span className={styles.sub} data-danger={info.late || undefined}>{info.left}</span>
                    </span>
                  </td>
                  <td>
                    <span className={styles.readyActions}>
                      {paidButton(item, info.block)}
                      <RowMenu item={item} blocked={Boolean(info.block)} env={env} decision={decision} />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr>
              <td>{t('mwd.ready.total', { count: items.length })}</td>
              <td data-num>{money(total.amount)}</td>
              <td data-num>{money(-total.tax)}</td>
              <td data-num>{money(total.net)}</td>
              <td colSpan={3} />
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  return (
    <section ref={ref} className={styles.card} aria-labelledby="mwd-ready" data-testid="withdrawal-ready">
      <div className={styles.readyHead}>
        <div>
          <h2 id="mwd-ready">{items.length ? t('mwd.ready.title', { count: items.length, amount: money(total.net) }) : t('mwd.ready.titleEmpty')}</h2>
          <p>{items.length ? t('mwd.ready.text') : t('mwd.ready.emptyText')}</p>
        </div>
      </div>
      {body}
      {items.length ? <p className={styles.readyFoot}>{t('mwd.ready.foot')}</p> : null}
    </section>
  );
}
