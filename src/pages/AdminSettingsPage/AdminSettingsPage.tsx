import { Navigate, useParams } from 'react-router-dom';
import { useFraudSettingsQuery } from '../../features/fraudSettings/api/fraudSettingsQueries';
import { lastChange } from '../../features/fraudSettings/lib/fraudRules';
import { useShellLayout } from '../../layouts/AppShell/useShellLayout';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack } from '../../shared/ui/PageHeader/pageTitle';
import PlaceholderPage from '../PlaceholderPage/PlaceholderPage';
import { FraudSection } from './components/FraudSection';
import { SectionAbout, SectionPicker, SettingsNav, type LastChangeInfo } from './components/SettingsNav';
import { DEFAULT_SECTION, findSection } from './settingsSections';
import styles from './AdminSettingsPage.module.css';

/** «Bo‘limlar» 280 + 20 + karta kamida 560 — shundan torroq ekranda ro'yxat o'rniga tanlov tugmasi. */
const LIST_QUERY = '(min-width: 1180px)';

/**
 * Sozlamalar (P-SA1 karkasi, FE-21): `/admin/settings` va `/admin/settings/fraud` — «Firibgarlik qoidalari»;
 * boshqa bo'limlar hali qurilmagan — «Bo‘lim tayyorlanmoqda». Noma'lum bo'lim — sozlamalarning boshiga.
 */
export default function AdminSettingsPage() {
  const { section: slug } = useParams();
  const layout = useShellLayout();
  const list = useMediaQuery(LIST_QUERY) && layout === 'desktop';
  const found = findSection(slug ?? DEFAULT_SECTION);
  const fraud = found?.section.slug === 'fraud';
  const query = useFraudSettingsQuery();
  // «Orqaga» yo'q: bo'limlar shu sahifaning o'zida tanlanadi.
  usePageBack('none');

  if (!found) return <Navigate to="/admin/settings" replace />;

  const latest = fraud ? lastChange(query.data) : null;
  const last: LastChangeInfo | null = latest ? { at: latest.createdAt, name: latest.changedByName, comment: latest.comment } : null;
  const content = fraud ? <FraudSection layout={layout === 'phone' ? 'phone' : layout === 'desktop' ? 'desktop' : 'tablet'} /> : <PlaceholderPage />;

  if (list) {
    return (
      <div className={styles.page} data-testid="admin-settings">
        <div className={styles.side}><SettingsNav current={found.section.slug} last={last} /></div>
        <div className={styles.main}>{content}</div>
      </div>
    );
  }
  return (
    <div className={styles.stack} data-layout={layout} data-testid="admin-settings">
      <SectionPicker group={found.group} section={found.section} phone={layout === 'phone'} />
      {content}
      <SectionAbout last={last} />
    </div>
  );
}
