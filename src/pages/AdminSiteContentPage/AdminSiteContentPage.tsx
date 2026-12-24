import { useLocation } from 'react-router-dom';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import { BannersPanel } from './components/BannersPanel';
import { CollectionsPanel } from './components/CollectionsPanel';
import { SiteContentTabs, type SiteContentSection } from './components/ContentParts';

/**
 * Admin «Sayt kontenti» (FE-55; admin-sayt-kontenti №185, SAYT-1, DZ-09 bosh-1 / bosh-3; taxta chizilmagan —
 * «Akademiya» va «Sahifalar» ro'yxati naqshidan): asosiy sayt bosh sahifasidagi bannerlar (`/admin/content`) va
 * to'plamlar (`/admin/content/collections`). ADMIN, SUPERADMIN (backend ham shu rollar).
 */
export default function AdminSiteContentPage() {
  const { pathname } = useLocation();
  const layout = useShellLayout();
  const section: SiteContentSection = pathname.startsWith('/admin/content/collections') ? 'collections' : 'banners';
  // «To‘plamlar» — o‘sha sahifaning tabi: yuqori qatorda «‹ Sayt kontenti» havolasi kerak emas.
  usePageBack('none');
  return (
    <div className={list.page} data-layout={layout === 'desktop' ? 'desktop' : layout === 'phone' ? 'phone' : 'tablet'} data-testid="stc-page">
      <div className={list.top}><SiteContentTabs current={section} /></div>
      {section === 'banners' ? <BannersPanel /> : <CollectionsPanel />}
    </div>
  );
}
