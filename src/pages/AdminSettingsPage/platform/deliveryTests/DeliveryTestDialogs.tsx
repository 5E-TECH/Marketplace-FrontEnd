import { App } from 'antd';
import { CheckCheck, CircleStop, CircleX, FlaskConical, Info, TriangleAlert } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { DeliveryMode } from '../../../../features/adminProducts/model/adminProductTypes';
import {
  useActivePagesQuery,
  useApplyDeliveryModeMutation,
  useCreateDeliveryTestMutation,
  useDeliveryTestReportQuery,
  useStopDeliveryTestMutation,
} from '../../../../features/deliveryTests/api/deliveryTestsQueries';
import { DELIVERY_MODES, armMode, formProblems, periodDays, reportOutcome, splitPreview } from '../../../../features/deliveryTests/lib/deliveryTestRules';
import type { DeliveryTest, DeliveryTestArmKey } from '../../../../features/deliveryTests/model/deliveryTestTypes';
import { tashkentIso } from '../../../../features/fraudSettings/lib/fraudRules';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { addDays, tashkentClock, tashkentDate, tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { useNow } from '../../../../shared/lib/useNow';
import { DateInput } from '../../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { SearchSelect, type SelectOption } from '../../../../shared/ui/SearchSelect/SearchSelect';
import { TimeSelect } from '../../../../shared/ui/TimeSelect/TimeSelect';
import type { SettingsLayout } from '../../components/FraudSection';
import { SaveError } from '../../components/FraudSaveDialog';
import base from '../../components/FraudSection.module.css';
import styles from '../Delivery.module.css';
import { useModeText } from '../useModeText';
import ab from './DeliveryTests.module.css';

/** Sukut davr — 14 kun (oxirgi kun 00:00 gacha). */
const DEFAULT_DAYS = 14;

interface StartProps {
  products: readonly SelectOption[];
  productsLoading: boolean;
  layout: SettingsLayout;
  onClose: () => void;
  onStarted: (test: DeliveryTest) => void;
}

/**
 * «Sinovni boshlash» (oyna: boshlash): mahsulot, ikki rejim, boshlanish (hozir yoki belgilangan vaqt) va tugash.
 * Tanlangan mahsulotning faol sahifalari soni va bo'linishi oldindan ko'rinadi (backend ID tartibida A, B, A, …).
 */
export function StartTestDialog({ products, productsLoading, layout, onClose, onStarted }: StartProps) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const { notification } = App.useApp();
  const create = useCreateDeliveryTestMutation();
  const [openedAt] = useState(() => Date.now());
  const [productId, setProductId] = useState('');
  const [modeA, setModeA] = useState<DeliveryMode>('PARTIAL');
  const [modeB, setModeB] = useState<DeliveryMode>('FREE');
  const [later, setLater] = useState(false);
  const [startDate, setStartDate] = useState<string | null>(addDays(tashkentDate(openedAt), 1));
  const [startTime, setStartTime] = useState<string | null>('00:00');
  const [endDate, setEndDate] = useState<string | null>(addDays(tashkentDate(openedAt), DEFAULT_DAYS));
  const [endTime, setEndTime] = useState<string | null>('00:00');
  const [touched, setTouched] = useState(false);
  const pages = useActivePagesQuery(productId || null);
  // Tekshiruv «hozir» ga nisbatan (server o'tgan boshlanishni hozirga suradi) — umumiy soniya soati.
  const now = useNow();

  const startsAt = later ? (startDate && startTime ? tashkentIso(startDate, startTime) : null) : new Date(openedAt).toISOString();
  const endsAt = endDate && endTime ? tashkentIso(endDate, endTime) : null;
  const problems = formProblems({ productId, modeA, modeB, startsAt, endsAt, now });
  const show = (problem: (typeof problems)[number]) => problems.includes(problem) && (touched || problem === 'sameModes' || problem === 'endBeforeStart');
  const split = typeof pages.data === 'number' ? splitPreview(pages.data) : null;
  const days = startsAt && endsAt ? periodDays(later ? startsAt : new Date(Math.max(Date.parse(startsAt), now)).toISOString(), endsAt) : 0;
  const busy = create.isPending;

  const submit = () => {
    setTouched(true);
    if (problems.length || !startsAt || !endsAt) return;
    // «Hozir» — yuborish paytidagi vaqt (server o'tgan vaqtni baribir hozirga suradi).
    const start = later ? startsAt : new Date().toISOString();
    create.mutate({ productId, modeA, modeB, startsAt: start, endsAt }, {
      onSuccess: (test) => {
        onStarted(test);
        onClose();
        notification.success({
          title: t('dlt.start.done', { id: test.id }),
          description: t('dlt.start.doneText', { a: test.pagesA, b: test.pagesB }),
          placement: layout === 'phone' ? 'top' : 'bottomRight',
          duration: 4,
        });
      },
    });
  };

  const segment = (id: string, label: string, value: DeliveryMode, onChange: (mode: DeliveryMode) => void, arm: DeliveryTestArmKey) => (
    <div>
      <p id={id} className={styles.groupLabel}>{label}</p>
      <div role="radiogroup" aria-labelledby={id} className={base.segment} data-testid={`ab-start-mode-${arm}`}>
        {DELIVERY_MODES.map((mode) => (
          <button key={mode} type="button" role="radio" aria-checked={value === mode} className={base.segmentItem} onClick={() => onChange(mode)} disabled={busy}>{modeText(mode)}</button>
        ))}
      </div>
    </div>
  );

  return (
    <Dialog
      open
      title={t('dlt.start.title')}
      description={t('dlt.start.desc')}
      icon={<FlaskConical />}
      width={600}
      locked={busy}
      onClose={onClose}
      testId="ab-start-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={busy}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={touched && problems.length > 0} saving={busy} savingLabel={t('dlt.start.saving')} shortcut={false}>{t('dlt.start.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={ab.dialogBody}>
        {create.error ? <SaveError error={create.error} title={t('dlt.start.error')} /> : null}
        <div className={base.field}>
          <label htmlFor="ab-start-product" className={base.fieldLabel}>{t('dlt.start.product')}</label>
          <SearchSelect
            id="ab-start-product"
            label={t('dlt.start.product')}
            value={productId || null}
            options={products}
            onChange={setProductId}
            placeholder={t('dlt.start.productPlaceholder')}
            loading={productsLoading}
            disabled={busy}
            invalid={show('product')}
            describedBy="ab-start-product-hint"
            searchLabel={t('dlt.start.productSearch')}
            emptyText={(query) => t('dlt.start.productEmpty', { query })}
          />
          <div id="ab-start-product-hint" data-testid="ab-start-split">
            {show('product') ? <p className={base.error}><CircleX aria-hidden /><span>{t('dlt.start.productMissing')}</span></p>
              : !productId ? <p className={styles.fieldHint}>{t('dlt.start.productHint')}</p>
                : pages.isPending ? <p className={styles.fieldHint}>{t('dlt.start.pagesLoading')}</p>
                  : split === null ? <p className={styles.fieldHint}>{t('dlt.start.pagesUnknown')}</p>
                    : split.a + split.b === 0 ? <p className={ab.warnNote}><TriangleAlert aria-hidden /><span>{t('dlt.start.noPages')}</span></p>
                      : (
                        <p className={ab.split}>
                          <span>{t('dlt.start.pages', { count: split.a + split.b })}</span>
                          <strong>{t('dlt.start.splitA', { count: split.a, mode: modeText(modeA) })}</strong>
                          <strong>{t('dlt.start.splitB', { count: split.b, mode: modeText(modeB) })}</strong>
                        </p>
                      )}
          </div>
        </div>
        <div className={styles.fields2}>
          {segment('ab-start-mode-a', t('dlt.start.modeA'), modeA, setModeA, 'A')}
          {segment('ab-start-mode-b', t('dlt.start.modeB'), modeB, setModeB, 'B')}
        </div>
        {show('sameModes') ? <p className={base.error} role="alert" data-testid="ab-start-same"><CircleX aria-hidden /><span>{t('dlt.start.sameModes')}</span></p> : null}
        <fieldset className={styles.whenSet}>
          <legend className={styles.whenLegend}>{t('dlt.start.when')}</legend>
          <div className={styles.radios}>
            <label className={styles.radio}>
              <input type="radio" name="ab-start-when" checked={!later} onChange={() => setLater(false)} disabled={busy} />
              <span>{t('dlt.start.now')}</span>
            </label>
            <label className={styles.radio}>
              <input type="radio" name="ab-start-when" checked={later} onChange={() => setLater(true)} disabled={busy} />
              <span>{t('dlt.start.later')}</span>
            </label>
          </div>
          {later ? (
            <div className={styles.fields2Top}>
              <div className={base.field}>
                <label htmlFor="ab-start-date" className={base.fieldLabel}>{t('fs.dlg.date')}</label>
                <DateInput id="ab-start-date" value={startDate} onChange={setStartDate} min={tashkentDate()} disabled={busy} />
              </div>
              <div className={base.field}>
                <label htmlFor="ab-start-time" className={base.fieldLabel}>{t('fs.dlg.time')}</label>
                <TimeSelect id="ab-start-time" value={startTime} onChange={setStartTime} disabled={busy} />
              </div>
            </div>
          ) : null}
        </fieldset>
        <fieldset className={styles.whenSet}>
          <legend className={styles.whenLegend}>{t('dlt.start.end')}</legend>
          <div className={styles.fields2}>
            <div className={base.field}>
              <label htmlFor="ab-end-date" className={base.fieldLabel}>{t('fs.dlg.date')}</label>
              <DateInput id="ab-end-date" value={endDate} onChange={setEndDate} min={tashkentDate()} status={show('endBeforeStart') || show('endMissing') ? 'error' : undefined} disabled={busy} />
            </div>
            <div className={base.field}>
              <label htmlFor="ab-end-time" className={base.fieldLabel}>{t('fs.dlg.time')}</label>
              <TimeSelect id="ab-end-time" value={endTime} onChange={setEndTime} disabled={busy} />
            </div>
          </div>
          {show('endBeforeStart') ? <p className={base.error} role="alert" data-testid="ab-start-end-error"><CircleX aria-hidden /><span>{t('dlt.start.endBeforeStart')}</span></p>
            : show('endMissing') || show('startMissing') ? <p className={base.error} role="alert"><CircleX aria-hidden /><span>{t('dlt.start.timeMissing')}</span></p>
              : days > 0 ? <p className={styles.fieldHint} data-testid="ab-start-days">{t('dlt.start.days', { count: days })}</p> : null}
        </fieldset>
        <div className={styles.infoNote} role="note">
          <Info aria-hidden />
          <div>
            <p className={styles.infoTitle}>{t('dlt.start.infoTitle')}</p>
            <p className={styles.infoText}>{t('dlt.start.infoText')}</p>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

interface StopProps {
  test: DeliveryTest;
  productName: string;
  /** `stop` — to'xtatish (ixtiyoriy qo'llash bilan); `apply` — yopilgan sinov natijasini qo'llash. */
  mode: 'stop' | 'apply';
  layout: SettingsLayout;
  onClose: () => void;
}

/**
 * «To‘xtatish va qo‘llash» (oyna): to'xtatish tasdig'i — sahifalar darhol sukut rejimiga qaytadi, lidlar hisobotda
 * qoladi; ixtiyoriy — g'olib rejimni mahsulot darajasiga yozish (FE-48 yo'li, izoh bilan auditga). Yopilgan sinovda
 * faqat qo'llash.
 */
export function StopApplyDialog({ test, productName, mode: initialMode, layout, onClose }: StopProps) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const { notification } = App.useApp();
  const stop = useStopDeliveryTestMutation();
  const apply = useApplyDeliveryModeMutation();
  const report = useDeliveryTestReportQuery(test.id).data ?? null;
  const now = useNow();
  const [mode, setMode] = useState(initialMode);
  const [choice, setChoice] = useState<DeliveryTestArmKey | ''>('');
  const busy = stop.isPending || apply.isPending;
  const outcome = report ? reportOutcome(report) : null;
  const leads = useMemo(() => (report ? { a: report.arms[0].leads, b: report.arms[1].leads } : null), [report]);
  const toast = (title: string, description: string) => notification.success({ title, description, placement: layout === 'phone' ? 'top' : 'bottomRight', duration: 4 });

  const applyChoice = async (arm: DeliveryTestArmKey) => {
    const chosen = armMode(test, arm);
    await apply.mutateAsync({ productId: test.productId, mode: chosen, comment: t('dlt.apply.comment', { id: test.id, arm, mode: modeText(chosen) }) });
    return chosen;
  };

  const submit = async () => {
    if (mode === 'apply') {
      if (!choice) return;
      try {
        const chosen = await applyChoice(choice);
        onClose();
        toast(t('dlt.apply.done'), t('dlt.apply.doneText', { product: productName, mode: modeText(chosen) }));
      } catch {
        // Xato oynada ko'rinadi (`apply.error`).
      }
      return;
    }
    try {
      await stop.mutateAsync(test.id);
    } catch {
      return;
    }
    if (!choice) {
      onClose();
      toast(t('dlt.stop.done', { id: test.id }), t('dlt.stop.doneText'));
      return;
    }
    try {
      const chosen = await applyChoice(choice);
      onClose();
      toast(t('dlt.stop.done', { id: test.id }), t('dlt.apply.doneText', { product: productName, mode: modeText(chosen) }));
    } catch {
      // Sinov to'xtadi, qo'llash o'tmadi — oyna «qo'llash» holatiga o'tadi, xato ko'rinadi.
      setMode('apply');
    }
  };

  const stopping = mode === 'stop';
  const error = stop.error ?? apply.error;
  return (
    <Dialog
      open
      title={stopping ? t('dlt.stop.title') : t('dlt.apply.title')}
      description={t('dlt.stop.desc', { id: test.id, product: productName, a: modeText(test.modeA), b: modeText(test.modeB) })}
      icon={stopping ? <CircleStop /> : <CheckCheck />}
      tone={stopping ? 'danger' : 'action'}
      width={520}
      locked={busy}
      onClose={onClose}
      testId={stopping ? 'ab-stop-dialog' : 'ab-apply-dialog'}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={busy}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary
            onClick={() => void submit()}
            disabled={!stopping && !choice}
            saving={busy}
            savingLabel={t('fs.dlg.saving')}
            danger={stopping}
            shortcut={false}
          >
            {stopping ? (choice ? t('dlt.stop.submitApply') : t('dlt.stop.submit')) : t('dlt.apply.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={ab.dialogBody}>
        {error ? <SaveError error={error} title={stop.error ? t('dlt.stop.error') : t('dlt.apply.error')} /> : null}
        <dl className={ab.summary} data-testid="ab-stop-summary">
          <div><dt>{t('dlt.stop.period')}</dt><dd>{`${tashkentDateTime(test.startsAt)} – ${tashkentDateTime(test.stoppedAt ?? test.endsAt)}`}</dd></div>
          <div><dt>{t('dlt.stop.pages')}</dt><dd>{t('dlt.stop.pagesValue', { a: test.pagesA, b: test.pagesB })}</dd></div>
          {leads ? <div><dt>{t('dlt.stop.leads')}</dt><dd>{t('dlt.stop.leadsValue', { a: leads.a, b: leads.b })}</dd></div> : null}
        </dl>
        {stopping ? (
          <p className={ab.warnNote} data-testid="ab-stop-warning">
            <TriangleAlert aria-hidden />
            <span>{t('dlt.stop.warning', { time: tashkentClock(now) })}{outcome && outcome !== 'significant' ? ` ${t('dlt.stop.early')}` : ''}</span>
          </p>
        ) : null}
        <fieldset className={ab.apply}>
          <legend className={ab.applyLegend}>{stopping ? t('dlt.stop.applyLegend') : t('dlt.apply.legend')}</legend>
          <div className={styles.radios}>
            {stopping ? (
              <label className={styles.radio}>
                <input type="radio" name="ab-apply" checked={choice === ''} onChange={() => setChoice('')} disabled={busy} />
                <span>{t('dlt.stop.keepDefault')}</span>
              </label>
            ) : null}
            {(['A', 'B'] as const).map((arm) => (
              <label key={arm} className={styles.radio}>
                <input type="radio" name="ab-apply" checked={choice === arm} onChange={() => setChoice(arm)} disabled={busy} data-testid={`ab-apply-${arm}`} />
                <span>{t('dlt.apply.option', { arm, mode: modeText(armMode(test, arm)) })}</span>
              </label>
            ))}
          </div>
          <p className={styles.fieldHint}>{t('dlt.apply.hint')}</p>
        </fieldset>
      </div>
    </Dialog>
  );
}
