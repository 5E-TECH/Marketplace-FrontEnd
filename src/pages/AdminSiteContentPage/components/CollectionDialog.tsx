import { App } from 'antd';
import { ArrowDown, ArrowUp, ImageOff, LayoutGrid, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { useCollectionMutations, useCollectionProductSearch } from '../../../features/siteContent/api/siteContentApi';
import {
  collectionFormErrors,
  collectionFormOf,
  createCollectionBody,
  productOnSite,
  updateCollectionBody,
  type CollectionForm,
} from '../../../features/siteContent/lib/siteContentRules';
import { SITE_CONTENT_LIMITS, type CollectionProduct, type SiteCollection } from '../../../features/siteContent/model/siteContentTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import ac from '../../AdminAcademyPage/AdminAcademyPage.module.css';
import { DialogAlert, Field } from '../../AdminAcademyPage/components/Fields';
import own from '../AdminSiteContentPage.module.css';
import { fieldErrorText } from './fieldErrorText';

function ProductThumb({ src }: { src: string | null }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) return <span className={own.productThumb} data-empty aria-hidden><ImageOff /></span>;
  return <img src={src} alt="" className={own.productThumb} loading="lazy" onError={() => setFailed(true)} />;
}

/**
 * «To‘plam qo‘shish» / «To‘plamni tahrirlash»: nomi (120 gacha), mahsulotlar (admin «Mahsulotlar» qidiruvi,
 * ko‘rsatish tartibida, 50 tagacha) va «Saytda ko‘rsatish». Sotuvda bo‘lmagan mahsulot saqlanadi, saytda chiqmaydi —
 * «Saytda chiqmaydi» belgisi bilan. Tahrirda mahsulotlar ro‘yxati to‘liq yuboriladi (BE-136).
 */
