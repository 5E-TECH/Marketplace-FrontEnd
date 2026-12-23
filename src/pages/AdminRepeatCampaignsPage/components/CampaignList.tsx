import type { UseQueryResult } from '@tanstack/react-query';
import { CloudOff, Repeat2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { isCampaignLive, rate } from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import { channelsText } from '../../../features/repeatPurchase/lib/repeatText';
import { CAMPAIGN_STATUSES, type CampaignStatus, type Maybe, type RepeatCampaign, type RepeatCampaignsPage } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import tabs from '../../../features/adminFraud/ui/SectionTabs.module.css';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { Pager } from '../../../shared/ui/Pager/Pager';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';
import { ResultDialog } from './ResultDialog';
import { StatusChip } from './StatusChip';

export const CAMPAIGNS_PAGE_SIZE = 20;

interface CampaignListProps {
  query: UseQueryResult<Maybe<RepeatCampaignsPage>>;
  status: CampaignStatus | null;
  onStatus: (status: CampaignStatus | null) => void;
  page: number;
  onPage: (page: number) => void;
  phone: boolean;
  categoryName: (id: string) => string | undefined;
}

/** Holat yonidagi vaqt: rejalashtirilgan — qachon ketadi; tugagan — qachon tugadi; bekor qilingan — qachon. */
function WhenText({ item }: { item: RepeatCampaign }) {
  const { t } = useTranslation();
  let text: string | null = null;
  if (item.status === 'SCHEDULED' || item.status === 'SENDING') text = t('rp.camp.sendsAt', { time: tashkentDateTime(item.sendAt) });
  else if (item.status === 'CANCELLED' && item.cancelledAt) text = t('rp.camp.cancelledAt', { time: tashkentDateTime(item.cancelledAt) });
  else if (item.finishedAt) text = t('rp.camp.sentAt', { time: tashkentDateTime(item.finishedAt) });
  return text ? <span className={styles.when}>{text}</span> : null;
}

function Rate({ part, whole }: { part: number; whole: number }) {
  const value = rate(part, whole);
  return value === null ? null : <span className={styles.numSub}>{value}%</span>;
}

/**
 * «Kampaniyalar» (admin-takroriy-xarid «ro‘yxat; bo‘sh; natijalar»): holat filtri (filtrsiz sonlar — serverdan),
 * jadval (telefonda kartalar), 20 tadan. Natija sonlari — `RepeatCampaignDto.results` ning o'zi; foiz — faqat ko'rinish.
 * Qator bosilsa — natijalar oynasi. Server bu yo'lni bermasa (404) — ochiq holat, soxta qator yo'q.
 */
export function CampaignList({ query, status, onStatus, page, onPage, phone, categoryName }: CampaignListProps) {
  const { t } = useTranslation();
  const [open, setOpen] = useState<RepeatCampaign | null>(null);
  const result = query.data;
  const data = result?.available ? result.data : null;
  const live = data?.items.some((item) => isCampaignLive(item.status)) ?? false;
  const total = data ? CAMPAIGN_STATUSES.reduce((sum, key) => sum + data.counts[key], 0) : 0;
  const sum = (value: number) => t('sfin.money', { amount: money(value) });

  const filters = data ? (
    <div role="tablist" aria-label={t('rp.camp.filter')} className={styles.filters} data-testid="repeat-campaign-filters">
      {[null, ...CAMPAIGN_STATUSES].map((value) => {
        const count = value ? data.counts[value] : total;
        if (value && !count && status !== value) return null;
        return (
          <button
            key={value ?? 'all'}
            type="button"
            role="tab"
            aria-selected={status === value}
            className={tabs.tab}
            onClick={() => onStatus(value)}
            data-testid={`repeat-filter-${value ?? 'all'}`}
          >
            {value ? t(`rp.status.${value}`) : t('rp.camp.all')}
            <span className={tabs.count}>{count}</span>
          </button>
        );
      })}
    </div>
  ) : null;

  const body = (): ReactNode => {
    if (query.isPending) return <div className={list.loading} role="status" aria-label={t('rp.camp.loading')}><span /><span /><span /></div>;
    if (query.isError && !result) {
      return <FraudErrorBlock title={t('rp.camp.error')} text={t('rp.camp.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="repeat-campaigns-error" />;
    }
    if (!data) {
      return (
        <div className={list.emptyState} data-testid="repeat-campaigns-missing">
          <span className={list.emptyStateIcon} aria-hidden><CloudOff /></span>
          <h3>{t('rp.camp.missingTitle')}</h3>
          <p>{t('rp.camp.missingText')}</p>
        </div>
      );
    }
    if (!data.items.length) {
      return (
        <div className={list.emptyState} data-testid="repeat-campaigns-empty">
          <span className={list.emptyStateIcon} aria-hidden><Repeat2 /></span>
          <h3>{status ? t('rp.camp.emptyFilter') : t('rp.camp.emptyTitle')}</h3>
          {status ? null : <p>{t('rp.camp.emptyText')}</p>}
        </div>
      );
    }
    const pager = data.total > CAMPAIGNS_PAGE_SIZE
      ? <Pager page={page} pageSize={CAMPAIGNS_PAGE_SIZE} total={data.total} onPage={onPage} totalLabel={t('rp.camp.pager', { total: data.total })} compact={phone} />
      : null;
    if (phone) {
      return (
        <>
          <ul className={list.cards} data-testid="repeat-campaign-cards">
            {data.items.map((item) => (
              <li key={item.id} data-testid="repeat-campaign-row" data-id={item.id} data-status={item.status}>
                <button type="button" className={b.cardButton} onClick={() => setOpen(item)}>
                  <span className={list.cardTop}>
                    <span className={b.cardTitle}>{item.name}</span>
                    <StatusChip status={item.status} />
                  </span>
                  <span className={list.cardStats}>{item.product.name} · {channelsText(item.channels, t)}</span>
                  <span className={list.cardStats}>{t('rp.camp.line', { opened: formatMoney(item.results.opened), ordered: formatMoney(item.results.ordered), delivered: formatMoney(item.results.delivered) })}</span>
                  <span className={list.cardBottom}>
                    <span>{t('rp.camp.col.recipients')}: {formatMoney(item.results.recipients)}</span>
                    <strong>{sum(item.results.shareTotal)}</strong>
                  </span>
                  <WhenText item={item} />
                </button>
              </li>
            ))}
          </ul>
          {pager}
        </>
      );
    }
    return (
      <>
        <div className={list.tableWrap}>
          <table className={list.table} data-testid="repeat-campaign-table">
            <thead>
              <tr>
                <th scope="col">{t('rp.camp.col.campaign')}</th>
                <th scope="col">{t('rp.camp.col.status')}</th>
                <th scope="col" data-num>{t('rp.camp.col.recipients')}</th>
                <th scope="col" data-num className={styles.hideNarrow}>{t('rp.camp.col.opened')}</th>
                <th scope="col" data-num className={styles.hideNarrow}>{t('rp.camp.col.ordered')}</th>
                <th scope="col" data-num>{t('rp.camp.col.delivered')}</th>
                <th scope="col" data-num>{t('rp.camp.col.share')}</th>
              </tr>
            </thead>
            <tbody>
              {data.items.map((item) => (
                <tr key={item.id} className={list.row} onClick={() => setOpen(item)} data-testid="repeat-campaign-row" data-id={item.id} data-status={item.status}>
                  <td className={styles.nameCell}>
                    <button type="button" className={b.rowButton} onClick={(event) => { event.stopPropagation(); setOpen(item); }} aria-label={t('rp.camp.open', { name: item.name })}>
                      <span className={styles.nameTitle}>{item.name}</span>
                      <span className={styles.nameSub}>{item.product.name} · {channelsText(item.channels, t)}</span>
                    </button>
                  </td>
                  <td><StatusChip status={item.status} /><WhenText item={item} /></td>
                  <td data-num>
                    <span className={styles.numMain} data-testid="repeat-cell-recipients">{formatMoney(item.results.recipients)}</span>
                    {item.results.excludedNoConsent ? <span className={styles.numSub}>{t('rp.camp.excluded', { count: formatMoney(item.results.excludedNoConsent) })}</span> : null}
                  </td>
                  <td data-num className={styles.hideNarrow}>
                    <span className={styles.numMain} data-testid="repeat-cell-opened">{formatMoney(item.results.opened)}</span>
                    <Rate part={item.results.opened} whole={item.results.sent} />
                  </td>
                  <td data-num className={styles.hideNarrow}>
                    <span className={styles.numMain} data-testid="repeat-cell-ordered">{formatMoney(item.results.ordered)}</span>
                    <Rate part={item.results.ordered} whole={item.results.opened} />
                  </td>
                  <td data-num><span className={styles.numMain} data-testid="repeat-cell-delivered">{formatMoney(item.results.delivered)}</span></td>
                  <td data-num>
                    <span className={styles.numMain} data-testid="repeat-cell-share">{sum(item.results.shareTotal)}</span>
                    {item.results.revenue ? <span className={styles.numSub}>{t('rp.camp.revenue', { amount: sum(item.results.revenue) })}</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {pager}
      </>
    );
  };

  return (
    <section className={list.panel} aria-labelledby="repeat-campaigns-title" data-testid="repeat-campaigns">
      <div className={list.panelHead}>
        <div className={list.panelTitle}>
          <h2 id="repeat-campaigns-title">{data ? t('rp.camp.titleCount', { count: total }) : t('rp.camp.title')}</h2>
          <p>{live ? t('rp.camp.subLive') : t('rp.camp.sub')}</p>
        </div>
      </div>
      {filters}
      {body()}
      {open ? <ResultDialog item={open} categoryName={categoryName} onClose={() => setOpen(null)} /> : null}
    </section>
  );
}
