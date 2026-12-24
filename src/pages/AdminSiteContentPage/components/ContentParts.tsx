import { App } from 'antd';
import { ArrowDown, ArrowUp, CalendarClock, CircleCheck, CircleOff, Clock3, EyeOff, Info, Trash2 } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import tabs from '../../../features/adminFraud/ui/SectionTabs.module.css';
import { useSiteBannersQuery, useSiteCollectionsQuery } from '../../../features/siteContent/api/siteContentApi';
import type { BannerStatus, CollectionStatus } from '../../../features/siteContent/model/siteContentTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import ac from '../../AdminAcademyPage/AdminAcademyPage.module.css';
import { DialogAlert } from '../../AdminAcademyPage/components/Fields';
import own from '../AdminSiteContentPage.module.css';

export type SiteContentSection = 'banners' | 'collections';

const PATHS: Record<SiteContentSection, string> = {
  banners: '/admin/content',
  collections: '/admin/content/collections',
};

/** «Bannerlar · To‘plamlar» — pill tablar (Firibgarlik markazi / Sotuvchilar naqshi); son — server ro‘yxati uzunligi. */
export function SiteContentTabs({ current }: { current: SiteContentSection }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const banners = useSiteBannersQuery();
  const collections = useSiteCollectionsQuery();
  const counts: Record<SiteContentSection, number | null> = {
    banners: banners.data?.available ? banners.data.data.length : null,
    collections: collections.data?.available ? collections.data.data.length : null,
  };
  return (
    <div role="tablist" aria-label={t('stc.tabs')} className={tabs.tabs}>
      {(Object.keys(PATHS) as SiteContentSection[]).map((section) => (
        <button
          key={section}
          type="button"
          role="tab"
          aria-selected={current === section}
          className={tabs.tab}
          onClick={() => { if (current !== section) void navigate(PATHS[section]); }}
          data-testid={`stc-tab-${section}`}
        >
          {t(`stc.tab.${section}`)}
          {counts[section] !== null ? <span className={tabs.count}>{counts[section]}</span> : null}
        </button>
      ))}
    </div>
  );
}

/** Banner holati — so‘z doim yoziladi (komponentlar-E §2). */
export function BannerStatusBadge({ status }: { status: BannerStatus }) {
  const { t } = useTranslation();
  const view = {
    ACTIVE: { tone: 'success', icon: CircleCheck },
    SCHEDULED: { tone: 'info', icon: CalendarClock },
    EXPIRED: { tone: 'warning', icon: Clock3 },
    OFF: { tone: 'muted', icon: CircleOff },
  } as const;
  return <Badge tone={view[status].tone} icon={view[status].icon} testId="stc-status">{t(`stc.status.${status}`)}</Badge>;
}

export function CollectionStatusBadge({ status }: { status: CollectionStatus }) {
  const { t } = useTranslation();
  const view = {
    VISIBLE: { tone: 'success', icon: CircleCheck },
    EMPTY: { tone: 'warning', icon: EyeOff },
    OFF: { tone: 'muted', icon: CircleOff },
  } as const;
  return <Badge tone={view[status].tone} icon={view[status].icon} testId="stc-status">{t(`stc.collection.status.${status}`)}</Badge>;
}

/** Saytda ko‘rinish kechikishi (qabul mezoni) — panel boshida. */
export function CacheNote({ children, testId }: { children: ReactNode; testId: string }) {
  return <p className={own.cacheNote} role="note" data-testid={testId}><Info aria-hidden /><span>{children}</span></p>;
}

/** Yuqoriga / pastga (tartib — butun ro‘yxat bilan `PATCH …/order`). */
export function OrderButtons({ index, count, disabled, onMove, label, touch }: {
  index: number;
  count: number;
  disabled: boolean;
  onMove: (delta: -1 | 1) => void;
  label: string;
  touch?: boolean;
}) {
  const { t } = useTranslation();
  const className = `${ac.iconButton}${touch ? ` ${own.touch}` : ''}`;
  return (
    <span className={own.order}>
      <span className={own.orderNo} aria-hidden>{index + 1}</span>
      <button type="button" className={className} onClick={() => onMove(-1)} disabled={disabled || index === 0}
        aria-label={t('stc.order.up', { name: label })} title={t('stc.order.upShort')} data-testid="stc-up">
        <ArrowUp aria-hidden />
      </button>
      <button type="button" className={className} onClick={() => onMove(1)} disabled={disabled || index === count - 1}
        aria-label={t('stc.order.down', { name: label })} title={t('stc.order.downShort')} data-testid="stc-down">
        <ArrowDown aria-hidden />
      </button>
    </span>
  );
}

/** O‘chirish oynasi: banner yoki to‘plam saytdan darhol yo‘qoladi; qaytarib bo‘lmaydi. */
export function DeleteDialog({ title, name, text, onClose, onConfirm, testId }: {
  title: string;
  name: string;
  text: string;
  onClose: () => void;
  onConfirm: () => Promise<unknown>;
  testId: string;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = () => {
    setSaving(true);
    setError(null);
    onConfirm()
      .then(() => {
        notification.success({ title: t('stc.deleted'), description: name, placement: 'bottomRight', duration: 4 });
        onClose();
      })
      .catch((reason: unknown) => {
        setSaving(false);
        setError(getApiErrorMessage(reason));
      });
  };
  return (
    <Dialog open title={title} description={name} icon={<Trash2 />} tone="danger" width={480} locked={saving} onClose={onClose} testId={testId}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('stc.cancel')}</DialogCancel>
          <DialogPrimary onClick={confirm} saving={saving} savingLabel={t('stc.deleting')} danger shortcut={false}>{t('stc.delete')}</DialogPrimary>
        </>
      )}
    >
      <div className={ac.form}>
        <p className={ac.muted}>{text}</p>
        <DialogAlert message={error} title={t('stc.serverError')} testId={`${testId}-error`} />
      </div>
    </Dialog>
  );
}
