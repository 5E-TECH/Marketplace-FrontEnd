import { Dropdown } from 'antd';
import { CirclePause, CirclePlay, Ellipsis, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { CodeBadge } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { SellerStream } from '../model/sellerTypes';
import { StreamStatusBadge } from './SellerBadges';
import styles from './streams.module.css';

export type StreamAction = 'open' | 'pause' | 'resume';

/** «262 000 so‘m» va ostida «tasdiqlangan narx» yoki «ustama +25 000 (+10%)»; ustama noma'lum bo'lsa — faqat narx. */
function usePrice() {
  const { t } = useTranslation();
  return (stream: SellerStream) => {
    const markup = stream.markup;
    if (markup === null) return { price: t('sel.sum', { amount: formatMoney(stream.salePrice) }), sub: null };
    const base = stream.salePrice - markup;
    const share = base > 0 ? Math.round((markup * 100) / base) : null;
    return {
      price: t('sel.sum', { amount: formatMoney(stream.salePrice) }),
      sub: markup > 0 ? t('sel.stream.markup', { amount: formatMoney(markup), share: share === null ? '' : ` (+${share}%)` }) : t('sel.stream.basePrice'),
    };
  };
}

/** Sahifa nega yopiq va qachondan: «admin to‘xtatgan, 12.12.2026»; sotuvchi bloki sababli — sanasiz. */
export function useStopText() {
  const { t } = useTranslation();
  return (stream: Pick<SellerStream, 'stop'>) => {
    const stop = stream.stop;
    if (!stop) return null;
    return stop.at ? t(`sel.stream.stop.${stop.kind}`, { at: tashkentDay(stop.at) }) : t(`sel.stream.stopNow.${stop.kind}`);
  };
}

/** «1 240 klik · 37 lid · 9 sotuv»; sotuvlar soni server bermasa — faqat kliklar va lidlar (hamma vaqt). */
export function streamResult(stream: Pick<SellerStream, 'clicks' | 'leads' | 'sales'>, t: ReturnType<typeof useTranslation>['t']): string {
  return stream.sales === null
    ? t('sel.stream.resultNoSales', { clicks: formatMoney(stream.clicks), leads: formatMoney(stream.leads) })
    : t('sel.stream.result', { clicks: stream.clicks, leads: stream.leads, sales: stream.sales });
}

function useIntegrations() {
  const { t } = useTranslation();
  return (stream: SellerStream) => {
    if (!stream.integrations) return '—';
    const parts = [
      stream.integrations.postback ? t('sel.stream.int.postback') : null,
      stream.integrations.metaPixel ? t('sel.stream.int.metaPixel') : null,
      stream.integrations.capi ? t('sel.stream.int.capi') : null,
      stream.integrations.tiktokPixel ? t('sel.stream.int.tiktok') : null,
    ].filter(Boolean);
    return parts.length ? parts.join(' · ') : t('sel.stream.int.none');
  };
}

/** Sahifa menyusi: «Landingni ochish», «Sahifani to‘xtatish» yoki «Sahifani yoqish». */
export function StreamMenu({ stream, onAction }: { stream: SellerStream; onAction: (action: StreamAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const items = [
    ...(stream.link ? [{ key: 'open', icon: <ExternalLink aria-hidden />, label: t('sel.stream.open') }] : []),
    stream.status === 'STOPPED'
      ? { key: 'resume', icon: <CirclePlay aria-hidden />, label: t('sel.stream.resume') }
      : { key: 'pause', icon: <CirclePause aria-hidden />, label: t('sel.stream.pause') },
  ];
  const label = t('sel.stream.menu', { code: stream.code });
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
          window.setTimeout(() => onAction(key as StreamAction));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} onClick={(event) => event.stopPropagation()} data-testid={`stream-menu-${stream.code}`}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}

interface StreamsTableProps {
  items: SellerStream[];
  /** «Sahifalar» bo'limi — sotuvchi ustuni bilan; sotuvchi kartasida — integratsiya ustuni bilan. */
  variant: 'card' | 'all';
  /** Planshet (admin-sotuvchi-karta.planshet): holat va integratsiya ustunlarisiz; faol bo'lmagan sahifa holati nom ostida. */
  compact?: boolean;
  /** «Sahifalar» bo'limi, tor planshet: sotuvchi alohida ustunda emas, sahifa nomi ostida. */
  sellerInline?: boolean;
  onAction: (stream: SellerStream, action: StreamAction) => void;
}

/** Sahifalar jadvali (admin-sotuvchi-karta «Sahifalar»; «Sahifalar» bo'limi). */
export function StreamsTable({ items, variant, compact = false, sellerInline = false, onAction }: StreamsTableProps) {
  const { t } = useTranslation();
  const [now] = useState(() => Date.now());
  const price = usePrice();
  const integrations = useIntegrations();
  const stopText = useStopText();
  return (
    <div className={styles.tableWrap}>
      <table className={styles.table} data-testid="streams-table">
        <caption className={styles.visuallyHidden}>{t('sel.streams.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('sel.streams.col.page')}</th>
            {variant === 'all' && !sellerInline ? <th scope="col">{t('sel.streams.col.seller')}</th> : null}
            {compact ? null : <th scope="col">{t('sel.streams.col.status')}</th>}
            <th scope="col" data-num>{t('sel.streams.col.price')}</th>
            {variant === 'card' && !compact ? <th scope="col">{t('sel.streams.col.integration')}</th> : null}
            <th scope="col" data-num>{t('sel.streams.col.clicks')}</th>
            <th scope="col" data-num>{t('sel.streams.col.leads')}</th>
            <th scope="col" data-num>{t('sel.streams.col.sales')}</th>
            <th scope="col" className={styles.actionsCol}><span className={styles.visuallyHidden}>{t('sel.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {items.map((stream) => {
            const value = price(stream);
            return (
              <tr key={stream.id} data-testid={`stream-row-${stream.code}`}>
                <td>
                  <span className={styles.page}>
                    <CodeBadge>{stream.code}</CodeBadge>
                    <span className={styles.stack}>
                      <span className={styles.main}>{stream.productName}</span>
                      <span className={styles.sub}>{t('sel.stream.created', { at: variant === 'card' && now - Date.parse(stream.createdAt) < 86_400_000 ? tashkentDateTime(stream.createdAt) : tashkentDay(stream.createdAt) })}</span>
                      {compact && (stream.status !== 'ACTIVE' || stream.outOfStock) ? <span className={styles.compactStatus}><StreamStatusBadge stream={stream} /></span> : null}
                      {sellerInline ? <Link to={`/admin/sellers/${encodeURIComponent(stream.affiliateId)}`} className={`${styles.sellerLink} ${styles.sub}`}>{shortPersonName(stream.affiliateName) || `#${stream.affiliateId}`}</Link> : null}
                    </span>
                  </span>
                </td>
                {variant === 'all' && !sellerInline ? (
                  <td>
                    <Link to={`/admin/sellers/${encodeURIComponent(stream.affiliateId)}`} className={styles.sellerLink}>{shortPersonName(stream.affiliateName) || `#${stream.affiliateId}`}</Link>
                  </td>
                ) : null}
                {compact ? null : (
                  <td className={styles.stackCell}>
                    <span><StreamStatusBadge stream={stream} /></span>
                    {stream.stop ? <span className={styles.sub}>{stopText(stream)}</span> : null}
                  </td>
                )}
                <td data-num className={styles.stackCell}>
                  <span className={styles.main}>{value.price}</span>
                  {value.sub ? <span className={styles.sub}>{value.sub}</span> : null}
                </td>
                {variant === 'card' && !compact ? <td className={styles.integrations}>{integrations(stream)}</td> : null}
                <td data-num>{formatMoney(stream.clicks)}</td>
                <td data-num>{formatMoney(stream.leads)}</td>
                <td data-num>{stream.sales === null ? '—' : formatMoney(stream.sales)}</td>
                <td className={styles.actionsCol}><StreamMenu stream={stream} onAction={(action) => onAction(stream, action)} /></td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Telefon: sahifa kartalari (admin-sotuvchi-karta.mobil «Sahifa kartasi»): bosilsa amallar varag'i. */
export function StreamsCards({ items, variant, onSelect }: { items: SellerStream[]; variant: 'card' | 'all'; onSelect: (stream: SellerStream) => void }) {
  const { t } = useTranslation();
  const price = usePrice();
  return (
    <ul className={styles.cards} data-testid="streams-cards">
      {items.map((stream) => {
        const value = price(stream);
        return (
          <li key={stream.id}>
            <button type="button" className={styles.card} onClick={() => onSelect(stream)} data-testid={`stream-card-${stream.code}`}>
              <span className={styles.cardTop}>
                <span className={styles.main}>{stream.productName}</span>
                <StreamStatusBadge stream={stream} />
              </span>
              <span className={styles.cardLine}>
                <CodeBadge>{stream.code}</CodeBadge>
                <span className={styles.sub}>{variant === 'all' ? shortPersonName(stream.affiliateName) : value.sub ?? ''}</span>
              </span>
              <span className={styles.cardBottom}>
                <span>{streamResult(stream, t)}</span>
                <strong>{value.price}</strong>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
