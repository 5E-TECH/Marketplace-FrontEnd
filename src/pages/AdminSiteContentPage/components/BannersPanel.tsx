import { App } from 'antd';
import { CloudOff, ImageOff, Images, Link2, Pencil, Plus, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import { useBannerMutations, useSiteBannersQuery } from '../../../features/siteContent/api/siteContentApi';
import {
  bannerCounts,
  bannersOverLimit,
  bannerStatus,
  cacheMinutes,
  forbiddenBannerText,
  moveItem,
  nextSortOrder,
  periodDays,
  SITE_CACHE_SECONDS,
  type BannerFilter,
} from '../../../features/siteContent/lib/siteContentRules';
import { BANNER_STATUSES, SITE_CONTENT_LIMITS, type SiteBanner } from '../../../features/siteContent/model/siteContentTypes';
import { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useNow } from '../../../shared/lib/useNow';
import ac from '../../AdminAcademyPage/AdminAcademyPage.module.css';
import list from '../../AdminSellersPage/AdminSellersPage.module.css';
import own from '../AdminSiteContentPage.module.css';
import { BannerDialog } from './BannerDialog';
import { BannerStatusBadge, CacheNote, DeleteDialog, OrderButtons } from './ContentParts';

type Translate = ReturnType<typeof useTranslation>['t'];

const DOT: Partial<Record<BannerFilter, 'success' | 'warning' | 'danger'>> = { ACTIVE: 'success', SCHEDULED: undefined, EXPIRED: 'warning' };

/**
 * «Bannerlar» (admin-sayt-kontenti: bo‘sh, faol, rejalashtirilgan, muddati o‘tgan): holat kartalari (filtr), ro‘yxat
 * sayt tartibida — rasm, matn, havola, faol davr, holat; yuqoriga / pastga, tahrirlash, o‘chirish. Manba —
 * `GET /admin/content/banners` (C6.9). Holat sahifa soati bilan hisoblanadi — muddat tugashi bilan «Muddati o‘tgan».
 */
export function BannersPanel() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const layout = useShellLayout();
  const phone = layout === 'phone';
  const compact = layout !== 'desktop';
  const now = useNow();
  const query = useSiteBannersQuery();
  const { reorder, remove } = useBannerMutations();
  const [params, setParams] = useSearchParams();
  const [editing, setEditing] = useState<SiteBanner | 'new' | null>(null);
  const [deleting, setDeleting] = useState<SiteBanner | null>(null);
  const banners = query.data?.available ? query.data.data : null;
  const missing = query.data?.available === false;
  const raw = params.get('holat');
  const filter: BannerFilter = (BANNER_STATUSES as readonly string[]).includes(raw ?? '') ? raw as BannerFilter : 'ALL';
  const counts = banners ? bannerCounts(banners, now) : null;
  const overLimit = banners ? bannersOverLimit(banners, now) : new Set<string>();
  const visible = banners ? banners.filter((banner) => filter === 'ALL' || bannerStatus(banner, now) === filter) : [];
  const full = (banners?.length ?? 0) >= SITE_CONTENT_LIMITS.maxBanners;

  const setFilter = (next: BannerFilter) => {
    const search = new URLSearchParams(params);
    if (next === 'ALL' || next === filter) search.delete('holat');
    else search.set('holat', next);
    setParams(search, { replace: true });
  };

  const move = (id: string, delta: -1 | 1) => {
    if (!banners || reorder.isPending) return;
    const items = moveItem(banners, id, delta);
    if (!items) return;
    reorder.mutate({ items }, {
      onError: (error) => notification.error({ title: t('stc.order.failed'), description: getApiErrorMessage(error), placement: 'bottomRight' }),
    });
  };

  const rowProps: RowProps = {
    now,
    overLimit,
    // Filtr qo‘yilganda tartib o‘zgartirilmaydi — qo‘shnilar ko‘rinmaydi.
    orderDisabled: filter !== 'ALL' || reorder.isPending,
    count: visible.length,
    onMove: move,
    onEdit: setEditing,
    onDelete: setDeleting,
  };

  const add = (size?: 'small') => (
    <button type="button" className={ac.button} data-tone="primary" data-size={size} onClick={() => setEditing('new')} disabled={full}
      title={full ? t('stc.banner.full', { max: SITE_CONTENT_LIMITS.maxBanners }) : undefined} data-testid="stc-add-banner">
      <Plus aria-hidden />{t('stc.banner.add')}
    </button>
  );

  const body = (): ReactNode => {
    if (query.isError && !query.data) return <FraudErrorBlock title={t('stc.error.title')} text={t('stc.error.banners')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="stc-banners-error" />;
    if (!query.data) return <div className={list.loading} role="status" aria-label={t('stc.loading')}><span /><span /><span /></div>;
    if (missing || !banners) {
      return (
        <div className={`${ac.missing} ${own.missingBox}`} role="note" data-testid="stc-banners-missing">
          <CloudOff aria-hidden />
          <div><strong>{t('stc.banner.missingTitle')}</strong><p>{t('stc.banner.missingText')}</p></div>
        </div>
      );
    }
    if (!banners.length) {
      return (
        <div className={list.emptyState} data-testid="stc-banners-empty">
          <span className={list.emptyStateIcon} aria-hidden><Images /></span>
          <h3>{t('stc.banner.emptyTitle')}</h3>
          <p>{t('stc.banner.emptyText')}</p>
          {add()}
        </div>
      );
    }
    if (!visible.length) {
      return (
        <div className={list.emptyRow} data-testid="stc-banners-filter-empty">
          <span className={list.emptyIcon} aria-hidden><Images /></span>
          <span className={list.emptyText}>
            <span className={list.emptyTitle}>{t('stc.banner.filterEmpty', { status: t(`stc.status.${filter as Exclude<BannerFilter, 'ALL'>}`) })}</span>
            <span className={list.emptyHint}>{t('stc.filterHint')}</span>
          </span>
          <button type="button" className={list.ghostButton} onClick={() => setFilter('ALL')}>{t('stc.showAll')}</button>
        </div>
      );
    }
    return phone ? <BannerCards banners={visible} {...rowProps} /> : <BannerTable banners={visible} compact={compact} {...rowProps} />;
  };

  const title = banners
    ? filter === 'ALL' ? t('stc.banner.listTitle', { count: visible.length }) : `${t(`stc.status.${filter}`)} — ${visible.length}`
    : t('stc.tab.banners');

  return (
    <>
      <div className={`${list.counts} ${own.counts}`} role="group" aria-label={t('stc.banner.countsAria')} data-testid="stc-banner-counts">
        {(['ALL', ...BANNER_STATUSES] as const).map((value) => (
          <button key={value} type="button" className={list.countCard} aria-pressed={filter === value} onClick={() => setFilter(value)} data-testid={`stc-count-${value}`}>
            <span className={list.countLabel}>{DOT[value] ? <span className={list.dot} data-tone={DOT[value]} aria-hidden /> : null}{t(value === 'ALL' ? 'stc.count.ALL' : `stc.status.${value}`)}</span>
            <span className={list.countValue}>{counts ? counts[value] : '—'}</span>
            <span className={list.countSub}>{t(`stc.count.${value}Sub`)}</span>
          </button>
        ))}
      </div>
      <section className={list.panel} aria-labelledby="stc-banners-title" data-testid="stc-banners-panel">
        <div className={list.panelHead}>
          <div className={list.panelTitle}>
            <h2 id="stc-banners-title">{title}</h2>
            <p>{t('stc.banner.listSub', { max: SITE_CONTENT_LIMITS.storefrontBanners })}</p>
          </div>
          {banners?.length ? add('small') : null}
        </div>
        <CacheNote testId="stc-banners-cache">
          {SITE_CACHE_SECONDS.banners === 0 ? t('stc.cache.banners') : t('stc.cache.minutes', { minutes: cacheMinutes(SITE_CACHE_SECONDS.banners) })}
        </CacheNote>
        {body()}
        <p className={`${list.footnote} ${own.foot}`}>{t('stc.banner.foot')}</p>
      </section>
      {editing ? <BannerDialog banner={editing === 'new' ? undefined : editing} nextOrder={nextSortOrder(banners ?? [])} onClose={() => setEditing(null)} /> : null}
      {deleting ? (
        <DeleteDialog title={t('stc.banner.deleteTitle')} name={deleting.title} text={t('stc.banner.deleteText')} testId="stc-banner-delete"
          onClose={() => setDeleting(null)} onConfirm={() => remove.mutateAsync(deleting.id)} />
      ) : null}
    </>
  );
}

interface RowProps {
  now: number;
  overLimit: Set<string>;
  orderDisabled: boolean;
  count: number;
  onMove: (id: string, delta: -1 | 1) => void;
  onEdit: (banner: SiteBanner) => void;
  onDelete: (banner: SiteBanner) => void;
}

function periodLines(banner: SiteBanner, t: Translate): [string, string] {
  const starts = periodDays(banner.startsAt);
  const ends = periodDays(banner.endsAt);
  return [starts ? t('stc.period.from', { at: starts }) : t('stc.period.now'), ends ? t('stc.period.to', { at: ends }) : t('stc.period.noEnd')];
}

/** Holat va izohlar: 12 tadan keyingi faol banner saytda chiqmaydi; matn TZ 7–8 ga zid bo‘lsa — qizil izoh. */
function StatusCell({ banner, now, overLimit }: { banner: SiteBanner; now: number; overLimit: Set<string> }) {
  const { t } = useTranslation();
  const forbidden = forbiddenBannerText(banner.title);
  return (
    <span className={own.statusStack}>
      <BannerStatusBadge status={bannerStatus(banner, now)} />
      {overLimit.has(banner.id) ? <span className={own.statusHint} data-testid="stc-over-limit">{t('stc.banner.overLimit', { max: SITE_CONTENT_LIMITS.storefrontBanners })}</span> : null}
      {forbidden ? <span className={own.statusHint} data-tone="danger" data-testid="stc-forbidden">{t('stc.banner.forbiddenRow')}</span> : null}
    </span>
  );
}

function Thumb({ src, className }: { src: string; className: string }) {
  const [failed, setFailed] = useState(false);
  if (failed || !src) return <span className={className} data-empty aria-hidden><ImageOff /></span>;
  return <img src={src} alt="" className={className} loading="lazy" onError={() => setFailed(true)} />;
}

function BannerTable({ banners, compact, now, overLimit, orderDisabled, count, onMove, onEdit, onDelete }: RowProps & { banners: SiteBanner[]; compact: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={list.tableWrap}>
      <table className={list.table} data-testid="stc-banners-table">
        <thead>
          <tr>
            <th scope="col" className={own.orderCell}>{t('stc.col.order')}</th>
            <th scope="col">{t('stc.col.banner')}</th>
            {compact ? null : <th scope="col">{t('stc.col.period')}</th>}
            <th scope="col">{t('stc.col.status')}</th>
            <th scope="col" className={list.actionsCol}><span className={ac.visuallyHidden}>{t('stc.col.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {banners.map((banner, index) => {
            const [from, to] = periodLines(banner, t);
            return (
              <tr key={banner.id} data-testid={`stc-banner-${banner.id}`} data-status={bannerStatus(banner, now)}>
                <td className={own.orderCell}><OrderButtons index={index} count={count} disabled={orderDisabled} onMove={(delta) => onMove(banner.id, delta)} label={banner.title} /></td>
                <td className={own.bannerCell}>
                  <span className={own.bannerMain}>
                    <Thumb src={banner.imageUrl} className={own.thumb} />
                    <span className={own.bannerText}>
                      <span className={own.bannerTitle}>{banner.title}</span>
                      <span className={own.bannerLink}>{banner.linkUrl ? <><Link2 aria-hidden />{banner.linkUrl}</> : t('stc.banner.noLink')}</span>
                      {compact ? <span className={list.since}>{from} · {to}</span> : null}
                    </span>
                  </span>
                </td>
                {compact ? null : <td><span className={own.period}><span>{from}</span><span>{to}</span></span></td>}
                <td className={own.statusCell}><StatusCell banner={banner} now={now} overLimit={overLimit} /></td>
                <td className={list.actionsCol}>
                  <span className={own.actions}>
                    <button type="button" className={ac.iconButton} onClick={() => onEdit(banner)} aria-label={t('stc.editAria', { name: banner.title })} title={t('stc.edit')} data-testid="stc-edit"><Pencil aria-hidden /></button>
                    <button type="button" className={ac.iconButton} data-tone="danger" onClick={() => onDelete(banner)} aria-label={t('stc.deleteAria', { name: banner.title })} title={t('stc.delete')} data-testid="stc-delete"><Trash2 aria-hidden /></button>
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

/** Telefon: banner kartalari — rasm, matn, havola, davr, holat; pastda tartib va amallar (44 px). */
function BannerCards({ banners, now, overLimit, orderDisabled, count, onMove, onEdit, onDelete }: RowProps & { banners: SiteBanner[] }) {
  const { t } = useTranslation();
  return (
    <ul className={list.cards} data-testid="stc-banners-cards">
      {banners.map((banner, index) => {
        const [from, to] = periodLines(banner, t);
        return (
          <li key={banner.id} className={own.card} data-testid={`stc-banner-${banner.id}`} data-status={bannerStatus(banner, now)}>
            <Thumb src={banner.imageUrl} className={own.cardImage} />
            <span className={own.cardTop}>
              <p className={own.cardTitle}>{banner.title}</p>
              <StatusCell banner={banner} now={now} overLimit={overLimit} />
            </span>
            <span className={own.cardMeta}>
              <span>{banner.linkUrl ?? t('stc.banner.noLink')}</span>
              <span>{from} · {to}</span>
            </span>
            <span className={own.cardActions}>
              <OrderButtons index={index} count={count} disabled={orderDisabled} onMove={(delta) => onMove(banner.id, delta)} label={banner.title} touch />
              <span className={own.actions}>
                <button type="button" className={`${ac.iconButton} ${own.touch}`} onClick={() => onEdit(banner)} aria-label={t('stc.editAria', { name: banner.title })} data-testid="stc-edit"><Pencil aria-hidden /></button>
                <button type="button" className={`${ac.iconButton} ${own.touch}`} data-tone="danger" onClick={() => onDelete(banner)} aria-label={t('stc.deleteAria', { name: banner.title })} data-testid="stc-delete"><Trash2 aria-hidden /></button>
              </span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
