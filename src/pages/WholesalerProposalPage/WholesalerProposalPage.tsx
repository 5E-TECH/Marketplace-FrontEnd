import { App } from 'antd';
import { ChevronDown, ChevronRight, CircleCheck, CircleX, Info, LoaderCircle, Lock, TriangleAlert } from 'lucide-react';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { inheritedFlag } from '../../features/adminProducts/model/productForm';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { usePublicCategoriesQuery } from '../../features/categories/api/categoryQueries';
import type { Category } from '../../features/categories/model/categoryTypes';
import { useCabinetProductQuery, useCabinetProfileQuery, usePricingPreviewQuery, useProposeProductMutation, useUploadDocumentMutation } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canProposeProducts } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { productPath, proposalPath } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { deleteProductDraft, isEmptyDraft, newDraftId, readProductDraft, saveProductDraft, type ProductDraftImage } from '../../features/wholesalerCabinet/lib/productDraft';
import { sentence } from '../../features/wholesalerCabinet/lib/sentence';
import type { CabinetProduct, WholesalerProfile } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorFields, getApiErrorMessage, isConnectionError, isTimeoutError } from '../../shared/api/apiError';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useLeaveGuard } from '../../shared/lib/useLeaveGuard';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Badge } from '../../shared/ui/Badge/Badge';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { CertificateDialog, CertificatesSection } from './components/CertificatesSection';
import { ImagesSection } from './components/ImagesSection';
import { LeaveDialog, SubmitDialog, type SubmitSummary } from './components/OfferDialogs';
import { OfferBanner, OfferField, OfferSection } from './components/OfferParts';
import { PriceCard, type CalcState } from './components/PriceCard';
import {
  deliveryModeOf, EMPTY_OFFER, medicalClaim, OFFER_FIELDS, offerChanges, offerFromDraft, offerFromProduct, offerProposal, offerSnapshot,
  validateOffer, weightGramsOf, type OfferErrors, type OfferField as OfferFieldName, type OfferValues,
} from './model/offerForm';
import { useImageUploads } from './model/useImageUploads';
import styles from './WholesalerProposalPage.module.css';

/** Backend maydoni → forma maydoni (400 `details[].field`). */
const SERVER_FIELDS: Record<string, OfferFieldName> = {
  name: 'name', categoryId: 'categoryId', description: 'description', basePrice: 'basePrice', weightGrams: 'weightKg',
  lengthMm: 'lengthCm', widthMm: 'widthCm', heightMm: 'heightCm', images: 'images', imageUrl: 'images',
};

const SIZE_FIELDS = [
  { field: 'weightKg', label: 'wc.offer.weight', unit: 'wc.offer.kg' },
  { field: 'lengthCm', label: 'wc.offer.length', unit: 'wc.offer.cm' },
  { field: 'widthCm', label: 'wc.offer.width', unit: 'wc.offer.cm' },
  { field: 'heightCm', label: 'wc.offer.height', unit: 'wc.offer.cm' },
] as const;

const SUMMARY_LABELS: Record<OfferFieldName, TranslationKey> = {
  name: 'wc.offer.name', categoryId: 'wc.offer.category', description: 'wc.offer.description', images: 'wc.offer.err.imagesShort',
  weightKg: 'wc.offer.weight', lengthCm: 'wc.offer.length', widthCm: 'wc.offer.width', heightCm: 'wc.offer.height', basePrice: 'wc.offer.basePrice',
};

function flatCategories(items: readonly Category[]): Category[] {
  return items.flatMap((item) => [item, ...flatCategories(item.children)]);
}

const joinList = (parts: readonly string[], and: string) => (parts.length < 2 ? parts[0] ?? '' : `${parts.slice(0, -1).join(', ')} ${and} ${parts[parts.length - 1]}`);

