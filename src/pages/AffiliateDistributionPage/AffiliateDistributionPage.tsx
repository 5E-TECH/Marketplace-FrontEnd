import { App } from 'antd';
import { Phone, SlidersHorizontal, Tag, UserPlus, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAffiliateStreamsQuery } from '../../features/affiliate/api/affiliateApi';
import type { AffiliateStream } from '../../features/affiliate/api/offersApi';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMarketOperatorsQuery, useOwnOperatorsQuery, useRemoveOwnOperatorMutation } from '../../features/leadDistribution/api/distributionQueries';
import { namesLine, summaryOf } from '../../features/leadDistribution/lib/distributionRules';
import { DISTRIBUTION_MODES, OWN_OPERATOR_MAX, type MarketOperatorSort, type OwnOperator } from '../../features/leadDistribution/model/distributionTypes';
import { AddOwnOperatorDialog } from '../../features/leadDistribution/ui/AddOwnOperatorDialog';
import { AvailabilityBadge, Avatar, MissingNote } from '../../features/leadDistribution/ui/DistributionParts';
import { MODE_ICONS, modeKey, useStatText } from '../../features/leadDistribution/ui/distributionView';
import ld from '../../features/leadDistribution/ui/leadDistribution.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Badge, CodeBadge } from '../../shared/ui/Badge/Badge';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog/ConfirmDialog';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';

const TABS = ['pages', 'own', 'catalog'] as const;
type Tab = (typeof TABS)[number];
const SORTS: readonly MarketOperatorSort[] = ['RATING', 'CONFIRM_RATE', 'CALLS'];

/**
 * «Lid taqsimoti va o‘z operatorlarim» (FE-56; sahifalar-royxati №93 `sotuvchi-lid-taqsimoti`, karkas-E 2.9 «Postback
 * va API» dan keyin). Dizayn taxtasi chizilmagan — mavjud E sahifalar nusxasi: yorliqlar — admin «Buyurtmalar»
 * bo'limlari, rejim sonlari — «JShShIR tekshiruvi» kartalari, jadval va bloklar — «Operator bozori» (FE-57).
 * Yorliqlar `?tab=`: sahifalarim (qaysi sahifa lidini kim oladi), o'z operatorlarim, operatorlar katalogi.
 * Mijoz raqami va manzili bu sahifada yo'q (mezon 2).
 */
export default function AffiliateDistributionPage() {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const tab: Tab = (TABS as readonly string[]).includes(params.get('tab') ?? '') ? params.get('tab') as Tab : 'pages';
  const open = (next: Tab) => setParams((current) => {
    const value = new URLSearchParams(current);
    if (next === 'pages') value.delete('tab');
    else value.set('tab', next);
    return value;
  }, { replace: true });

  return (
    <div className={ld.page}>
      <div className={ld.sections} role="tablist" aria-label={t('ld.tabs')}>
        {TABS.map((item) => (
          <button key={item} type="button" role="tab" className={ld.sectionTab} aria-selected={tab === item} onClick={() => open(item)}>
            {t(`ld.tab.${item}` as TranslationKey)}
          </button>
        ))}
      </div>
      {tab === 'pages' ? <PagesTab /> : tab === 'own' ? <OwnTab /> : <CatalogTab />}
    </div>
  );
}

