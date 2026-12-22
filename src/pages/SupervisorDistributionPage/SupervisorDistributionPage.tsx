import { App } from 'antd';
import { Info, Plus, Trash2, UsersRound } from 'lucide-react';
import { useState } from 'react';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useDeleteGroupMutation, useOperatorGroupsQuery, useSupervisorDistributionQuery } from '../../features/leadDistribution/api/distributionQueries';
import { waitingMinutes } from '../../features/leadDistribution/lib/distributionRules';
import type { OperatorGroup, SupervisorDistributionOperator, SupervisorDistributionPage as RestrictedPage } from '../../features/leadDistribution/model/distributionTypes';
import { MissingNote } from '../../features/leadDistribution/ui/DistributionParts';
import { availabilityKey, MODE_ICONS, modeKey } from '../../features/leadDistribution/ui/distributionView';
import ld from '../../features/leadDistribution/ui/leadDistribution.module.css';
import { QueueSectionTabs } from '../../features/leadDistribution/ui/QueueSectionTabs';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { CodeBadge } from '../../shared/ui/Badge/Badge';
import { ConfirmDialog } from '../../shared/ui/ConfirmDialog/ConfirmDialog';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { GroupDialog } from './GroupDialog';

const PAGE_SIZE = 20;
type ModeFilter = 'SELECTED' | 'OWN' | null;

/**
 * «Lid taqsimlash rejimlari» (FE-56; sahifalar-royxati №132 `nazoratchi-taqsimot`, karkas-E «Navbat» ichidagi
 * «Taqsimot» yorlig'i). Dizayn taxtasi chizilmagan — mavjud E sahifalar nusxasi: yorliqlar — admin «Buyurtmalar»
 * bo'limlari, rejim sonlari — «JShShIR tekshiruvi» kartalari, jadval — «Operatorlar» / «Operator bozori».
 * Uch rejim (umumiy navbat, tanlangan, o'z operatori) sonlari, cheklangan sahifalar va operator guruhlari.
 * Mijoz raqami va manzili yo'q (mezon 2).
 */
export default function SupervisorDistributionPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  const [mode, setMode] = useState<ModeFilter>(null);
  const [page, setPage] = useState(1);
  const query = useSupervisorDistributionQuery({ mode, page, limit: PAGE_SIZE });
  const data = query.data;

  return (
    <div className={ld.page}>
      <QueueSectionTabs current="distribution" />
      {data === null ? (
        <section className={ui.card}>
          <MissingNote title={t('ld.sv.missingTitle')} text={t('ld.sv.missingText')} testId="supervisor-missing" />
        </section>
      ) : query.isError && !data ? (
        <section className={ui.card}>
          <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </section>
      ) : !data ? (
        <section className={ui.card} aria-busy><FraudSpinner>{t('ld.loading')}</FraudSpinner></section>
      ) : (
        <>
          <ul className={ld.tiles} aria-label={t('ld.sv.modesTitle')}>
            {data.modes.map((item) => {
              const Icon = MODE_ICONS[item.mode];
              return (
                <li key={item.mode} className={ld.tile} data-testid={`mode-tile-${item.mode}`}>
                  <span className={ld.tileLabel}><Icon aria-hidden />{t(modeKey(item.mode))}</span>
                  <span className={ld.tileValue}>{item.pages}<span>{t('ld.sv.modePages')}</span></span>
                  <span className={ld.tileSub}>
                    {t('ld.sv.modeWaiting', { count: item.waitingLeads })} · {item.operators === null ? t('ld.sv.modeAll') : t('ld.sv.modeOperators', { count: item.operators })}
                  </span>
                </li>
              );
            })}
          </ul>
          <p className={ui.note}><Info aria-hidden />{data.fallbackMinutes === null ? t('ld.sv.rulesNoTime') : t('ld.sv.rules', { minutes: data.fallbackMinutes })}</p>
          <section className={ui.card} aria-labelledby="ld-sv-h">
            <div className={ui.cardHead}>
              <div className={ui.cardTitle}>
                <h2 id="ld-sv-h">{t('ld.sv.tableTitle')}</h2>
                <p>{t('ld.sv.tableHint')}</p>
              </div>
              <PillSelect
                label={t('ld.sv.filter')}
                value={mode ?? ''}
                onChange={(value) => {
                  setMode(value === 'SELECTED' || value === 'OWN' ? value : null);
                  setPage(1);
                }}
                options={[
                  { value: '', label: t('ld.sv.filterAll') },
                  { value: 'SELECTED', label: t('ld.mode.SELECTED') },
                  { value: 'OWN', label: t('ld.mode.OWN') },
                ]}
              />
            </div>
            {!data.items.length ? (
              <p className={ld.hint}>{t('ld.sv.empty')}</p>
            ) : phone ? (
              <ul className={ld.cards}>
                {data.items.map((item) => <PageCard key={item.streamId} item={item} now={now} fallback={data.fallbackMinutes} />)}
              </ul>
            ) : (
              <div className={ui.tableWrap}>
                <table className={ui.table}>
                  <caption>{t('ld.sv.tableTitle')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('ld.sv.col.page')}</th>
                      <th scope="col">{t('ld.sv.col.seller')}</th>
                      <th scope="col">{t('ld.sv.col.mode')}</th>
                      <th scope="col">{t('ld.sv.col.operators')}</th>
                      <th scope="col" data-num>{t('ld.sv.col.waiting')}</th>
                      <th scope="col" data-num>{t('ld.sv.col.oldest')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.items.map((item) => <PageRow key={item.streamId} item={item} now={now} fallback={data.fallbackMinutes} />)}
                  </tbody>
                </table>
              </div>
            )}
            {data.total > PAGE_SIZE ? <Pager page={page} pageSize={PAGE_SIZE} total={data.total} onPage={setPage} totalLabel={t('ld.pages.count', { count: data.total })} /> : null}
          </section>
        </>
      )}
      <GroupsSection />
    </div>
  );
}

