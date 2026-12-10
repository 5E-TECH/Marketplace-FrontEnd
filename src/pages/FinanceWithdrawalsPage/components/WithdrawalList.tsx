import { Link } from 'react-router-dom';
import { cardLast4, cardMaskOf, isOverdue, money, needsTwo, rowState } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import type { WithdrawalEnv } from '../model/useWithdrawalEnv';
import { dayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { cardText, rowSub } from '../model/withdrawalRow';
import { StateChip } from './WithdrawalBits';
import styles from '../FinanceWithdrawalsPage.module.css';

export interface Picking {
  /** Ommaviy tasdiq katagi: faqat tasdiq kutayotgan so'rov; 2 tasdiqli va tekshiruvdan o'tmagan — o'chiq. */
  pickable: (item: Withdrawal) => boolean;
  eligible: (item: Withdrawal) => boolean;
  picked: ReadonlySet<string>;
  onPick: (item: Withdrawal, checked: boolean) => void;
  onPickAll: (checked: boolean) => void;
}

interface TableProps {
  items: readonly Withdrawal[];
  caption: string;
  selectedId: string | null;
  env: WithdrawalEnv;
  picking: Picking | null;
  onSelect: (item: Withdrawal) => void;
}

/** «2 tasdiq» belgisi — 5 mln dan katta so'rov. */
function TwoTag() {
  const { t } = useTranslation();
  return <span className={styles.twoTag}>{t('mwd.row.two')}</span>;
}

/**
 * Jadval (moliya-yechish): katak (ommaviy tasdiq), sotuvchi va so'rov vaqti, summa va «kartaga», karta, holat va
 * izoh. Qator bosilsa — panelda ochiladi. Panel yonida tor bo'lsa, karta sotuvchi qatoriga ko'chadi.
 */
export function WithdrawalTable({ items, caption, selectedId, env, picking, onSelect }: TableProps) {
  const { t } = useTranslation();
  const eligible = picking ? items.filter(picking.eligible) : [];
  const pickedHere = picking ? eligible.filter((item) => picking.picked.has(String(item.id))).length : 0;

  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} data-testid="withdrawal-table">
        <caption>{caption}</caption>
        <thead>
          <tr>
            {picking ? (
              <th scope="col" className={styles.checkCell}>
                <CheckBox
                  aria-label={t('mwd.bulk.selectAll')}
                  checked={eligible.length > 0 && pickedHere === eligible.length}
                  indeterminate={pickedHere > 0 && pickedHere < eligible.length}
                  disabled={!eligible.length}
                  onChange={(event) => picking.onPickAll(event.target.checked)}
                />
              </th>
            ) : null}
            <th scope="col">
              <span className={styles.cardCol}>{t('mwd.col.seller')}</span>
              <span className={styles.narrowCard}>{t('mwd.col.sellerCard')}</span>
            </th>
            <th scope="col" data-num>{t('mwd.col.amount')}</th>
            <th scope="col" className={styles.cardCol}>{t('mwd.col.card')}</th>
            <th scope="col">{t('mwd.col.status')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const id = String(item.id);
            const name = env.shortName(item);
            const sub = rowSub(item, env, t);
            const last4 = cardLast4(cardMaskOf(item));
            const pickable = picking?.pickable(item) ?? false;
            const canPick = picking?.eligible(item) ?? false;
            return (
              <tr
                key={id}
                data-selected={id === selectedId || undefined}
                data-overdue={isOverdue(item, env.now) || undefined}
                onClick={() => onSelect(item)}
                data-testid={`withdrawal-row-${id}`}
              >
                {picking ? (
                  <td className={styles.checkCell} onClick={(event) => event.stopPropagation()}>
                    {pickable ? (
                      <span title={needsTwo(item) ? t('mwd.bulk.twoHint') : undefined}>
                        <CheckBox
                          aria-label={t('mwd.bulk.select', { name })}
                          checked={picking.picked.has(id)}
                          disabled={!canPick}
                          onChange={(event) => picking.onPick(item, event.target.checked)}
                        />
                      </span>
                    ) : null}
                  </td>
                ) : null}
                <td>
                  <span className={styles.seller}>
                    <span className={styles.sellerName}>
                      <button type="button" className={styles.sellerButton} aria-current={id === selectedId || undefined} onClick={(event) => { event.stopPropagation(); onSelect(item); }}>
                        {name}
                      </button>
                      {needsTwo(item) ? <TwoTag /> : null}
                    </span>
                    <span className={styles.sub}>
                      {dayClock(item.createdAt)}
                      {last4 ? <span className={styles.narrowCard}> · ···· {last4}</span> : null}
                    </span>
                  </span>
                </td>
                <td data-num>
                  <span className={styles.amount}>
                    <strong>{money(item.amount)}</strong>
                    <span className={styles.sub}>{t('mwd.row.net', { amount: money(item.netAmount) })}</span>
                  </span>
                </td>
                <td className={styles.cardCol}>{cardText(item)}</td>
                <td>
                  <span className={styles.stateCell}>
                    <StateChip state={rowState(item)} t={t} />
                    {sub.text ? <span className={styles.sub} data-danger={sub.danger || undefined}>{sub.text}</span> : null}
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

interface CardsProps {
  items: readonly Withdrawal[];
  env: WithdrawalEnv;
  picking: Picking | null;
  /** «Tanlash» rejimi — kataklar ko'rinadi. */
  pickMode: boolean;
}

/**
 * Telefon (moliya-yechish.mobil, R5): kartalar — sotuvchi va holat, karta, so'rov vaqti va summa, holat izohi.
 * Kartani bosish — alohida tafsilot sahifasi. Ommaviy tasdiq — «Tanlash» rejimida kataklar.
 */
export function WithdrawalCards({ items, env, picking, pickMode }: CardsProps) {
  const { t } = useTranslation();
  return (
    <ul className={styles.rows} aria-label={t('mwd.table')} data-testid="withdrawal-cards">
      {items.map((item) => {
        const id = String(item.id);
        const name = env.shortName(item);
        const state = rowState(item);
        const sub = rowSub(item, env, t);
        const showPick = pickMode && picking?.pickable(item);
        return (
          <li key={id} data-selected={(pickMode && picking?.picked.has(id)) || undefined} data-testid={`withdrawal-card-${id}`}>
            {showPick && picking ? (
              <span className={styles.rowPick}>
                <CheckBox
                  aria-label={t('mwd.bulk.select', { name })}
                  checked={picking.picked.has(id)}
                  disabled={!picking.eligible(item)}
                  onChange={(event) => picking.onPick(item, event.target.checked)}
                />
              </span>
            ) : null}
            <Link
              to={`/finance/withdrawals/${encodeURIComponent(id)}`}
              className={styles.rowLink}
              aria-label={t('mwd.row.open', { name, amount: money(item.amount), status: t(`mwd.state.${state}`) })}
            >
              <span className={styles.rowTop}>
                <strong>{name}</strong>
                <StateChip state={state} t={t} />
              </span>
              <span className={styles.rowCard}>
                {cardText(item)}
                {needsTwo(item) ? <TwoTag /> : null}
              </span>
              <span className={styles.rowMid}>
                <span className={styles.sub}>{t('mwd.row.requested', { time: dayClock(item.createdAt) })}</span>
                <span className={styles.rowMoney}>
                  <strong>{t('mwd.row.amount', { amount: money(item.amount) })}</strong>
                  <span>{t('mwd.row.net', { amount: money(item.netAmount) })}</span>
                </span>
              </span>
              {sub.text ? <span className={styles.sub} data-danger={sub.danger || undefined}>{sub.text}</span> : null}
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