/** Sahifalarim: har sahifa lidiga kim qo'ng'iroq qiladi (mezon 1), rejimsiz — umumiy navbat (mezon 3). */
function PagesTab() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const streams = useAffiliateStreamsQuery();
  const items = streams.data?.items ?? [];
  // Backend sahifa ro'yxatida `distribution` ni hali bermaydi — hamma sahifa umumiy navbatda (bu rost: boshqa rejim yo'q).
  const known = items.some((item) => 'distribution' in item);
  const counts = Object.fromEntries(DISTRIBUTION_MODES.map((mode) => [mode, items.filter((item) => summaryOf(item).mode === mode).length]));

  if (streams.isError && !streams.data) {
    return <section className={ui.card}><FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={streams.error} onRetry={() => void streams.refetch()} retrying={streams.isFetching} /></section>;
  }
  if (!streams.data) return <section className={ui.card} aria-busy><FraudSpinner>{t('ld.loading')}</FraudSpinner></section>;

  return (
    <>
      <ul className={ld.tiles} aria-label={t('ld.sv.modesTitle')}>
        {DISTRIBUTION_MODES.map((mode) => {
          const Icon = MODE_ICONS[mode];
          return (
            <li key={mode} className={ld.tile} data-testid={`mode-tile-${mode}`}>
              <span className={ld.tileLabel}><Icon aria-hidden />{t(modeKey(mode))}</span>
              <span className={ld.tileValue}>{counts[mode]}<span>{t('ld.sv.modePages')}</span></span>
              <span className={ld.tileSub}>{t(`ld.modeHint.${mode}` as TranslationKey)}</span>
            </li>
          );
        })}
      </ul>
      {items.length && !known ? <MissingNote title={t('ld.card.missingTitle')} text={t('ld.pages.missingText')} testId="pages-missing" /> : null}
      <section className={ui.card} aria-labelledby="ld-pages-h">
        <div className={ui.cardHead}>
          <div className={ui.cardTitle}>
            <h2 id="ld-pages-h">{t('ld.pages.title')}</h2>
            <p>{t('ld.pages.note')}</p>
          </div>
        </div>
        {!items.length ? (
          <div className={ui.empty}>
            <span className={ui.emptyIcon} aria-hidden><Tag /></span>
            <h3>{t('ld.pages.emptyTitle')}</h3>
            <p>{t('ld.pages.emptyText')}</p>
            <Link to="/affiliate/offers" className={`${ui.btn} ${ui.primary} ${ld.btnLink}`}>{t('ld.pages.emptyAction')}</Link>
          </div>
        ) : phone ? (
          <ul className={ld.cards}>
            {items.map((stream) => <PageCard key={stream.id} stream={stream} />)}
          </ul>
        ) : (
          <div className={ui.tableWrap}>
            <table className={ui.table}>
              <caption>{t('ld.pages.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('ld.pages.col.page')}</th>
                  <th scope="col">{t('ld.pages.col.mode')}</th>
                  <th scope="col">{t('ld.pages.col.operators')}</th>
                  <th scope="col"><span className={ld.visuallyHidden}>{t('ld.pages.configure')}</span></th>
                </tr>
              </thead>
              <tbody>
                {items.map((stream) => <PageRow key={stream.id} stream={stream} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

function useRowText(stream: AffiliateStream) {
  const { t } = useTranslation();
  const summary = summaryOf(stream);
  const Icon = MODE_ICONS[summary.mode];
  return {
    summary,
    mode: <span className={ld.summary} data-mode={summary.mode}><Icon aria-hidden />{t(modeKey(summary.mode))}</span>,
    operators: summary.mode === 'ALL' ? t('ld.pages.allOperators') : namesLine(summary.operatorNames, 3) || String(summary.operatorCount),
    unavailable: summary.unavailable ? <span className={ld.summaryOff}>{t('ld.pages.unavailable', { count: summary.unavailable })}</span> : null,
    configure: (
      <Link to={`/affiliate/pages/${encodeURIComponent(stream.id)}#lid-taqsimoti`} className={ui.link} aria-label={t('ld.pages.configureCode', { code: stream.code })}>
        <SlidersHorizontal aria-hidden />
        {t('ld.pages.configure')}
      </Link>
    ),
  };
}

function PageRow({ stream }: { stream: AffiliateStream }) {
  const { t } = useTranslation();
  const row = useRowText(stream);
  return (
    <tr data-testid="distribution-row">
      <td>
        <span className={ui.cellStack}>
          <span className={ui.cellMain}><CodeBadge>{stream.code}</CodeBadge> {stream.status === 'STOPPED' ? <Badge tone="neutral">{t('ld.pages.stopped')}</Badge> : null}</span>
          <span className={ui.cellSub}>{stream.productName}</span>
        </span>
      </td>
      <td>{row.mode}</td>
      <td data-wrap>
        <span className={ui.cellStack}>
          <span>{row.operators}</span>
          {row.unavailable}
        </span>
      </td>
      <td data-num>{row.configure}</td>
    </tr>
  );
}

function PageCard({ stream }: { stream: AffiliateStream }) {
  const { t } = useTranslation();
  const row = useRowText(stream);
  return (
    <li className={ld.card} data-testid="distribution-row">
      <div className={ld.cardTop}>
        <span><CodeBadge>{stream.code}</CodeBadge> {stream.status === 'STOPPED' ? <Badge tone="neutral">{t('ld.pages.stopped')}</Badge> : null}</span>
        {row.mode}
      </div>
      <span className={ld.cardLine}>{stream.productName}</span>
      <span className={ld.cardLine}>{row.operators} {row.unavailable}</span>
      {row.configure}
    </li>
  );
}

/** O'z operatorlarim: ro'yxat, qo'shish (telefon raqami bilan) va olib tashlash. */
function OwnTab() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const stat = useStatText();
  const own = useOwnOperatorsQuery();
  const remove = useRemoveOwnOperatorMutation();
  const [adding, setAdding] = useState(false);
  const [removing, setRemoving] = useState<OwnOperator | null>(null);
  const items = own.data ?? [];
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  if (own.data === null) {
    return <section className={ui.card}><MissingNote title={t('ld.own.missingTitle')} text={t('ld.own.missingText')} testId="own-missing" /></section>;
  }
  if (own.isError && !own.data) {
    return <section className={ui.card}><FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={own.error} onRetry={() => void own.refetch()} retrying={own.isFetching} /></section>;
  }

  return (
    <section className={ui.card} aria-labelledby="ld-own-h">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id="ld-own-h">{t('ld.own.title')}</h2>
          <p>{t('ld.own.hint', { count: items.length, max: OWN_OPERATOR_MAX })}</p>
        </div>
        <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => setAdding(true)} disabled={!own.data || items.length >= OWN_OPERATOR_MAX}>
          <UserPlus aria-hidden />
          {t('ld.card.addOwn')}
        </button>
      </div>
      {!own.data ? (
        <FraudSpinner>{t('ld.loading')}</FraudSpinner>
      ) : items.length ? (
        <ul className={ld.list}>
          {items.map((item) => (
            <li key={item.id}>
              <div className={ld.row} data-off={item.availability !== 'ACTIVE' || undefined} data-testid="own-operator">
                <Avatar name={item.name} />
                <span className={ld.rowMain}>
                  <span className={ld.rowName}>{item.name}<AvailabilityBadge availability={item.availability} /></span>
                  <span className={ld.rowSub}>
                    <span><Phone aria-hidden size={12} /> {t('ld.own.phone', { last4: item.phoneLast4 })}</span>
                    <span>{t('ld.rating')}: <strong>{stat.rating(item.rating)}</strong></span>
                    <span>{t('ld.confirm')}: <strong>{stat.percent(item.confirmRate)}</strong></span>
                    <span>{t('ld.own.streams', { count: item.streams })}</span>
                    <span>{t('ld.own.added', { date: tashkentDay(item.addedAt) })}</span>
                  </span>
                </span>
                <button type="button" className={`${ui.btn} ${ui.dangerSoft}`} onClick={() => setRemoving(item)} aria-label={t('ld.removeName', { name: item.name })}>
                  {t('ld.remove')}
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <div className={ui.empty} data-testid="own-empty">
          <span className={ui.emptyIcon} aria-hidden><Users /></span>
          <h3>{t('ld.own.emptyTitle')}</h3>
          <p>{t('ld.own.emptyText')}</p>
        </div>
      )}
      {adding ? <AddOwnOperatorDialog count={items.length} onClose={() => setAdding(false)} /> : null}
      <ConfirmDialog
        open={removing !== null}
        title={removing ? t('ld.own.removeTitle', { name: removing.name }) : ''}
        description={t('ld.own.removeText')}
        confirmText={t('ld.remove')}
        cancelText={t('ld.cancel')}
        danger
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          const target = removing;
          remove.mutate(target.id, {
            onSuccess: (result) => {
              setRemoving(null);
              notification.success({ title: t('ld.own.removed', { name: target.name }), description: t('ld.own.removedText', { count: result.streamsReset }), placement, duration: 4 });
            },
            onError: (error) => {
              setRemoving(null);
              notification.error({ title: t('ld.own.removeFailed'), description: getApiErrorMessage(error), placement, duration: 6 });
            },
          });
        }}
      />
    </section>
  );
}

/** Operatorlar katalogi: bozordagi faol operatorlar — reyting, tasdiq %, qo'ng'iroqlar, tillar, liniyada. */
function CatalogTab() {
  const { t } = useTranslation();
  const stat = useStatText();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<MarketOperatorSort>('RATING');
  const query = useMarketOperatorsQuery({ search: useDebouncedValue(search), sort, page: 1, limit: 50 });

  if (query.data === null) {
    return <section className={ui.card}><MissingNote title={t('ld.catalog.missingTitle')} text={t('ld.catalog.missingText')} testId="catalog-missing" /></section>;
  }
  return (
    <section className={ui.card} aria-labelledby="ld-cat-h">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id="ld-cat-h">{t('ld.catalog.title')}</h2>
          <p>{t('ld.catalog.hint')}</p>
        </div>
      </div>
      <div className={ld.toolbar}>
        <SearchInput value={search} onValueChange={setSearch} placeholder={t('ld.picker.search')} aria-label={t('ld.picker.search')} />
        <select className={ld.select} value={sort} onChange={(event) => setSort(event.target.value as MarketOperatorSort)} aria-label={t('ld.picker.sort')}>
          {SORTS.map((value) => <option key={value} value={value}>{t(`ld.sort.${value}`)}</option>)}
        </select>
      </div>
      {query.isError && !query.data ? (
        <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : !query.data ? (
        <FraudSpinner>{t('ld.loading')}</FraudSpinner>
      ) : query.data.items.length ? (
        <ul className={ld.catalog}>
          {query.data.items.map((item) => (
            <li key={item.id} className={ld.opCard} data-testid="catalog-operator">
              <div className={ld.opHead}>
                <Avatar name={item.name} online={item.online} />
                <div>
                  <strong>{item.name}</strong>
                  <span>{item.online ? t('ld.online') : t('ld.offline')} · {t('ld.marketSince', { date: tashkentDay(item.marketSince) })}</span>
                </div>
              </div>
              <dl className={ld.facts}>
                <div><dt>{t('ld.rating')}</dt><dd>{item.rating === null ? t('ld.newOperator') : item.rating}</dd></div>
                <div><dt>{t('ld.confirm')}</dt><dd>{stat.percent(item.confirmRate)}</dd></div>
                <div><dt>{t('ld.calls')}</dt><dd>{item.calls30d}</dd></div>
              </dl>
              <div className={ld.langs}>
                {item.languages.map((lang) => <Badge key={lang} tone="neutral">{t(`ld.lang.${lang}`)}</Badge>)}
              </div>
            </li>
          ))}
        </ul>
      ) : (
        <p className={ld.hint}>{t('ld.picker.empty')}</p>
      )}
    </section>
  );
}
