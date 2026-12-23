import { Plus } from 'lucide-react';
import { useCallback, useState } from 'react';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { useAdminCategoryNames } from '../../features/categories/api/categoryQueries';
import { useRepeatCampaignsQuery, useRepeatSettingsQuery } from '../../features/repeatPurchase/api/repeatPurchaseApi';
import type { CampaignStatus } from '../../features/repeatPurchase/model/repeatPurchaseTypes';
import { SiteContentTabs } from '../../features/repeatPurchase/ui/SiteContentTabs';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../shared/i18n/useTranslation';
import b from '../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import { CAMPAIGNS_PAGE_SIZE, CampaignList } from './components/CampaignList';
import { CampaignDialog } from './components/CampaignDialog';
import { ConsentPanel } from './components/ConsentPanel';
import { SettingsCard } from './components/SettingsCard';
import styles from './AdminRepeatCampaignsPage.module.css';

/**
 * «Sayt kontenti · Takroriy xarid» (FE-83, SAYT-4 + SAYT-5; admin-takroriy-xarid №189 — taxta chizilmagan, karkas-E:
 * «Sayt kontenti» bandi ichidagi tab; «Ommaviy xabarlar» (FE-62) naqshida). Admin rozilik bergan avvalgi mijozlarga
 * takroriy xarid kampaniyasini yaratadi va natijalarini ko'radi; ulush foizi va taklif sozlamasi — serverdan
 * (SUPERADMIN o'zgartiradi). Kampaniya yo'llari backendda hali yo'q — server 404 bersa ochiq holat, yaratish tugmasi
 * yo'q; mijoz roziligini tekshirish va bekor qilish (real) ishlayveradi.
 */
export default function AdminRepeatCampaignsPage() {
  const { t } = useTranslation();
  const layout = useShellLayout();
  const role = useCurrentUserQuery().data?.role;
  const superadmin = role === 'SUPERADMIN';
  const names = useAdminCategoryNames();
  const categoryName = useCallback((id: string) => names.get(id), [names]);
  const settings = useRepeatSettingsQuery();
  const [status, setStatus] = useState<CampaignStatus | null>(null);
  const [page, setPage] = useState(1);
  const campaigns = useRepeatCampaignsQuery({ ...(status ? { status } : {}), page, limit: CAMPAIGNS_PAGE_SIZE });
  const [creating, setCreating] = useState(false);

  const settingsData = settings.data?.available ? settings.data.data : null;
  const campaignsReady = campaigns.data?.available === true;
  const percentOff = settingsData !== null && settingsData.sharePercent <= 0;

  return (
    <div className={`${list.page} ${styles.page}`} data-layout={layout} data-testid="repeat-campaigns-page">
      <div className={`${list.top} ${styles.top}`}>
        <SiteContentTabs current="repeat" />
        {campaignsReady ? (
          <button
            type="button"
            className={`${b.button} ${b.primary}`}
            onClick={() => setCreating(true)}
            disabled={percentOff}
            title={percentOff ? t('rp.set.percentOffHint') : undefined}
            data-testid="repeat-new"
          >
            <Plus aria-hidden />{t('rp.admin.new')}
          </button>
        ) : null}
      </div>
      <SettingsCard query={settings} superadmin={superadmin} roleKnown={Boolean(role)} />
      <CampaignList
        query={campaigns}
        status={status}
        onStatus={(next) => { setStatus(next); setPage(1); }}
        page={page}
        onPage={setPage}
        phone={layout === 'phone'}
        categoryName={categoryName}
      />
      <ConsentPanel />
      {creating ? (
        <CampaignDialog
          settings={settingsData}
          onClose={() => setCreating(false)}
          onCreated={() => { setCreating(false); setStatus(null); setPage(1); }}
        />
      ) : null}
    </div>
  );
}