function OperatorTags({ operators }: { operators: readonly SupervisorDistributionOperator[] }) {
  const { t } = useTranslation();
  return (
    <span className={ld.ops}>
      {operators.map((operator) => {
        const off = operator.availability !== 'ACTIVE';
        return (
          <span key={operator.id} className={ld.opTag} data-off={off || undefined} title={off ? t(availabilityKey(operator.availability)) : operator.online ? t('ld.online') : t('ld.offline')}>
            <span className={ld.dot} data-online={(!off && operator.online) || undefined} aria-hidden />
            {shortPersonName(operator.name)}
            {off ? <span className={ld.visuallyHidden}> — {t(availabilityKey(operator.availability))}</span> : null}
          </span>
        );
      })}
    </span>
  );
}

/** Eng eski lid necha daqiqa kutmoqda; tanlangan rejimda muddatdan o'tgan bo'lsa — qizil (umumiy navbatga o'tgan). */
function Oldest({ item, now, fallback }: { item: RestrictedPage; now: number; fallback: number | null }) {
  const { t } = useTranslation();
  const minutes = waitingMinutes(item.oldestWaitingAt, now);
  if (minutes === null) return <>—</>;
  const late = item.mode === 'SELECTED' && fallback !== null && minutes >= fallback;
  return <span className={late ? ld.late : undefined} title={late ? t('ld.sv.overdue') : undefined}>{t('ld.sv.minutes', { count: minutes })}</span>;
}

function ModeLabel({ mode }: { mode: RestrictedPage['mode'] }) {
  const { t } = useTranslation();
  const Icon = MODE_ICONS[mode];
  return <span className={ld.summary} data-mode={mode}><Icon aria-hidden />{t(modeKey(mode))}</span>;
}

function PageRow({ item, now, fallback }: { item: RestrictedPage; now: number; fallback: number | null }) {
  const { t } = useTranslation();
  const online = item.operators.filter((operator) => operator.online && operator.availability === 'ACTIVE').length;
  return (
    <tr data-testid="restricted-row">
      <td>
        <span className={ui.cellStack}>
          <span className={ui.cellMain}><CodeBadge>{item.code}</CodeBadge></span>
          {item.productName ? <span className={ui.cellSub}>{item.productName}</span> : null}
        </span>
      </td>
      <td>{shortPersonName(item.sellerName)}</td>
      <td><ModeLabel mode={item.mode} /></td>
      <td data-wrap>
        <span className={ui.cellStack}>
          <OperatorTags operators={item.operators} />
          <span className={ui.cellSub}>{t('ld.sv.onlineOf', { online, total: item.operators.length })}</span>
        </span>
      </td>
      <td data-num>{item.waitingLeads}</td>
      <td data-num><Oldest item={item} now={now} fallback={fallback} /></td>
    </tr>
  );
}

