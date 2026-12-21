import { Globe, Plus } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useLegalCountsQueries, useLegalPublishesQuery } from '../../../features/legalDocuments/api/legalDocumentsQueries';
import { LEGAL_TYPES, type LegalType, type VersionRow } from '../../../features/legalDocuments/model/legalTypes';
import { LegalDocumentModal } from '../../../features/sellerAuth/ui/LegalDocumentModal';
import { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { usePageBack, usePageTitle } from '../../../shared/ui/PageHeader/pageTitle';
import type { SettingsLayout } from '../components/FraudSection';
import { LoadError, LoadingRow } from '../platform/SettingsParts';
import { findDoc, type DocEntry } from './legalCatalog';
import { layoutOf, useNavInfos } from './legalHooks';
import { LegalAuditDialog, LegalCompareDialog, type ComparePick } from './LegalDialogs';
import { LegalDocCard } from './LegalDocCard';
import { LegalJournalCard } from './LegalJournalCard';
import { LegalDocNav, LegalDocPicker, LegalRulesCard } from './LegalNav';
import { LegalVersionsCard } from './LegalVersionsCard';
import { useLegalDocData } from './useLegalDocData';
import styles from './Legal.module.css';

/** «Hujjatlar» 280 + 20 + karta kamida 560 — torroq ekranda ro'yxat o'rniga tanlov (Sozlamalar karkasi kabi). */
const LIST_QUERY = '(min-width: 1180px)';

/**
 * «Ofertalar va shartnomalar» (superadmin-ofertalar, FE-49): `/admin/settings/offers?doc=…`. Superadmin yangi versiya
 * e'lon qiladi (alohida sahifa, faqat SUPERADMIN), admin — faqat ko'radi: joriy versiya, versiyalar, qabul jurnali,
 * solishtirish va audit.
 */
export function LegalDocumentsPage() {
  const { t } = useTranslation();
  const shell = useShellLayout();
  const layout = layoutOf(shell);
  const list = useMediaQuery(LIST_QUERY) && shell === 'desktop';
  usePageTitle(t('lgd.title'));
  usePageBack({ path: '/admin/settings', label: t('nav.settings') });
  const [params] = useSearchParams();
  const doc = findDoc(params.get('doc'));
  const canPublish = useCurrentUserQuery().data?.role === 'SUPERADMIN';
  const infos = useNavInfos();
  const publishes = useLegalPublishesQuery();
  const [auditOpen, setAuditOpen] = useState(false);

  const main = doc.kind === 'backend'
    ? <BackendDocument key={doc.slug} type={doc.slug as LegalType} layout={layout} canPublish={canPublish} />
    : <OtherDocument doc={doc} layout={layout} />;
  const audit = auditOpen ? <LegalAuditDialog entries={publishes.data ?? []} onClose={() => setAuditOpen(false)} /> : null;

  if (list) {
    return (
      <div className={styles.page} data-testid="legal-docs" data-doc={doc.slug}>
        <div className={styles.side}><LegalDocNav current={doc.slug} infos={infos} onAudit={() => setAuditOpen(true)} /></div>
        <div className={styles.main}>{main}</div>
        {audit}
      </div>
    );
  }
  return (
    <div className={styles.stack} data-layout={layout} data-bar={doc.kind === 'backend'} data-testid="legal-docs" data-doc={doc.slug}>
      <LegalDocPicker current={doc.slug} infos={infos} />
      {main}
      <LegalRulesCard layout={layout} onAudit={() => setAuditOpen(true)} />
      {audit}
    </div>
  );
}

function BackendDocument({ type, layout, canPublish }: { type: LegalType; layout: SettingsLayout; canPublish: boolean }) {
  const [now] = useState(() => Date.now());
  const data = useLegalDocData(type, now);
  const [compare, setCompare] = useState<ComparePick | null>(null);
  const [viewing, setViewing] = useState<VersionRow | null>(null);
  const counts = useLegalCountsQueries()[LEGAL_TYPES.indexOf(type)];

  if (data.error) {
    return <section className={styles.card} data-layout={layout}><LoadError error={data.error} retrying={data.fetching} onRetry={data.refetch} /></section>;
  }
  if (data.loading || !data.current.data) return <section className={styles.card} data-layout={layout}><LoadingRow /></section>;
  const current = data.current.data;
  return (
    <>
      <LegalDocCard
        type={type}
        layout={layout}
        current={current}
        rows={data.rows}
        entry={data.currentEntry}
        scheduled={data.scheduled}
        counts={counts?.isSuccess ? counts.data : undefined}
        canPublish={canPublish}
        onCompare={() => setCompare({ left: null, right: null })}
      />
      <LegalVersionsCard
        type={type}
        layout={layout}
        rows={data.rows}
        fromAudit={data.fromAudit}
        onView={setViewing}
        onCompare={(row) => setCompare({ left: row.version, right: current.version })}
      />
      <LegalJournalCard type={type} layout={layout} currentVersion={current.version} />
      {compare ? <LegalCompareDialog type={type} rows={data.rows} pick={compare} phone={layout === 'phone'} onClose={() => setCompare(null)} /> : null}
      <LegalDocumentModal
        document={viewing?.text ? { type, version: viewing.version, effectiveAt: viewing.from, summary: viewing.text.summary, sections: viewing.text.sections } : null}
        onClose={() => setViewing(null)}
      />
    </>
  );
}

/** Saytdagi (mijoz) hujjatlar va 2-bosqich: versiyasi bu sahifada yuritilmaydi (holat 8). */
function OtherDocument({ doc, layout }: { doc: DocEntry; layout: SettingsLayout }) {
  const { t } = useTranslation();
  const later = doc.kind === 'later';
  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="lgd-doc-h" data-testid="legal-doc" data-kind={doc.kind}>
      <div className={styles.head}>
        <div className={styles.headText}>
          <div className={styles.titleRow}>
            <h2 id="lgd-doc-h" className={styles.title}>{t(doc.name)}</h2>
            <span className={styles.tag} data-kind="STAGE">{later ? t('lgd.later.chip') : t('lgd.site.chip')}</span>
          </div>
          <p className={styles.desc}>{later ? t('lgd.later.desc') : t(doc.sub)}</p>
        </div>
        {later ? (
          <div className={styles.actions}>
            <button type="button" className={`${styles.button} ${styles.primary}`} disabled><Plus aria-hidden />{t('lgd.newVersion')}</button>
          </div>
        ) : null}
      </div>
      <div className={styles.note} role="note" data-testid="legal-doc-other">
        <Globe aria-hidden />
        <div className={styles.noteBody}>
          <p className={styles.noteTitle}>{later ? t('lgd.later.title') : t('lgd.site.title')}</p>
          <p className={styles.noteText}>{later ? t('lgd.later.text') : t('lgd.site.text')}</p>
        </div>
      </div>
      {later ? <p className={styles.small}>{t('lgd.later.button')}</p> : null}
    </section>
  );
}

