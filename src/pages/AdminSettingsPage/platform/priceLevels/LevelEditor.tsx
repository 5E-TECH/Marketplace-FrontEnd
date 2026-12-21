import { App } from 'antd';
import { CircleCheck, CircleX, Lock, Save, TriangleAlert } from 'lucide-react';
import { useState, type Ref } from 'react';
import type { DeliveryMode } from '../../../../features/adminProducts/model/adminProductTypes';
import type { PolicyScheduledChange, PolicyValues } from '../../../../features/categories/api/categoryPolicyApi';
import { tashkentIso } from '../../../../features/fraudSettings/lib/fraudRules';
import { useSaveLevelMutation, type LevelUpdate } from '../../../../features/priceLevels/api/priceLevelsApi';
import {
  checkDraft,
  draftBody,
  hasOwn,
  levelKeys,
  levelView,
  resolveLevel,
  type LevelError,
  type LevelKey,
  type TariffInput,
} from '../../../../features/priceLevels/lib/levelRules';
import type { TranslationKey } from '../../../../shared/i18n/translations';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { addDays, tashkentDate, tashkentDateTime } from '../../../../shared/lib/tashkentTime';
import { DateInput } from '../../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../../shared/ui/MoneyText/formatMoney';
import { TimeSelect } from '../../../../shared/ui/TimeSelect/TimeSelect';
import { Delta } from '../../components/FraudBits';
import type { SettingsLayout } from '../../components/FraudSection';
import { SaveError } from '../../components/FraudSaveDialog';
import base from '../../components/FraudSection.module.css';
import { SplitBar } from '../DeliverySettingsPage';
import { useModeText } from '../useModeText';
import styles from '../Delivery.module.css';
import { groupInput } from '../settingsText';
import { sourceText } from './levelText';
import own from './PriceLevels.module.css';

const MODES: readonly DeliveryMode[] = ['SEPARATE', 'PARTIAL', 'FREE'];
type Kind = 'CATEGORY' | 'PRODUCT';
type Translate = ReturnType<typeof useTranslation>['t'];

/** Kategoriyadagi mahsulot (tahrir panelidagi «Mahsulotlarda» ro'yxati). */
export interface AffectedProduct {
  id: string;
  name: string;
  own: Partial<PolicyValues> | null;
  weightGrams: number;
}

/** Tahrirlanadigan daraja: kategoriya yoki mahsulot. */
export interface LevelTarget {
  kind: Kind;
  id: string;
  name: string;
  /** «4 mahsulot» yoki «0.3 kg · Elektronika». */
  meta: string;
  own: Partial<PolicyValues> | null;
  /** Mahsulotning kategoriya qatlami (kategoriyada — `null`). */
  category: Partial<PolicyValues> | null;
  categoryName: string | null;
  weightGrams: number;
  /** Rejalashtirilgan o'zgarishlar; `null` — server rejalashtirishni bilmaydi (taklif). */
  scheduled: PolicyScheduledChange[] | null;
  updatedAt: string | null;
  products?: AffectedProduct[];
}

const valueOf = (values: Partial<PolicyValues> | null, key: LevelKey) => values?.[key] ?? null;
const initialOf = (target: LevelTarget): PolicyValues => ({
  markupCapPercent: target.kind === 'PRODUCT' ? null : valueOf(target.own, 'markupCapPercent') as number | null,
  deliveryMode: valueOf(target.own, 'deliveryMode') as DeliveryMode | null,
  visibleCenter: valueOf(target.own, 'visibleCenter') as number | null,
  visibleAddress: valueOf(target.own, 'visibleAddress') as number | null,
});
const moneyText = (value: number | null) => (value === null ? '' : groupInput(String(value)));
const parseSum = (raw: string): number | null => {
  const digits = raw.replace(/\s/g, '');
  if (!digits) return null;
  return /^\d+$/.test(digits) ? Number(digits) : Number.NaN;
};
const parsePercent = (raw: string): number | null => (raw.trim() === '' ? null : Number(raw.replace(',', '.')));

/**
 * Daraja sozlamasini tahrirlash (admin-yetkazish «Tahrirlash — kategoriya sozlamasi» naqshi): rejim, ko'rinadigan
 * summalar (bo'sh — yuqoridan), ustama (kategoriyada), izoh, kuchga kirish vaqti, «Merosga qaytarish». Tekshiruv —
 * backend qoidasi (tarifdan oshmaydi, qisman rejimda eshikkacha = markazgacha + eshik qo'shimchasi); server xatosi
 * tasdiq oynasida o'zgarishsiz ko'rinadi.
 */
