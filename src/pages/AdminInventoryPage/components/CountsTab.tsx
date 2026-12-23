import { Alert, App, Button } from 'antd';
import type { ColumnsType } from 'antd/es/table';
import { CircleX, ClipboardList, Plus } from 'lucide-react';
import { useId, useState, type HTMLAttributes } from 'react';
import { useNavigate } from 'react-router-dom';
import { useCountsQuery, useCreateCountMutation } from '../../../features/inventoryCount/api/inventoryCountQueries';
import { displayStatus, formatPercent } from '../../../features/inventoryCount/lib/countDifference';
import { COUNT_STATUSES, COUNT_TYPES, type CountStatus, type CountType, type InventoryCount } from '../../../features/inventoryCount/model/inventoryCountTypes';
import { CountMissing } from '../../../features/inventoryCount/ui/CountHeader';
import dialogStyles from '../../../features/inventoryCount/ui/InventoryCount.module.css';
import { getAuthErrorMessage } from '../../../features/auth/lib/getAuthErrorMessage';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { ContentState } from '../../../shared/ui/ContentState/ContentState';
import { DataTable } from '../../../shared/ui/DataTable/DataTable';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { isoToDots } from '../../../shared/ui/DateInput/dateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { EmptyState } from '../../../shared/ui/EmptyState/EmptyState';
import { FilterField } from '../../../shared/ui/FilterPanel/FilterField';
import { FilterPanel } from '../../../shared/ui/FilterPanel/FilterPanel';
import { FilterSelect } from '../../../shared/ui/FilterPanel/FilterSelect';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import { TablePanel } from '../../../shared/ui/TablePanel/TablePanel';
import styles from '../AdminInventoryPage.module.css';

const PAGE_SIZE = 20;
/** Reja kuni — bugundan 62 kungacha (taklif §2). */
const MAX_AHEAD_DAYS = 62;

const adminCountPath = (count: Pick<InventoryCount, 'id'>) => `/admin/inventory/counts/${encodeURIComponent(count.id)}`;

