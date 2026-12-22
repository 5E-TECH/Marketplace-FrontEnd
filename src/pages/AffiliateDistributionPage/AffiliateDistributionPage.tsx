import { SlidersHorizontal, Tag, Users } from 'lucide-react';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAffiliateStreamsQuery } from '../../features/affiliate/api/affiliateApi';
import type { AffiliateStream } from '../../features/affiliate/api/offersApi';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useDistributionOperatorsQuery, useStreamDistributionQuery, useStreamDistributionsQueries } from '../../features/leadDistribution/api/distributionQueries';
import { namesLine, operatorName, summaryOf, type DistributionSummary } from '../../features/leadDistribution/lib/distributionRules';
import { DISTRIBUTION_MODES, type DistributionMode, type DistributionOperator, type StreamDistribution } from '../../features/leadDistribution/model/distributionTypes';
import { Avatar, MissingNote, OwnBadge } from '../../features/leadDistribution/ui/DistributionParts';
import { MODE_ICONS, modeKey } from '../../features/leadDistribution/ui/distributionView';
import ld from '../../features/leadDistribution/ui/leadDistribution.module.css';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Badge, CodeBadge } from '../../shared/ui/Badge/Badge';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';

const TABS = ['pages', 'own', 'catalog'] as const;
type Tab = (typeof TABS)[number];
type Translate = ReturnType<typeof useTranslation>['t'];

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
  // Backend ro'yxatda rejim bermaydi — har sahifaning `GET …/distribution` i (kesh sahifa sozlamasi bilan bitta).
  const distributions = useStreamDistributionsQueries(items.map((item) => item.id));
  const operators = useDistributionOperatorsQuery();
  const rows: RowProps[] = items.map((stream, index) => ({
    stream,
    distribution: distributions[index]?.data,
    failed: distributions[index]?.isError ?? false,
    operators: operators.data,
  }));
  // `null` — server taqsimotni bermaydi (eski backend): hamma sahifa umumiy navbatda, bu rost.
  const missing = rows.some((row) => row.distribution === null);
  const ready = rows.every((row) => row.distribution !== undefined || row.failed);
  const counts = Object.fromEntries(DISTRIBUTION_MODES.map((mode) => [
    mode,
    rows.filter((row) => row.distribution !== undefined && summaryOf(row.distribution, operators.data).mode === mode).length,
  ])) as Record<DistributionMode, number>;

  if (streams.isError && !streams.data) {
    return <section className={ui.card}><FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={streams.error} onRetry={() => void streams.refetch()} retrying={streams.isFetching} /></section>;
  }
  if (!streams.data) return <section className={ui.card} aria-busy><FraudSpinner>{t('ld.loading')}</FraudSpinner></section>;

  return (
    <>
      <ul className={ld.tiles} aria-label={t('ld.sv.modesTitle')} aria-busy={!ready || undefined}>
        {DISTRIBUTION_MODES.map((mode) => {
          const Icon = MODE_ICONS[mode];
          return (
            <li key={mode} className={ld.tile} data-testid={`mode-tile-${mode}`}>
              <span className={ld.tileLabel}><Icon aria-hidden />{t(modeKey(mode))}</span>
              <span className={ld.tileValue}>{ready ? counts[mode] : '…'}<span>{t('ld.sv.modePages')}</span></span>
              <span className={ld.tileSub}>{t(`ld.modeHint.${mode}` as TranslationKey)}</span>
            </li>
          );
        })}
      </ul>
      {missing ? <MissingNote title={t('ld.card.missingTitle')} text={t('ld.pages.missingText')} testId="pages-missing" /> : null}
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
            {rows.map((row) => <PageCard key={row.stream.id} {...row} />)}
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
                {rows.map((row) => <PageRow key={row.stream.id} {...row} />)}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}

interface RowProps {
  stream: AffiliateStream;
  distribution: StreamDistribution | null | undefined;
  failed: boolean;
  operators: DistributionOperator[] | null | undefined;
}

function operatorsText(t: Translate, summary: DistributionSummary) {
  if (summary.mode === 'ALL') return t('ld.pages.allOperators');
  if (summary.ownOff) return t('ld.summary.OWNoff');
  return namesLine(summary.names, 3) || '—';
}

