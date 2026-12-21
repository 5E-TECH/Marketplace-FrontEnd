import { App } from 'antd';
import { CalendarClock, Check, ChevronDown, ChevronRight, CircleCheck, CircleX, History, Info, Lock, Pencil, Plus, Save, Truck } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { DeliveryMode } from '../../../features/adminProducts/model/adminProductTypes';
import { tashkentIso } from '../../../features/fraudSettings/lib/fraudRules';
import {
  settingsWriters,
  useElchiTariffsQuery,
  usePolicyPreviewQuery,
  useSettingsAuditQuery,
  useSettingsMutation,
} from '../../../features/platformSettings/api/platformSettingsQueries';
import { checkVisible, splitTariffs, tariffFor, tariffHistory, type VisibleError } from '../../../features/platformSettings/lib/deliveryRules';
import { DELIVERY_SPECS, MODE_BY_CODE, MODE_CODE, TARIFF_SPECS, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import type { ScheduledGroup, SettingHistoryEntry } from '../../../features/platformSettings/lib/settingsHistory';
import type { ElchiTariffRow, PolicyPreviewItem, PolicyUpdate } from '../../../features/platformSettings/model/platformSettingsTypes';
import { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { addDays, tashkentDate, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { usePageBack, usePageTitle } from '../../../shared/ui/PageHeader/pageTitle';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import { Delta } from '../components/FraudBits';
import type { SettingsLayout } from '../components/FraudSection';
import { SaveError } from '../components/FraudSaveDialog';
import base from '../components/FraudSection.module.css';
import { DeliveryTestsSection } from './deliveryTests/DeliveryTestsCard';
import { ScheduledNotice, SettingsCancelDialog, SettingsHistoryDrawer, type ChangeRow } from './SettingsDialogs';
import { LoadError, LoadingRow } from './SettingsParts';
import { groupInput, useValueText } from './settingsText';
import { usePlatformSettings, type PlatformSettings } from './usePlatformSettings';
import styles from './Delivery.module.css';
import { useModeText } from './useModeText';

/**
 * «Yetkazish ko‘rinishi» (admin-yetkazish, umumiy-ozgarishlar-tarixi; FE-14): global sukut — rejim va mijoz
 * ko'radigan summa (BE-09 global sozlama), Elchi tarifi (NRX-7) va ularning auditi. Kategoriya va mahsulot
 * darajasi bu kartada yo'q (FE-14 doirasi) — «Kategoriya va mahsulot» bloki Kategoriyalar sahifasida (FE-13).
 * Hisob (rejimlar, yashirilgan qism) — serverda (taklif `…/policy/preview`); ekran faqat yuboradi va ko'rsatadi.
 * FE-79: rejim A/B sinovi (admin-ab-test, BE-102) — shu sahifa ichida (`deliveryTests/`).
 */

/** Rejimlar jadvali namunasi (dizayn): 140 000 lik tovar, sotuvchi haqi 65 000, 3 kg, markazgacha. */
const SAMPLE = { basePrice: 140_000, affiliateFee: 65_000, weightGrams: 3_000 };
const MODES: readonly DeliveryMode[] = ['SEPARATE', 'PARTIAL', 'FREE'];
const MODE_WHEN: Record<DeliveryMode, TranslationKey> = { SEPARATE: 'pst.dv.whenSeparate', PARTIAL: 'pst.dv.whenPartial', FREE: 'pst.dv.whenFree' };
const TARIFF_KEYS = ['centerBase', 'perExtraKg', 'addressExtra'] as const;

type Translate = ReturnType<typeof useTranslation>['t'];
type Level = 'all' | 'global' | 'tariff';

const kgText = (grams: number) => String(Math.round(grams / 100) / 10);
const layoutOf = (layout: ReturnType<typeof useShellLayout>): SettingsLayout => (layout === 'phone' ? 'phone' : layout === 'desktop' ? 'desktop' : 'tablet');

export function DeliverySettingsPage() {
  const { t } = useTranslation();
  const layout = layoutOf(useShellLayout());
  usePageTitle(t('pst.dv.title'));
  usePageBack({ path: '/admin/settings', label: t('nav.settings') });
  const data = usePlatformSettings();
  const tariffsQuery = useElchiTariffsQuery();
  const tariffAudit = useSettingsAuditQuery('ElchiTariff');
  const policy = data.policyQuery.data;
  const [editing, setEditing] = useState(false);
  const [history, setHistory] = useState<Level | null>(null);
  const panelRef = useRef<HTMLElement>(null);

  // Amaldagi va kelgusi tarif, tarix holati — so'rov kelgan paytdagi vaqt bilan (ma'lumot yangilanganda qayta).
  const tariffs = useMemo(() => splitTariffs(tariffsQuery.data ?? []), [tariffsQuery.data]);
  const globalEntries = useMemo(() => data.history(DELIVERY_SPECS).map((entry) => ({ ...entry, level: 'global' as const })), [data]);
  const tariffEntries = useMemo(() => tariffHistory(tariffsQuery.data ?? [], tariffAudit.data ?? []), [tariffsQuery.data, tariffAudit.data]);
  const entries = useMemo(
    () => [...globalEntries, ...tariffEntries].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id)),
    [globalEntries, tariffEntries],
  );
  const scheduled = useMemo(() => data.scheduled(DELIVERY_SPECS, globalEntries), [data, globalEntries]);
  const preview = usePolicyPreviewQuery(policy ? { samples: [{ ...SAMPLE, deliveryMode: policy.deliveryMode }] } : null);

  const startEdit = () => {
    setEditing(true);
    // Panel o'ng ustunda (planshet va telefonda — pastda): ochilganda ko'rinishga suriladi.
    window.requestAnimationFrame(() => panelRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
  };

  const globalCard = (
    <GlobalCard
      layout={layout}
      data={data}
      tariff={tariffs.current}
      item={preview.data?.items[0]}
      missing={preview.data === null}
      inEffect={data.inEffect(globalEntries)}
      scheduled={scheduled}
      editing={editing}
      onEdit={policy && data.superadmin && tariffs.current ? startEdit : null}
      onHistory={data.auditReady ? () => setHistory('all') : null}
    />
  );
  const tariffCard = <TariffCard layout={layout} data={data} query={tariffsQuery} split={tariffs} entries={tariffEntries} onHistory={() => setHistory('tariff')} />;
  const panel = editing && policy && tariffs.current ? (
    <GlobalEditPanel ref={panelRef} layout={layout} data={data} tariff={tariffs.current} inEffect={data.inEffect(globalEntries)} onClose={() => setEditing(false)} />
  ) : null;
  // Audit xato bersa — karta ichida xato va «Qayta urinish» (cheksiz «Yuklanmoqda…» emas).
  const auditError = data.auditError ?? (tariffAudit.isError ? tariffAudit.error : null);
  const audit = (
    <AuditCard
      layout={layout}
      entries={entries}
      tariff={tariffs.current}
      loading={!data.auditReady || tariffAudit.isPending}
      error={auditError}
      retrying={data.auditRetrying || tariffAudit.isFetching}
      onRetry={() => {
        data.retryAudit();
        void tariffAudit.refetch();
      }}
    />
  );

  // A/B sinovi (NRX-11): ro'yxat kartasi va tanlangan sinov hisoboti — global sukutdan keyin, auditdan oldin.
  const abTests = <DeliveryTestsSection layout={layout} />;

  return (
    <div className={styles.page} data-layout={layout} data-testid="delivery-settings">
      {layout === 'desktop' ? (
        <>
          <div className={styles.main}>{globalCard}{abTests}{audit}</div>
          <div className={styles.side}>{tariffCard}{panel}</div>
        </>
      ) : (
        <>{globalCard}{tariffCard}{panel}{abTests}{audit}</>
      )}
      <DeliveryHistory
        level={history}
        entries={entries}
        tariff={tariffs.current}
        onLevel={(level) => setHistory(level)}
        onClose={() => setHistory(null)}
      />
    </div>
  );
}

// ── Global sukut ──

/** Ko'rinadigan va yashirilgan qism tasmasi: «ko‘rinadi 30 000 · tovar narxida 10 000 = Elchi tarifi 40 000». */
export function SplitBar({ label, visible, hidden, hiddenLabel }: { label: string; visible: number; hidden: number; hiddenLabel: string }) {
  const { t } = useTranslation();
  const total = visible + hidden;
  return (
    <>
      <div className={styles.bar} role="img" aria-label={t('pst.dv.barAria', { label, visible: formatMoney(visible), hiddenLabel, hidden: formatMoney(hidden), total: formatMoney(total) })}>
        {visible > 0 ? <span className={styles.barVisible} style={{ flex: `${visible} 1 0px` }} /> : null}
        {hidden > 0 ? <span className={styles.barHidden} style={{ flex: `${hidden} 1 0px` }} /> : null}
      </div>
      <ul className={styles.legend}>
        <li><span className={styles.dotVisible} aria-hidden />{t('pst.dv.visible')} <span className={styles.legendValue}>{formatMoney(visible)}</span></li>
        <li><span className={styles.dotHidden} aria-hidden />{hiddenLabel} <span className={styles.legendValue}>{formatMoney(hidden)}</span></li>
        <li className={styles.legendTotal}>{t('pst.dv.equalsTariff')} <span>{formatMoney(total)}</span></li>
      </ul>
    </>
  );
}

function GlobalCard({ layout, data, tariff, item, missing, inEffect, scheduled, editing, onEdit, onHistory }: {
  layout: SettingsLayout;
  data: PlatformSettings;
  tariff: ElchiTariffRow | null;
  item: PolicyPreviewItem | undefined;
  missing: boolean;
  inEffect: SettingHistoryEntry | null;
  scheduled: ScheduledGroup[];
  editing: boolean;
  onEdit: (() => void) | null;
  onHistory: (() => void) | null;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const modeText = useModeText();
  const text = useValueText();
  const policy = data.policyQuery.data;
  const phone = layout === 'phone';
  const [cancelling, setCancelling] = useState<ScheduledGroup | null>(null);
  const cancel = useSettingsMutation((input: { effectiveFrom: string; comment: string }) => settingsWriters.cancelPolicySchedule(input));

  if (data.policyQuery.isPending || !policy) {
    return (
      <section className={styles.card} data-layout={layout} aria-labelledby="delivery-global-title" data-testid="delivery-global">
        <h2 id="delivery-global-title" className={base.title}>{t('pst.dv.global')}</h2>
        {data.policyQuery.isPending ? <LoadingRow /> : <LoadError error={data.policyQuery.error} retrying={data.policyQuery.isFetching} onRetry={() => void data.policyQuery.refetch()} />}
      </section>
    );
  }

  // Ko'rinadigan va yashirilgan qism — server hisobi (taklif preview); yo'q bo'lsa saqlangan qiymat va tarifdan.
  const tariffCenter = item?.calculation.delivery.tariffCenter ?? (tariff ? tariffFor(tariff, tariff.baseWeightGrams, false) : null);
  const tariffAddress = item?.calculation.delivery.tariffAddress ?? (tariff ? tariffFor(tariff, tariff.baseWeightGrams, true) : null);
  const visibleCenter = item?.calculation.delivery.visibleCenter ?? (policy.deliveryMode === 'SEPARATE' ? tariffCenter : policy.deliveryMode === 'FREE' ? 0 : policy.visibleCenter);
  const visibleAddress = item?.calculation.delivery.visibleAddress ?? (policy.deliveryMode === 'SEPARATE' ? tariffAddress : policy.deliveryMode === 'FREE' ? 0 : policy.visibleAddress);
  const hidden = item?.calculation.delivery.hidden ?? null;
  const net = 1 - policy.taxRate - policy.paymentRate;

  const value = (id: string, label: string, visible: number | null, tariffSum: number | null) => (
    <div className={styles.valueBlock}>
      <p id={id} className={styles.valueLabel}>{label}</p>
      <p className={styles.valueNumber} aria-describedby={id} data-testid={`${id}-value`}>
        {visible === null ? '—' : formatMoney(visible)} <span className={styles.valueUnit}>{t('pst.unit.sum')}</span>
      </p>
      {visible !== null && tariffSum !== null ? <SplitBar label={label} visible={visible} hidden={Math.max(0, tariffSum - visible)} hiddenLabel={t('pst.dv.inGoods')} /> : null}
    </div>
  );

  const history = onHistory ? (
    <button type="button" className={`${base.button} ${base.link}`} onClick={onHistory} data-testid="delivery-global-history"><History aria-hidden />{t('fs.hist.title')}</button>
  ) : null;
  const edit = editing
    ? <span className={base.badgeEdit}><Pencil aria-hidden />{t('fs.editing')}</span>
    : onEdit
      ? <button type="button" className={`${base.button} ${base.secondary} ${phone ? base.large : ''}`} onClick={onEdit} data-testid="delivery-global-edit"><Pencil aria-hidden />{t('fs.edit')}</button>
      : data.readOnly ? <span className={base.badgeLock} data-testid="delivery-global-read-only"><Lock aria-hidden />{t('fs.readOnly')}</span> : null;

  const confirmCancel = (comment: string) => {
    if (!cancelling) return;
    cancel.mutate({ effectiveFrom: cancelling.changes[0]?.effectiveFrom ?? cancelling.effectiveFrom, comment }, {
      onSuccess: () => {
        setCancelling(null);
        notification.success({ title: t('fs.toast.cancelled'), description: t('pst.toast.cancelled', { section: t('pst.dv.global') }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
      },
    });
  };
  const rowsOf = (group: ScheduledGroup): ChangeRow[] => group.changes.map((change) => ({ key: change.spec.key, label: t(change.spec.label), before: text(change.spec, change.before), after: text(change.spec, change.after) }));

  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="delivery-global-title" data-testid="delivery-global">
      <div className={base.head}>
        <div className={styles.headText}>
          <h2 id="delivery-global-title" className={base.title}>{t('pst.dv.global')}</h2>
          <p className={base.desc}><span className={styles.strong}>{modeText(policy.deliveryMode)}</span> {t('pst.dv.globalDesc')}</p>
        </div>
        <div className={styles.headActions}>{phone ? null : history}{edit}</div>
      </div>
      {scheduled.map((group) => (
        <ScheduledNotice
          key={group.effectiveFrom}
          group={group}
          rows={rowsOf(group)}
          canCancel={data.superadmin}
          onCancel={() => { cancel.reset(); setCancelling(group); }}
        />
      ))}
      <div className={styles.values}>
        {value('delivery-center', t('pst.dv.centerSees'), visibleCenter, tariffCenter)}
        {value('delivery-address', t('pst.dv.addressSees'), visibleAddress, tariffAddress)}
      </div>
      <p className={styles.smallNote} data-testid="delivery-hidden-note">
        {hidden !== null && hidden > 0 && item
          ? t('pst.dv.hiddenNote', { hidden: formatMoney(hidden), net: String(Number(net.toFixed(4))), add: formatMoney(item.calculation.delivery.hiddenPriceAdd) })
          : policy.deliveryMode === 'SEPARATE' ? t('pst.dv.separateNote') : missing ? t('pst.dv.hiddenMissing') : t('pst.dv.noHidden')}
      </p>
      <ModesTable layout={layout} item={item} missing={missing} current={policy.deliveryMode} />
      <p className={styles.foot} data-testid="delivery-global-in-effect">
        {inEffect ? (
          <>{t('pst.dv.inEffect')} <strong>{tashkentDateTime(inEffect.effectiveFrom)}</strong> · {shortOptionalName(inEffect.actorName) ?? '—'} · {t('pst.dv.rule')}</>
        ) : t('pst.dv.rule')}
      </p>
      {phone && onHistory ? (
        <div className={styles.phoneLinkRow}>
          <button type="button" className={styles.phoneLink} onClick={onHistory}><span>{t('fs.hist.title')}</span><History aria-hidden /></button>
        </div>
      ) : null}
      {cancelling ? (
        <SettingsCancelDialog
          description={t('pst.cx.desc', { section: t('pst.dv.global'), name: cancelling.actorName ?? '—', at: cancelling.createdAt ? tashkentDateTime(cancelling.createdAt) : '—' })}
          rows={rowsOf(cancelling)}
          effectiveFrom={cancelling.effectiveFrom}
          reasonRequired
          cancelling={cancel.isPending}
          error={cancel.error}
          onClose={() => setCancelling(null)}
          onConfirm={confirmCancel}
        />
      ) : null}
    </section>
  );
}

/** «Rejimlar — 140 000 so‘mlik tovar, markazgacha, 3 kg gacha»: uch rejim server hisobida (preview `modes`). */
function ModesTable({ layout, item, missing, current }: { layout: SettingsLayout; item: PolicyPreviewItem | undefined; missing: boolean; current: DeliveryMode }) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const rows = MODES.map((mode) => ({ mode, row: item?.modes.find((entry) => entry.mode === mode) }));
  const sees = (mode: DeliveryMode, row: (typeof rows)[number]['row']) => {
    if (!row) return '—';
    return mode === 'FREE' ? t('pst.dv.seesFree', { goods: formatMoney(row.goodsPrice) }) : t('pst.dv.sees', { goods: formatMoney(row.goodsPrice), delivery: formatMoney(row.delivery) });
  };
  const name = (mode: DeliveryMode) => (
    mode === current
      ? <span className={styles.modeCurrent}><Check aria-hidden />{modeText(mode)} <span className={styles.modeTag}>{t('pst.dv.default')}</span></span>
      : <span className={styles.modeName}>{modeText(mode)}</span>
  );
  return (
    <div>
      <h3 className={styles.subTitle}>{t('pst.dv.modes')} <span className={styles.subMuted}>{t('pst.dv.modesSample', { price: formatMoney(SAMPLE.basePrice), kg: kgText(SAMPLE.weightGrams) })}</span></h3>
      {layout === 'phone' ? (
        <ul className={styles.modeList} aria-label={t('pst.dv.modes')} data-testid="delivery-modes">
          {rows.map(({ mode, row }) => (
            <li key={mode} className={styles.modeItem} data-current={mode === current || undefined}>
              <span className={styles.modeItemHead}>{name(mode)}<span className={styles.modeWhen}>{t(MODE_WHEN[mode])}</span></span>
              <span className={styles.modeSees}><span className={base.srOnly}>{t('pst.dv.colSees')}: </span>{sees(mode, row)}</span>
              <dl className={styles.modeGrid}>
                <div><dt>{t('pst.dv.colTotal')}</dt><dd data-strong={mode === current || undefined}>{row ? formatMoney(row.customerTotal) : '—'}</dd></div>
                <div><dt>{t('pst.dv.colResult')}</dt><dd>{row ? formatMoney(row.platformResult70) : '—'}</dd></div>
              </dl>
            </li>
          ))}
        </ul>
      ) : (
        <div className={styles.tableBox}>
          <table className={styles.table} data-testid="delivery-modes">
            <caption className={base.srOnly}>{t('pst.dv.modes')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('pst.dv.colMode')}</th>
                <th scope="col">{t('pst.dv.colSees')}</th>
                <th scope="col" className={styles.right}>{t('pst.dv.colTotal')}</th>
                <th scope="col" className={styles.right}>{t('pst.dv.colResult')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(({ mode, row }) => (
                <tr key={mode} data-current={mode === current || undefined} data-testid={`delivery-mode-${mode}`}>
                  <td>{name(mode)}<span className={styles.modeWhen}>{t(MODE_WHEN[mode])}</span></td>
                  <td className={styles.num}>{sees(mode, row)}</td>
                  <td className={`${styles.num} ${styles.right}`} data-strong={mode === current || undefined}>{row ? formatMoney(row.customerTotal) : '—'}</td>
                  <td className={`${styles.num} ${styles.right}`}>{row ? formatMoney(row.platformResult70) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className={styles.tableNote}>{missing ? t('pst.impact.missing') : t('pst.dv.modesNote')}</p>
    </div>
  );
}

// ── Global sukutni tahrirlash ──

interface DraftChange { spec: SettingSpec; before: number; after: number }

const fieldError = (error: VisibleError | null, t: Translate, limit: number, expected: number | null): string | null => {
  if (error === 'empty') return t('pst.err.empty');
  if (error === 'overCenter' || error === 'overAddress') return t('pst.dv.errOver', { limit: formatMoney(limit) });
  if (error === 'partialAddress' && expected !== null) return t('pst.dv.errPartial', { expected: formatMoney(expected) });
  return null;
};

const parseSum = (raw: string): number | null => {
  const digits = raw.replace(/\s/g, '');
  if (!digits) return null;
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
};

function GlobalEditPanel({ ref, layout, data, tariff, inEffect, onClose }: {
  ref: React.Ref<HTMLElement>;
  layout: SettingsLayout;
  data: PlatformSettings;
  tariff: ElchiTariffRow;
  inEffect: SettingHistoryEntry | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const modeText = useModeText();
  const policy = data.policyQuery.data;
  const [mode, setMode] = useState<DeliveryMode>(policy?.deliveryMode ?? 'PARTIAL');
  const [center, setCenter] = useState(groupInput(String(policy?.visibleCenter ?? '')));
  const [address, setAddress] = useState(groupInput(String(policy?.visibleAddress ?? '')));
  const [later, setLater] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>('00:00');
  const [confirming, setConfirming] = useState(false);
  const [comment, setComment] = useState('');
  const [openedAt] = useState(() => Date.now());
  const save = useSettingsMutation((input: PolicyUpdate) => settingsWriters.savePricingPolicy(input));
  const canSchedule = Array.isArray(policy?.scheduled);

  const centerValue = parseSum(center);
  const addressValue = parseSum(address);
  const tariffCenter = tariffFor(tariff, tariff.baseWeightGrams, false);
  const tariffAddress = tariffFor(tariff, tariff.baseWeightGrams, true);
  const numberBad = (value: number | null) => value !== null && Number.isNaN(value);
  const check = checkVisible(mode, numberBad(centerValue) ? null : centerValue, numberBad(addressValue) ? null : addressValue, tariff);
  const centerError = numberBad(centerValue) ? t('pst.err.number') : fieldError(check.center, t, tariffCenter, null);
  const addressError = numberBad(addressValue) ? t('pst.err.number') : fieldError(check.address, t, tariffAddress, check.expectedAddress);
  // BE-27 QA (backend 0f38b17): `PUT /admin/pricing/policy` izohsiz — 400; izoh 3–500 belgi (bo'shliqsiz).
  const trimmed = comment.trim();
  const commentError = trimmed.length > 0 && trimmed.length < 3 ? t('pst.err.comment') : null;
  const commentMissing = trimmed.length === 0;
  const errors = [centerError, addressError, commentError].filter(Boolean).length;

  const at = later && date && time ? tashkentIso(date, time) : null;
  const past = at !== null && Date.parse(at) <= openedAt;
  const changes: DraftChange[] = policy ? [
    { spec: DELIVERY_SPECS[0], before: MODE_CODE[policy.deliveryMode], after: MODE_CODE[mode] },
    { spec: DELIVERY_SPECS[1], before: policy.visibleCenter, after: centerValue ?? Number.NaN },
    { spec: DELIVERY_SPECS[2], before: policy.visibleAddress, after: addressValue ?? Number.NaN },
  ].filter((change) => !Number.isNaN(change.after) && change.before !== change.after) : [];
  const blocked = errors > 0 || changes.length === 0 || commentMissing || (later && (at === null || past));
  const draftPreview = usePolicyPreviewQuery([centerError, addressError].every((error) => !error) && changes.length > 0
    ? { params: { deliveryMode: mode, visibleCenter: centerValue ?? undefined, visibleAddress: addressValue ?? undefined }, samples: [{ ...SAMPLE, deliveryMode: mode }] }
    : null);
  const draft = draftPreview.data?.items[0]?.calculation.delivery;

  const valueOf = (change: DraftChange, value: number) => (change.spec.unit === 'mode' ? modeText(MODE_BY_CODE[value]) : `${formatMoney(value)} ${t('pst.unit.sum')}`);
  // Toast: «Global sukut: eshikkacha 45 000 so‘m — darhol. Audit jurnaliga yozildi.»
  const summary = changes.map((change) => `${t(change.spec.label).toLowerCase()} ${valueOf(change, change.after)}`).join(', ');
  const overBy = check.center === 'overCenter' && centerValue !== null ? centerValue - tariffCenter : check.address === 'overAddress' && addressValue !== null ? addressValue - tariffAddress : null;
  const doorVisible = check.address === null && addressValue !== null ? addressValue : null;

  const submit = () => {
    const body: PolicyUpdate = { comment: trimmed };
    for (const change of changes) {
      if (change.spec.key === 'deliveryMode') body.deliveryMode = MODE_BY_CODE[change.after];
      if (change.spec.key === 'visibleCenter') body.visibleCenter = change.after;
      if (change.spec.key === 'visibleAddress') body.visibleAddress = change.after;
    }
    // Qisman rejimda backend eshikkachani markazgacha bilan birga tekshiradi — ikkalasi birga yuboriladi.
    if (mode === 'PARTIAL' && body.visibleCenter !== undefined && body.visibleAddress === undefined && addressValue !== null) body.visibleAddress = addressValue;
    if (at) body.effectiveFrom = at;
    save.mutate(body, {
      onSuccess: () => {
        setConfirming(false);
        onClose();
        notification.success({
          title: t('pst.dv.saved'),
          description: t('pst.dv.savedText', { level: t('pst.dv.global'), change: summary, when: at ? t('pst.dv.fromAt', { at: tashkentDateTime(at) }) : t('pst.dv.immediately').toLowerCase() }),
          placement: layout === 'phone' ? 'top' : 'bottomRight',
          duration: 4,
        });
      },
    });
  };

  const field = (id: string, label: string, raw: string, setRaw: (value: string) => void, error: string | null, hint: string) => (
    <div className={base.field}>
      <label htmlFor={id} className={base.fieldLabel}>{label}</label>
      <div className={base.inputWrap}>
        <input
          id={id}
          className={`${base.input} ${styles.inputSum}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={raw}
          onChange={(event) => setRaw(groupInput(event.target.value))}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
        />
        <span className={base.inputUnit} aria-hidden>{t('pst.unit.sum')}</span>
      </div>
      {error
        ? <p id={`${id}-hint`} className={base.error}><CircleX aria-hidden /><span>{error}</span></p>
        : <p id={`${id}-hint`} className={styles.fieldHint}>{hint}</p>}
    </div>
  );

  if (!policy) return null;
  return (
    <section ref={ref} className={styles.panel} data-layout={layout} aria-labelledby="delivery-edit-title" data-testid="delivery-edit">
      <div className={styles.panelHead}>
        <h2 id="delivery-edit-title" className={styles.panelTitle}>
          {t('pst.dv.edit')} <span className={styles.subMuted}>{t('pst.dv.editWhat')}</span>
        </h2>
      </div>
      <div className={styles.panelBody}>
        <div>
          <p className={styles.panelName}>{t('pst.dv.global')}</p>
          <p className={base.desc}>{t('pst.dv.globalPanel')}</p>
          {inEffect ? (
            <div className={styles.panelMeta}>
              <span className={styles.badgeOk}><CircleCheck aria-hidden />{t('pst.dv.active')}</span>
              <span className={styles.metaText}><strong>{tashkentDateTime(inEffect.effectiveFrom)}</strong> {t('pst.dv.since', { at: tashkentDateTime(inEffect.createdAt), name: shortOptionalName(inEffect.actorName) ?? '—' })}</span>
            </div>
          ) : null}
        </div>
        <div>
          <p id="delivery-mode-label" className={styles.groupLabel}>{t('pst.mode')}</p>
          <div role="radiogroup" aria-labelledby="delivery-mode-label" className={base.segment} data-testid="delivery-mode">
            {MODES.map((item) => (
              <button key={item} type="button" role="radio" aria-checked={mode === item} className={base.segmentItem} onClick={() => setMode(item)} disabled={save.isPending}>{modeText(item)}</button>
            ))}
          </div>
          <p className={styles.fieldHint}>{t(MODE_WHEN[mode])}</p>
        </div>
        <div className={styles.fields2}>
          {field('delivery-center-input', t('pst.dv.center'), center, setCenter, centerError, t('pst.dv.fieldHint', { now: formatMoney(policy.visibleCenter), limit: formatMoney(tariffCenter) }))}
          {field('delivery-address-input', t('pst.dv.address'), address, setAddress, addressError, t('pst.dv.fieldHint', { now: formatMoney(policy.visibleAddress), limit: formatMoney(tariffAddress) }))}
        </div>
        {errors > 0 ? (
          <span className={styles.checkBad} data-testid="delivery-check"><CircleX aria-hidden /><span>{overBy !== null ? t('pst.dv.checkOver', { label: check.center === 'overCenter' ? t('pst.dv.center') : t('pst.dv.address'), over: formatMoney(overBy) }) : t('pst.dv.checkFix')}</span></span>
        ) : (
          <span className={styles.checkOk} data-testid="delivery-check"><CircleCheck aria-hidden /><span>{t('pst.dv.checkOk')}</span></span>
        )}
        {doorVisible !== null ? (
          <div>
            <SplitBar label={t('pst.dv.address')} visible={draft?.visibleAddress ?? doorVisible} hidden={Math.max(0, tariffAddress - (draft?.visibleAddress ?? doorVisible))} hiddenLabel={t('pst.dv.hiddenPart')} />
          </div>
        ) : null}
        {draft && changes.length > 0 ? (
          <div className={styles.infoNote} role="note">
            <Info aria-hidden />
            <div>
              <p className={styles.infoTitle}>{t('pst.dv.hiddenNow', { hidden: formatMoney(draft.hidden) })}</p>
              <p className={styles.infoText}>{draft.hidden > 0 ? t('pst.dv.hiddenAdd', { add: formatMoney(draft.hiddenPriceAdd) }) : t('pst.dv.hiddenNone')}</p>
            </div>
          </div>
        ) : null}
        <div className={base.field}>
          <div className={base.commentHead}>
            <label htmlFor="delivery-comment" className={base.commentLabel}>{t('fs.dlg.comment')}</label>
            <span className={base.commentHint}>{t('pst.dlg.commentRequired')}</span>
          </div>
          <textarea
            id="delivery-comment"
            className={base.textarea}
            placeholder={t('pst.dv.commentPlaceholder')}
            value={comment}
            maxLength={500}
            onChange={(event) => setComment(event.target.value)}
            disabled={save.isPending}
            aria-invalid={commentError ? true : undefined}
            aria-describedby={commentError ? 'delivery-comment-error' : undefined}
          />
          {commentError ? <p id="delivery-comment-error" className={base.error}><CircleX aria-hidden /><span>{commentError}</span></p> : null}
        </div>
        <fieldset className={styles.whenSet}>
          <legend className={styles.whenLegend}>{t('pst.dv.when')}</legend>
          <div className={styles.radios}>
            <label className={styles.radio}>
              <input type="radio" name="delivery-when" checked={!later} onChange={() => setLater(false)} disabled={save.isPending} />
              <span>{t('pst.dv.whenNow')}</span>
            </label>
            <label className={styles.radio} data-disabled={!canSchedule || undefined}>
              <input
                type="radio"
                name="delivery-when"
                checked={later}
                onChange={() => { setLater(true); if (!date) setDate(addDays(tashkentDate(), 1)); }}
                disabled={save.isPending || !canSchedule}
              />
              <span>{t('pst.dv.whenLater')}</span>
            </label>
          </div>
          {canSchedule ? null : <p className={styles.fieldHint} data-testid="delivery-no-schedule">{t('pst.dlg.noSchedule')}</p>}
          {later ? (
            <div className={styles.fields2Top}>
              <div className={base.field}>
                <label htmlFor="delivery-when-date" className={base.fieldLabel}>{t('fs.dlg.date')}</label>
                <DateInput id="delivery-when-date" value={date} onChange={setDate} min={tashkentDate()} status={past ? 'error' : undefined} />
              </div>
              <div className={base.field}>
                <label htmlFor="delivery-when-time" className={base.fieldLabel}>{t('fs.dlg.time')}</label>
                <TimeSelect id="delivery-when-time" value={time} onChange={setTime} />
              </div>
              {past ? <p className={`${base.error} ${styles.span2}`} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.past')}</span></p> : null}
            </div>
          ) : null}
        </fieldset>
        {changes.length > 0 && errors === 0 ? (
          <div className={styles.changeBox} data-testid="delivery-change">
            <p className={styles.changeTitle}>{t('pst.dv.change')}</p>
            {changes.map((change) => (
              <p key={change.spec.key} className={styles.changeLine}>
                {changes.length > 1 ? <span className={styles.changeLabel}>{t(change.spec.label)}:</span> : null}
                <Delta before={valueOf(change, change.before)} after={valueOf(change, change.after)} />
              </p>
            ))}
            <p className={styles.changeWhen}>{[changes.length === 1 ? t(changes[0].spec.label) : null, at ? t('pst.dv.fromAt', { at: tashkentDateTime(at) }) : t('pst.dv.immediately')].filter(Boolean).join(' · ')}</p>
          </div>
        ) : null}
        <p className={styles.smallNote}>{t('pst.dv.sealed')}</p>
        <div className={styles.panelActions}>
          <button type="button" className={`${base.button} ${base.primary} ${base.large}`} onClick={() => { save.reset(); setConfirming(true); }} disabled={blocked} data-testid="delivery-save">{t('fs.save')}</button>
          <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onClose}>{t('dialog.close')}</button>
        </div>
        <p className={styles.smallNote} data-testid="delivery-save-reason">
          {changes.length === 0 ? t('pst.dv.noChange') : errors > 0 ? t('fs.foot.errors', { count: errors }) : commentMissing ? t('pst.dv.commentMissing') : t('pst.dv.confirmNote')}
        </p>
        <p className={styles.smallNote}>{t('pst.dv.auditNote')}</p>
      </div>
      {confirming ? (
        <Dialog
          open
          title={t('pst.dv.confirmTitle')}
          description={t('pst.dv.confirmDesc')}
          icon={<Save />}
          locked={save.isPending}
          onClose={() => setConfirming(false)}
          testId="delivery-confirm"
          footer={(
            <>
              <DialogCancel onClick={() => setConfirming(false)} disabled={save.isPending}>{t('fs.cancel')}</DialogCancel>
              <DialogPrimary onClick={submit} saving={save.isPending} savingLabel={t('fs.dlg.saving')} shortcut={false}>{t('fs.save')}</DialogPrimary>
            </>
          )}
        >
          <div className={base.dialogBody}>
            {save.error ? <SaveError error={save.error} /> : null}
            <dl className={styles.confirmList}>
              <div><dt>{t('pst.dv.level')}</dt><dd>{t('pst.dv.global')}</dd></div>
              {changes.map((change) => (
                <div key={change.spec.key}><dt>{t(change.spec.label)}</dt><dd><Delta before={valueOf(change, change.before)} after={valueOf(change, change.after)} /></dd></div>
              ))}
              <div><dt>{t('pst.dv.effectiveAt')}</dt><dd>{at ? tashkentDateTime(at) : t('pst.dv.immediately')}</dd></div>
              <div>
                <dt>{t('pst.dv.check')}</dt>
                <dd><span className={styles.checkOk}><CircleCheck aria-hidden /><span>{t('pst.dv.checkLine', { center: formatMoney(centerValue ?? 0), tariffCenter: formatMoney(tariffCenter), address: formatMoney(addressValue ?? 0), tariffAddress: formatMoney(tariffAddress) })}</span></span></dd>
              </div>
              <div><dt>{t('fs.dlg.comment')}</dt><dd>{trimmed}</dd></div>
            </dl>
            <div className={styles.impactBox}><p><strong>{t('pst.dv.impact')}</strong> {t('pst.dv.impactText')}</p></div>
            <p className={styles.confirmNote}>{at ? t('pst.dv.confirmScheduled', { at: tashkentDateTime(at) }) : t('pst.dv.confirmAudit')}</p>
          </div>
        </Dialog>
      ) : null}
    </section>
  );
}

// ── Elchi tarifi ──

function TariffCard({ layout, data, query, split, entries, onHistory }: {
  layout: SettingsLayout;
  data: PlatformSettings;
  query: ReturnType<typeof useElchiTariffsQuery>;
  split: ReturnType<typeof splitTariffs>;
  entries: SettingHistoryEntry[];
  onHistory: () => void;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const [dialog, setDialog] = useState<{ row: ElchiTariffRow | null } | null>(null);
  const [cancelling, setCancelling] = useState<ElchiTariffRow | null>(null);
  const cancel = useSettingsMutation((row: ElchiTariffRow) => settingsWriters.cancelElchiTariff(row.id, {}));
  const current = split.current;
  const phone = layout === 'phone';
  const sum = (value: number, plus = false) => `${plus ? '+' : ''}${formatMoney(value)} ${t('pst.unit.sum')}`;
  const addedBy = (row: ElchiTariffRow) => entries.find((entry) => entry.id === `tariff-${row.id}`)?.actorName ?? null;

  let body: ReactNode;
  if (query.isPending) body = <LoadingRow />;
  else if (!current) body = query.isError ? <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} /> : <p className={styles.smallNote}>{t('pst.dv.noTariff')}</p>;
  else {
    const kg = kgText(current.baseWeightGrams);
    const examples = [
      { weight: 300, address: false, note: t('pst.dv.exCenter', { kg: '0.3' }), formula: null },
      { weight: 4_200, address: false, note: t('pst.dv.exCenter', { kg: '4.2' }), formula: `${formatMoney(current.centerBase)} + ${String(Math.max(0, Math.ceil((4_200 - current.baseWeightGrams) / 1000)))} × ${formatMoney(current.perExtraKg)}` },
      { weight: 300, address: true, note: t('pst.dv.exAddress', { kg: '0.3' }), formula: `${formatMoney(current.centerBase)} + ${formatMoney(current.addressExtra)}` },
    ];
    body = (
      <>
        <div className={styles.tariffRows} data-testid="tariff-current">
          <div className={styles.tariffRow}><span>{t('pst.dv.tCenter', { kg })}</span><strong>{sum(current.centerBase)}</strong></div>
          <div className={styles.tariffRow}><span>{t('pst.t.perKg')}</span><strong>{sum(current.perExtraKg, true)}</strong></div>
          <div className={styles.tariffRow}><span>{t('pst.t.address')}</span><strong>{sum(current.addressExtra, true)}</strong></div>
          <div className={styles.tariffRow}>
            <span>{t('pst.dv.tAddress', { kg })}<span className={styles.tariffSub}>{formatMoney(current.centerBase)} + {formatMoney(current.addressExtra)}</span></span>
            <strong>{sum(current.centerBase + current.addressExtra)}</strong>
          </div>
        </div>
        {split.upcoming.map((row) => (
          <div key={row.id} className={styles.upcoming} data-testid="tariff-upcoming">
            <div className={styles.upcomingHead}>
              <span className={styles.upcomingTitle}>{t('pst.dv.upcoming')}</span>
              <span className={base.badgeEdit}><CalendarClock aria-hidden />{t('fs.hist.scheduled')}</span>
            </div>
            <p className={styles.upcomingMeta}>{t('pst.dv.upcomingMeta', { at: tashkentDateTime(row.effectiveFrom), created: row.createdAt ? tashkentDateTime(row.createdAt) : '—', name: shortOptionalName(addedBy(row)) ?? '—' })}</p>
            {TARIFF_SPECS.map((spec, index) => (
              <div key={spec.key} className={styles.upcomingRow}>
                <span>{index === 0 ? t('pst.dv.tCenter', { kg: kgText(row.baseWeightGrams) }) : t(spec.label)}</span>
                <span className={styles.upcomingValue}>{sum(row[TARIFF_KEYS[index]], index > 0)}</span>
              </div>
            ))}
            {data.superadmin ? (
              <div className={styles.upcomingActions}>
                <button type="button" className={`${base.button} ${base.secondary}`} onClick={() => setDialog({ row })} data-testid="tariff-upcoming-edit"><Pencil aria-hidden />{t('pst.dv.tEdit')}</button>
                <button type="button" className={`${base.button} ${base.secondary}`} onClick={() => { cancel.reset(); setCancelling(row); }} data-testid="tariff-upcoming-cancel">{t('fs.cancel')}</button>
              </div>
            ) : null}
          </div>
        ))}
        <div className={styles.sample}>
          <p className={styles.sampleTitle}>{t('pst.dv.sample')}</p>
          <dl className={styles.sampleList}>
            {examples.map((example) => (
              <div key={`${String(example.weight)}-${String(example.address)}`} className={styles.sampleRow}>
                <dt>{formatMoney(tariffFor(current, example.weight, example.address))}</dt>
                <dd>{example.note}{example.formula ? <>: <span className={styles.nowrap}>{example.formula}</span></> : null}</dd>
              </div>
            ))}
          </dl>
        </div>
        <p className={styles.smallNote}>{t('pst.dv.tariffNote')}</p>
        <button type="button" className={styles.textLink} onClick={onHistory} data-testid="tariff-history">{t('pst.dv.tariffHistory')}<History aria-hidden /></button>
      </>
    );
  }

  const confirmCancel = () => {
    if (!cancelling) return;
    cancel.mutate(cancelling, {
      onSuccess: () => {
        setCancelling(null);
        notification.success({ title: t('fs.toast.cancelled'), description: t('pst.toast.cancelled', { section: t('pst.dv.tariff') }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
      },
    });
  };

  return (
    <section className={styles.card} data-layout={layout} data-gap="14" aria-labelledby="tariff-title" data-testid="tariff-card">
      <div className={styles.tariffHead}>
        <div className={styles.headText}>
          <div className={base.titleRow}>
            <h2 id="tariff-title" className={base.title}>{t('pst.dv.tariff')}</h2>
            {current ? <span className={styles.badgeOk}><CircleCheck aria-hidden />{t('pst.dv.active')}</span> : null}
          </div>
          {current ? <p className={styles.descNum}>{t('pst.dv.tariffSince', { at: tashkentDay(current.effectiveFrom) })}</p> : null}
        </div>
        {data.superadmin && current ? (
          <button type="button" className={`${base.button} ${base.secondary} ${phone ? base.large : ''}`} aria-haspopup="dialog" onClick={() => setDialog({ row: null })} data-testid="tariff-new">
            <Plus aria-hidden />{t('pst.dv.newTariff')}
          </button>
        ) : data.readOnly ? <span className={base.badgeLock}><Lock aria-hidden />{t('fs.readOnly')}</span> : null}
      </div>
      {body}
      {dialog && current ? <TariffDialog current={current} editing={dialog.row} onClose={() => setDialog(null)} layout={layout} /> : null}
      {cancelling ? (
        <SettingsCancelDialog
          description={t('pst.dv.tCancelDesc', { at: tashkentDateTime(cancelling.effectiveFrom) })}
          rows={TARIFF_SPECS.map((spec, index) => ({ key: spec.key, label: t(spec.label), before: sum(cancelling[TARIFF_KEYS[index]], index > 0), after: '—' }))}
          effectiveFrom={cancelling.effectiveFrom}
          reasonRequired={false}
          cancelling={cancel.isPending}
          error={cancel.error}
          onClose={() => setCancelling(null)}
          onConfirm={confirmCancel}
        />
      ) : null}
    </section>
  );
}

/** «Yangi Elchi tarifi» (TC3: ertangi sanadan) yoki kelgusi tarifni tuzatish (taklif PUT). */
function TariffDialog({ current, editing, layout, onClose }: { current: ElchiTariffRow; editing: ElchiTariffRow | null; layout: SettingsLayout; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const source = editing ?? null;
  const [center, setCenter] = useState(source ? groupInput(String(source.centerBase)) : '');
  const [weight, setWeight] = useState(kgText(source?.baseWeightGrams ?? current.baseWeightGrams));
  const [perKg, setPerKg] = useState(source ? groupInput(String(source.perExtraKg)) : '');
  const [extra, setExtra] = useState(source ? groupInput(String(source.addressExtra)) : '');
  const [date, setDate] = useState<string | null>(source ? tashkentDay(source.effectiveFrom).split('.').reverse().join('-') : addDays(tashkentDate(), 1));
  const [time, setTime] = useState<string | null>(source ? tashkentDateTime(source.effectiveFrom).slice(-5) : '00:00');
  const [basis, setBasis] = useState('');
  const [openedAt] = useState(() => Date.now());
  const save = useSettingsMutation((body: Parameters<typeof settingsWriters.addElchiTariff>[0]) => (editing ? settingsWriters.updateElchiTariff(editing.id, body) : settingsWriters.addElchiTariff(body)));

  const centerValue = parseSum(center);
  const perKgValue = parseSum(perKg);
  const extraValue = parseSum(extra);
  const weightValue = weight.trim() ? Number(weight.replace(',', '.')) : null;
  const at = date && time ? tashkentIso(date, time) : null;
  const past = at !== null && Date.parse(at) <= openedAt;
  const missing = [centerValue, perKgValue, extraValue].some((value) => value === null);
  const bad = (value: number | null) => value !== null && (Number.isNaN(value) || value <= 0);
  const weightBad = weightValue === null || Number.isNaN(weightValue) || weightValue <= 0 || Math.round(weightValue * 1000) % 100 !== 0;
  // BE-27 QA (backend 0f38b17): tarif qo'shish va tuzatishda izoh («Asos») majburiy, 3–500 belgi.
  const basisShort = basis.trim().length > 0 && basis.trim().length < 3;
  const basisMissing = basis.trim().length === 0;
  const ready = !missing && !bad(centerValue) && !bad(perKgValue) && !(extraValue !== null && Number.isNaN(extraValue)) && !weightBad && at !== null && !past && !basisShort && !basisMissing;

  const submit = () => {
    if (!ready || centerValue === null || perKgValue === null || extraValue === null || weightValue === null || !at) return;
    save.mutate({
      centerBase: centerValue,
      baseWeightGrams: Math.round(weightValue * 1000),
      perExtraKg: perKgValue,
      addressExtra: extraValue,
      effectiveFrom: at,
      comment: basis.trim(),
    }, {
      onSuccess: () => {
        onClose();
        notification.success({ title: t('pst.dv.tSaved'), description: t('pst.dv.tSavedText', { at: tashkentDateTime(at), current: tashkentDay(current.effectiveFrom) }), placement: layout === 'phone' ? 'top' : 'bottomRight', duration: 4 });
      },
    });
  };

  const money = (id: string, label: string, raw: string, setRaw: (value: string) => void, now: number, error: boolean) => (
    <div className={base.field}>
      <label htmlFor={id} className={base.fieldLabel}>{label}</label>
      <div className={base.inputWrap}>
        <input id={id} className={`${base.input} ${styles.inputSum}`} type="text" inputMode="numeric" autoComplete="off" placeholder={t('pst.dv.sumPlaceholder')} value={raw} onChange={(event) => setRaw(groupInput(event.target.value))} aria-invalid={error || undefined} aria-describedby={`${id}-hint`} disabled={save.isPending} />
        <span className={base.inputUnit} aria-hidden>{t('pst.unit.sum')}</span>
      </div>
      {error
        ? <p id={`${id}-hint`} className={base.error}><CircleX aria-hidden /><span>{t('pst.dv.tPositive')}</span></p>
        : <p id={`${id}-hint`} className={styles.fieldHint}>{t('pst.dv.nowSum', { value: formatMoney(now) })}</p>}
    </div>
  );

  return (
    <Dialog
      open
      title={editing ? t('pst.dv.tEditTitle') : t('pst.dv.tNewTitle')}
      description={t('pst.dv.tDialogDesc', { at: tashkentDay(current.effectiveFrom) })}
      icon={<Truck />}
      width={560}
      locked={save.isPending}
      onClose={onClose}
      testId="tariff-dialog"
      footer={(
        <>
          {missing ? <span className={styles.footHint}>{t('pst.dv.tMissing')}</span> : basisMissing ? <span className={styles.footHint}>{t('pst.dv.tBasisMissing')}</span> : null}
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!ready} saving={save.isPending} savingLabel={t('fs.dlg.saving')} shortcut={false}>{t('pst.dv.tSave')}</DialogPrimary>
        </>
      )}
    >
      <div className={base.dialogBody}>
        {save.error ? <SaveError error={save.error} /> : null}
        <div className={styles.fields2Gap14}>
          {money('tariff-center', t('pst.dv.tCenterBase'), center, setCenter, current.centerBase, bad(centerValue))}
          <div className={base.field}>
            <label htmlFor="tariff-weight" className={base.fieldLabel}>{t('pst.dv.tWeight')}</label>
            <div className={base.inputWrap}>
              <input id="tariff-weight" className={base.input} type="text" inputMode="decimal" autoComplete="off" value={weight} onChange={(event) => setWeight(event.target.value)} aria-invalid={weightBad || undefined} disabled={save.isPending} />
              <span className={base.inputUnit} aria-hidden>{t('pst.dv.kg')}</span>
            </div>
            {weightBad
              ? <p className={base.error}><CircleX aria-hidden /><span>{t('pst.dv.tWeightError')}</span></p>
              : <p className={styles.fieldHint}>{t('pst.dv.nowKg', { kg: kgText(current.baseWeightGrams) })}</p>}
          </div>
          {money('tariff-per-kg', t('pst.t.perKg'), perKg, setPerKg, current.perExtraKg, bad(perKgValue))}
          {money('tariff-address', t('pst.t.address'), extra, setExtra, current.addressExtra, extraValue !== null && Number.isNaN(extraValue))}
        </div>
        <div className={styles.fields2}>
          <div className={base.field}>
            <label htmlFor="tariff-date" className={base.fieldLabel}>{t('pst.dv.tDate')}</label>
            <DateInput id="tariff-date" value={date} onChange={setDate} min={tashkentDate()} status={past ? 'error' : undefined} disabled={save.isPending} />
          </div>
          <div className={base.field}>
            <label htmlFor="tariff-time" className={base.fieldLabel}>{t('fs.dlg.time')}</label>
            <TimeSelect id="tariff-time" value={time} onChange={setTime} disabled={save.isPending} />
          </div>
          {past ? <p className={`${base.error} ${styles.span2}`} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.past')}</span></p> : null}
        </div>
        <div className={base.field}>
          <div className={base.commentHead}>
            <label htmlFor="tariff-basis" className={base.commentLabel}>{t('pst.dv.tBasis')}</label>
            <span className={base.commentHint}>{t('pst.dv.required')}</span>
          </div>
          <input id="tariff-basis" className={styles.textInput} type="text" placeholder={t('pst.dv.tBasisPlaceholder')} value={basis} maxLength={500} onChange={(event) => setBasis(event.target.value)} disabled={save.isPending} aria-invalid={basisShort || undefined} aria-required />
          {basisShort ? <p className={base.error}><CircleX aria-hidden /><span>{t('pst.err.comment')}</span></p> : null}
        </div>
        <div className={styles.infoNote} role="note">
          <Info aria-hidden />
          <div>
            <p className={styles.infoTitle}>{t('pst.dv.tTodayTitle')}</p>
            <p className={styles.infoText}>{t('pst.dv.tTodayText', { current: tashkentDay(current.effectiveFrom), at: at ? tashkentDateTime(at) : '—' })}</p>
          </div>
        </div>
        <p className={styles.confirmNote}>{t('pst.dv.tCompare')}</p>
      </div>
    </Dialog>
  );
}

// ── Tarix va audit ──

/** Yozuv sarlavhasi va qiymat matni: «Global sukut · o‘zgardi», «Elchi tarifi · yangi tarif», «+4 000 so‘m». */
function useEntryText(tariff: ElchiTariffRow | null) {
  const { t } = useTranslation();
  const valueText = useValueText();
  const title = (entry: SettingHistoryEntry) => {
    const level = entry.level === 'tariff' ? t('pst.dv.tariff') : t('pst.dv.global');
    const kind = entry.cancellation ? t('pst.dv.kindCancelled') : entry.initial ? t('pst.dv.kindInitial') : entry.level === 'tariff' ? t('pst.dv.kindNewTariff') : t('pst.dv.kindChanged');
    return `${level} · ${kind}`;
  };
  const value = (spec: SettingSpec, number: number | null) => {
    if (number === null) return '—';
    if (spec.key === 'perExtraKg' || spec.key === 'addressExtra') return `+${formatMoney(number)} ${t('pst.unit.sum')}`;
    return valueText(spec, number);
  };
  // «Markazgacha, 3 kg gacha» — amaldagi tarifning bazaviy og'irligi bilan.
  const label = (spec: SettingSpec) => (spec.key === 'centerBase' && tariff ? t('pst.dv.tCenter', { kg: kgText(tariff.baseWeightGrams) }) : t(spec.label));
  return { title, value, label };
}

function DeliveryHistory({ level, entries, tariff, onLevel, onClose }: {
  level: Level | null;
  entries: SettingHistoryEntry[];
  tariff: ElchiTariffRow | null;
  onLevel: (level: Level) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const format = useEntryText(tariff);
  const tariffSince = tariff?.effectiveFrom ?? null;
  const tariffOnly = level === 'tariff';
  const shown = level === null ? [] : entries.filter((entry) => level === 'all' || entry.level === level);
  const count = t('pst.dv.histCount', { count: shown.length, scheduled: shown.filter((entry) => entry.scheduled).length });
  const toolbar = (
    <>
      <span className={styles.histCount}>{count}</span>
      {tariffOnly ? (
        tariffSince ? <span className={`${styles.badgeOk} ${styles.pushRight}`}><CircleCheck aria-hidden />{t('pst.dv.activeSince', { at: tashkentDay(tariffSince) })}</span> : null
      ) : (
        <span className={styles.levelPick}>
          <label htmlFor="delivery-history-level">{t('pst.dv.levelPick')}</label>
          <select id="delivery-history-level" value={level ?? 'all'} onChange={(event) => onLevel(event.target.value as Level)}>
            <option value="all">{t('pst.dv.levelAll')}</option>
            <option value="global">{t('pst.dv.global')}</option>
            <option value="tariff">{t('pst.dv.tariff')}</option>
          </select>
          <ChevronDown aria-hidden />
        </span>
      )}
    </>
  );
  return (
    <SettingsHistoryDrawer
      open={level !== null}
      title={tariffOnly ? t('pst.dv.tariffHistory') : undefined}
      subtitle={tariffOnly ? t('pst.dv.tariffHistorySub') : t('pst.dv.historySub')}
      entries={shown}
      lines
      toolbar={toolbar}
      testId="delivery-history-list"
      footer={tariffOnly ? t('pst.dv.tariffHistoryFoot') : undefined}
      format={{ title: format.title, value: format.value, label: format.label }}
      onClose={onClose}
    />
  );
}

/** «Audit — yetkazish va tarif»: global sukut va tarif yozuvlari, kuchga kirish vaqti bilan (ADM-2). */
function AuditCard({ layout, entries, tariff, loading, error, retrying, onRetry }: {
  layout: SettingsLayout;
  entries: SettingHistoryEntry[];
  tariff: ElchiTariffRow | null;
  loading: boolean;
  /** Audit so'rovlaridan biri xato bergan — tarix to'liq emas, xato holati ko'rsatiladi. */
  error: unknown;
  retrying: boolean;
  onRetry: () => void;
}) {
  const { t } = useTranslation();
  const modeText = useModeText();
  const rows = entries.slice(0, 12);
  // Jadvalda summa birliksiz (dizayn): «Eshikkacha: 50 000 → 45 000», «Rejim: Qisman → Alohida».
  const short = (spec: SettingSpec, value: number | null) => {
    if (value === null) return '—';
    if (spec.unit === 'mode') return MODE_BY_CODE[value] ? modeText(MODE_BY_CODE[value]) : '—';
    return `${spec.key === 'perExtraKg' || spec.key === 'addressExtra' ? '+' : ''}${formatMoney(value)}`;
  };
  const changeText = (entry: SettingHistoryEntry) => {
    const prefix = entry.initial ? t('pst.dv.auditInitial') : entry.cancellation ? t('pst.dv.auditCancelled') : entry.level === 'tariff' ? t('pst.dv.auditNewTariff') : '';
    if (entry.level === 'tariff') {
      const pick = (key: string) => {
        const change = entry.changes.find((item) => item.spec.key === key);
        return change ? (entry.cancellation ? change.before : change.after) : null;
      };
      const kg = kgText(tariff?.baseWeightGrams ?? SAMPLE.weightGrams);
      return `${prefix}${t('pst.dv.auditTariff', { center: formatMoney(pick('centerBase') ?? 0), kg, perKg: formatMoney(pick('perExtraKg') ?? 0), address: formatMoney(pick('addressExtra') ?? 0) })}`;
    }
    const parts = entry.changes
      .filter((change) => entry.initial || entry.cancellation || change.before !== change.after)
      .map((change) => (entry.initial || entry.cancellation
        ? `${t(change.spec.label).toLowerCase()} ${short(change.spec, entry.initial ? change.after : change.before)}`
        : `${t(change.spec.label)}: ${short(change.spec, change.before)} → ${short(change.spec, change.after)}`));
    return `${prefix}${parts.join(' · ')}`;
  };
  const at = (entry: SettingHistoryEntry) => (entry.level === 'tariff' && !entry.scheduled && !entry.cancellation ? tashkentDay(entry.effectiveFrom) : tashkentDateTime(entry.effectiveFrom).replace(',', ''));
  const badge = (entry: SettingHistoryEntry) => (entry.scheduled ? <span className={base.badgeEdit}><CalendarClock aria-hidden />{t('fs.hist.scheduled')}</span> : null);
  const levelName = (entry: SettingHistoryEntry) => (entry.level === 'tariff' ? t('pst.dv.tariff') : t('pst.dv.global'));

  let body: ReactNode;
  if (error) body = <LoadError error={error} retrying={retrying} onRetry={onRetry} title={t('pst.dv.auditError')} text={t('pst.dv.auditErrorText')} />;
  else if (loading && rows.length === 0) body = <LoadingRow />;
  else if (rows.length === 0) body = <p className={styles.smallNote}>{t('pst.hist.empty')}</p>;
  else if (layout === 'phone') {
    body = (
      <ul className={styles.auditList} aria-label={t('pst.dv.auditCaption')} data-testid="delivery-audit-rows">
        {rows.map((entry) => (
          <li key={entry.id} className={styles.auditItem}>
            <span className={styles.auditItemHead}><span className={styles.auditLevel}>{levelName(entry)}</span>{badge(entry)}</span>
            <span className={styles.auditChange}>{changeText(entry)}</span>
            <span className={styles.auditMeta}>
              <span>{tashkentDateTime(entry.createdAt).replace(',', '')} · {shortOptionalName(entry.actorName) ?? '—'}</span>
              <span>{t('pst.dv.effectiveShort')} <strong>{at(entry)}</strong></span>
            </span>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.tableBox}>
        <table className={`${styles.table} ${styles.auditTable}`} data-testid="delivery-audit-rows">
          <caption className={base.srOnly}>{t('pst.dv.auditCaption')}</caption>
          <thead>
            <tr>
              <th scope="col" className={styles.w150}>{t('pst.dv.colWho')}</th>
              <th scope="col" className={styles.w150}>{t('pst.dv.level')}</th>
              <th scope="col">{t('pst.dv.colChange')}</th>
              <th scope="col" className={`${styles.right} ${styles.w160}`}>{t('pst.dv.effective')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((entry) => (
              <tr key={entry.id}>
                <td className={styles.num}>{tashkentDateTime(entry.createdAt).replace(',', '')}<span className={styles.cellSub}>{shortOptionalName(entry.actorName) ?? '—'}</span></td>
                <td className={styles.strong}>{levelName(entry)}</td>
                <td className={styles.num}>{changeText(entry)}</td>
                <td className={`${styles.num} ${styles.right}`}><span className={styles.whenCell}>{at(entry)}{badge(entry)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} data-layout={layout} data-gap="14" aria-labelledby="delivery-audit-title" data-testid="delivery-audit">
      <div className={base.head}>
        <div className={styles.headText}>
          <h2 id="delivery-audit-title" className={base.title}>{t('pst.dv.auditTitle')}</h2>
          <p className={base.desc}>{t('pst.dv.auditDesc')}</p>
        </div>
        <Link to="/admin/audit-logs" className={styles.textLink}>{t('pst.hist.openAudit')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
    </section>
  );
}