export function CollectionDialog({ collection, nextOrder, onClose }: { collection?: SiteCollection; nextOrder: number; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const { create, update } = useCollectionMutations();
  const [form, setForm] = useState<CollectionForm>(() => collectionFormOf(collection));
  const [touched, setTouched] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const term = useDebouncedValue(search.trim(), 300);
  const results = useCollectionProductSearch(term, true);
  const errors = collectionFormErrors(form);
  const saving = create.isPending || update.isPending;
  const full = form.products.length >= SITE_CONTENT_LIMITS.collectionProducts;
  const chosen = new Set(form.products.map((product) => product.id));
  const set = (patch: Partial<CollectionForm>) => setForm((current) => ({ ...current, ...patch }));

  const addProduct = (product: CollectionProduct) => {
    if (chosen.has(product.id) || full) return;
    set({ products: [...form.products, product] });
  };
  const removeProduct = (id: string) => set({ products: form.products.filter((product) => product.id !== id) });
  const moveProduct = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= form.products.length) return;
    const next = [...form.products];
    [next[index], next[target]] = [next[target], next[index]];
    set({ products: next });
  };

  const submit = () => {
    setTouched(true);
    if (Object.keys(errors).length || saving) return;
    setServerError(null);
    const onError = (error: unknown) => setServerError(getApiErrorMessage(error));
    if (!collection) {
      create.mutate(createCollectionBody(form, nextOrder), {
        onSuccess: (created) => {
          notification.success({ title: t('stc.collection.created'), description: created.title, placement: 'bottomRight', duration: 4 });
          onClose();
        },
        onError,
      });
      return;
    }
    const body = updateCollectionBody(collection, form);
    if (!Object.keys(body).length) {
      onClose();
      return;
    }
    update.mutate({ id: collection.id, body }, {
      onSuccess: () => {
        notification.success({ title: t('stc.collection.saved'), description: form.title.trim(), placement: 'bottomRight', duration: 4 });
        onClose();
      },
      onError,
    });
  };

  const offSite = form.products.filter((product) => !product.onSite).length;

  return (
    <Dialog
      open
      title={t(collection ? 'stc.collection.editTitle' : 'stc.collection.newTitle')}
      description={collection ? collection.title : t('stc.collection.newSub')}
      icon={collection ? <Pencil /> : <LayoutGrid />}
      width={640}
      locked={saving}
      onClose={onClose}
      testId="stc-collection-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('stc.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('stc.saving')} shortcut={false}>{t(collection ? 'stc.save' : 'stc.collection.create')}</DialogPrimary>
        </>
      )}
    >
      <div className={ac.form}>
        <Field label={t('stc.collection.name')} value={form.title} onChange={(title) => set({ title })} required max={SITE_CONTENT_LIMITS.collectionTitle}
          error={fieldErrorText(touched || errors.title?.code === 'forbidden' ? errors.title : undefined, t, SITE_CONTENT_LIMITS.collectionTitle)}
          hint={t('stc.collection.nameHint')} placeholder={t('stc.collection.namePlaceholder')} testId="stc-collection-title" />

        <div className={ac.field}>
          <div className={ac.labelRow}>
            <span>{t('stc.collection.products')}</span>
            <span className={ac.counter} data-testid="stc-collection-count">{form.products.length} / {SITE_CONTENT_LIMITS.collectionProducts}</span>
          </div>
          <div className={own.picker}>
            {form.products.length ? (
              <ol className={own.selected} aria-label={t('stc.collection.selectedAria')} data-testid="stc-collection-selected">
                {form.products.map((product, index) => (
                  <li key={product.id} className={own.productRow} data-testid={`stc-selected-${product.id}`}>
                    <ProductThumb src={product.imageUrl} />
                    <span className={own.productText}>
                      <span className={own.productName}>{index + 1}. {product.name}</span>
                      {product.onSite ? null : <span className={own.productSub} data-tone="warning">{t('stc.collection.offSite')}</span>}
                    </span>
                    <button type="button" className={ac.iconButton} onClick={() => moveProduct(index, -1)} disabled={index === 0} aria-label={t('stc.order.up', { name: product.name })}><ArrowUp aria-hidden /></button>
                    <button type="button" className={ac.iconButton} onClick={() => moveProduct(index, 1)} disabled={index === form.products.length - 1} aria-label={t('stc.order.down', { name: product.name })}><ArrowDown aria-hidden /></button>
                    <button type="button" className={ac.iconButton} data-tone="danger" onClick={() => removeProduct(product.id)} aria-label={t('stc.collection.remove', { name: product.name })} data-testid="stc-remove-product"><X aria-hidden /></button>
                  </li>
                ))}
              </ol>
            ) : <p className={own.pickerEmpty} data-testid="stc-collection-none">{t('stc.collection.noProducts')}</p>}
            {offSite ? <p className={ac.hint}>{t('stc.collection.offSiteHint', { count: offSite })}</p> : null}
            {touched && errors.products ? <p className={ac.error}>{t('stc.collection.tooMany', { max: SITE_CONTENT_LIMITS.collectionProducts })}</p> : null}
            <SearchInput value={search} onValueChange={setSearch} placeholder={t('stc.collection.searchPlaceholder')} aria-label={t('stc.collection.searchAria')} data-testid="stc-product-search" />
            {results.isError ? <p className={ac.error}>{getApiErrorMessage(results.error)}</p> : null}
            {results.data ? (
              results.data.length ? (
                <ul className={own.results} aria-label={t('stc.collection.resultsAria')} data-testid="stc-product-results">
                  {results.data.map((item) => {
                    const onSite = productOnSite(item);
                    const product: CollectionProduct = { id: String(item.id), name: item.name, imageUrl: item.imageUrl ?? item.images[0] ?? null, onSite };
                    const added = chosen.has(product.id);
                    return (
                      <li key={product.id} className={own.productRow} data-testid={`stc-result-${product.id}`}>
                        <ProductThumb src={product.imageUrl} />
                        <span className={own.productText}>
                          <span className={own.productName}>{product.name}</span>
                          <span className={own.productSub} data-tone={onSite ? undefined : 'warning'}>{t(onSite ? 'stc.collection.onSite' : 'stc.collection.offSite')}</span>
                        </span>
                        <button type="button" className={own.addButton} onClick={() => addProduct(product)} disabled={added || full} data-testid="stc-add-product">
                          {added ? t('stc.collection.added') : <><Plus aria-hidden />{t('stc.collection.addProduct')}</>}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              ) : <p className={own.pickerEmpty}>{t('stc.collection.notFound')}</p>
            ) : results.isFetching ? <p className={own.pickerEmpty} role="status">{t('stc.loading')}</p> : null}
          </div>
        </div>

        <label className={own.switchRow}>
          <CheckBox checked={form.isActive} onChange={(event) => set({ isActive: event.target.checked })} data-testid="stc-collection-active" />
          <span><strong>{t('stc.collection.active')}</strong><small>{t('stc.collection.activeHint', { max: SITE_CONTENT_LIMITS.storefrontCollectionProducts })}</small></span>
        </label>
        <DialogAlert message={serverError} title={t('stc.serverError')} testId="stc-collection-error" />
      </div>
    </Dialog>
  );
}