function useRowText({ stream, distribution, failed, operators }: RowProps) {
  const { t } = useTranslation();
  const summary = summaryOf(distribution, operators);
  const Icon = MODE_ICONS[summary.mode];
  const loading = distribution === undefined;
  return {
    mode: loading
      ? <span className={ld.summary} aria-busy={!failed || undefined}>{failed ? '—' : '…'}</span>
      : <span className={ld.summary} data-mode={summary.mode}><Icon aria-hidden />{t(modeKey(summary.mode))}</span>,
    operators: loading ? '' : operatorsText(t, summary),
    unavailable: summary.inactive ? <span className={ld.summaryOff}>{t('ld.pages.unavailable', { count: summary.inactive })}</span> : null,
    configure: (
      <Link to={`/affiliate/pages/${encodeURIComponent(stream.id)}#lid-taqsimoti`} className={ui.link} aria-label={t('ld.pages.configureCode', { code: stream.code })}>
        <SlidersHorizontal aria-hidden />
        {t('ld.pages.configure')}
      </Link>
    ),
  };
}

function PageRow(props: RowProps) {
  const { t } = useTranslation();
  const { stream } = props;
  const row = useRowText(props);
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

function PageCard(props: RowProps) {
  const { t } = useTranslation();
  const { stream } = props;
  const row = useRowText(props);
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

/**
 * O'z operatorlarim: administrator biriktirgan operatorlar (faqat ko'rish). Rejim sozlamada yoqilmagan bo'lsa —
 * halol izoh: «O‘z operatorim» tanlangan sahifa lidlari umumiy navbatga tushadi.
 */
function OwnTab() {
  const { t } = useTranslation();
  const operators = useDistributionOperatorsQuery();
  const streams = useAffiliateStreamsQuery();
  const firstId = streams.data?.items[0]?.id ?? '';
  // Rejim yoqilganini sahifa taqsimotidan bilamiz (sotuvchi uchun alohida sozlama so'rovi yo'q).
  const sample = useStreamDistributionQuery(firstId, Boolean(firstId));
  const items = (operators.data ?? []).filter((item) => item.own);
  const ownOff = sample.data ? !sample.data.ownModeEnabled : false;

  if (operators.data === null) {
    return <section className={ui.card}><MissingNote title={t('ld.own.missingTitle')} text={t('ld.own.missingText')} testId="own-missing" /></section>;
  }
  if (operators.isError && !operators.data) {
    return <section className={ui.card}><FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={operators.error} onRetry={() => void operators.refetch()} retrying={operators.isFetching} /></section>;
  }

  return (
    <section className={ui.card} aria-labelledby="ld-own-h">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id="ld-own-h">{t('ld.own.title')}</h2>
          <p>{t('ld.own.hint')}</p>
        </div>
      </div>
      {ownOff ? <MissingNote title={t('ld.card.ownOffTitle')} text={t('ld.card.ownOffText')} testId="own-off" /> : null}
      {!operators.data ? (
        <FraudSpinner>{t('ld.loading')}</FraudSpinner>
      ) : items.length ? (
        <ul className={ld.list}>
          {items.map((item) => (
            <li key={item.id}>
              <div className={ld.row} data-testid="own-operator">
                <Avatar name={operatorName(item)} />
                <span className={ld.rowMain}>
                  <span className={ld.rowName}>{operatorName(item)}<OwnBadge /></span>
                  <span className={ld.rowSub}><span>{t('ld.own.only')}</span></span>
                </span>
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
    </section>
  );
}

/** Operatorlar katalogi: lid olishi mumkin bo'lgan faol operatorlar (server ism va «o'z operatori» belgisini beradi). */
function CatalogTab() {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const query = useDistributionOperatorsQuery();
  const needle = search.trim().toLocaleLowerCase();
  const list = (query.data ?? []).filter((item) => !needle || operatorName(item).toLocaleLowerCase().includes(needle));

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
        {query.data ? <span className={ld.hint} aria-live="polite">{t('ld.catalog.count', { count: query.data.length })}</span> : null}
      </div>
      {query.isError && !query.data ? (
        <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
      ) : !query.data ? (
        <FraudSpinner>{t('ld.loading')}</FraudSpinner>
      ) : list.length ? (
        <ul className={ld.catalog}>
          {list.map((item) => (
            <li key={item.id} className={ld.opCard} data-testid="catalog-operator">
              <div className={ld.opHead}>
                <Avatar name={operatorName(item)} />
                <div>
                  <strong>{operatorName(item)}</strong>
                  <span>{item.own ? t('ld.catalog.own') : t('ld.catalog.platform')}</span>
                </div>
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
