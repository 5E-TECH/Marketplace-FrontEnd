import { CalendarDays, ClipboardCheck, Users } from 'lucide-react';
import { useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import shared from '../../../features/adminMetrics/ui/metrics.module.css';
import { useTashkentToday } from '../../../features/adminMetrics/lib/usePeriod';
import { useSupervisorTeamQuery } from '../../../features/staff/api/staffQueries';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { scheduleMembers } from '../model/teamMembers';
import { ShiftAttendance } from './ShiftAttendance';
import { ShiftSchedule } from './ShiftSchedule';
import styles from './ShiftTab.module.css';

export type ShiftLayout = 'desktop' | 'tablet' | 'phone';
type ShiftView = 'schedule' | 'attendance';

/**
 * «Operatorlar → Smena» (nazoratchi-smena, №131; OPR-9): «Haftalik jadval» — operatorlar × kunlar, nazoratchi smenani
 * qo'yadi va o'zgartiradi; «Davomat» — kechikish, tanaffus va ishlagan vaqt (hisobot va CSV). Taxta chizilmagan —
 * «Hozir» va «Hisobot» yorliqlari naqshida. Jamoa tarkibi — real `GET /supervisor/team`; jadval va davomat — taklif
 * endpointlari (server bermasa, shu joyda halol izoh).
 */
export function ShiftTab({ layout }: { layout: ShiftLayout }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const view: ShiftView = params.get('view') === 'attendance' ? 'attendance' : 'schedule';
  const today = useTashkentToday();
  const team = useSupervisorTeamQuery();
  const teamMembers = team.data?.members;
  const members = useMemo(() => scheduleMembers(teamMembers ?? []), [teamMembers]);

  const setView = (next: ShiftView) => {
    // Ko'rinish almashganda faqat yorliq qoladi: hafta va davr har biriga o'z parametri.
    const search = new URLSearchParams({ tab: 'shift' });
    if (next === 'attendance') search.set('view', 'attendance');
    setParams(search, { replace: true });
  };

  if (team.isError && !team.data) {
    return <LoadError error={team.error} onRetry={() => void team.refetch()} variant="page" context={t('staff.sv.tab.shift')} text={t('staff.sv.loadError')} />;
  }
  if (team.isPending) {
    return <p className={shared.loadingLine} role="status"><span className={shared.spinner} aria-hidden />{t('smn.loading')}</p>;
  }
  if (!team.data.team) {
    return (
      <section className={styles.empty} data-testid="shift-no-team">
        <Users aria-hidden />
        <div>
          <p className={styles.emptyTitle}>{t('staff.sv.noTeam.title')}</p>
          <p className={styles.emptyText}>{t('smn.noTeam')}</p>
        </div>
      </section>
    );
  }

  const segment = (
    <div className={styles.segment} role="radiogroup" aria-label={t('smn.view')} data-testid="shift-view">
      <button type="button" role="radio" aria-checked={view === 'schedule'} onClick={() => setView('schedule')}>
        <CalendarDays aria-hidden />{t('smn.view.schedule')}
      </button>
      <button type="button" role="radio" aria-checked={view === 'attendance'} onClick={() => setView('attendance')}>
        <ClipboardCheck aria-hidden />{t('smn.view.attendance')}
      </button>
    </div>
  );

  return (
    <div className={styles.shift} data-testid="supervisor-shift">
      {view === 'schedule'
        ? <ShiftSchedule layout={layout} members={members} today={today} segment={segment} />
        : <ShiftAttendance layout={layout} segment={segment} />}
    </div>
  );
}
