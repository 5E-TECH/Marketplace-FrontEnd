import { App } from 'antd';
import { CalendarClock, CircleAlert, CircleCheck, History, Info, Pencil } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { usePolicyPreviewQuery } from '../../../features/platformSettings/api/platformSettingsQueries';
import { PRICE_SPECS, plainValue, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import type { ScheduledGroup } from '../../../features/platformSettings/lib/settingsHistory';
import type { PolicyPreviewInput, PolicyPreviewItem, PolicyValues } from '../../../features/platformSettings/model/platformSettingsTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { PageActionBar } from '../../../shared/ui/PageActionBar/PageActionBar';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import { SettingField } from './SettingField';
import { SettingsCardHead } from './SettingsCardHead';
import { ScheduledNotice, SettingsCancelDialog, SettingsHistoryDrawer, SettingsSaveDialog, type ChangeRow } from './SettingsDialogs';
import { useValueText } from './settingsText';
import { LoadError, LoadingRow, SectionFoot } from './SettingsParts';
import type { PlatformSettings } from './usePlatformSettings';
import { useSettingsEditor, type CrossCheck, type EditorChange } from './useSettingsEditor';
import styles from './PlatformSettings.module.css';

/** Nazorat jadvali (TZ, narx kalkulyatori): alohida rejim, markazgacha, 3 kg gacha, sotuvchi haqi 65 000. */
const SAMPLE_PRICES = [60_000, 100_000, 140_000, 200_000, 300_000] as const;
const SAMPLE_FEE = 65_000;
const EXAMPLE_PRICE = 140_000;
const CONTROL: Record<number, { hardFloor: number; breakeven: number; recommended: number; share: number }> = {
  60_000: { hardFloor: 143_634, breakeven: 158_989, recommended: 169_000, share: 26 },
  100_000: { hardFloor: 184_420, breakeven: 199_775, recommended: 210_000, share: 21.4 },
  140_000: { hardFloor: 225_206, breakeven: 240_561, recommended: 251_000, share: 18.3 },
  200_000: { hardFloor: 286_385, breakeven: 301_740, recommended: 312_000, share: 15.1 },
  300_000: { hardFloor: 388_350, breakeven: 403_705, recommended: 414_000, share: 11.8 },
};

/** Namunalar: 5 ta nazorat qatori (haq 65 000) va misol — tavsiya haq bilan (server hisoblaydi). */
const SAMPLES: PolicyPreviewInput['samples'] = [
  ...SAMPLE_PRICES.map((basePrice) => ({ basePrice, affiliateFee: SAMPLE_FEE, weightGrams: 3_000, deliveryMode: 'SEPARATE' as const })),
  { basePrice: EXAMPLE_PRICE, weightGrams: 3_000, deliveryMode: 'SEPARATE' as const },
];

const TILE_DESC: Record<string, 'pst.k70Desc' | 'pst.k100Desc' | 'pst.mDesc'> = { kSale70: 'pst.k70Desc', kSale100: 'pst.k100Desc', targetMargin: 'pst.mDesc' };

/** Foiz ulushi ekranda: 0.96 = 1 − 4% (formula banneri va maydon izohi — hisob emas, parametr ko'rinishi). */
const factor = (value: number) => String(Number(value.toFixed(4)));

const matches = (item: PolicyPreviewItem) => {
  const control = CONTROL[item.basePrice];
  const c = item.calculation;
  return Boolean(control) && c.hardFloorBase === control.hardFloor && c.breakevenBase === control.breakeven && c.recommended === control.recommended && Math.round(c.platformSharePercent * 10) === Math.round(control.share * 10);
};

/** Karta qoidalari: K (hamma sotilsa) K (70%) dan katta emas; soliq + to'lov < 50% (BE-09). */
const priceCross: CrossCheck = (values) => {
  const errors: ReturnType<CrossCheck> = {};
  if (values.kSale70 !== undefined && values.kSale100 !== undefined && values.kSale100 > values.kSale70) {
    errors.kSale100 = { key: 'pst.err.k100', values: { max: formatMoney(values.kSale70) } };
  }
  if (values.taxRate !== undefined && values.paymentRate !== undefined && values.taxRate + values.paymentRate >= 0.5) {
    errors.paymentRate = { key: 'pst.err.rates' };
  }
  return errors;
};

/**
 * Sozlamalar → «Narx kalkulyatori» (superadmin-sozlama-narx): formula parametrlari (BE-09 global sozlama),
 * «Ta’sir» — nazorat jadvali qatorlari va «Misol» (hisob serverda: taklif `POST …/policy/preview`). Superadmin
 * tahrirlaydi (darhol yoki rejalashtirilgan — taklif), admin faqat ko'radi.
 */
export function PriceSection({ layout, data }: { layout: SettingsLayout; data: PlatformSettings }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const text = useValueText();
  const editor = useSettingsEditor(PRICE_SPECS, data, priceCross);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [cancelling, setCancelling] = useState<ScheduledGroup | null>(null);
  const policy = data.policyQuery.data;
  const history = useMemo(() => data.history(PRICE_SPECS), [data]);
  const scheduled = useMemo(() => data.scheduled(PRICE_SPECS, history), [data, history]);
  const inEffect = data.inEffect(history);
  const phone = layout === 'phone';
  const placement = phone ? 'top' : 'bottomRight';
  const canEdit = data.superadmin && Boolean(policy);
  const check = editor.check;
  const errorCount = check ? Object.keys(check.errors).length : 0;
  const changes = check?.changes ?? [];

  const current = usePolicyPreviewQuery(policy ? { samples: SAMPLES } : null);
  const draftParams = editor.editing && errorCount === 0 && changes.length > 0 ? Object.fromEntries(changes.map((change) => [change.spec.key, change.after])) as Partial<PolicyValues> : null;
  const draft = usePolicyPreviewQuery(draftParams ? { params: draftParams, samples: SAMPLES } : null);
  const next = scheduled[0];
  const nextParams = next ? Object.fromEntries(next.changes.map((change) => [change.spec.key, change.after])) as Partial<PolicyValues> : null;
  const upcoming = usePolicyPreviewQuery(nextParams ? { params: nextParams, samples: SAMPLES.slice(-1) } : null);

  const rowsOf = (list: readonly { spec: SettingSpec; before: number | null; after: number | null }[]): ChangeRow[] =>
    list.map((change) => ({ key: change.spec.key, label: t(change.spec.label), before: plainValue(change.spec, change.before) + (change.spec.unit === 'percent' ? '%' : ''), after: text(change.spec, change.after) }));

  const recommendedOf = (items: PolicyPreviewItem[] | undefined) => items?.find((item) => item.basePrice === EXAMPLE_PRICE && item.affiliateFee === SAMPLE_FEE)?.calculation.recommended ?? null;
  const currentItems = current.data?.items;
  const draftItems = draftParams ? draft.data?.items : undefined;

  const submit = ({ effectiveFrom, comment }: { effectiveFrom?: string; comment: string }) => {
    editor.save.mutate({ changes, effectiveFrom, comment }, {
      onSuccess: () => {
        setSaveOpen(false);
        editor.stop();
        notification.success(effectiveFrom
          ? { title: t('fs.toast.scheduled'), description: t('pst.toast.scheduled', { section: t('fs.s.price'), at: tashkentDateTime(effectiveFrom) }), placement, duration: 4 }
          : { title: t('fs.toast.saved'), description: t('pst.toast.saved', { section: t('fs.s.price') }), placement, duration: 4 });
      },
    });
  };

  const confirmCancel = (comment: string) => {
    if (!cancelling) return;
    editor.cancel.mutate({ group: cancelling, comment }, {
      onSuccess: () => {
        setCancelling(null);
        notification.success({ title: t('fs.toast.cancelled'), description: t('pst.toast.cancelled', { section: t('fs.s.price') }), placement, duration: 4 });
      },
    });
  };

  const impact = (before: number | null, after: number | null, matched: number | null) => (
    <p className={styles.impactText}>
      {t('pst.impact.recommended', { price: formatMoney(EXAMPLE_PRICE) })} <span className={styles.nowrap}>{before === null ? '—' : formatMoney(before)} →</span>{' '}
      <strong className={styles.nowrap}>{after === null ? '—' : `${formatMoney(after)} ${t('pst.unit.sum')}`}</strong>
      {matched === null ? '.' : <>. {t('pst.impact.control')} <strong>{matched} / 5</strong> {t('pst.impact.rows')}</>}
    </p>
  );

  // ── Parametrlar kartasi ──
  let body: ReactNode;
  if (data.policyQuery.isPending) body = <LoadingRow />;
  else if (!policy) body = <LoadError error={data.policyQuery.error} retrying={data.policyQuery.isFetching} onRetry={() => void data.policyQuery.refetch()} />;
  else if (editor.editing && check) {
    const blocked = changes.length === 0 || errorCount > 0;
    const footText = errorCount > 0 ? t('fs.foot.errors', { count: errorCount }) : changes.length > 0 ? t('fs.foot.changed', { count: changes.length }) : t('pst.price.foot');
    const reason = errorCount > 0 ? t(errorCount === 1 ? 'fs.hint.fix' : 'pst.hint.fixMany') : changes.length === 0 ? t('fs.hint.noChange') : null;
    body = (
      <>
        <div className={styles.fields3} data-layout={layout}>
          {editor.editableSpecs.map((spec) => (
            <SettingField
              key={spec.key}
              spec={spec}
              raw={editor.draft?.[spec.key] ?? ''}
              current={data.valueOf(spec)}
              error={check.errors[spec.key] && spec.key === 'targetMargin' && check.errors[spec.key].key === 'pst.err.empty' ? { key: 'pst.err.mEmpty' } : check.errors[spec.key]}
              hint={fieldHint(spec, check.values, t)}
              onChange={(value) => editor.setValue(spec.key, value)}
            />
          ))}
        </div>
        <EditFoot phone={phone} footText={footText} reason={reason} blocked={blocked} onCancel={editor.stop} onSave={() => setSaveOpen(true)} />
      </>
    );
  } else {
    body = (
      <>
        {scheduled.map((group) => (
          <ScheduledNotice
            key={group.effectiveFrom}
            group={group}
            rows={rowsOf(group.changes)}
            note={t('pst.price.scheduledNote', { change: upcoming.data?.items[0] ? `${formatMoney(recommendedOf(currentItems) ?? 0)} → ${formatMoney(upcoming.data.items[0].calculation.recommended)} ${t('pst.unit.sum')}` : '—' })}
            canCancel={canEdit}
            onCancel={() => { editor.cancel.reset(); setCancelling(group); }}
          />
        ))}
        <dl className={styles.tiles} data-layout={layout} data-testid="price-tiles">
          {PRICE_SPECS.map((spec) => {
            const value = data.valueOf(spec);
            const pending = scheduled.flatMap((group) => group.changes.filter((change) => change.spec.key === spec.key).map((change) => ({ group, change })))[0];
            return (
              <div key={spec.key} className={styles.tile} data-testid={`price-tile-${spec.key}`}>
                <dt className={styles.tileName}>{t(spec.label)}</dt>
                <dd className={styles.tileValue}>
                  <span className={styles.tileNumber}>
                    {plainValue(spec, value)}{spec.unit === 'percent' ? '%' : null}
                    {spec.unit === 'sum' ? <span className={styles.tileUnit}> {t('pst.unit.sum')}</span> : null}
                  </span>
                  {pending ? (
                    <span className={styles.tileNext}><CalendarClock aria-hidden /><span>{t('pst.tile.next', { date: tashkentDay(pending.group.effectiveFrom).slice(0, 5), value: text(spec, pending.change.after) })}</span></span>
                  ) : null}
                  <span className={styles.tileDesc}>{tileDesc(spec, policy, currentItems, t)}</span>
                </dd>
              </div>
            );
          })}
        </dl>
      </>
    );
  }

  const formulaValues = policy ? { at: factor(1 - policy.taxRate), net: factor(1 - policy.taxRate - policy.paymentRate) } : null;
  // Telefonda kasr ko'rinishida (dizayn), o'qish uchun to'liq satr yashirin matnda.
  const formula = formulaValues ? (
    <div className={styles.formula} data-layout={layout}>
      {phone ? (
        <>
          <span className={base.srOnly}>{t('pst.formula', formulaValues)}</span>
          <div className={styles.fraction} aria-hidden>
            <span className={styles.nowrap}>P =</span>
            <span className={styles.fractionBody}>
              <span className={styles.nowrap}>{t('pst.formulaNum', formulaValues)}</span>
              <span className={styles.fractionLine} />
              <span className={styles.nowrap}>{formulaValues.net}</span>
            </span>
          </div>
        </>
      ) : <span className={styles.formulaText}>{t('pst.formula', formulaValues)}</span>}
      <span className={styles.formulaNote}>{t('pst.formulaNote')}</span>
    </div>
  ) : null;

  const foot = policy && !editor.editing ? (
    <SectionFoot
      text={data.readOnly ? t('pst.price.readOnlyFoot') : t('pst.price.foot')}
      extra={<>{t('pst.price.usedIn')} <Link to="/admin/moderation" className={styles.inlineLink}>{t('pst.price.usedInLink')}</Link>{t('pst.price.usedInRest')}</>}
    />
  ) : null;

  return (
    <>
      <section id="nx" className={base.card} data-layout={layout} aria-labelledby="price-title" data-testid="price-settings">
        <SettingsCardHead
          id="price"
          title={t('fs.s.price')}
          description={t('pst.price.desc')}
          layout={layout}
          inEffect={policy ? inEffect : null}
          historyLabel={t('fs.hist.title')}
          onHistory={data.auditReady ? () => setHistoryOpen(true) : null}
          onEdit={canEdit ? editor.start : null}
          editing={editor.editing}
          readOnly={data.readOnly && Boolean(policy)}
          phoneBar
        />
        {formula}
        {body}
        {foot}
      </section>
      {policy ? (
        <ImpactCard
          layout={layout}
          missing={current.data === null}
          loading={current.isPending}
          errors={editor.editing && errorCount > 0}
          current={currentItems}
          draft={draftItems}
        />
      ) : null}
      {policy ? <ExampleCard layout={layout} item={currentItems?.[SAMPLES.length - 1]} missing={current.data === null} /> : null}
      {phone && policy && !editor.editing ? (
        <PageActionBar>
          <div className={base.bar}>
            <div className={base.barButtons}>
              {data.auditReady ? <button type="button" className={`${base.button} ${base.secondary}`} onClick={() => setHistoryOpen(true)}><History aria-hidden />{t('fs.history')}</button> : null}
              {canEdit ? <button type="button" className={`${base.button} ${base.primary}`} onClick={editor.start}><Pencil aria-hidden />{t('fs.edit')}</button> : null}
            </div>
          </div>
        </PageActionBar>
      ) : null}
      {saveOpen && check ? (
        <SettingsSaveDialog
          description={t('pst.dlg.desc', { section: t('fs.s.price'), count: changes.length })}
          rows={rowsOf(changes)}
          impact={draftItems ? impact(recommendedOf(currentItems), recommendedOf(draftItems), draftItems.filter((item) => item.affiliateFee === SAMPLE_FEE).filter(matches).length) : null}
          canSchedule={editor.canSchedule(changes)}
          commentRequired={editor.commentRequired(changes)}
          nowHint={t('pst.price.nowHint')}
          saving={editor.save.isPending}
          error={editor.save.error}
          onClose={() => { setSaveOpen(false); editor.save.reset(); }}
          onSubmit={submit}
        />
      ) : null}
      {cancelling ? (
        <SettingsCancelDialog
          description={t('pst.cx.desc', { section: t('fs.s.price'), name: cancelling.actorName ?? '—', at: cancelling.createdAt ? tashkentDateTime(cancelling.createdAt) : '—' })}
          rows={rowsOf(cancelling.changes)}
          effectiveFrom={cancelling.effectiveFrom}
          reasonRequired
          cancelling={editor.cancel.isPending}
          error={editor.cancel.error}
          onClose={() => setCancelling(null)}
          onConfirm={confirmCancel}
        />
      ) : null}
      <SettingsHistoryDrawer open={historyOpen} subtitle={t('pst.hist.priceSub')} entries={historyOpen ? history : []} onClose={() => setHistoryOpen(false)} />
    </>
  );
}

type Translate = ReturnType<typeof useTranslation>['t'];

function fieldHint(spec: SettingSpec, values: Record<string, number>, t: Translate): string | null {
  const tax = values.taxRate;
  const payment = values.paymentRate;
  if (spec.key === 'affiliateCoef') return t('pst.coefHint');
  if (spec.key === 'taxRate' && tax !== undefined) return t('pst.taxHint', { at: factor(1 - tax), tax: factor(tax * 100) });
  if (spec.key === 'paymentRate' && tax !== undefined && payment !== undefined) return t('pst.paymentHint', { net: factor(1 - tax - payment), tax: factor(tax * 100), payment: factor(payment * 100) });
  return null;
}

function tileDesc(spec: SettingSpec, policy: PolicyValues, items: PolicyPreviewItem[] | undefined, t: Translate): string {
  if (TILE_DESC[spec.key]) return t(TILE_DESC[spec.key]);
  if (spec.key === 'affiliateCoef') {
    const fee = items?.find((item) => item.basePrice === EXAMPLE_PRICE && item.affiliateFee !== SAMPLE_FEE)?.affiliateFee ?? items?.[SAMPLES.length - 1]?.affiliateFee;
    return fee === undefined ? t('pst.coefHint') : t('pst.coefDesc', { coef: factor(policy.affiliateCoef), ad: formatMoney(policy.adCost), fee: formatMoney(fee) });
  }
  if (spec.key === 'taxRate') return t('pst.taxHint', { at: factor(1 - policy.taxRate), tax: factor(policy.taxRate * 100) });
  return t('pst.paymentHint', { net: factor(1 - policy.taxRate - policy.paymentRate), tax: factor(policy.taxRate * 100), payment: factor(policy.paymentRate * 100) });
}

/** Tahrir pasti: desktop/planshet — izoh va tugmalar; telefon — pastki panel (FE-21 naqshi). */
export function EditFoot({ phone, footText, reason, blocked, onCancel, onSave, testId = 'settings-save' }: {
  phone: boolean;
  footText: string;
  reason: string | null;
  blocked: boolean;
  onCancel: () => void;
  onSave: () => void;
  testId?: string;
}) {
  const { t } = useTranslation();
  const cancelButton = <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onCancel}>{t('fs.cancel')}</button>;
  const saveButton = (
    <button type="button" className={`${base.button} ${base.primary} ${base.large}`} onClick={onSave} disabled={blocked} aria-describedby={reason ? `${testId}-reason` : undefined} data-testid={testId}>
      {t('fs.save')}
    </button>
  );
  if (phone) {
    return (
      <PageActionBar>
        <div className={base.bar}>
          <div className={base.barButtons}>{cancelButton}{saveButton}</div>
          {reason ? <p id={`${testId}-reason`} className={base.barReason}><Info aria-hidden />{reason}</p> : null}
        </div>
      </PageActionBar>
    );
  }
  return (
    <div className={base.foot}>
      <p className={base.footText} data-testid={`${testId}-text`}>{footText}</p>
      <div className={base.footActions}>
        {reason ? <span id={`${testId}-reason`} className={base.footHint}><Info aria-hidden />{reason}</span> : null}
        {cancelButton}
        {saveButton}
      </div>
    </div>
  );
}