/** «Inventarizatsiya ochish» (jadvaldan tashqari): to‘liq yoki tanlab, reja kuni, tovarlar soni, izoh. */
function CreateCountDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const create = useCreateCountMutation();
  const id = useId();
  const today = tashkentDate();
  const [type, setType] = useState<CountType>('SAMPLE');
  const [date, setDate] = useState<string | null>(today);
  const [size, setSize] = useState('10');
  const [note, setNote] = useState('');
  const [touched, setTouched] = useState(false);
  const sizeValue = Number(size);
  const sizeInvalid = type === 'SAMPLE' && (!size || !Number.isInteger(sizeValue) || sizeValue < 1 || sizeValue > 50);
  const submit = () => {
    setTouched(true);
    if (!date || sizeInvalid || create.isPending) return;
    create.mutate({ type, plannedFor: date, ...(type === 'SAMPLE' ? { sampleSize: sizeValue } : {}), ...(note.trim() ? { note: note.trim() } : {}) }, {
      onSuccess: (count) => {
        notification.success({ title: t('ivc.create.done'), description: count.number, placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
        void navigate(adminCountPath(count));
      },
      onError: (error) => notification.error({ title: t('ivc.create.error'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };
  return (
    <Dialog
      open={open}
      title={t('ivc.create.title')}
      description={t('ivc.create.sub')}
      icon={<ClipboardList size={20} />}
      width={520}
      locked={create.isPending}
      onClose={onClose}
      testId="count-create-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('common.cancel')}</DialogCancel>
          <DialogPrimary saving={create.isPending} onClick={submit}>{t('ivc.create.submit')}</DialogPrimary>
        </>
      )}
    >
      <div>
        <span className={dialogStyles.label} id={`${id}-type`}>{t('ivc.create.type')}</span>
        <div className={dialogStyles.options} role="radiogroup" aria-labelledby={`${id}-type`}>
          {COUNT_TYPES.map((value) => (
            <button key={value} type="button" role="radio" className={dialogStyles.option} aria-checked={type === value} onClick={() => setType(value)}>
              <strong>{t(`ivc.typeLong.${value}`)}</strong>
              <span>{t(value === 'FULL' ? 'ivc.create.fullHint' : 'ivc.create.sampleHint')}</span>
            </button>
          ))}
        </div>
      </div>
      <div>
        <label className={dialogStyles.label} htmlFor={`${id}-date`}>{t('ivc.create.date')}</label>
        <DateInput id={`${id}-date`} value={date} min={today} max={addDays(today, MAX_AHEAD_DAYS)} onChange={setDate} />
        {touched && !date ? <p className={dialogStyles.error}><CircleX aria-hidden />{t('ivc.create.dateRequired')}</p> : null}
      </div>
      {type === 'SAMPLE' ? (
        <div>
          <label className={dialogStyles.label} htmlFor={`${id}-size`}>{t('ivc.create.size')}</label>
          <input id={`${id}-size`} className={dialogStyles.input} inputMode="numeric" value={size} aria-invalid={(touched && sizeInvalid) || undefined} onChange={(event) => setSize(event.target.value.replace(/\D/g, '').slice(0, 2))} />
          <p className={touched && sizeInvalid ? dialogStyles.error : dialogStyles.fieldHint}>{t('ivc.create.sizeHint')}</p>
        </div>
      ) : null}
      <div>
        <div className={dialogStyles.labelRow}>
          <label className={dialogStyles.label} htmlFor={`${id}-note`}>{t('ivc.create.note')}</label>
          <span>{t('ivc.create.optional')}</span>
        </div>
        <textarea id={`${id}-note`} className={dialogStyles.textarea} maxLength={500} placeholder={t('ivc.create.notePlaceholder')} value={note} onChange={(event) => setNote(event.target.value)} />
      </div>
    </Dialog>
  );
}

/**
 * Admin «Qoldiq» → «Inventarizatsiya» (OMB-7): sanash vazifalari, farq > 0,5% ogohlantirishi, yangi vazifa. Qatorni
 * bosish — vazifa (farqni tasdiqlash). Server yo‘li yo‘q — halol bo‘sh holat.
 */
export function CountsTab() {
  const { t, language } = useTranslation();
  const navigate = useNavigate();
  const [status, setStatus] = useState<CountStatus | 'ALL'>('ALL');
  const [page, setPage] = useState(1);
  const [creating, setCreating] = useState(false);
  const query = useCountsQuery({ page, limit: PAGE_SIZE, ...(status !== 'ALL' ? { status } : {}) });

  if (query.data?.available === false) return <CountMissing title={t('ivc.missing.title')} text={t('ivc.missing.itemText')} />;

  const percent = (count: InventoryCount) => {
    if (count.status === 'PLANNED' || count.status === 'COUNTING') return <span className={styles.muted}>{t('ivc.blind')}</span>;
    if (count.summary.percent === null) return '—';
    return <span className={count.summary.overThreshold ? styles.over : styles.number}>{formatPercent(count.summary.percent, language, count.summary.overThreshold)}</span>;
  };
  const columns: ColumnsType<InventoryCount> = [
    { title: t('ivc.admin.number'), dataIndex: 'number', render: (value: string, count) => <span className={styles.product}><strong>{value}</strong><small>{t(`ivc.source.${count.source}`)}</small></span> },
    { title: t('ivc.admin.type'), dataIndex: 'type', responsive: ['sm'], render: (value: CountType) => t(`ivc.type.${value}`) },
    { title: t('ivc.col.planned'), dataIndex: 'plannedFor', render: (value: string) => isoToDots(value) },
    { title: t('ivc.col.status'), dataIndex: 'status', render: (_, count) => <StatusBadge family="inventoryCount" code={displayStatus(count.status, count.summary.overThreshold)} /> },
    { title: t('ivc.col.progress'), align: 'right', responsive: ['md'], render: (_, count) => <span className={styles.number}>{t('ivc.progressValue', { counted: count.summary.counted, lines: count.summary.lines })}</span> },
    { title: t('ivc.col.difference'), align: 'right', responsive: ['lg'], render: (_, count) => (count.status === 'REVIEW' || count.status === 'COMPLETED' ? <span className={styles.number}>{t('ivc.result.differenceSub', { count: count.summary.differenceLines })}</span> : '—') },
    { title: t('ivc.col.percent'), align: 'right', render: (_, count) => percent(count) },
  ];
  const counts = query.data?.available ? query.data.data.counts : null;
  const waiting = counts ? counts.REVIEW - counts.OVER_THRESHOLD : 0;

  return (
    <div className={styles.page}>
      {counts?.OVER_THRESHOLD ? <Alert type="error" showIcon title={t('ivc.admin.alert', { count: counts.OVER_THRESHOLD })} data-testid="counts-over-alert" /> : null}
      {waiting > 0 ? <Alert type="warning" showIcon title={t('ivc.admin.alertReview', { count: waiting })} /> : null}
      <FilterPanel className={styles.countFilters} aria-label={t('admin.common.filters')}>
        <FilterField label={t('ivc.admin.status')} htmlFor="admin-count-status">
          <FilterSelect<CountStatus | 'ALL'>
            id="admin-count-status"
            value={status}
            options={[{ value: 'ALL' as const, label: t('ivc.admin.allStatuses') }, ...COUNT_STATUSES.map((value) => ({ value, label: t(`status.inventoryCount.${value}`) }))]}
            onChange={(value) => { setStatus(value); setPage(1); }}
          />
        </FilterField>
        <div className={styles.clear}><Button type="primary" icon={<Plus size={16} aria-hidden />} onClick={() => setCreating(true)} data-testid="count-create">{t('ivc.admin.create')}</Button></div>
      </FilterPanel>
      {query.isPending ? <ContentState state="loading" /> : query.isError || !query.data.available ? (
        <ContentState state="error" title={t('ivc.loadError')} description={getAuthErrorMessage(query.error)} onAction={() => void query.refetch()} />
      ) : (
        <TablePanel title={t('ivc.tab')} caption={t('pagination.total', { total: query.data.data.total })}>
          <DataTable
            rowKey="id"
            loading={query.isFetching}
            columns={columns}
            dataSource={query.data.data.items}
            tableLayout="auto"
            scroll={{ x: 'max-content' }}
            rowClassName={() => styles.clickable}
            onRow={(count) => ({ onClick: () => void navigate(adminCountPath(count)), 'data-count': count.number } as HTMLAttributes<HTMLElement>)}
            emptyState={<EmptyState compact title={t('ivc.empty.title')} description={t('ivc.admin.emptyText')} />}
            pagination={{ pageSize: PAGE_SIZE, current: page, total: query.data.data.total }}
            onChange={(pagination) => setPage(pagination.current ?? 1)}
          />
        </TablePanel>
      )}
      <CreateCountDialog key={creating ? 'open' : 'closed'} open={creating} onClose={() => setCreating(false)} />
    </div>
  );
}
