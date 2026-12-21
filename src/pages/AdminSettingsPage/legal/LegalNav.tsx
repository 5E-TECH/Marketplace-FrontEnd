import { Dropdown } from 'antd';
import { ChevronDown, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { SettingsLayout } from '../components/FraudSection';
import { DOCS, docPath, type DocEntry, type DocSlug } from './legalCatalog';
import styles from './Legal.module.css';

/** Ro'yxatdagi hujjat holati: joriy versiya, matnsizmi, qayta qabul kerak bo'lganlar soni (jurnal bo'lsa). */
export interface NavInfo {
  version: string | null;
  noText: boolean;
  reaccept: number | null;
}

export type NavInfos = Partial<Record<DocSlug, NavInfo>>;

function DocEnd({ doc, info }: { doc: DocEntry; info: NavInfo | undefined }) {
  const { t } = useTranslation();
  if (doc.kind === 'site') return <span className={styles.navEnd}><span className={styles.navMuted}>{t('lgd.nav.site')}</span></span>;
  if (doc.kind === 'later') return <span className={styles.navEnd}><span className={styles.tag} data-kind="STAGE">{t('lgd.nav.stage2')}</span></span>;
  if (!info?.version) return null;
  return (
    <span className={styles.navEnd}>
      {info.reaccept ? <span className={styles.count} title={t('lgd.nav.reacceptTitle', { count: info.reaccept })}>{info.reaccept}</span> : null}
      {info.noText
        ? <span className={styles.navMuted}>{doc.slug === 'wholesaler-contract' ? t('lgd.nav.paper') : t('lgd.nav.noText')}</span>
        : <span className={styles.navVersion}>{info.version}</span>}
    </span>
  );
}

/** «Kim e’lon qiladi» va «Qoida» + «Audit jurnali» (desktopda ro'yxat ostida, torroq ekranda alohida karta). */
function RulesText({ onAudit, grid = false }: { onAudit: () => void; grid?: boolean }) {
  const { t } = useTranslation();
  const who = (
    <>
      <p className={styles.footLabel}>{t('lgd.who.title')}</p>
      <p className={styles.footText}><strong>{t('lgd.who.role')}</strong>{t('lgd.who.text')}</p>
    </>
  );
  const rule = (
    <>
      <p className={styles.footLabel}>{t('lgd.rule.title')}</p>
      <p className={styles.footText}>{t('lgd.rule.text')}</p>
    </>
  );
  const audit = (
    <button type="button" className={`${styles.button} ${styles.link}`} onClick={onAudit} data-testid="legal-audit-open">
      {t('lgd.auditLink')}<ChevronRight aria-hidden />
    </button>
  );
  if (grid) {
    return (
      <>
        <div className={styles.rules}>
          <div className={styles.rule}>{who}</div>
          <div className={styles.rule}>{rule}</div>
        </div>
        {audit}
      </>
    );
  }
  return <>{who}{rule}{audit}</>;
}

export function LegalDocNav({ current, infos, onAudit }: { current: DocSlug; infos: NavInfos; onAudit: () => void }) {
  const { t } = useTranslation();
  return (
    <nav className={styles.nav} aria-labelledby="lgd-nav" data-testid="legal-nav">
      <p id="lgd-nav" className={styles.navTitle}>{t('lgd.nav.title')}</p>
      <ul className={styles.navList}>
        {DOCS.map((doc) => (
          <li key={doc.slug}>
            <Link to={docPath(doc.slug)} className={styles.navItem} aria-current={doc.slug === current ? 'page' : undefined} data-testid={`legal-nav-${doc.slug}`}>
              <span className={styles.navText}>
                <span className={styles.navName}>{t(doc.name)}</span>
                <span className={styles.navSub}>{t(doc.sub)}</span>
              </span>
              <DocEnd doc={doc} info={infos[doc.slug]} />
            </Link>
          </li>
        ))}
      </ul>
      <div className={styles.navFoot}><RulesText onAudit={onAudit} /></div>
    </nav>
  );
}

/** Planshet va telefon: «HUJJAT · 7 TA» tanlovi (dizayn planshet/mobil). */
export function LegalDocPicker({ current, infos }: { current: DocSlug; infos: NavInfos }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const doc = DOCS.find((item) => item.slug === current) ?? DOCS[0];
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={`${rowMenu.root} ${styles.pickerMenu}`}
      open={open}
      onOpenChange={setOpen}
      menu={{
        selectedKeys: [current],
        items: DOCS.map((item) => ({
          key: item.slug,
          label: (
            <span className={styles.pickerItem}>
              <span className={styles.navText}>
                <span className={styles.navName}>{t(item.name)}</span>
                <span className={styles.navSub}>{t(item.sub)}</span>
              </span>
              <DocEnd doc={item} info={infos[item.slug]} />
            </span>
          ),
        })),
        onClick: ({ key }) => {
          setOpen(false);
          void navigate(docPath(key as DocSlug));
        },
      }}
    >
      <button type="button" className={styles.picker} aria-label={t('lgd.nav.pick')} aria-expanded={open} data-testid="legal-picker">
        <span className={styles.pickerText}>
          <span className={styles.pickerLabel}>{t('lgd.nav.count', { count: DOCS.length })}</span>
          <span className={styles.pickerName}>{t(doc.name)}</span>
        </span>
        <DocEnd doc={doc} info={infos[doc.slug]} />
        <span className={styles.pickerToggle} aria-hidden><ChevronDown /></span>
      </button>
    </Dropdown>
  );
}

export function LegalRulesCard({ layout, onAudit }: { layout: SettingsLayout; onAudit: () => void }) {
  return (
    <section className={styles.card} data-layout={layout} data-gap="12">
      <RulesText onAudit={onAudit} grid />
    </section>
  );
}