/** «Ta’sir — shu qiymatlar bilan» (nx-tasir): 5 nazorat qatori; tahrirda yangi qiymat va «oldin …». */
function ImpactCard({ layout, missing, loading, errors, current, draft }: {
  layout: SettingsLayout;
  missing: boolean;
  loading: boolean;
  errors: boolean;
  current: PolicyPreviewItem[] | undefined;
  draft: PolicyPreviewItem[] | undefined;
}) {
  const { t } = useTranslation();
  const shown = draft ?? current;
  const rows = SAMPLE_PRICES.map((price) => ({
    price,
    item: errors ? undefined : shown?.find((item) => item.basePrice === price && item.affiliateFee === SAMPLE_FEE),
    before: draft ? current?.find((item) => item.basePrice === price && item.affiliateFee === SAMPLE_FEE) : undefined,
  }));
  const matched = rows.filter((row) => row.item && matches(row.item)).length;
  let badge: ReactNode = null;
  if (errors) badge = <span className={styles.badgeMuted}>{t('pst.impact.notComputed')}</span>;
  else if (shown && !missing) {
    badge = (
      <>
        {matched === 5
          ? <span className={styles.badgeOk}><CircleCheck aria-hidden />{t('pst.impact.match')}</span>
          : <span className={styles.badgeWarn}><CircleAlert aria-hidden />{t('pst.impact.diff')}</span>}
        <span className={styles.badgeCount}>{t(matched === 5 ? 'pst.impact.rowsAll' : 'pst.impact.rowsMatch', { count: matched })}</span>
      </>
    );
  }
  const cell = (value: number | undefined, before: number | undefined, format: (value: number) => string, strong = false) => {
    const main = value === undefined ? '—' : format(value);
    return (
      <>
        {strong ? <strong>{main}</strong> : main}
        {before !== undefined && value !== undefined && before !== value ? <span className={styles.before}>{t('pst.impact.before', { value: format(before) })}</span> : null}
      </>
    );
  };
  const percent = (value: number) => `${value.toFixed(1)}%`;
  const columns = [
    { key: 'hardFloor', label: t('pst.impact.hardFloor'), pick: (item: PolicyPreviewItem) => item.calculation.hardFloorBase, format: formatMoney },
    { key: 'breakeven', label: t('pst.impact.breakeven'), pick: (item: PolicyPreviewItem) => item.calculation.breakevenBase, format: formatMoney },
    { key: 'recommended', label: t('pst.impact.recommendedCol'), pick: (item: PolicyPreviewItem) => item.calculation.recommended, format: formatMoney, strong: true },
    { key: 'share', label: t('pst.impact.share'), pick: (item: PolicyPreviewItem) => item.calculation.platformSharePercent, format: percent },
  ];
  const note = missing ? t('pst.impact.missing') : errors ? t('pst.impact.errorsNote') : t('pst.impact.note');

  return (
    <section id="nx-tasir" className={`${base.card} ${styles.card14}`} data-layout={layout} aria-labelledby="price-impact-title" data-testid="price-impact">
      <div className={base.head}>
        <div className={base.headText}>
          <div className={base.titleRow}><h2 id="price-impact-title" className={base.title}>{t('pst.impact.title')}</h2></div>
          <p className={base.desc}>{t('pst.impact.desc', { fee: formatMoney(SAMPLE_FEE) })}</p>
          {layout === 'phone' && badge ? <div className={base.meta}>{badge}</div> : null}
        </div>
        {layout !== 'phone' && badge ? <div className={styles.badges} data-testid="price-impact-badge">{badge}</div> : null}
      </div>
      {draft && matched < 5 && !errors ? (
        <div className={styles.warnNote} role="status">
          <CircleAlert aria-hidden />
          <div><p className={styles.warnTitle}>{t('pst.impact.mismatchTitle')}</p><p className={styles.warnText}>{t('pst.impact.mismatchText', { count: 5 - matched })}</p></div>
        </div>
      ) : null}
      {layout === 'phone' ? (
        <ul className={styles.impactList} aria-label={t('pst.impact.caption')} aria-busy={loading || undefined}>
          {rows.map((row) => (
            <li key={row.price} className={styles.impactItem}>
              <div className={styles.impactTop}>
                <div className={styles.impactCol}><span className={styles.impactLabel}>{t('pst.impact.base')}</span><span className={styles.impactBase}>{formatMoney(row.price)} {t('pst.unit.sum')}</span></div>
                <div className={`${styles.impactCol} ${styles.impactRight}`}><span className={styles.impactLabel}>{t('pst.impact.recommendedCol')}</span><span className={styles.impactMain}>{cell(row.item?.calculation.recommended, row.before?.calculation.recommended, formatMoney)}</span></div>
              </div>
              <dl className={styles.impactGrid}>
                {columns.filter((column) => column.key !== 'recommended').map((column) => (
                  <div key={column.key} className={styles.impactCell}>
                    <dt>{column.label}</dt>
                    <dd><span>{cell(row.item ? column.pick(row.item) : undefined, row.before ? column.pick(row.before) : undefined, column.format)}</span></dd>
                  </div>
                ))}
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.tableWrap}>
          <table className={styles.impactTable} aria-busy={loading || undefined}>
            <caption className={base.srOnly}>{t('pst.impact.caption')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('pst.impact.base')}</th>
                {columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.price} data-testid={`price-impact-${row.price}`}>
                  <td>{formatMoney(row.price)}</td>
                  {columns.map((column) => (
                    <td key={column.key}>{cell(row.item ? column.pick(row.item) : undefined, row.before ? column.pick(row.before) : undefined, column.format, column.strong)}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.smallNote}>{note}</p>
    </section>
  );
}

const SPLIT_COLORS = ['#1f2853', '#313961', '#7c859f', '#c9d1e0'];

/** «Misol: optovik narxi 140 000 so‘m» (nx-misol): tavsiya narx taqsimoti joriy qiymatlar bilan, alohida rejim. */
function ExampleCard({ layout, item, missing }: { layout: SettingsLayout; item: PolicyPreviewItem | undefined; missing: boolean }) {
  const { t } = useTranslation();
  const price = item?.calculation.recommended ?? null;
  const split = item?.evaluation.split;
  const parts = split ? [
    { key: 'wholesaler', label: t('pst.ex.wholesaler'), sub: t('pst.ex.wholesalerSub'), value: split.wholesaler },
    { key: 'affiliate', label: t('pst.ex.affiliate'), sub: t('pst.ex.affiliateSub'), value: split.affiliate },
    { key: 'callCenter', label: t('pst.ex.callCenter'), sub: t('pst.ex.callCenterSub'), value: split.callCenter },
    { key: 'platform', label: t('pst.ex.platform'), sub: t('pst.ex.platformSub'), value: split.platformService },
  ] : [];
  const share = (value: number) => (price ? `${((value / price) * 100).toFixed(1)}%` : '—');
  const delivery = item?.calculation.delivery.visibleCenter ?? null;
  const totals = item && price !== null && delivery !== null ? [
    { key: 'price', label: t('pst.ex.price'), value: price, strong: true },
    { key: 'delivery', label: t('pst.ex.delivery'), value: delivery, strong: false, tail: t('pst.ex.deliveryTail') },
    { key: 'total', label: t('pst.ex.total'), value: price + delivery, strong: true },
    { key: 'result', label: t('pst.ex.result'), value: item.evaluation.platformResult70, strong: true },
  ] : [];
  return (
    <section id="nx-misol" className={`${base.card} ${styles.card14}`} data-layout={layout} aria-labelledby="price-example-title" data-testid="price-example">
      <div className={base.head}>
        <div className={base.headText}>
          <div className={base.titleRow}><h2 id="price-example-title" className={base.title}>{t('pst.ex.title', { price: formatMoney(EXAMPLE_PRICE) })}</h2></div>
          <p className={base.desc}>{t('pst.ex.desc')}</p>
        </div>
      </div>
      {parts.length > 0 && price ? (
        <>
          <div className={styles.splitBar} role="img" aria-label={t('pst.ex.aria', { price: formatMoney(price), parts: parts.map((part) => `${part.label} ${share(part.value)}`).join(', ') })}>
            {parts.map((part, index) => <span key={part.key} title={`${part.label}: ${formatMoney(part.value)}`} style={{ flex: `${Math.max(part.value, 0)} 1 0`, background: SPLIT_COLORS[index] }} />)}
          </div>
          <div className={styles.splitLegend} data-layout={layout}>
            {parts.map((part, index) => (
              <div key={part.key} className={styles.legendItem}>
                <span className={styles.legendDot} style={{ background: SPLIT_COLORS[index] }} aria-hidden />
                <div className={styles.legendBody}>
                  <div className={styles.legendRow}><span className={styles.legendName}>{part.label}</span><span className={styles.legendValue}>{formatMoney(part.value)}</span></div>
                  <div className={styles.legendRow}><span className={styles.legendSub}>{part.sub}</span><span className={styles.legendSub}>{share(part.value)}</span></div>
                </div>
              </div>
            ))}
          </div>
          <dl className={styles.totals} data-layout={layout} data-testid="price-example-totals">
            {totals.map((row) => (
              <div key={row.key} className={styles.totalRow}>
                <dt>{row.label}{layout === 'phone' && row.tail ? ` ${row.tail}` : ''}</dt>
                <dd>{row.strong ? <strong>{formatMoney(row.value)} {t('pst.unit.sum')}</strong> : <strong className={styles.medium}>{formatMoney(row.value)} {t('pst.unit.sum')}</strong>}{layout !== 'phone' && row.tail ? ` ${row.tail}` : ''}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : (
        <p className={styles.smallNote}>{missing ? t('pst.impact.missing') : '—'}</p>
      )}
    </section>
  );
}

export type { EditorChange };
