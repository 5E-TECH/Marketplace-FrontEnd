import { Drawer } from 'antd';
import { RefreshCw, UserPlus } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { useSupervisorTeamQuery } from '../../features/staff/api/staffQueries';
import { userCode } from '../../features/staff/model/staffRules';
import { TemporaryPasswordDialog } from '../../features/staff/ui/TemporaryPasswordDialog';
import { useQueueOperatorsQuery } from '../../features/supervisor/api/supervisorQueries';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack, usePageStatus, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import PlaceholderPage from '../PlaceholderPage/PlaceholderPage';
import { NowTab } from './components/NowTab';
import { OperatorDetail } from './components/OperatorDetail';
import { ReportTab } from './components/ReportTab';
import { ShiftTab } from './components/ShiftTab';
import { StateDialog } from './components/StateDialog';
import { TeamTab } from './components/TeamTab';
import type { NowRow } from './model/nowRows';
import { parseSupervisorTab, SUPERVISOR_TABS, type SupervisorTab } from './model/teamMembers';
import styles from './SupervisorOperatorsPage.module.css';

/**
 * Nazoratchining «Operatorlar» bo'limi (nazoratchi-operatorlar, nazoratchi-jamoa): yorliqlar — «Hozir» (FE-11),
 * «Hisobot», «Quvvat rejasi» (keyingi bosqich), «Jamoa» (FE-15: jamoa tarkibini nazoratchi yuritadi, 15-qaror) va
 * «Smena» (FE-63: haftalik jadval va davomat).
 */
export default function SupervisorOperatorsPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const narrow = useMediaQuery('(max-width: 1023.98px)');
  const auth = useAppSelector(selectAuthUser);
  const [params, setParams] = useSearchParams();
  const tab = parseSupervisorTab(params.get('tab'));
  const [adding, setAdding] = useState(false);
  const [created, setCreated] = useState<{ name: string; code: string; password: string } | null>(null);
  const team = useSupervisorTeamQuery();
  const selectedRef = useRef<HTMLButtonElement>(null);
  const viewer = { id: auth?.id ?? '', code: userCode(auth?.id ?? ''), name: auth?.name ?? '' };
  const tablet = narrow && !phone;
  const [stateRow, setStateRow] = useState<NowRow | null>(null);
  // «Hisobot» (FE-54): desktopda «Real vaqtda yangilanadi · Eksport» tablar qatorining o'ng tomonida (admin hisobotidek).
  const [reportActions, setReportActions] = useState<HTMLDivElement | null>(null);
  const live = useQueueOperatorsQuery(tab === 'now');
  // Operator profili — `?operator=` (FE-15 «Jamoa» dan «Hozir» ga o'tish ham shu): desktopda o'ng panel, telefonda sahifa.
  const operatorId = tab === 'now' ? params.get('operator') : null;
  const phonePage = phone && Boolean(operatorId);
  const updatedAt = tab === 'now' && live.dataUpdatedAt ? tashkentClock(live.dataUpdatedAt) : null;
  // «Real vaqtda yangilanadi · 14:37» — desktopda yuqori qatorda, planshetda mazmun tepasida (navbat bilan bir xil).
  const hideStatus = tablet || phonePage;
  usePageStatus(updatedAt && !hideStatus ? t('nq.live') : null, hideStatus ? null : updatedAt);
  const operatorName = operatorId ? live.data?.find((item) => item.operatorId === operatorId)?.name ?? null : null;
  usePageBack(phonePage ? { path: '/supervisor/operators', label: t('so.d.back') } : null);
  usePageTitle(phonePage ? operatorName ?? t('so.d.back') : null);
  const openOperator = (row: NowRow) => {
    const next = new URLSearchParams(window.location.search);
    next.set('operator', row.id);
    setParams(next, { replace: !phone });
  };
  const closeOperator = () => {
    const next = new URLSearchParams(window.location.search);
    next.delete('operator');
    setParams(next, { replace: true });
  };

  useEffect(() => {
    if (narrow) selectedRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [narrow, tab]);

  const goTab = (key: SupervisorTab) => setParams(key === 'now' ? {} : { tab: key }, { replace: true });

  const stateDialog = stateRow ? <StateDialog row={stateRow} onClose={() => setStateRow(null)} /> : null;

  if (phonePage && operatorId) {
    return (
      <div className={styles.page} data-testid="supervisor-operators">
        <OperatorDetail key={operatorId} operatorId={operatorId} page onClose={closeOperator} onChangeState={setStateRow} />
        {stateDialog}
      </div>
    );
  }

  return (
    <div className={styles.page} data-testid="supervisor-operators">
      {tablet && updatedAt ? (
        <p className={styles.liveLine} role="status"><RefreshCw aria-hidden />{t('nq.live')} · <strong>{updatedAt}</strong></p>
      ) : null}
      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label={t('staff.sv.tabs')}>
          {SUPERVISOR_TABS.map((key) => (
            <button key={key} type="button" role="tab" ref={tab === key ? selectedRef : undefined} className={styles.tab} aria-selected={tab === key} onClick={() => goTab(key)}>
              {t(`staff.sv.tab.${key}`)}
            </button>
          ))}
        </div>
        {tab === 'team' && !phone && team.data?.team ? (
          <div className={styles.actions}>
            <button type="button" className={styles.primaryAction} onClick={() => setAdding(true)}><UserPlus aria-hidden />{t('staff.ops.add')}</button>
          </div>
        ) : null}
        {tab === 'report' && !narrow ? <div ref={setReportActions} className={styles.actions} data-testid="report-actions" /> : null}
      </div>
      {tab === 'team' ? (
        <TeamTab
          layout={phone ? 'phone' : narrow ? 'tablet' : 'desktop'}
          viewer={viewer}
          adding={adding}
          onAddChange={setAdding}
          onPassword={setCreated}
          onShowNow={(operatorId) => setParams({ operator: operatorId })}
        />
      ) : tab === 'now' ? (
        <NowTab layout={phone ? 'phone' : narrow ? 'tablet' : 'desktop'} onOpen={openOperator} onChangeState={setStateRow} />
      ) : tab === 'report' ? <ReportTab actions={narrow ? null : reportActions} />
        : tab === 'shift' ? <ShiftTab layout={phone ? 'phone' : narrow ? 'tablet' : 'desktop'} /> : <PlaceholderPage />}
      {tab === 'now' && !phone ? (
        <Drawer
          open={Boolean(operatorId)}
          onClose={closeOperator}
          size="min(480px, 100vw)"
          closable={false}
          rootClassName={styles.drawer}
          aria-labelledby="so-detail-title"
        >
          {operatorId ? <OperatorDetail key={operatorId} operatorId={operatorId} onClose={closeOperator} onChangeState={setStateRow} /> : null}
        </Drawer>
      ) : null}
      {stateDialog}
      {created ? <TemporaryPasswordDialog name={created.name} code={created.code} password={created.password} noSms onClose={() => setCreated(null)} /> : null}
    </div>
  );
}
