import { App } from 'antd';
import { isAxiosError } from 'axios';
import { CircleAlert, Eye, Info, LoaderCircle, Lock, Repeat2, Send } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useUpsellCandidatesQuery } from '../../../features/adminProducts/api/adminProductsQueries';
import { useAdminCategoriesQuery } from '../../../features/categories/api/categoryQueries';
import type { Category } from '../../../features/categories/model/categoryTypes';
import { useCreateRepeatCampaignMutation, usePreviewRepeatCampaignMutation } from '../../../features/repeatPurchase/api/repeatPurchaseApi';
import {
  CAMPAIGN_LIMITS,
  IDLE_PRESETS,
  TTL_PRESETS,
  campaignFormErrors,
  emptyCampaignForm,
  sameCampaignInput,
  toCampaignInput,
  type CampaignFormError,
} from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import { percentNumber } from '../../../features/repeatPurchase/lib/repeatText';
import {
  REPEAT_CHANNELS,
  SEGMENT_SOURCES,
  type CampaignForm,
  type RepeatCampaign,
  type RepeatCampaignInput,
  type RepeatCampaignPreview,
  type RepeatCampaignSettings,
  type RepeatChannel,
} from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { Segmented } from '../../../features/repeatPurchase/ui/Segmented';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useNow } from '../../../shared/lib/useNow';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { SearchSelect } from '../../../shared/ui/SearchSelect/SearchSelect';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';

interface CampaignDialogProps {
  settings: RepeatCampaignSettings | null;
  onClose: () => void;
  onCreated: (campaign: RepeatCampaign) => void;
}

const DEFAULT_WINDOW = { from: '09:00', to: '18:00' };

/** Kategoriyalar daraxti → «Ota › Bola» nomli tekis ro'yxat. */
function categoryOptions(items: readonly Category[], prefix = ''): { value: string; label: string }[] {
  return items.flatMap((item) => {
    const label = prefix ? `${prefix} › ${item.name}` : item.name;
    return [{ value: item.id, label }, ...categoryOptions(item.children, label)];
  });
}

/** 409 javobi kodi (`PREVIEW_STALE`) — umumiy kodlar ro'yxatida yo'q, shuning uchun to'g'ridan-to'g'ri. */
const isConflict = (error: unknown) => isAxiosError(error) && error.response?.status === 409;

/**
 * Yangi kampaniya (admin-takroriy-xarid «yangi kampaniya»; «Ommaviy xabarlar» formasi naqshi): nomi, tovar, kimga
 * (shu tovar yoki kategoriya; oxirgi yetkazilgan sana; buyurtmasiz kunlar), kanallar, taklif muddati, yuborish vaqti.
 * Rozilik filtri qulflangan — o'chirib bo'lmaydi (BE-108: faqat rozilik berganlar). «Ko‘rib chiqish» — nechta mijozga
 * ketishi, chiqarilganlar va taklif narxi (serverdan); forma o'zgarsa namuna eskiradi. Yaratish — shu namuna tokeni bilan
 * (server 409 bersa — qayta ko'rib chiqish so'raladi).
 */