/**
 * «Mahsulot taklifi» (optovik-taklif, OPT-2, TC1–TC2): `?draft=` — qoralamani davom ettirish, `?copyDraft=` — qoralama
 * nusxasi, `?from=` — mahsulotdan nusxa (rad etilgani — «Yangi taklif sifatida yuborish», eskisi «Rad etildi» qoladi).
 * Mahsulot ma'lumoti kelguncha forma ochilmaydi; birinchi saqlashda manzil `?draft=<id>` ga almashadi (forma o'sha).
 */
export default function WholesalerProposalPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const user = useAppSelector(selectAuthUser);
  const profile = useCabinetProfileQuery();
  const draftParam = params.get('draft');
  const fromParam = params.get('from');
  const copyParam = params.get('copyDraft');
  const [adopted, setAdopted] = useState<{ id: string; key: string } | null>(null);
  const rawKey = draftParam ? `draft:${draftParam}` : fromParam ? `from:${fromParam}` : copyParam ? `copy:${copyParam}` : 'new';
  const formKey = adopted && draftParam === adopted.id ? adopted.key : rawKey;
  const waitSource = Boolean(fromParam) && formKey === rawKey;
  const source = useCabinetProductQuery(waitSource ? fromParam ?? '' : '');

  if (profile.isPending || (waitSource && source.isPending)) {
    return (
      <div className={cabinet.page}>
        <div className={`${cabinet.card} ${styles.loadingCard}`} aria-busy><LoaderCircle aria-hidden className={styles.spin} />{t('wc.offer.loading')}</div>
      </div>
    );
  }
  if (waitSource && source.isError) {
    return (
      <div className={cabinet.page}>
        <div className={cabinet.card} role="alert">
          <OfferBanner tone="danger" icon={CircleX} title={t('wc.offer.sourceFailed')}>{t('wc.offer.sourceFailedText')}</OfferBanner>
          <div className={styles.inlineActions}>
            <button type="button" className={styles.smallButton} onClick={() => void source.refetch()}>{t('wc.offer.retry')}</button>
            <Link className={styles.smallButton} to={proposalPath()}>{t('wc.offer.startEmpty')}</Link>
          </div>
        </div>
      </div>
    );
  }
  return (
    <OfferForm
      key={formKey}
      userId={user?.id}
      profile={profile.data ?? null}
      source={waitSource ? source.data ?? null : null}
      draftParam={draftParam}
      copyParam={copyParam}
      onAdopt={(id) => {
        setAdopted({ id, key: formKey });
        void navigate(proposalPath({ draft: id }), { replace: true });
      }}
    />
  );
}

interface FormProps {
  userId: string | undefined;
  profile: WholesalerProfile | null;
  source: CabinetProduct | null;
  draftParam: string | null;
  copyParam: string | null;
  onAdopt: (draftId: string) => void;
}