function PageCard({ item, now, fallback }: { item: RestrictedPage; now: number; fallback: number | null }) {
  const { t } = useTranslation();
  return (
    <li className={ld.card} data-testid="restricted-row">
      <div className={ld.cardTop}>
        <span><CodeBadge>{item.code}</CodeBadge> <strong>{shortPersonName(item.sellerName)}</strong></span>
        <ModeLabel mode={item.mode} />
      </div>
      {item.productName ? <span className={ld.cardLine}>{item.productName}</span> : null}
      <OperatorTags operators={item.operators} />
      <span className={ld.cardLine}>
        {t('ld.sv.col.waiting')}: {item.waitingLeads} · {t('ld.sv.col.oldest')}: <Oldest item={item} now={now} fallback={fallback} />
      </span>
    </li>
  );
}

/** Operator guruhlari: ro'yxat, yaratish (oyna) va o'chirish. */
function GroupsSection() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const groups = useOperatorGroupsQuery();
  const remove = useDeleteGroupMutation();
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<OperatorGroup | null>(null);
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  return (
    <section className={ui.card} aria-labelledby="ld-grp-h">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id="ld-grp-h">{t('ld.grp.title')}</h2>
          <p>{t('ld.grp.hint')}</p>
        </div>
        {groups.data ? (
          <button type="button" className={`${ui.btn} ${ui.primary}`} onClick={() => setCreating(true)}>
            <Plus aria-hidden />
            {t('ld.grp.create')}
          </button>
        ) : null}
      </div>
      {groups.data === null ? (
        <MissingNote title={t('ld.grp.missingTitle')} text={t('ld.grp.missingText')} testId="groups-missing" />
      ) : groups.isError && !groups.data ? (
        <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={groups.error} onRetry={() => void groups.refetch()} retrying={groups.isFetching} />
      ) : !groups.data ? (
        <FraudSpinner>{t('ld.loading')}</FraudSpinner>
      ) : groups.data.length ? (
        <ul className={ld.groups}>
          {groups.data.map((group) => (
            <li key={group.id} className={ld.group} data-testid="operator-group">
              <div className={ld.groupHead}>
                <div>
                  <strong>{group.name}</strong>
                  <span>{t('ld.grp.members', { count: group.operators.length, online: group.operators.filter((item) => item.online && item.availability === 'ACTIVE').length })}</span>
                </div>
                <button type="button" className={ld.iconBtn} onClick={() => setRemoving(group)} aria-label={t('ld.grp.deleteName', { name: group.name })}>
                  <Trash2 aria-hidden />
                </button>
              </div>
              {group.note ? <p className={ld.groupNote}>{group.note}</p> : null}
              <OperatorTags operators={group.operators} />
              <span className={ld.cardLine}>{t('ld.grp.createdBy', { name: shortPersonName(group.createdBy), date: tashkentDay(group.createdAt) })}</span>
            </li>
          ))}
        </ul>
      ) : (
        <div className={ui.empty}>
          <span className={ui.emptyIcon} aria-hidden><UsersRound /></span>
          <h3>{t('ld.grp.emptyTitle')}</h3>
          <p>{t('ld.grp.emptyText')}</p>
        </div>
      )}
      {creating ? <GroupDialog onClose={() => setCreating(false)} /> : null}
      <ConfirmDialog
        open={removing !== null}
        title={removing ? t('ld.grp.deleteTitle', { name: removing.name }) : ''}
        description={t('ld.grp.deleteText')}
        confirmText={t('ld.grp.delete')}
        cancelText={t('ld.cancel')}
        danger
        loading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (!removing) return;
          remove.mutate(removing.id, {
            onSuccess: () => {
              setRemoving(null);
              notification.success({ title: t('ld.grp.deleted'), placement, duration: 4 });
            },
            onError: (error) => {
              setRemoving(null);
              notification.error({ title: t('ld.grp.failed'), description: getApiErrorMessage(error), placement, duration: 6 });
            },
          });
        }}
      />
    </section>
  );
}
