import { App } from 'antd';
import { CircleX, ImageIcon, Pencil, Plus, RefreshCw, Shuffle, Trash2, TriangleAlert } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { useCurrentUserQuery } from '../../auth/api/useCurrentUserQuery';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { SafeImage } from '../../../shared/ui/SafeImage/SafeImage';
import { SearchSelect, type SelectOption } from '../../../shared/ui/SearchSelect/SearchSelect';
import {
  useAdminProductQuery,
  useOperatorBonusQuery,
  useProductStockQuery,
  useSetUpsellPairMutation,
  useUpsellCandidatesQuery,
} from '../api/adminProductsQueries';
import { canEditUpsellPair, pairBlocker, upsellCandidates } from '../lib/upsellPair';
import type { AdminProduct } from '../model/adminProductTypes';
import { InfoRows, SideCard } from './SideCard';
import styles from './UpsellPair.module.css';

const PHONE = '(max-width: 767.98px)';

/**
 * «Upsell juftligi» (admin-offer, holatlar «tanlangandan keyin»; BE-45, EQ-14 «M2»): mahsulotga bitta qo'shimcha
 * tovar — operator tasdiqlash qo'ng'irog'ida shuni taklif qiladi (`GET /operator/leads/{id}/upsell`). Joriy juftlik —
 * `upsellProductId`, nomi va narxi juftlik mahsulotining o'z kartasidan; operatorga hozir taklif qilinmasa — sababi.
 * O'zgartirish faqat ADMIN va SUPERADMIN (backend guard) — boshqa rolga blok faqat ko'rish uchun.
 */
export function UpsellPairCard({ product }: { product: AdminProduct }) {
  const { t } = useTranslation();
  const canEdit = canEditUpsellPair(useCurrentUserQuery().data?.role);
  const pairId = product.upsellProductId ?? null;
  const pairQuery = useAdminProductQuery(pairId ?? undefined);
  const stockQuery = useProductStockQuery(pairId ?? undefined);
  const [dialog, setDialog] = useState<'pick' | 'remove' | null>(null);
  const sum = (value: number) => t('affiliateHome.sum', { amount: formatMoney(value) });
  const pair = pairId && pairQuery.data?.id === pairId ? pairQuery.data : null;
  // Qoldiq — omborlar bo'yicha bo'sh (band qilinmagan) dona; so'rov o'tmagan bo'lsa noma'lum (to'siq emas).
  const available = stockQuery.isSuccess ? stockQuery.data.items.reduce((total, row) => total + row.available, 0) : null;
  const blocker = pair ? pairBlocker(pair, available) : null;
  const image = pair ? pair.images[0] ?? pair.imageUrl : null;

  const body = () => {
    if (!pairId) {
      return (
        <>
          <div className={styles.empty}>
            <span className={styles.emptyIcon} aria-hidden><Shuffle /></span>
            <div>
              <p className={styles.emptyTitle}>{t('aup.emptyTitle')}</p>
              <p className={styles.emptyText}>{t(canEdit ? 'aup.emptyText' : 'aup.emptyReadOnly')}</p>
            </div>
          </div>
          {canEdit ? <button type="button" className={styles.addButton} onClick={() => setDialog('pick')}><Plus aria-hidden />{t('aup.add')}</button> : null}
        </>
      );
    }
    if (pairQuery.isError) {
      const missing = getApiErrorStatus(pairQuery.error) === 404;
      return (
        <>
          <p className={styles.state} role="alert" data-testid="upsell-pair-error">
            <span>{missing ? t('aup.missing') : t('aup.loadError')}</span>
            {missing ? null : <button type="button" className={styles.textButton} onClick={() => void pairQuery.refetch()}><RefreshCw aria-hidden />{t('aup.retry')}</button>}
          </p>
          {canEdit ? (
            <span className={styles.pairActions}>
              <button type="button" className={styles.iconButton} aria-label={t('aup.edit')} title={t('aup.edit')} onClick={() => setDialog('pick')}><Pencil aria-hidden /></button>
              <button type="button" className={styles.iconButton} aria-label={t('aup.remove')} title={t('aup.remove')} onClick={() => setDialog('remove')}><Trash2 aria-hidden /></button>
            </span>
          ) : null}
        </>
      );
    }
    if (!pair) return <div className={styles.skeleton} aria-busy="true" aria-label={t('aup.loading')}><span /><span /></div>;
    return (
      <>
        <div className={styles.pair} data-testid="upsell-pair-product">
          <span className={styles.thumb} aria-hidden>
            <ImageIcon />
            {image ? <SafeImage src={image} alt="" /> : null}
          </span>
          <span className={styles.pairText}>
            <span className={styles.pairName}>{pair.name}</span>
            <span className={styles.pairKind}>{t('aup.kind')}</span>
          </span>
          {canEdit ? (
            <span className={styles.pairActions}>
              <button type="button" className={styles.iconButton} aria-label={t('aup.edit')} title={t('aup.edit')} onClick={() => setDialog('pick')}><Pencil aria-hidden /></button>
              <button type="button" className={styles.iconButton} aria-label={t('aup.remove')} title={t('aup.remove')} onClick={() => setDialog('remove')}><Trash2 aria-hidden /></button>
            </span>
          ) : null}
        </div>
        {blocker ? <p className={styles.warn} data-testid="upsell-pair-blocked"><TriangleAlert aria-hidden />{t(`aup.blocked.${blocker}`)}</p> : null}
        <InfoRows rows={[
          { label: t('aup.price'), value: pair.approvedPrice === null ? '—' : sum(pair.approvedPrice), sub: t(pair.approvedPrice === null ? 'aup.priceMissing' : 'aup.priceHint') },
          { label: t('aup.fee'), value: t('aup.feeValue'), sub: t('aup.feeHint') },
        ]} />
      </>
    );
  };

  return (
    <>
      <SideCard title={t('aup.title')} hint={t('aup.hint')} gap={pairId ? 16 : 12} testId="upsell-pair">
        {body()}
      </SideCard>
      {dialog === 'pick' ? <UpsellPairDialog product={product} currentPairId={pairId} onClose={() => setDialog(null)} /> : null}
      {/* Saqlangach mahsulot keshida juftlik `null` bo'ladi — oyna `pairId` ga bog'lanmaydi, aks holda javobdan oldin
          yopilib, xabar chiqmay qoladi. */}
      {dialog === 'remove' ? (
        <UpsellPairRemoveDialog product={product} pairName={pair?.name ?? `#${pairId ?? ''}`} onClose={() => setDialog(null)} />
      ) : null}
    </>
  );
}