function OfferForm({ userId, profile, source, draftParam, copyParam, onAdopt }: FormProps) {
  const { t } = useTranslation();
  const { notification, message } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const placement = phone ? 'top' : 'bottomRight';
  const [init] = useState<{ values: OfferValues; draftId: string; savedAt: number | null; sourceId: string | null }>(() => {
    const draft = draftParam ? readProductDraft(userId, draftParam) : null;
    if (draft) return { values: offerFromDraft(draft), draftId: draft.id, savedAt: draft.savedAt, sourceId: draft.sourceId ?? null };
    const copy = copyParam ? readProductDraft(userId, copyParam) : null;
    if (copy) return { values: offerFromDraft(copy), draftId: newDraftId(), savedAt: null, sourceId: copy.sourceId ?? null };
    if (source) return { values: offerFromProduct(source), draftId: newDraftId(), savedAt: null, sourceId: source.id };
    return { values: EMPTY_OFFER, draftId: newDraftId(), savedAt: null, sourceId: null };
  });
  const { draftId, sourceId } = init;
  const [values, setValues] = useState<OfferValues>(init.values);
  const [baseline, setBaseline] = useState<OfferValues>(init.values);
  const [savedAt, setSavedAt] = useState<number | null>(init.savedAt);
  const [certs, setCerts] = useState<File[]>([]);
  const [failed, setFailed] = useState(false);
  const [serverErrors, setServerErrors] = useState<OfferErrors>({});
  const [focusTick, setFocusTick] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [sending, setSending] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const [certOpen, setCertOpen] = useState(false);
  const [sent, setSent] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);

  const categories = usePublicCategoriesQuery();
  const sourceQuery = useCabinetProductQuery(sourceId ?? '');
  const propose = useProposeProductMutation();
  const uploadDocument = useUploadDocumentMutation();
  const uploads = useImageUploads(useCallback((image: ProductDraftImage) => setValues((current) => ({ ...current, images: [...current.images, image] })), []));

  const ids = {
    name: useId(), category: useId(), description: useId(), images: useId(), weightKg: useId(), lengthCm: useId(), widthCm: useId(), heightCm: useId(), basePrice: useId(),
    product: useId(), size: useId(), after: useId(),
  };
  const fieldId: Record<OfferFieldName, string> = {
    name: ids.name, categoryId: ids.category, description: ids.description, images: ids.images, weightKg: ids.weightKg, lengthCm: ids.lengthCm,
    widthCm: ids.widthCm, heightCm: ids.heightCm, basePrice: ids.basePrice,
  };

  const locked = !canProposeProducts(profile);
  const rejectedSource = sourceQuery.data?.status === 'REJECTED' ? sourceQuery.data : null;
  const dirty = offerSnapshot(values) !== offerSnapshot(baseline) || certs.length > 0 || uploads.pending.length > 0;
  const guard = useLeaveGuard(dirty && !sending && !sent);

  const tree = useMemo(() => categories.data ?? [], [categories.data]);
  const options = useMemo(() => flatCategories(tree).filter((item) => item.isActive || item.id === values.categoryId), [tree, values.categoryId]);
  const categoryName = options.find((item) => item.id === values.categoryId)?.name ?? '';
  const isBad = values.categoryId ? inheritedFlag(tree, values.categoryId, 'isBad').value : false;
  const expiry = values.categoryId ? inheritedFlag(tree, values.categoryId, 'expiryTracked').value : false;

  // Tizim hisobi: narx va og'irlik yozilgach (yozish to'xtagach 400 ms) — backend taklifi §5.
  const weightGrams = weightGramsOf(values);
  const previewKey = values.basePrice && weightGrams ? `${values.basePrice}|${weightGrams}|${values.categoryId}` : '';
  const debouncedKey = useDebouncedValue(previewKey, 400);
  const previewInput = useMemo(() => {
    if (!debouncedKey) return null;
    const [basePrice, grams, categoryId] = debouncedKey.split('|');
    return { basePrice: Number(basePrice), weightGrams: Number(grams), ...(categoryId ? { categoryId } : {}) };
  }, [debouncedKey]);
  const preview = usePricingPreviewQuery(locked || !previewKey ? null : previewInput);
  const previewStatus = preview.isError ? httpStatus(preview.error) : null;
  const calc: CalcState = !values.basePrice ? { kind: 'noPrice' }
    : !weightGrams ? { kind: 'noWeight' }
      : preview.data ? { kind: 'ready', pricing: preview.data }
        : preview.isError ? (previewStatus === 404 || previewStatus === 405 || previewStatus === 501 ? { kind: 'later' } : { kind: 'failed', retry: () => void preview.refetch() })
          : { kind: 'loading' };
  const pricing = calc.kind === 'ready' ? calc.pricing : null;

  const errors: OfferErrors = { ...serverErrors, ...(failed ? validateOffer(values) : {}) };
  const errorFields = OFFER_FIELDS.filter((field) => errors[field]);
  const errorText = (field: OfferFieldName) => {
    const kind = errors[field];
    if (!kind) return undefined;
    return kind === 'invalid' && SIZE_FIELDS.some((item) => item.field === field) ? t('wc.offer.err.invalid') : t(`wc.offer.err.${field}` as TranslationKey);
  };

  const claim = medicalClaim(values.description);
  const descriptionError = errorText('description') ?? (claim && rejectedSource ? t('wc.offer.claimRejected', { phrase: claim }) : undefined);
  const descriptionWarning = claim && !rejectedSource ? t('wc.offer.claim', { phrase: claim }) : undefined;

  const change = (patch: Partial<OfferValues>) => {
    setValues((current) => ({ ...current, ...patch }));
    const touched = Object.keys(patch) as OfferFieldName[];
    if (touched.some((field) => serverErrors[field])) setServerErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => !touched.includes(field as OfferFieldName))));
  };

  // Xatoda: desktopda — tepadagi ro'yxatga, telefonda — birinchi xato maydonga (optovik-taklif 4.1).
  useEffect(() => {
    if (!focusTick) return;
    const first = OFFER_FIELDS.find((field) => errors[field]);
    const target = phone || !summaryRef.current ? (first ? document.getElementById(fieldId[first]) : null) : summaryRef.current;
    target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
    target?.focus({ preventScroll: true });
    // Faqat yangi urinishda (focusTick) — har yozishda surilmaydi.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick]);

  const when = (time: number) => (tashkentDate(time) === tashkentDate() ? t('wc.offer.today', { time: tashkentClock(time) }) : tashkentDateTime(time));

  const saveDraft = (options: { adopt?: boolean; quiet?: boolean } = {}) => {
    const draft = {
      id: draftId, name: values.name.trim(), categoryId: values.categoryId || null, description: values.description, basePrice: values.basePrice,
      weightKg: values.weightKg, lengthCm: values.lengthCm, widthCm: values.widthCm, heightCm: values.heightCm, images: values.images, sourceId,
    };
    if (isEmptyDraft(draft)) {
      if (!options.quiet) void message.info(t('wc.offer.emptyDraft'));
      return false;
    }
    setSavedAt(saveProductDraft(userId, draft));
    setBaseline(values);
    if (!options.quiet) notification.success({ title: t('wc.offer.saved'), description: t(certs.length ? 'wc.offer.savedNoCerts' : 'wc.offer.savedText'), placement, duration: 3 });
    if (options.adopt !== false && draftParam !== draftId) onAdopt(draftId);
    return true;
  };

  const submit = () => {
    if (locked || uploads.uploading) return;
    const found = validateOffer(values);
    if (Object.keys(found).length || Object.keys(serverErrors).length) {
      setFailed(true);
      setFocusTick((tick) => tick + 1);
      return;
    }
    setFailure(null);
    setConfirmOpen(true);
  };

  const send = async () => {
    if (sending) return;
    setSending(true);
    setFailure(null);
    let created: CabinetProduct;
    try {
      created = await propose.mutateAsync(offerProposal(values));
    } catch (error) {
      setSending(false);
      const status = httpStatus(error);
      if (status === 403) {
        setConfirmOpen(false);
        notification.error({ title: t('wc.offer.contractGone'), description: getApiErrorMessage(error), placement });
        return;
      }
      const fields = [...new Set(getApiErrorFields(error).map((field) => SERVER_FIELDS[field]).filter(Boolean))];
      if (status === 400 && fields.length) {
        setServerErrors(Object.fromEntries(fields.map((field) => [field, 'invalid'])));
        setFailed(true);
        setConfirmOpen(false);
        setFocusTick((tick) => tick + 1);
        return;
      }
      setFailure(isConnectionError(error) || isTimeoutError(error) || status === null || status >= 500 ? t('wc.offer.confirm.failText') : getApiErrorMessage(error));
      return;
    }
    // Sertifikat backendda mahsulot ID si bilan — taklif yaratilgach yuklanadi; yiqilsa mahsulot kartasidan qayta.
    const failedCerts: string[] = [];
    for (const file of certs) {
      try {
        await uploadDocument.mutateAsync({ kind: 'CERTIFICATE', file, productId: created.id });
      } catch {
        failedCerts.push(file.name);
      }
    }
    deleteProductDraft(userId, draftId);
    setSent(true);
    setSending(false);
    setConfirmOpen(false);
    notification.success({ title: t('wc.offer.sent.title'), description: t('wc.offer.sent.text', { name: created.name }), placement, duration: 6 });
    if (failedCerts.length) {
      notification.warning({ title: t('wc.offer.sent.certFailed'), description: t('wc.offer.sent.certFailedText', { names: failedCerts.join(', ') }), placement, duration: 10 });
      void navigate(productPath(created.id));
    } else {
      void navigate('/wholesaler/products?tab=PENDING_REVIEW');
    }
  };

  const leaveChanges = () => {
    const { fields, images } = offerChanges(values, baseline);
    const imageCount = images + uploads.pending.length;
    const parts = fields.filter((field) => field !== 'images').map((field) => t(`wc.offer.change.${field}` as TranslationKey));
    if (imageCount) parts.push(t('wc.offer.change.images', { count: imageCount }));
    if (certs.length) parts.push(t('wc.offer.change.certs', { count: certs.length }));
    return joinList(parts, t('wc.offer.and'));
  };

  const summary: SubmitSummary | null = values.basePrice && weightGrams ? {
    name: values.name.trim(), category: categoryName, basePrice: values.basePrice, weightGrams, images: values.images.length, certs: certs.length, pricing,
  } : null;

  const mode = pricing ? deliveryModeOf(pricing.calculation) : null;
  const categoryHint = values.categoryId ? [
    pricing && mode
      ? mode === 'FREE' ? t('wc.offer.cat.deliveryMode', { mode: t('products.mode.FREE') }) : t('wc.offer.cat.delivery', { mode: t(`products.mode.${mode}` as TranslationKey), amount: formatMoney(pricing.calculation.delivery.visibleCenter) })
      : null,
    t(isBad ? 'wc.offer.cat.bad' : 'wc.offer.cat.notBad'),
    t(expiry ? 'wc.offer.cat.expiry' : 'wc.offer.cat.noExpiry'),
  ].filter(Boolean).join(' · ') : '';

  const submitLabel = t(rejectedSource ? 'wc.offer.resubmit' : 'wc.offer.submit');
  const savedLine = savedAt ? t('wc.offer.savedNote', { time: tashkentDate(savedAt) === tashkentDate() ? tashkentClock(savedAt) : tashkentDateTime(savedAt) }) : t('wc.offer.unsavedNote');
  const actions = (
    <div className={styles.actions}>
      <button type="button" className={styles.primary} disabled={locked || uploads.uploading} onClick={submit}>{submitLabel}</button>
      {rejectedSource ? <p className={styles.actionNote}>{t('wc.offer.resubmitNote')}</p> : null}
      <button type="button" className={styles.secondary} disabled={locked} onClick={() => saveDraft()}>{t('wc.offer.saveDraft')}</button>
      {locked ? <p className={styles.lockNote}><Lock aria-hidden />{t('wc.offer.noContract.locked')}</p>
        : uploads.uploading ? <p className={styles.lockNote}><LoaderCircle aria-hidden className={styles.spin} />{t('wc.offer.waitUploads')}</p>
          : <p className={styles.actionNote}>{savedLine}</p>}
    </div>
  );

  return (
    <div className={styles.page}>
      <div className={styles.draftBar}>
        <StatusBadge family="product" code="DRAFT" />
        <span className={styles.draftName}>{values.name.trim() || t('wc.offer.untitled')}</span>
        <span className={styles.draftText}>{savedAt ? t('wc.offer.draftSaved', { when: when(savedAt) }) : t('wc.offer.draftUnsaved')}</span>
        {phone ? null : <Link className={styles.exitLink} to="/wholesaler/products">{t('wc.offer.exit')}</Link>}
      </div>

      {locked ? (
        <OfferBanner
          tone="warning"
          icon={Lock}
          title={t('wc.offer.noContract.title')}
          action={<Link className={styles.bannerLink} to="/wholesaler/contract">{t('wc.offer.noContract.link')}<ChevronRight aria-hidden /></Link>}
        >
          {t('wc.offer.noContract.text')}
        </OfferBanner>
      ) : null}
      {rejectedSource ? (
        <OfferBanner tone="danger" icon={CircleX} title={t('wc.offer.rejected.title', { name: rejectedSource.name })}>
          {t('wc.offer.rejected.text', {
            time: tashkentDateTime(rejectedSource.statusChangedAt ?? rejectedSource.updatedAt),
            reason: rejectedSource.moderationNote ? sentence(rejectedSource.moderationNote) : t('wc.offer.rejected.noReason'),
          })}
        </OfferBanner>
      ) : null}
      {errorFields.length ? (
        <div className={styles.errorSummary} ref={summaryRef} tabIndex={-1} role="alert">
          <CircleX aria-hidden />
          <div>
            <p>{t(errorFields.every((field) => errors[field] === 'required') ? 'wc.offer.err.summary' : 'wc.offer.err.summaryInvalid', { count: errorFields.length })}</p>
            <ul>
              {errorFields.map((field) => (
                <li key={field}>
                  <a
                    href={`#${fieldId[field]}`}
                    onClick={(event) => {
                      event.preventDefault();
                      const target = document.getElementById(fieldId[field]);
                      target?.scrollIntoView({ block: 'center', behavior: 'smooth' });
                      target?.focus({ preventScroll: true });
                    }}
                  >
                    {t(SUMMARY_LABELS[field])}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}

      <div className={styles.columns}>
        <div className={styles.left}>
          {isBad ? (
            <OfferBanner tone="warning" icon={TriangleAlert} title={t('wc.offer.bad.title')}>
              {phone ? t('wc.offer.bad.textShort') : <>{t('wc.offer.bad.text')}<span className={styles.tbd}>{t('wc.offer.tbd')}</span>.</>}
            </OfferBanner>
          ) : null}
          <fieldset className={styles.fieldset} disabled={locked} data-locked={locked || undefined}>
            <OfferSection id={ids.product} sectionId="offer-product" title={t('wc.offer.product')}>
              <div className={styles.stack14}>
                <div className={styles.grid2}>
                  <OfferField id={ids.name} label={t('wc.offer.name')} required error={errorText('name')}>
                    <div className={styles.control}>
                      <input
                        id={ids.name}
                        value={values.name}
                        maxLength={200}
                        autoComplete="off"
                        aria-invalid={errors.name ? true : undefined}
                        aria-describedby={errors.name ? `${ids.name}-h` : undefined}
                        onChange={(event) => change({ name: event.target.value })}
                      />
                    </div>
                  </OfferField>
                  <OfferField id={ids.category} label={t('wc.offer.category')} required error={errorText('categoryId')}>
                    <div className={styles.select}>
                      <select
                        id={ids.category}
                        value={values.categoryId}
                        data-empty={values.categoryId ? undefined : true}
                        aria-invalid={errors.categoryId ? true : undefined}
                        aria-describedby={errors.categoryId ? `${ids.category}-h` : undefined}
                        onChange={(event) => change({ categoryId: event.target.value })}
                      >
                        <option value="" disabled>{t('wc.offer.categoryChoose')}</option>
                        {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                      </select>
                      <ChevronDown aria-hidden />
                    </div>
                  </OfferField>
                </div>
                {categoryHint ? (
                  <div className={styles.inherit}><p><strong>{t('wc.offer.fromCategory')}</strong> {categoryHint}</p></div>
                ) : null}
                <OfferField id={ids.description} label={t('wc.offer.description')} required error={descriptionError} warning={descriptionWarning} hint={t('wc.offer.descriptionHint')}>
                  <textarea
                    id={ids.description}
                    className={styles.textarea}
                    value={values.description}
                    maxLength={5000}
                    data-warning={descriptionWarning ? true : undefined}
                    aria-invalid={descriptionError ? true : undefined}
                    aria-describedby={`${ids.description}-h`}
                    onChange={(event) => change({ description: event.target.value })}
                  />
                </OfferField>
              </div>
            </OfferSection>

            <ImagesSection
              images={values.images}
              pending={uploads.pending}
              error={errorText('images')}
              disabled={locked}
              inputId={ids.images}
              onAdd={(files) => {
                if (serverErrors.images) setServerErrors((current) => Object.fromEntries(Object.entries(current).filter(([field]) => field !== 'images')));
                uploads.add(files);
              }}
              onRemoveImage={(url) => change({ images: values.images.filter((image) => image.url !== url) })}
              onRetry={uploads.retry}
              onRemovePending={uploads.remove}
            />

            <OfferSection id={ids.size} sectionId="offer-size" title={t('wc.offer.size')} description={t('wc.offer.size.sub')}>
              <div className={styles.stack12}>
                <div className={styles.grid4}>
                  {SIZE_FIELDS.map(({ field, label, unit }) => (
                    <OfferField key={field} id={fieldId[field]} label={t(label)} required error={errorText(field)}>
                      <div className={styles.control} data-unit>
                        <input
                          id={fieldId[field]}
                          value={values[field]}
                          inputMode="decimal"
                          autoComplete="off"
                          aria-invalid={errors[field] ? true : undefined}
                          aria-describedby={errors[field] ? `${fieldId[field]}-h` : undefined}
                          onChange={(event) => change({ [field]: event.target.value.replace(/[^\d.,]/g, '') })}
                        />
                        <span className={styles.unit} aria-hidden>{t(unit)}</span>
                      </div>
                    </OfferField>
                  ))}
                </div>
                <p className={styles.info}><Info aria-hidden /><span>{t('wc.offer.size.note')}</span></p>
              </div>
            </OfferSection>

            <CertificatesSection certs={certs} disabled={locked} onOpen={() => setCertOpen(true)} onRemove={(index) => setCerts((current) => current.filter((_, position) => position !== index))} />
          </fieldset>
        </div>

        <div className={styles.right}>
          <PriceCard
            inputId={ids.basePrice}
            basePrice={values.basePrice}
            error={errorText('basePrice')}
            calc={calc}
            emptyShort={failed}
            disabled={locked}
            onBasePrice={(basePrice) => change({ basePrice })}
          >
            {phone ? null : actions}
          </PriceCard>
          <OfferSection id={ids.after} title={t('wc.offer.after')} gap="tight">
            <ul className={styles.afterList}>
              <li><StatusBadge family="product" code="PENDING_REVIEW" /><span>{t('wc.offer.after.pending')}</span></li>
              <li><Badge tone="success" icon={CircleCheck}>{t('wc.offer.after.approvedBadge')}</Badge><span>{t('wc.offer.after.approved')}</span></li>
              <li><StatusBadge family="product" code="REJECTED" /><span>{t('wc.offer.after.rejected')}</span></li>
            </ul>
          </OfferSection>
        </div>
      </div>

      <PageActionBar>
        <button type="button" className={cabinet.barSecondary} disabled={locked} onClick={() => saveDraft()}>{t('wc.offer.save')}</button>
        <button type="button" className={cabinet.barPrimary} disabled={locked || uploads.uploading} onClick={submit}>{submitLabel}</button>
      </PageActionBar>

      <SubmitDialog
        open={confirmOpen}
        summary={summary}
        sending={sending}
        failure={failure}
        onClose={() => setConfirmOpen(false)}
        onSend={() => void send()}
      />
      <CertificateDialog
        open={certOpen}
        productName={values.name.trim() || t('wc.offer.untitled')}
        onClose={() => setCertOpen(false)}
        onAdd={(files) => {
          setCerts((current) => [...current, ...files]);
          setCertOpen(false);
        }}
      />
      <LeaveDialog
        open={guard.pending !== null}
        savedWhen={savedAt ? when(savedAt) : null}
        changes={guard.pending !== null ? leaveChanges() : ''}
        onStay={guard.stay}
        onDiscard={guard.leave}
        onSave={() => {
          saveDraft({ adopt: false, quiet: true });
          guard.leave();
        }}
      />
    </div>
  );
}
