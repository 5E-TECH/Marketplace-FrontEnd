import { App } from 'antd';
import { Info } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useAdminCategoryNames } from '../../features/categories/api/categoryQueries';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { SellersSectionTabs } from '../../features/adminSellers/ui/SellersSectionTabs';
import { emptyDraft, formFromSegment, loadBroadcastDraft } from '../../features/broadcasts/lib/broadcastRules';
import type { Broadcast, BroadcastDraft } from '../../features/broadcasts/model/broadcastTypes';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../shared/i18n/useTranslation';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import { BroadcastComposer } from './components/BroadcastComposer';
import { BroadcastHistory } from './components/BroadcastHistory';
import styles from './AdminBroadcastsPage.module.css';

/**
 * «Ommaviy xabarlar» (FE-62; admin-ommaviy-xabarlar №186 — taxta chizilmagan, karkas-E: «Sotuvchilar» bo'limidagi tab):
 * superadmin sotuvchilar segmentiga yangi offer yoki aksiya xabarini yuboradi (BE-87, ADM-7), admin va superadmin
 * tarix va yuborish holatini ko'radi. Backend: ko'rib chiqish va yuborish — faqat SUPERADMIN (admin uchun forma yo'q),
 * tarix — ADMIN va SUPERADMIN.
 */
export default function AdminBroadcastsPage() {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const layout = useShellLayout();
  const role = useCurrentUserQuery().data?.role;
  const superadmin = role === 'SUPERADMIN';
  const names = useAdminCategoryNames();
  const categoryName = useCallback((id: string) => names.get(id), [names]);
  const [draft, setDraft] = useState<BroadcastDraft>(() => loadBroadcastDraft() ?? emptyDraft());

  // Tarixdagi xabar nusxasi formaga (xato bo'lganini yoki o'xshashini qayta yuborish) — sahifa tepasiga.
  const reuse = (broadcast: Broadcast) => {
    setDraft({
      segment: formFromSegment(broadcast.segment),
      offerId: broadcast.offer?.id ?? '',
      channels: [...broadcast.channels],
      title: broadcast.title,
      body: broadcast.body,
    });
    void message.info(t('bc.reused'));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  return (
    <div className={list.page} data-layout={layout}>
      <div className={list.top}><SellersSectionTabs current="broadcasts" /></div>
      {superadmin ? <BroadcastComposer draft={draft} onDraft={setDraft} categoryName={categoryName} /> : null}
      {role && !superadmin ? (
        <div className={styles.note} role="note" data-testid="broadcast-admin-note">
          <Info aria-hidden />
          <p>{t('bc.adminNote')}</p>
        </div>
      ) : null}
      <BroadcastHistory phone={layout === 'phone'} categoryName={categoryName} onReuse={superadmin ? reuse : null} />
    </div>
  );
}