export function LevelEditor({ ref, target, global, tariff, canEdit, layout, variant, onClose }: {
  ref?: Ref<HTMLElement>;
  target: LevelTarget;
  global: PolicyValues;
  tariff: TariffInput | null;
  canEdit: boolean;
  layout: SettingsLayout;
  /** `panel` — sahifa ustunidagi karta; `dialog` — oyna ichida (sarlavhasiz). */
  variant: 'panel' | 'dialog';
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const modeText = useModeText();
  const save = useSaveLevelMutation();
  const [initial] = useState(() => initialOf(target));
  const [mode, setMode] = useState<DeliveryMode | null>(initial.deliveryMode);
  const [center, setCenter] = useState(moneyText(initial.visibleCenter));
  const [address, setAddress] = useState(moneyText(initial.visibleAddress));
  const [markup, setMarkup] = useState(initial.markupCapPercent === null ? '' : String(initial.markupCapPercent));
  const [comment, setComment] = useState('');
  const [later, setLater] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>('00:00');
  const [confirming, setConfirming] = useState(false);
  const [openedAt] = useState(() => Date.now());
  const canSchedule = Array.isArray(target.scheduled);
  const locked = !canEdit || save.isPending;
  const isCategory = target.kind === 'CATEGORY';

  const centerValue = parseSum(center);
  const addressValue = parseSum(address);
  const markupValue = isCategory ? parsePercent(markup) : null;
  const bad = (value: number | null) => value !== null && Number.isNaN(value);
  const draft: PolicyValues = {
    markupCapPercent: bad(markupValue) ? null : markupValue,
    deliveryMode: mode,
    visibleCenter: bad(centerValue) ? null : centerValue,
    visibleAddress: bad(addressValue) ? null : addressValue,
  };
  const upper = resolveLevel(global, target.category, null, target.kind);
  const resolved = resolveLevel(global, target.category, draft, target.kind);
  const partial = resolved.deliveryMode.value === 'PARTIAL';
  const body = draftBody(initial, draft, target.kind, partial);
  const check = tariff ? checkDraft({ draft, global, category: target.category, kind: target.kind, tariff, weightGrams: target.weightGrams, sendsAddress: body.visibleAddress !== undefined }) : null;
  const errorText = (error: LevelError | null, limit: number, expected: number | null): string | null => {
    if (error === 'overCenter' || error === 'overAddress') return t('pst.dv.errOver', { limit: formatMoney(limit) });
    if (error === 'partialAddress' && expected !== null) return t('pst.dv.errPartial', { expected: formatMoney(expected) });
    if (error === 'markupRange') return t('plv.err.markup');
    return null;
  };
  const centerError = bad(centerValue) ? t('pst.err.number') : check ? errorText(check.center, check.tariffCenter, null) : null;
  const addressError = bad(addressValue) ? t('pst.err.number') : check ? errorText(check.address, check.tariffAddress, check.expectedAddress) : null;
  const markupError = bad(markupValue) ? t('pst.err.number') : check ? errorText(check.markup, 0, null) : null;
  const trimmed = comment.trim();
  const commentError = trimmed.length > 0 && trimmed.length < 3 ? t('pst.err.comment') : null;
  // Izoh majburiy (backend `PricePolicyDto` / `ProductPricePolicyDto`: `comment` 3–500; izohsiz — 400).
  const commentMissing = trimmed.length < 3;
  const errors = [centerError, addressError, markupError, commentError].filter(Boolean).length;
  const at = later && date && time ? tashkentIso(date, time) : null;
  const past = at !== null && Date.parse(at) <= openedAt;
  const changed = Object.keys(body) as LevelKey[];
  const blocked = !tariff || errors > 0 || changed.length === 0 || commentMissing || (later && (at === null || past));

  const view = tariff ? levelView(resolved, draft, tariff, target.weightGrams) : null;
  // Ko'rinadigan summa kamaysa — farqi (yashirilgan qism) tovar narxiga qo'shiladi; tasdiqlangan narx qizilga tushsa
  // backend uni joriy hisoblamaydi va offer sotuvchilardan yashiriladi (`isApprovalCurrent`, `isOfferVisible`).
  const before = tariff ? levelView(resolveLevel(global, target.category, initial, target.kind), initial, tariff, target.weightGrams) : null;
  const hiddenGrows = view !== null && before !== null && (view.center.value < before.center.value || view.address.value < before.address.value);
  const inheritedText = (key: LevelKey): string => {
    const field = upper[key];
    const text = key === 'deliveryMode' ? modeText(field.value as DeliveryMode) : key === 'markupCapPercent' ? `${String(field.value)}%` : `${formatMoney(field.value as number)} ${t('pst.unit.sum')}`;
    return t('plv.inheritValue', { value: text, from: sourceText(t, field.source, target.categoryName) });
  };
  const show = (key: LevelKey, value: PolicyValues[LevelKey]) => {
    if (value === null) return inheritedText(key);
    if (key === 'deliveryMode') return modeText(value as DeliveryMode);
    if (key === 'markupCapPercent') return `${String(value)}%`;
    return `${formatMoney(value as number)} ${t('pst.unit.sum')}`;
  };
  const label = (key: LevelKey) => t(`plv.field.${key}` as TranslationKey);
  const summary = changed.map((key) => `${label(key).toLowerCase()} ${show(key, draft[key])}`).join(', ');

  const resetAll = () => {
    setMode(null);
    setCenter('');
    setAddress('');
    setMarkup('');
  };

  const submit = () => {
    const payload: LevelUpdate = { ...body, comment: trimmed };
    if (at) payload.effectiveFrom = at;
    save.mutate({ kind: target.kind, id: target.id, body: payload }, {
      onSuccess: () => {
        setConfirming(false);
        onClose();
        notification.success({
          title: t('pst.dv.saved'),
          description: t('plv.savedText', { name: target.name, change: summary, when: at ? t('pst.dv.fromAt', { at: tashkentDateTime(at) }) : t('pst.dv.immediately').toLowerCase() }),
          placement: layout === 'phone' ? 'top' : 'bottomRight',
          duration: 4,
        });
      },
    });
  };

  const fieldHint = (key: 'visibleCenter' | 'visibleAddress', limit: number) => {
    const ownValue = draft[key];
    return ownValue === null
      ? t('plv.hint.empty', { from: sourceText(t, upper[key].source, target.categoryName), limit: formatMoney(limit) })
      : t('plv.hint.own', { value: inheritedText(key), limit: formatMoney(limit) });
  };

  const resetLink = (key: LevelKey, onReset: () => void, testId: string) => (draft[key] !== null && canEdit ? (
    <button type="button" className={own.resetLink} onClick={onReset} disabled={locked} data-testid={testId}>{t('plv.reset')}</button>
  ) : null);

  const moneyField = (key: 'visibleCenter' | 'visibleAddress', id: string, raw: string, setRaw: (value: string) => void, error: string | null, limit: number) => (
    <div className={base.field}>
      <div className={own.fieldHead}>
        <label htmlFor={id} className={base.fieldLabel}>{t(key === 'visibleCenter' ? 'pst.dv.center' : 'pst.dv.address')}</label>
        {resetLink(key, () => setRaw(''), `${id}-reset`)}
      </div>
      <div className={base.inputWrap}>
        <input
          id={id}
          className={`${base.input} ${styles.inputSum}`}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={raw}
          placeholder={formatMoney(upper[key].value)}
          disabled={locked}
          onChange={(event) => setRaw(groupInput(event.target.value).replace(/\./g, ''))}
          aria-invalid={error ? true : undefined}
          aria-describedby={`${id}-hint`}
        />
        <span className={base.inputUnit} aria-hidden>{t('pst.unit.sum')}</span>
      </div>
      {error
        ? <p id={`${id}-hint`} className={base.error}><CircleX aria-hidden /><span>{error}</span></p>
        : <p id={`${id}-hint`} className={styles.fieldHint}>{fieldHint(key, limit)}</p>}
    </div>
  );

  const prefix = `level-${target.kind.toLowerCase()}`;
  const affected = (target.products ?? []).map((product) => {
    if (!tariff) return null;
    const productView = levelView(resolveLevel(global, draft, product.own, 'PRODUCT'), product.own, tariff, product.weightGrams);
    const ownMode = product.own?.deliveryMode ?? null;
    const note = ownMode
      ? t('plv.affectedOwn', { mode: modeText(ownMode).toLowerCase() })
      : t('plv.affectedLine', { center: formatMoney(productView.center.value), address: formatMoney(productView.address.value) });
    return { id: product.id, name: product.name, note };
  }).filter((item): item is { id: string; name: string; note: string } => item !== null);

  const content = (
    <>
      <div>
        <p className={styles.panelName}>{target.name} <span className={styles.subMuted}>— {target.meta}</span></p>
        <p className={base.desc}>{ownSummary(t, initial, target)}</p>
        {target.updatedAt ? (
          <div className={styles.panelMeta}>
            <span className={styles.badgeOk}><CircleCheck aria-hidden />{t('pst.dv.active')}</span>
            <span className={styles.metaText}>{t('plv.updated', { at: tashkentDateTime(target.updatedAt) })}</span>
          </div>
        ) : null}
      </div>
      {!canEdit ? (
        <p className={own.lockNote} data-testid="level-locked"><Lock aria-hidden /><span>{t(isCategory ? 'plv.lockCategory' : 'plv.lockProduct')}</span></p>
      ) : null}
      {!tariff ? <p className={own.lockNote}><CircleX aria-hidden /><span>{t('pst.dv.noTariff')}</span></p> : null}
      <div>
        <div className={own.fieldHead}>
          <p id={`${prefix}-mode-label`} className={styles.groupLabel}>{t('pst.mode')}</p>
          {resetLink('deliveryMode', () => setMode(null), `${prefix}-mode-reset`)}
        </div>
        <div role="radiogroup" aria-labelledby={`${prefix}-mode-label`} className={base.segment} data-testid="level-mode">
          {MODES.map((item) => (
            <button key={item} type="button" role="radio" aria-checked={resolved.deliveryMode.value === item} className={base.segmentItem} onClick={() => setMode(item)} disabled={locked}>{modeText(item)}</button>
          ))}
        </div>
        <p className={styles.fieldHint}>{mode === null ? sourceText(t, upper.deliveryMode.source, target.categoryName) : t('plv.src.ownMode')}</p>
      </div>
      {view ? (
        <div className={styles.fields2}>
          {moneyField('visibleCenter', `${prefix}-center`, center, setCenter, centerError, view.tariffCenter)}
          {moneyField('visibleAddress', `${prefix}-address`, address, setAddress, addressError, view.tariffAddress)}
        </div>
      ) : null}
      {view && resolved.deliveryMode.value !== 'PARTIAL' ? <p className={styles.smallNote}>{t(resolved.deliveryMode.value === 'SEPARATE' ? 'plv.separateNote' : 'plv.freeNote')}</p> : null}
      {view ? (
        errors > 0 && (centerError || addressError) ? (
          <span className={styles.checkBad} data-testid="level-check"><CircleX aria-hidden /><span>{centerError ?? addressError}</span></span>
        ) : (
          <span className={styles.checkOk} data-testid="level-check"><CircleCheck aria-hidden /><span>{t('pst.dv.checkOk')}</span></span>
        )
      ) : null}
      {view && partial ? (
        <div data-testid="level-split">
          <SplitBar label={t('pst.dv.address')} visible={view.address.value} hidden={Math.max(0, view.tariffAddress - view.address.value)} hiddenLabel={t('pst.dv.hiddenPart')} />
        </div>
      ) : null}
      {isCategory ? (
        <div className={base.field}>
          <div className={own.fieldHead}>
            <label htmlFor={`${prefix}-markup`} className={base.fieldLabel}>{t('plv.field.markupCapPercent')}</label>
            {resetLink('markupCapPercent', () => setMarkup(''), `${prefix}-markup-reset`)}
          </div>
          <div className={base.inputWrap}>
            <input
              id={`${prefix}-markup`}
              className={`${base.input} ${styles.inputSum}`}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={markup}
              placeholder={String(upper.markupCapPercent.value)}
              disabled={locked}
              onChange={(event) => setMarkup(event.target.value.replace(/[^\d.,]/g, ''))}
              aria-invalid={markupError ? true : undefined}
              aria-describedby={`${prefix}-markup-hint`}
            />
            <span className={base.inputUnit} aria-hidden>%</span>
          </div>
          {markupError
            ? <p id={`${prefix}-markup-hint`} className={base.error}><CircleX aria-hidden /><span>{markupError}</span></p>
            : <p id={`${prefix}-markup-hint`} className={styles.fieldHint}>{draft.markupCapPercent === null ? t('plv.markupEmpty', { value: String(upper.markupCapPercent.value) }) : t('plv.markupOwn', { value: String(upper.markupCapPercent.value) })}</p>}
        </div>
      ) : (
        <p className={own.readRow} data-testid="level-markup-readonly">
          <span>{t('plv.markupProduct', { from: sourceText(t, resolved.markupCapPercent.source, target.categoryName) })}</span>
          <strong>{String(resolved.markupCapPercent.value)}%</strong>
        </p>
      )}
      {target.products ? (
        <div>
          <p className={styles.groupLabel}>{t('plv.affected')}</p>
          {affected.length ? (
            <ul className={own.affected} data-testid="level-affected">
              {affected.slice(0, 6).map((item) => <li key={item.id}><span>{item.name}</span><span>{item.note}</span></li>)}
            </ul>
          ) : <p className={styles.smallNote}>{t('plv.affectedNone')}</p>}
          {affected.length > 6 ? <p className={styles.smallNote}>{t('plv.affectedMore', { count: affected.length - 6 })}</p> : null}
        </div>
      ) : null}
      {canEdit ? (
        <>
          <div className={base.field}>
            <label htmlFor={`${prefix}-comment`} className={base.fieldLabel}>{t('plv.comment')}</label>
            <textarea
              id={`${prefix}-comment`}
              className={own.textarea}
              value={comment}
              maxLength={500}
              placeholder={t('plv.commentPlaceholder')}
              disabled={locked}
              onChange={(event) => setComment(event.target.value)}
              aria-required
              aria-invalid={commentError ? true : undefined}
              aria-describedby={`${prefix}-comment-hint`}
            />
            {commentError
              ? <p id={`${prefix}-comment-hint`} className={base.error}><CircleX aria-hidden /><span>{commentError}</span></p>
              : <p id={`${prefix}-comment-hint`} className={styles.fieldHint}>{t('plv.commentHint')}</p>}
          </div>
          <fieldset className={styles.whenSet}>
            <legend className={styles.whenLegend}>{t('pst.dv.when')}</legend>
            <div className={styles.radios}>
              <label className={styles.radio}>
                <input type="radio" name={`${prefix}-when`} checked={!later} onChange={() => setLater(false)} disabled={locked} />
                <span>{t('pst.dv.whenNow')}</span>
              </label>
              <label className={styles.radio} data-disabled={!canSchedule || undefined}>
                <input
                  type="radio"
                  name={`${prefix}-when`}
                  checked={later}
                  onChange={() => { setLater(true); if (!date) setDate(addDays(tashkentDate(), 1)); }}
                  disabled={locked || !canSchedule}
                  data-testid="level-when-later"
                />
                <span>{t('pst.dv.whenLater')}</span>
              </label>
            </div>
            {canSchedule ? null : <p className={styles.fieldHint} data-testid="level-no-schedule">{t('pst.dlg.noSchedule')}</p>}
            {later ? (
              <div className={styles.fields2Top}>
                <div className={base.field}>
                  <label htmlFor={`${prefix}-date`} className={base.fieldLabel}>{t('fs.dlg.date')}</label>
                  <DateInput id={`${prefix}-date`} value={date} onChange={setDate} min={tashkentDate()} status={past ? 'error' : undefined} />
                </div>
                <div className={base.field}>
                  <label htmlFor={`${prefix}-time`} className={base.fieldLabel}>{t('fs.dlg.time')}</label>
                  <TimeSelect id={`${prefix}-time`} value={time} onChange={setTime} />
                </div>
                {past ? <p className={`${base.error} ${styles.span2}`} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.past')}</span></p> : null}
              </div>
            ) : null}
          </fieldset>
          {changed.length > 0 && errors === 0 ? (
            <div className={styles.changeBox} data-testid="level-change">
              <p className={styles.changeTitle}>{t('pst.dv.change')}</p>
              {changed.map((key) => (
                <p key={key} className={styles.changeLine}>
                  <span className={styles.changeLabel}>{label(key)}:</span>
                  <Delta before={show(key, initial[key])} after={show(key, draft[key])} />
                </p>
              ))}
              <p className={styles.changeWhen}>{at ? t('pst.dv.fromAt', { at: tashkentDateTime(at) }) : t('pst.dv.immediately')}</p>
            </div>
          ) : null}
          <p className={styles.smallNote}>{t('pst.dv.sealed')}</p>
          <div className={styles.panelActions}>
            <button type="button" className={`${base.button} ${base.primary} ${base.large}`} onClick={() => { save.reset(); setConfirming(true); }} disabled={blocked} data-testid="level-save">{t('fs.save')}</button>
            <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onClose}>{t('dialog.close')}</button>
          </div>
          {hasOwn(initial) ? (
            <button type="button" className={`${base.button} ${base.link}`} onClick={resetAll} disabled={locked || !levelKeys(target.kind).some((key) => draft[key] !== null)} data-testid="level-reset-all">
              {t('plv.resetAll')}
            </button>
          ) : null}
          <p className={styles.smallNote} data-testid="level-save-reason">
            {changed.length === 0 ? t('pst.dv.noChange') : errors > 0 ? t('fs.foot.errors', { count: errors }) : commentMissing ? t('plv.commentMissing') : t('pst.dv.confirmNote')}
          </p>
          <p className={styles.smallNote}>{t('pst.dv.auditNote')}</p>
        </>
      ) : (
        <div className={styles.panelActions}>
          <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onClose}>{t('dialog.close')}</button>
        </div>
      )}
    </>
  );

  return (
    <>
      {variant === 'panel' ? (
        <section ref={ref} className={styles.panel} data-layout={layout} aria-labelledby={`${prefix}-title`} data-testid="level-edit">
          <div className={styles.panelHead}>
            <h2 id={`${prefix}-title`} className={styles.panelTitle}>
              {t('pst.dv.edit')} <span className={styles.subMuted}>{t(isCategory ? 'plv.editCategory' : 'plv.editProduct')}</span>
            </h2>
          </div>
          <div className={styles.panelBody}>{content}</div>
        </section>
      ) : (
        <div className={styles.panelBody} data-testid="level-edit" style={{ padding: 0 }}>{content}</div>
      )}
      {confirming ? (
        <Dialog
          open
          title={t('plv.confirmTitle', { name: target.name })}
          description={t(isCategory ? 'plv.confirmCategory' : 'plv.confirmProduct')}
          icon={<Save />}
          locked={save.isPending}
          onClose={() => setConfirming(false)}
          testId="level-confirm"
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
              <div><dt>{t('pst.dv.level')}</dt><dd>{`${target.name} · ${t(isCategory ? 'plv.level.CATEGORY' : 'plv.level.PRODUCT')}`}</dd></div>
              {changed.map((key) => (
                <div key={key}><dt>{label(key)}</dt><dd><Delta before={show(key, initial[key])} after={show(key, draft[key])} /></dd></div>
              ))}
              <div><dt>{t('pst.dv.effectiveAt')}</dt><dd>{at ? tashkentDateTime(at) : t('pst.dv.immediately')}</dd></div>
              {view ? (
                <div>
                  <dt>{t('pst.dv.check')}</dt>
                  <dd><span className={styles.checkOk}><CircleCheck aria-hidden /><span>{t('pst.dv.checkLine', { center: formatMoney(view.center.value), tariffCenter: formatMoney(view.tariffCenter), address: formatMoney(view.address.value), tariffAddress: formatMoney(view.tariffAddress) })}</span></span></dd>
                </div>
              ) : null}
              {trimmed ? <div><dt>{t('plv.comment')}</dt><dd>{trimmed}</dd></div> : null}
            </dl>
            <div className={styles.impactBox}><p><strong>{t('pst.dv.impact')}</strong> {t(isCategory ? 'plv.impactCategory' : 'plv.impactProduct')}</p></div>
            {hiddenGrows ? <p className={own.hiddenWarn} data-testid="level-hidden-warn"><TriangleAlert aria-hidden />{t('plv.hiddenWarn')}</p> : null}
            <p className={styles.confirmNote}>{at ? t('pst.dv.confirmScheduled', { at: tashkentDateTime(at) }) : t('pst.dv.confirmAudit')}</p>
          </div>
        </Dialog>
      ) : null}
    </>
  );
}

/** «Eshikkacha shu kategoriyada yozilgan, qolgani global sukutdan.» */
function ownSummary(t: Translate, values: PolicyValues, target: LevelTarget): string {
  const keys = levelKeys(target.kind).filter((key) => values[key] !== null);
  const from = target.kind === 'PRODUCT' && target.categoryName ? t('plv.fromCategoryOrGlobal', { name: target.categoryName }) : t('plv.src.globalLong');
  if (!keys.length) return t('plv.allInherited', { from });
  const list = keys.map((key) => t(`plv.field.${key}` as TranslationKey).toLowerCase()).join(', ');
  return t(target.kind === 'PRODUCT' ? 'plv.ownSummaryProduct' : 'plv.ownSummaryCategory', { list: list.charAt(0).toLocaleUpperCase() + list.slice(1), from });
}
