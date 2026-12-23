import type { ReactNode } from 'react';
import { Navigate, useParams } from 'react-router-dom';
import { useFraudSettingsQuery } from '../../features/fraudSettings/api/fraudSettingsQueries';
import { lastChange } from '../../features/fraudSettings/lib/fraudRules';
import { CALL_SPECS, LEAD_SPECS, MONEY_SPECS, PRICE_SPECS } from '../../features/platformSettings/lib/settingsCatalog';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import PlaceholderPage from '../PlaceholderPage/PlaceholderPage';
import { FraudSection, type SettingsLayout } from './components/FraudSection';
import { LegalDocumentsPage } from './legal/LegalDocumentsPage';
import { SectionAbout, SectionPicker, SettingsNav, type LastChangeInfo } from './components/SettingsNav';
import { DeliverySettingsPage } from './platform/DeliverySettingsPage';
import { PriceLevelsPage } from './platform/priceLevels/PriceLevelsPage';
import { PriceSection } from './platform/PriceSection';
import { RulesSection } from './platform/RulesSection';
import { TelephonySection } from './telephony/TelephonySection';
import { useTelephonyLastChange } from './telephony/useTelephonyText';
import { usePlatformSettings } from './platform/usePlatformSettings';
import { DEFAULT_SECTION, findSection, type SettingsGroup, type SettingsSection } from './settingsSections';
import styles from './AdminSettingsPage.module.css';

/** «Bo‘limlar» 280 + 20 + karta kamida 560 — shundan torroq ekranda ro'yxat o'rniga tanlov tugmasi. */
const LIST_QUERY = '(min-width: 1180px)';

/** FE-14 bo'limlari: narx kalkulyatori va qoidalar sahifasi (pul, lid, qo'ng'iroq vaqti — bitta sahifada). */
const RULES = new Set(['money', 'lead-rules', 'call-hours']);

/**
 * Sozlamalar (P-SA1 karkasi): `/admin/settings` va `/admin/settings/price` — «Narx kalkulyatori» (FE-14);
 * `money`, `lead-rules`, `call-hours` — qoidalar sahifasi (FE-14); `fraud` — «Firibgarlik qoidalari» (FE-21);
 * `delivery` — alohida sahifa «Yetkazish ko‘rinishi» (FE-14); `telephony` — chiquvchi raqamlar, javob foizi tekshiruvi va
 * yozuv saqlash muddati (FE-68). Qolganlari — «Bo‘lim tayyorlanmoqda».
 * Noma'lum bo'lim — sozlamalarning boshiga.
 */
export default function AdminSettingsPage() {
  const { section: slug } = useParams();
  const found = findSection(slug ?? DEFAULT_SECTION);
  if (!found) return <Navigate to="/admin/settings" replace />;
  const current = found.section.slug;
  if (current === 'delivery') return <DeliverySettingsPage />;
  if (current === 'price-levels') return <PriceLevelsPage />;
  if (current === 'offers') return <LegalDocumentsPage />;
  if (current === 'price' || RULES.has(current)) return <PlatformSettingsPage group={found.group} section={found.section} />;
  if (current === 'telephony') return <TelephonySettingsPage group={found.group} section={found.section} />;
  return <OtherSettingsPage group={found.group} section={found.section} />;
}

const layoutOf = (layout: ReturnType<typeof useShellLayout>): SettingsLayout => (layout === 'phone' ? 'phone' : layout === 'desktop' ? 'desktop' : 'tablet');

/** Karkas: desktopda «Bo‘limlar» + bo'lim; torroq ekranda — tanlov tugmasi, bo'lim va «Bo‘lim haqida». */
function SettingsFrame({ group, section, last, children }: { group: SettingsGroup; section: SettingsSection; last: LastChangeInfo | null; children: ReactNode }) {
  const layout = useShellLayout();
  const list = useMediaQuery(LIST_QUERY) && layout === 'desktop';
  // «Orqaga» yo'q: bo'limlar shu sahifaning o'zida tanlanadi.
  usePageBack('none');
  if (list) {
    return (
      <div className={styles.page} data-testid="admin-settings">
        <div className={styles.side}><SettingsNav current={section.slug} last={last} /></div>
        <div className={styles.main}>{children}</div>
      </div>
    );
  }
  return (
    <div className={styles.stack} data-layout={layout} data-testid="admin-settings">
      <SectionPicker group={group} section={section} phone={layout === 'phone'} />
      {children}
      <SectionAbout last={last} />
    </div>
  );
}

function PlatformSettingsPage({ group, section }: { group: SettingsGroup; section: SettingsSection }) {
  const layout = layoutOf(useShellLayout());
  const data = usePlatformSettings();
  const price = section.slug === 'price';
  // «Bu bo‘limda oxirgi o‘zgarish» — shu sahifadagi qiymatlar auditidan (rejalashtirilgani ham o'zgarish).
  const latest = data.history(price ? PRICE_SPECS : [...MONEY_SPECS, ...LEAD_SPECS, ...CALL_SPECS])[0] ?? null;
  const last: LastChangeInfo | null = latest ? { at: latest.createdAt, name: latest.actorName, comment: latest.comment } : null;
  return (
    <SettingsFrame group={group} section={section} last={last}>
      {price ? <PriceSection layout={layout} data={data} /> : <RulesSection layout={layout} data={data} slug={section.slug} />}
    </SettingsFrame>
  );
}

function OtherSettingsPage({ group, section }: { group: SettingsGroup; section: SettingsSection }) {
  const layout = layoutOf(useShellLayout());
  const { t } = useTranslation();
  const fraud = section.slug === 'fraud';
  const query = useFraudSettingsQuery();
  const latest = fraud ? lastChange(query.data) : null;
  // Tizim kiritgan boshlang'ich qiymatlar (migratsiya: kim yo'q, izohi ichki) — «Tizim · boshlang‘ich qiymatlar».
  const comment = latest?.comment ?? (latest?.system ? t('fs.lastInitial') : null);
  const last: LastChangeInfo | null = latest ? { at: latest.createdAt, name: latest.system ? t('fs.hist.system') : latest.changedByName, comment } : null;
  return (
    <SettingsFrame group={group} section={section} last={last}>
      {fraud ? <FraudSection layout={layout} /> : <PlaceholderPage />}
    </SettingsFrame>
  );
}

/** «Telefoniya» (FE-68): «Bo‘lim haqida» dagi oxirgi o'zgarish — bo'lim tarixining eng yangi yozuvi. */
function TelephonySettingsPage({ group, section }: { group: SettingsGroup; section: SettingsSection }) {
  const layout = layoutOf(useShellLayout());
  const last = useTelephonyLastChange();
  return (
    <SettingsFrame group={group} section={section} last={last}>
      <TelephonySection layout={layout} />
    </SettingsFrame>
  );
}
