import { ChevronDown, Download, Flag, FlagOff, ListFilter, Lock, UserRound } from 'lucide-react';
import { useId, useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import type { CallView } from '../model/callView';
import { periodOptionsOf, resultOptionsOf } from '../model/listOptions';
import type { CallPeriod, RecordingsParams } from '../model/recordingsParams';
import { OperatorList, type OperatorOption } from './OperatorPill';
import styles from './PhoneSheets.module.css';

interface FiltersSheetProps {
  open: boolean;
  params: RecordingsParams;
  onChange: (patch: Partial<RecordingsParams>) => void;
  operators: readonly OperatorOption[];
  operatorsTotal: number | null;
  /** Joriy filtrlar bo'yicha qo'ng'iroqlar soni — «41 ta qo‘ng‘iroqni ko‘rsatish». */
  total: number | null;
  onClose: () => void;
}

/**
 * «Filtrlar» varag'i (nazoratchi-yozuvlar.holatlar 19, R4): Operator (qidiruvli varaq — holatlar 20), Davr, Natija;
 * tanlov darhol qo'llanadi, natija soni asosiy tugmada; «Tozalash» — sukut (hamma operator, bugun, hamma natija).
 */
export function FiltersSheet({ open, params, onChange, operators, operatorsTotal, total, onClose }: FiltersSheetProps) {
  const { t } = useTranslation();
  const baseId = useId();
  const [picking, setPicking] = useState(false);
  const operatorName = operators.find((option) => option.id === params.operatorId)?.name ?? null;
  const today = params.period === 'today';

  return (
    <>
      <Dialog
        open={open && !picking}
        title={t('nrec.m.filters')}
        icon={<ListFilter />}
        onClose={onClose}
        testId="calls-filters-sheet"
        footer={(
          <>
            <button type="button" className={styles.clear} onClick={() => onChange({ operatorId: null, period: 'today', result: null, page: 1 })}>{t('nrec.m.clear')}</button>
            <button type="button" className={styles.show} onClick={onClose}>{total === null ? t('nrec.m.showing') : t('nrec.m.show', { count: total })}</button>
          </>
        )}
      >
        <div className={styles.fields}>
          <div>
            <div className={styles.labelRow}><label htmlFor={`${baseId}-operator`}>{t('nrec.f.operator')}</label></div>
            <button type="button" id={`${baseId}-operator`} className={styles.select} aria-haspopup="dialog" onClick={() => setPicking(true)} data-testid="calls-filters-operator">
              <span>{operatorName ?? t('nrec.f.all')}</span>
              <ChevronDown aria-hidden />
            </button>
          </div>
          <div>
            <div className={styles.labelRow}><label htmlFor={`${baseId}-period`}>{t('nrec.f.period')}</label></div>
            <div className={styles.select}>
              <select id={`${baseId}-period`} value={params.period === 'all' ? '' : params.period} onChange={(event) => onChange({ period: (event.target.value || 'all') as CallPeriod, page: 1 })}>
                {periodOptionsOf(t).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </div>
          </div>
          <div>
            <div className={styles.labelRow}><label htmlFor={`${baseId}-result`}>{t('nrec.f.result')}</label></div>
            <div className={styles.select}>
              <select id={`${baseId}-result`} value={params.result ?? ''} onChange={(event) => onChange({ result: (event.target.value || null) as RecordingsParams['result'], page: 1 })}>
                {resultOptionsOf(t).map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </div>
          </div>
        </div>
      </Dialog>

      <Dialog
        open={open && picking}
        title={t('nrec.f.operator')}
        description={today ? t('nrec.m.operatorHint') : undefined}
        icon={<UserRound />}
        onClose={() => setPicking(false)}
        testId="calls-operator-sheet"
      >
        <OperatorList
          sheet
          value={params.operatorId}
          options={operators}
          total={operatorsTotal}
          today={today}
          onChoose={(operatorId) => {
            onChange({ operatorId, page: 1 });
            setPicking(false);
          }}
        />
      </Dialog>
    </>
  );
}

interface ActionsSheetProps {
  view: CallView;
  onClose: () => void;
  /** «Yuklab olish» — tayyor yozuvda. */
  onDownload: () => void;
  /** «Nizoli deb belgilash» — tayyor, nizosiz yozuvda. */
  onDispute: () => void;
  /** «Nizoni yopish» — nizo belgisi bor yozuvda. */
  onCloseDispute: () => void;
}

/**
 * «⋯» — yozuv amallari varag'i (admin-yozuvlar.holatlar R1, R9; faqat admin — BE-52 da nizo belgisini nazoratchi
 * qo'ya olmaydi, yuklab olish ham yo'q — TEL-7): «Yuklab olish», «Nizoli deb belgilash» yoki «Nizoni yopish».
 */
export function ActionsSheet({ view, onClose, onDownload, onDispute, onCloseDispute }: ActionsSheetProps) {
  const { t } = useTranslation();
  const { call } = view;
  const sub = [call.customerName, call.operatorName, tashkentClock(view.at), view.seconds === null ? null : formatAudioTime(view.seconds)].filter(Boolean).join(' · ');
  const ready = view.state === 'READY';
  return (
    <Dialog open title={t('nrec.m.actions', { lead: view.lead })} description={sub} icon={<Flag />} onClose={onClose} testId="call-actions-sheet">
      <ul className={styles.menu} role="menu">
        {ready ? (
          <li role="none">
            <button type="button" role="menuitem" className={styles.menuItem} onClick={onDownload} data-testid="call-actions-download">
              <Download aria-hidden />{t('arec.p.download')}
            </button>
          </li>
        ) : null}
        {view.disputed ? (
          <li role="none">
            <button type="button" role="menuitem" className={styles.menuItem} onClick={onCloseDispute} data-testid="call-actions-close">
              <FlagOff aria-hidden />{t('arec.p.closeDispute')}
            </button>
          </li>
        ) : ready ? (
          <li role="none">
            <button type="button" role="menuitem" className={styles.menuItem} onClick={onDispute} data-testid="call-actions-dispute">
              <Flag aria-hidden />{t('nrec.p.dispute')}
            </button>
          </li>
        ) : null}
      </ul>
      <p className={styles.note}><Lock aria-hidden /><span>{t('arec.m.note')}</span></p>
    </Dialog>
  );
}