/** Xato — oyna yopilmaydi, backend xabari bilan (400 o'zi bilan, 409 arxiv / rad etilgan / CPA o'chiq, 404). */
function SaveError({ title, error }: { title: string; error: unknown }) {
  return (
    <div className={styles.alert} role="alert" data-testid="upsell-pair-save-error">
      <CircleX aria-hidden />
      <div><p className={styles.alertTitle}>{title}</p><p>{getApiErrorMessage(error)}</p></div>
    </div>
  );
}

/**
 * «Upsell juftligi — mahsulot tanlash» (admin-offer.holatlar; telefonda varaq, Ph4): turi — faqat boshqa tovar
 * (EQ-14, 99-javob); mahsulot — sotuvdagi CPA mahsulotlaridan, o'zi va backend rad etadiganlari chiqmaydi, taklif
 * qilib bo'lmaydiganlari sababi bilan yopiq. Narx — tanlangan tovarning tasdiqlangan narxi (101), sotuvchi haqi
 * platformada (96), operator bonusi — superadmin sozlamasi (100); vaqt oynasi yo'q (97).
 */
function UpsellPairDialog({ product, currentPairId, onClose }: { product: AdminProduct; currentPairId: string | null; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery(PHONE);
  const id = useId();
  const candidatesQuery = useUpsellCandidatesQuery(true);
  const bonus = useOperatorBonusQuery(true).data;
  const save = useSetUpsellPairMutation();
  const [selected, setSelected] = useState<string | null>(currentPairId);
  const candidates = useMemo(() => upsellCandidates(candidatesQuery.data ?? [], product.id), [candidatesQuery.data, product.id]);
  const chosen = candidates.find((item) => item.product.id === selected) ?? null;
  const ready = Boolean(chosen && !chosen.blocker && chosen.product.id !== currentPairId);
  const sum = (value: number) => t('affiliateHome.sum', { amount: formatMoney(value) });

  const options: SelectOption[] = candidates.map(({ product: item, blocker }, index) => ({
    value: item.id,
    label: item.name,
    description: item.approvedPrice === null ? undefined
      : item.stock ? t('aup.optionInfo', { price: sum(item.approvedPrice), stock: formatMoney(item.stock.available) }) : sum(item.approvedPrice),
    disabled: Boolean(blocker),
    reason: blocker ? t('aup.optionReason', { reason: t(`aup.short.${blocker}`) }) : undefined,
    separatorBefore: Boolean(blocker) && index > 0 && !candidates[index - 1].blocker,
    searchText: item.slug,
  }));
  const blocked = candidates.filter((item) => item.blocker);
  const example = blocked[0];
  const hint = [
    t('aup.productHint'),
    example?.blocker ? t(blocked.length > 1 ? 'aup.productHintBlockedMore' : 'aup.productHintBlocked', { name: example.product.name, reason: t(`aup.short.${example.blocker}`), count: blocked.length - 1 }) : null,
  ].filter(Boolean).join(' ');
  const bonusRow = bonus
    ? bonus.upsellBonus > 0
      ? { value: sum(bonus.upsellBonus), sub: t('aup.bonusHint') }
      : { value: t('aup.bonusZero'), sub: t('aup.bonusZeroHint') }
    : { value: '—', sub: t('aup.bonusUnknown') };

  const submit = () => {
    if (!chosen || !ready || save.isPending) return;
    const pair = chosen.product;
    save.mutate({ id: product.id, productId: pair.id }, {
      onSuccess: () => {
        notification.success({ title: t('aup.saved'), description: t('aup.savedText', { main: product.name, pair: pair.name }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      title={t('aup.title')}
      description={t('aup.dialogDesc', { name: product.name })}
      icon={<Shuffle />}
      tone="neutral"
      locked={save.isPending}
      onClose={onClose}
      testId="upsell-pair-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('moderation.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!ready} saving={save.isPending} savingLabel={t('moderation.saving')} shortcut={false}>{t('aup.save')}</DialogPrimary>
        </>
      )}
    >
      <div>
        <p id={`${id}-type`} className={styles.label}>{t('aup.type')}</p>
        <div className={styles.segment} role="radiogroup" aria-labelledby={`${id}-type`}>
          <button type="button" role="radio" aria-checked="true">{t('aup.kind')}</button>
        </div>
      </div>
      <div>
        <label htmlFor={`${id}-product`} className={styles.label}>{t('aup.product')}</label>
        <SearchSelect
          id={`${id}-product`}
          label={t('aup.product')}
          sheetHint={t('aup.dialogDesc', { name: product.name })}
          searchLabel={t('aup.productSearch')}
          emptyText={(query) => t('aup.productSearchEmpty', { query })}
          value={selected}
          options={options}
          placeholder={t('aup.productPlaceholder')}
          searchable
          loading={candidatesQuery.isPending}
          disabled={save.isPending || candidatesQuery.isError || (candidatesQuery.isSuccess && !candidates.length)}
          describedBy={`${id}-product-hint`}
          onChange={(value) => {
            setSelected(value);
            save.reset();
          }}
        />
        {candidatesQuery.isError ? (
          <div className={styles.alert} role="alert" id={`${id}-product-hint`} data-testid="upsell-pair-list-error">
            <CircleX aria-hidden />
            <div>
              <p className={styles.alertTitle}>{t('aup.listError')}</p>
              <p>{getApiErrorMessage(candidatesQuery.error)}</p>
              <button type="button" className={styles.textButton} onClick={() => void candidatesQuery.refetch()}><RefreshCw aria-hidden />{t('aup.retry')}</button>
            </div>
          </div>
        ) : (
          <p id={`${id}-product-hint`} className={styles.hint}>{candidatesQuery.isSuccess && !candidates.length ? t('aup.listEmpty') : hint}</p>
        )}
      </div>
      <dl className={styles.rows}>
        <div>
          <dt>{t('aup.price')}</dt>
          <dd data-testid="upsell-pair-price">
            {chosen?.product.approvedPrice != null ? sum(chosen.product.approvedPrice) : '—'}
            <span className={styles.sub}>{t('aup.priceHint')}</span>
          </dd>
        </div>
        <div>
          <dt>{t('aup.fee')}</dt>
          <dd>{t('aup.feeValue')}<span className={styles.sub}>{t('aup.feeHint')}</span></dd>
        </div>
        <div>
          <dt>{t('aup.bonus')}</dt>
          <dd data-testid="upsell-pair-bonus">{bonusRow.value}<span className={styles.sub}>{bonusRow.sub}</span></dd>
        </div>
      </dl>
      <p className={styles.note}>{t('aup.note')}</p>
      {save.isError ? <SaveError title={t('aup.saveError')} error={save.error} /> : null}
    </Dialog>
  );
}

/** Juftlikni olib tashlash — tasdiq bilan (`productId: null`); xato bo'lsa oyna yopilmaydi. */
function UpsellPairRemoveDialog({ product, pairName, onClose }: { product: AdminProduct; pairName: string; onClose: () => void }) {
  const { t } = useTranslation();
  // Nom ochilgandagi holicha — saqlangach kesh yangilanib, yopilguncha matn o'zgarmasin.
  const [name] = useState(pairName);
  const { notification } = App.useApp();
  const phone = useMediaQuery(PHONE);
  const save = useSetUpsellPairMutation();
  const remove = () => {
    if (save.isPending) return;
    save.mutate({ id: product.id, productId: null }, {
      onSuccess: () => {
        notification.success({ title: t('aup.removed'), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
    });
  };
  return (
    <Dialog
      open
      title={t('aup.removeTitle')}
      description={product.name}
      icon={<Trash2 />}
      tone="danger"
      locked={save.isPending}
      onClose={onClose}
      testId="upsell-pair-remove-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={save.isPending}>{t('moderation.cancel')}</DialogCancel>
          <DialogPrimary danger onClick={remove} saving={save.isPending} savingLabel={t('moderation.saving')} shortcut={false}>{t('aup.removeConfirm')}</DialogPrimary>
        </>
      )}
    >
      <p className={styles.dialogText}>{t('aup.removeText', { main: product.name, pair: name })}</p>
      {save.isError ? <SaveError title={t('aup.removeError')} error={save.error} /> : null}
    </Dialog>
  );
}
