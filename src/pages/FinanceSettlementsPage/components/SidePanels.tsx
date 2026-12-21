import { Banknote, CircleAlert, FileSpreadsheet, MessageSquareReply, Pencil } from 'lucide-react';
import { Link } from 'react-router-dom';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { actPath, PAYER_FIELDS, payerMissing, payoutSum } from '../../../features/financeSettlements/lib/financeSettlementView';
import type { FinanceDispute, FinanceSettlement, SettlementSettings } from '../../../features/financeSettlements/model/financeSettlementTypes';
import { periodLabel } from '../../../features/wholesalerCabinet/lib/panelStats';
import { payoutOf } from '../../../features/wholesalerCabinet/lib/settlementView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { formatMoney, formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../FinanceSettlementsPage.module.css';

/**
 * «Optovik e'tirozlari» (BE-46 `GET /admin/finance/act-responses/disputes`, ochiqlari birinchi): akt, optovik, matn va
 * «Javob yozish». Javob berilganlari — soni (to'liq tarix akt sahifasida).
 */
export function DisputesCard({ disputes, loading, error, wholesaler, canAnswer, onAnswer }: {
  disputes: readonly FinanceDispute[];
  loading: boolean;
  error: boolean;
  wholesaler: (id: string) => string;
  canAnswer: boolean;
  onAnswer: (dispute: FinanceDispute) => void;
}) {
  const { t } = useTranslation();
  const open = disputes.filter((item) => item.status === 'OPEN');
  const answered = disputes.length - open.length;
  return (
    <section className={styles.card} aria-labelledby="fws-disputes-title" data-testid="fws-disputes">
      <div className={styles.cardHead}>
        <h2 id="fws-disputes-title">{t('fws.disputes.title')}</h2>
        <span>{t('fws.disputes.sub')}</span>
        {open.length ? <span className={styles.countPill} data-tone="warning">{open.length}</span> : null}
      </div>
      {error ? (
        <p className={styles.muted}><CircleAlert aria-hidden className={styles.inlineIcon} />{t('fws.disputes.error')}</p>
      ) : loading ? (
        <p className={styles.muted}>…</p>
      ) : !open.length ? (
        <p className={styles.muted}>{t('fws.disputes.none')}</p>
      ) : (
        <ul className={styles.disputes}>
          {open.map((item) => (
            <li key={item.id} data-testid="fws-dispute" data-id={item.id}>
              <div className={styles.disputeTop}>
                <Link className={styles.actLink} to={actPath(item.settlementId)}>{item.settlementNumber}</Link>
                <span className={styles.sub}>{t('fws.disputes.meta', { wholesaler: wholesaler(item.wholesalerId), when: tashkentDateTime(item.createdAt) })}</span>
              </div>
              <p className={styles.disputeText}>{item.comment}</p>
              {canAnswer ? (
                <button type="button" className={styles.smallButton} data-tone="action" onClick={() => onAnswer(item)} data-testid="fws-dispute-answer">
                  <MessageSquareReply aria-hidden />{t('fws.disputes.answer')}
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {answered > 0 ? <p className={styles.footNote}>{t('fws.disputes.answered', { count: answered })}</p> : null}
    </section>
  );
}

/**
 * «Hisob-kitob sozlamalari» (BE-33 `GET …/settings`): qaytarish muddati va to'lovchi rekvizitlari; bo'lmasa bank fayli
 * chiqmaydi (409) — sabab oldindan yoziladi. O'zgartirish — faqat superadmin (`PUT`).
 */
export function SettingsCard({ settings, error, canEdit, onEdit }: { settings: SettlementSettings | undefined; error: boolean; canEdit: boolean; onEdit: () => void }) {
  const { t } = useTranslation();
  const missing = payerMissing(settings);
  const value = (text: string | null | undefined) => text || <span className={styles.unset}>{t('fws.settings.unset')}</span>;
  return (
    <section className={styles.card} aria-labelledby="fws-settings-title" data-testid="fws-settings">
      <div className={styles.cardHead}>
        <h2 id="fws-settings-title">{t('fws.settings.title')}</h2>
        <span>{t('fws.settings.sub')}</span>
      </div>
      {error ? <p className={styles.muted}><CircleAlert aria-hidden className={styles.inlineIcon} />{t('fws.settings.error')}</p> : !settings ? <p className={styles.muted}>…</p> : (
        <>
          <dl className={ui.pairs}>
            <div>
              <dt>{t('fws.settings.returnWindowDays')}</dt>
              <dd data-testid="fws-settings-window">{settings.returnWindowDays === null ? value(null) : t('fws.settings.days', { days: settings.returnWindowDays })}</dd>
            </div>
            {PAYER_FIELDS.map((field) => (
              <div key={field}><dt>{t(`fws.settings.${field}`)}</dt><dd>{value(settings[field])}</dd></div>
            ))}
          </dl>
          {missing.length ? (
            <p className={styles.warnLine} data-testid="fws-settings-missing">
              <CircleAlert aria-hidden />
              {t('fws.settings.missing', { fields: missing.map((field) => t(`fws.payer.${field}`)).join(', ') })}
            </p>
          ) : null}
        </>
      )}
      {canEdit ? (
        <button type="button" className={styles.smallButton} onClick={onEdit} disabled={!settings} data-testid="fws-settings-edit"><Pencil aria-hidden />{t('fws.settings.edit')}</button>
      ) : <p className={styles.footNote}>{t('fws.settings.readOnly')}</p>}
    </section>
  );
}

/**
 * «To'landi» kutilmoqda (moliya-yechish «To'lovga tayyor» uslubida): bank fayliga chiqqan aktlar, summa fayldagi bilan
 * bir xil; har qatorda «To'landi deb belgilash».
 */
export function ExportedRegistry({ items, wholesaler, canAct, phone, compact = false, onPaid, onBankFile }: {
  items: readonly FinanceSettlement[];
  wholesaler: (item: FinanceSettlement) => string;
  canAct: boolean;
  phone: boolean;
  /** Tor kontent: optovik akt ustunida, fayl vaqti summa ostida. */
  compact?: boolean;
  onPaid: (item: FinanceSettlement) => void;
  onBankFile: (periodEnd: string) => void;
}) {
  const { t } = useTranslation();
  const total = payoutSum(items);
  const mark = (item: FinanceSettlement) => canAct ? (
    <button type="button" className={styles.smallButton} data-tone="action" onClick={() => onPaid(item)} data-testid="fws-mark-paid">
      <Banknote aria-hidden />{t('fws.exported.mark')}
    </button>
  ) : null;
  return (
    <section className={`${styles.card} ${styles.registry}`} aria-labelledby="fws-exported-title" data-testid="fws-exported">
      <div className={styles.registryHead}>
        <div>
          <h2 id="fws-exported-title">{items.length ? t('fws.exported.title', { count: items.length, amount: formatMoneyNbsp(total) }) : t('fws.exported.titleNone')}</h2>
          <p>{t('fws.exported.text')}</p>
        </div>
        {items.length && canAct ? (
          <button type="button" className={styles.bigButton} onClick={() => onBankFile(items[0].periodEnd)}>
            <FileSpreadsheet aria-hidden />{t('fws.exported.file')}
          </button>
        ) : null}
      </div>
      {!items.length ? null : phone ? (
        <ul className={styles.rows}>
          {items.map((item) => (
            <li key={item.id} data-testid="fws-exported-row" data-id={item.id}>
              <div className={styles.rowLink}>
                <span className={styles.rowTop}><Link className={styles.actLink} to={actPath(item.id)}>{item.number}</Link><strong>{formatMoney(payoutOf(item))}</strong></span>
                <span className={styles.sub}>{wholesaler(item)} · {periodLabel(item.periodStart, item.periodEnd)}</span>
                {mark(item)}
              </div>
            </li>
          ))}
        </ul>
      ) : compact ? (
        <div className={`${ui.tableWrap} ${styles.tableWrap}`}>
          <table className={ui.table}>
            <caption>{t('fws.tab.EXPORTED')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('fws.col.actWholesaler')}</th>
                <th scope="col" data-num>{t('fws.col.amount')}</th>
                <th scope="col" data-num><span className={ui.visuallyHidden}>{t('fws.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} data-testid="fws-exported-row" data-id={item.id}>
                  <td data-wrap><span className={ui.cellStack}><Link className={styles.actLink} to={actPath(item.id)}>{item.number}</Link><span className={styles.sub}>{wholesaler(item)} · {periodLabel(item.periodStart, item.periodEnd)}</span></span></td>
                  <td data-num>
                    <span className={styles.amount}>
                      <strong>{formatMoney(payoutOf(item))}</strong>
                      {item.exportedAt ? <span className={styles.sub}>{t('fws.state.exported', { when: tashkentDateTime(item.exportedAt) })}</span> : null}
                    </span>
                  </td>
                  <td data-num>{mark(item)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td><strong>{t('fws.exported.total', { count: items.length })}</strong></td>
                <td data-num><strong>{formatMoney(total)}</strong></td>
                <td />
              </tr>
            </tfoot>
          </table>
        </div>
      ) : (
        <div className={`${ui.tableWrap} ${styles.tableWrap}`}>
          <table className={ui.table}>
            <caption>{t('fws.tab.EXPORTED')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('fws.col.act')}</th>
                <th scope="col">{t('fws.col.wholesaler')}</th>
                <th scope="col" data-num>{t('fws.col.amount')}</th>
                <th scope="col">{t('fws.col.state')}</th>
                <th scope="col" data-num><span className={ui.visuallyHidden}>{t('fws.col.actions')}</span></th>
              </tr>
            </thead>
            <tbody>
              {items.map((item) => (
                <tr key={item.id} data-testid="fws-exported-row" data-id={item.id}>
                  <td><span className={ui.cellStack}><Link className={styles.actLink} to={actPath(item.id)}>{item.number}</Link><span className={styles.sub}>{periodLabel(item.periodStart, item.periodEnd)}</span></span></td>
                  <td data-wrap>{wholesaler(item)}</td>
                  <td data-num><strong>{formatMoney(payoutOf(item))}</strong></td>
                  <td><span className={styles.sub}>{item.exportedAt ? t('fws.state.exported', { when: tashkentDateTime(item.exportedAt) }) : null}</span></td>
                  <td data-num>{mark(item)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={2}><strong>{t('fws.exported.total', { count: items.length })}</strong></td>
                <td data-num><strong>{formatMoney(total)}</strong></td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </section>
  );
}