export function CampaignDialog({ settings, onClose, onCreated }: CampaignDialogProps) {
  const { t, language } = useTranslation();
  const { message } = App.useApp();
  const ids = useId();
  const now = useNow();
  const products = useUpsellCandidatesQuery(true);
  const categories = useAdminCategoriesQuery();
  const preview = usePreviewRepeatCampaignMutation();
  const create = useCreateRepeatCampaignMutation();
  const [form, setForm] = useState<CampaignForm>(() => emptyCampaignForm(settings));
  const [tried, setTried] = useState(false);
  const [result, setResult] = useState<{ input: RepeatCampaignInput; data: RepeatCampaignPreview } | null>(null);
  const [conflict, setConflict] = useState(false);

  const sendWindow = settings?.sendWindow ?? DEFAULT_WINDOW;
  const telegram = settings?.channels.TELEGRAM ?? false;
  const input = toCampaignInput(form);
  const errors = campaignFormErrors(form, now);
  const previewErrors = errors.filter((error) => error !== 'name');
  const stale = result !== null && !sameCampaignInput(result.input, input);
  const current = result && !stale ? result.data : null;
  const canCreate = Boolean(current?.offer && current.recipients > 0) && !errors.length;
  const update = (patch: Partial<CampaignForm>) => setForm((prev) => ({ ...prev, ...patch }));
  const show = (error: CampaignFormError) => tried && errors.includes(error);
  const sum = (value: number) => t('sfin.money', { amount: money(value) });
  const today = tashkentDate(now);

  const productOptions = useMemo(() => (products.data ?? []).map((item) => ({ value: String(item.id), label: item.name, description: `#${String(item.id)}` })), [products.data]);
  const categoryList = useMemo(() => categoryOptions(categories.data ?? []), [categories.data]);
  const ttlOptions = useMemo(() => {
    const values = new Set<number>([...TTL_PRESETS, settings?.offerTtlHours ?? CAMPAIGN_LIMITS.ttlDefault]);
    return [...values].sort((a, c) => a - c).map((hours) => ({ value: String(hours), label: t('rp.hours', { hours }) }));
  }, [settings?.offerTtlHours, t]);

  const runPreview = () => {
    setTried(true);
    setConflict(false);
    if (previewErrors.length) return;
    preview.mutate(input, {
      onSuccess: (data) => setResult({ input, data }),
      onError: () => setResult(null),
    });
  };

  const runCreate = () => {
    setTried(true);
    if (!result || !current || errors.length) return;
    const name = form.name.trim();
    create.mutate({ ...result.input, name, previewToken: current.previewToken }, {
      onSuccess: (campaign) => {
        void message.success(t('rp.form.created', { name: campaign.name }));
        onCreated(campaign);
      },
      onError: (error) => {
        if (isConflict(error)) {
          setResult(null);
          setConflict(true);
          create.reset();
        }
      },
    });
  };

  const toggleChannel = (channel: RepeatChannel) =>
    update({ channels: form.channels.includes(channel) ? form.channels.filter((item) => item !== channel) : [...form.channels, channel] });
  const fieldError = (visible: boolean, text: string) => (visible ? <p className={b.error} role="alert"><CircleAlert aria-hidden />{text}</p> : null);
  const name = form.name.trim();
  const busy = preview.isPending || create.isPending;

  return (
    <Dialog
      open
      title={t('rp.form.title')}
      description={t('rp.form.desc')}
      icon={<Repeat2 />}
      tone="action"
      width={720}
      locked={create.isPending}
      onClose={onClose}
      testId="repeat-campaign-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('rp.form.cancel')}</DialogCancel>
          <DialogPrimary onClick={runCreate} disabled={!canCreate || preview.isPending} saving={create.isPending} icon={<Send aria-hidden />} shortcut={false}>
            {current && current.recipients > 0 ? t('rp.form.createCount', { count: formatMoney(current.recipients) }) : t('rp.form.create')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.form}>
        <div className={b.field}>
          <div className={b.fieldHead}>
            <label htmlFor={`${ids}-name`} className={b.fieldLabel}>{t('rp.form.name')}</label>
            <span className={b.counter} data-over={name.length > CAMPAIGN_LIMITS.nameMax || undefined}>{t('rp.form.counter', { count: name.length, max: CAMPAIGN_LIMITS.nameMax })}</span>
          </div>
          <input
            id={`${ids}-name`}
            className={b.input}
            value={form.name}
            placeholder={t('rp.form.namePlaceholder')}
            onChange={(event) => update({ name: event.target.value })}
            aria-invalid={show('name') || undefined}
            data-testid="repeat-form-name"
          />
          {fieldError(show('name'), t('rp.form.nameError', { min: CAMPAIGN_LIMITS.nameMin, max: CAMPAIGN_LIMITS.nameMax }))}
        </div>

        <div className={b.field}>
          <label htmlFor={`${ids}-product`} className={b.fieldLabel}>{t('rp.form.product')}</label>
          <SearchSelect
            id={`${ids}-product`}
            value={form.productId || null}
            options={productOptions}
            onChange={(productId) => update({ productId })}
            placeholder={t('rp.form.productPlaceholder')}
            loading={products.isLoading}
            invalid={show('productId')}
            label={t('rp.form.product')}
            searchLabel={t('rp.form.productSearch')}
            listLabel={t('rp.form.productList')}
            emptyText={(query) => t('rp.form.productEmpty', { query })}
            searchable
          />
          {products.isError ? <p className={b.hint}>{t('rp.form.productLoadError')}</p> : null}
          {fieldError(show('productId'), t('rp.form.productError'))}
        </div>

        <div className={b.field}>
          <span id={`${ids}-audience`} className={b.fieldLabel}>{t('rp.form.audience')}</span>
          <Segmented
            label={t('rp.form.audience')}
            labelledBy={`${ids}-audience`}
            value={form.source}
            onChange={(source) => update({ source })}
            options={SEGMENT_SOURCES.map((value) => ({ value, label: t(`rp.seg.${value}`) }))}
            testId="repeat-form-source"
          />
        </div>

        {form.source === 'CATEGORY' ? (
          <div className={b.field}>
            <label htmlFor={`${ids}-category`} className={b.fieldLabel}>{t('rp.form.category')}</label>
            <SearchSelect
              id={`${ids}-category`}
              value={form.categoryId || null}
              options={categoryList}
              onChange={(categoryId) => update({ categoryId })}
              placeholder={t('rp.form.categoryPlaceholder')}
              loading={categories.isLoading}
              invalid={show('categoryId')}
              label={t('rp.form.category')}
              searchLabel={t('rp.form.categorySearch')}
              listLabel={t('rp.form.categoryList')}
              emptyText={(query) => t('rp.form.categoryEmpty', { query })}
              describedBy={`${ids}-category-hint`}
              searchable
            />
            {show('categoryId')
              ? fieldError(true, t('rp.form.categoryError'))
              : <p id={`${ids}-category-hint`} className={b.hint}>{t('rp.form.categoryHint')}</p>}
          </div>
        ) : null}

        <div className={b.field}>
          <span className={b.fieldLabel}>{t('rp.form.delivered')} <span>· {t('rp.form.optional')}</span></span>
          <div className={styles.row2}>
            <div className={b.field}>
              <label htmlFor={`${ids}-from`} className={b.hint}>{t('rp.form.from')}</label>
              <DateInput id={`${ids}-from`} value={form.deliveredFrom || null} onChange={(next) => update({ deliveredFrom: next ?? '' })} max={form.deliveredTo || today} status={show('range') ? 'error' : undefined} data-testid="repeat-form-from" />
            </div>
            <div className={b.field}>
              <label htmlFor={`${ids}-to`} className={b.hint}>{t('rp.form.to')}</label>
              <DateInput id={`${ids}-to`} value={form.deliveredTo || null} onChange={(next) => update({ deliveredTo: next ?? '' })} min={form.deliveredFrom || undefined} max={today} status={show('range') ? 'error' : undefined} data-testid="repeat-form-to" />
            </div>
          </div>
          {fieldError(show('range'), t('rp.form.rangeError'))}
        </div>

        <div className={b.field}>
          <label htmlFor={`${ids}-idle`} className={b.fieldLabel}>{t('rp.form.idle')}</label>
          <div className={styles.idleRow}>
            <span className={styles.idleInput}>
              <input
                id={`${ids}-idle`}
                className={b.input}
                inputMode="numeric"
                value={form.idleDays}
                onChange={(event) => update({ idleDays: event.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
                aria-invalid={show('idleDays') || undefined}
                aria-describedby={`${ids}-idle-hint`}
                data-testid="repeat-form-idle"
              />
              <span className={styles.idleSuffix} aria-hidden>{t('rp.form.idleSuffix')}</span>
            </span>
            {IDLE_PRESETS.map((days) => (
              <button key={days} type="button" className={b.preset} aria-pressed={form.idleDays === String(days)} onClick={() => update({ idleDays: String(days) })}>
                {t('rp.form.idlePreset', { days })}
              </button>
            ))}
          </div>
          {show('idleDays')
            ? fieldError(true, t('rp.form.idleError', { max: CAMPAIGN_LIMITS.idleMax }))
            : <p id={`${ids}-idle-hint`} className={b.hint}>{t('rp.form.idleHint')}</p>}
        </div>

        <div className={b.field}>
          <span id={`${ids}-channels`} className={b.fieldLabel}>{t('rp.form.channels')}</span>
          <div className={styles.row2} role="group" aria-labelledby={`${ids}-channels`}>
            {REPEAT_CHANNELS.map((channel) => {
              const off = channel === 'TELEGRAM' && !telegram;
              const checked = form.channels.includes(channel);
              const hint = channel === 'SMS' ? t('rp.channel.SMSHint', sendWindow) : off ? t('rp.channel.TELEGRAMOff') : t('rp.channel.TELEGRAMHint');
              return (
                <label key={channel} className={b.channel} data-checked={checked || undefined} data-locked={off || undefined}>
                  <input type="checkbox" checked={checked} disabled={off} onChange={() => toggleChannel(channel)} aria-describedby={`${ids}-ch-${channel}`} data-testid={`repeat-form-channel-${channel}`} />
                  <span className={b.channelText}>
                    <span className={b.channelName}>{t(`rp.channel.${channel}`)}</span>
                    <span id={`${ids}-ch-${channel}`} className={b.channelHint}>{hint}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {fieldError(show('channels'), t('rp.form.channelsError'))}
        </div>

        <div className={b.field}>
          <span id={`${ids}-ttl`} className={b.fieldLabel}>{t('rp.form.ttl')}</span>
          <Segmented label={t('rp.form.ttl')} labelledBy={`${ids}-ttl`} value={form.offerTtlHours} onChange={(offerTtlHours) => update({ offerTtlHours })} options={ttlOptions} testId="repeat-form-ttl" />
          {show('offerTtlHours')
            ? fieldError(true, t('rp.form.ttlError', { min: CAMPAIGN_LIMITS.ttlMin, max: CAMPAIGN_LIMITS.ttlMax }))
            : <p className={b.hint}>{t('rp.form.ttlHint')}</p>}
        </div>

        <div className={b.field}>
          <span id={`${ids}-when`} className={b.fieldLabel}>{t('rp.form.when')}</span>
          <Segmented
            label={t('rp.form.when')}
            labelledBy={`${ids}-when`}
            value={form.when}
            onChange={(when) => update({ when, sendDay: when === 'later' && !form.sendDay ? addDays(today, 1) : form.sendDay })}
            options={[{ value: 'now', label: t('rp.form.now') }, { value: 'later', label: t('rp.form.later') }]}
            testId="repeat-form-when"
          />
          {form.when === 'later' ? (
            <div className={styles.row2}>
              <div className={b.field}>
                <label htmlFor={`${ids}-day`} className={b.hint}>{t('rp.form.day')}</label>
                <DateInput id={`${ids}-day`} value={form.sendDay || null} onChange={(next) => update({ sendDay: next ?? '' })} min={today} max={addDays(today, CAMPAIGN_LIMITS.aheadDays)} status={show('sendAt') ? 'error' : undefined} data-testid="repeat-form-day" />
              </div>
              <div className={b.field}>
                <label htmlFor={`${ids}-time`} className={b.hint}>{t('rp.form.time')}</label>
                <TimeSelect id={`${ids}-time`} value={form.sendTime || null} onChange={(next) => update({ sendTime: next ?? '' })} from={sendWindow.from} to={sendWindow.to} step={30} aria-label={t('rp.form.time')} />
              </div>
            </div>
          ) : null}
          {show('sendAt')
            ? fieldError(true, t('rp.form.sendAtError', { days: CAMPAIGN_LIMITS.aheadDays }))
            : <p className={b.hint}>{t('rp.form.nowHint', sendWindow)}</p>}
        </div>

        <label className={styles.lock} data-testid="repeat-form-consent">
          <input type="checkbox" checked disabled aria-describedby={`${ids}-consent`} />
          <span className={styles.lockText}>
            <span className={styles.lockTitle}>{t('rp.form.consent')}<Lock aria-hidden /></span>
            <span id={`${ids}-consent`} className={b.hint}>{t('rp.form.consentHint')}</span>
          </span>
        </label>

        <section className={styles.preview} aria-labelledby={`${ids}-preview`} aria-live="polite" data-testid="repeat-preview">
          <div className={styles.previewHead}>
            <h3 id={`${ids}-preview`} className={b.title}>{t('rp.preview.title')}</h3>
            <button type="button" className={`${b.button} ${b.secondary}`} onClick={runPreview} disabled={busy} aria-busy={preview.isPending || undefined} data-testid="repeat-preview-run">
              {preview.isPending ? <LoaderCircle className={b.spin} aria-hidden /> : <Eye aria-hidden />}
              {preview.isPending ? t('rp.preview.loading') : t('rp.preview.button')}
            </button>
          </div>
          {conflict ? <p className={b.alert} data-tone="warning" role="alert" data-testid="repeat-preview-conflict"><CircleAlert aria-hidden /><span>{t('rp.form.stale409')}</span></p> : null}
          {preview.isError ? (
            <p className={b.alert} data-tone="danger" role="alert" data-testid="repeat-preview-error">
              <CircleAlert aria-hidden /><span><strong>{t('rp.preview.error')}</strong> — {getApiErrorMessage(preview.error)}</span>
            </p>
          ) : null}
          {create.isError && !isConflict(create.error) ? (
            <p className={b.alert} data-tone="danger" role="alert" data-testid="repeat-create-error">
              <CircleAlert aria-hidden /><span><strong>{t('rp.form.createError')}</strong> — {getApiErrorMessage(create.error)}</span>
            </p>
          ) : null}
          {current ? (
            <>
              <div className={b.count} data-zero={current.recipients === 0 || undefined} data-testid="repeat-preview-count">
                <span className={b.countValue}>{t('rp.preview.recipients', { count: formatMoney(current.recipients) })}</span>
                <ul className={styles.excluded}>
                  <li data-testid="repeat-preview-candidates">{t('rp.preview.candidates', { count: formatMoney(current.candidates) })}</li>
                  <li data-testid="repeat-preview-noconsent">{t('rp.preview.noConsent', { count: formatMoney(current.excluded.noConsent) })}</li>
                  <li data-testid="repeat-preview-revoked">{t('rp.preview.revoked', { count: formatMoney(current.excluded.revoked) })}</li>
                  {current.excluded.noChannel ? <li>{t('rp.preview.noChannel', { count: formatMoney(current.excluded.noChannel) })}</li> : null}
                </ul>
              </div>
              {current.recipients === 0 ? <p className={b.alert} data-tone="warning" data-testid="repeat-preview-zero"><CircleAlert aria-hidden /><span>{t('rp.preview.zero')}</span></p> : null}
              {current.offer ? (
                <dl className={b.summary} data-testid="repeat-preview-offer">
                  <div><dt>{t('rp.preview.offer')}</dt><dd>{t('rp.preview.offerLine', { offer: sum(current.offer.offerPrice), regular: sum(current.offer.regularPrice) })}</dd></div>
                  <div><dt>{t('rp.preview.share')}</dt><dd>{t('rp.preview.shareLine', { share: sum(current.offer.share), percent: percentNumber(current.offer.sharePercent, language) })}</dd></div>
                  <div><dt>{t('rp.preview.sendAt')}</dt><dd data-testid="repeat-preview-send-at">{tashkentDateTime(current.sendAt)}</dd></div>
                </dl>
              ) : <p className={b.alert} data-tone="warning" data-testid="repeat-preview-no-offer"><CircleAlert aria-hidden /><span>{t('rp.preview.noOffer')}</span></p>}
              {current.smsText ? (
                <div className={b.field}>
                  <span className={b.fieldLabel}>{t('rp.preview.sms')}</span>
                  <p className={styles.sms} data-testid="repeat-preview-sms">{current.smsText}</p>
                </div>
              ) : null}
            </>
          ) : stale ? (
            <p className={b.alert} data-tone="info" role="status" data-testid="repeat-preview-stale"><Info aria-hidden /><span>{t('rp.preview.stale')}</span></p>
          ) : !preview.isError && !conflict ? <p className={b.idle}>{t('rp.preview.idle')}</p> : null}
        </section>
      </div>
    </Dialog>
  );
}
