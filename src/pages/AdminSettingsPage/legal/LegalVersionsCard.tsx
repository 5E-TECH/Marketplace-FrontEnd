import { Dropdown } from 'antd';
import { CalendarClock, CircleCheck, CircleMinus, Download, Ellipsis, FilePen, FileText, FileWarning, GitCompareArrows, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import type { LegalType, VersionRow, VersionStatus } from '../../../features/legalDocuments/model/legalTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import type { SettingsLayout } from '../components/FraudSection';
import { useLegalPdf } from './legalHooks';
import styles from './Legal.module.css';

/** Qoralama qatori (yangi versiya sahifasida): e'lon qilinmagan. */
export type VersionStatusOrDraft = VersionStatus | 'DRAFT';

const STATUS: Record<VersionStatusOrDraft, { tone: string; icon: LucideIcon; label: TranslationKey }> = {
  CURRENT: { tone: 'success', icon: CircleCheck, label: 'lgd.vs.CURRENT' },
  SCHEDULED: { tone: 'info', icon: CalendarClock, label: 'lgd.vs.SCHEDULED' },
  OUTDATED: { tone: 'neutral', icon: CircleMinus, label: 'lgd.vs.OUTDATED' },
  NO_TEXT: { tone: 'warning', icon: FileWarning, label: 'lgd.vs.NO_TEXT' },
  DRAFT: { tone: 'neutral', icon: FilePen, label: 'lgd.vs.DRAFT' },
};

export function VersionStatusChip({ status }: { status: VersionStatusOrDraft }) {
  const { t } = useTranslation();
  const { tone, icon: Icon, label } = STATUS[status];
  return <span className={styles.chip} data-tone={tone}><Icon aria-hidden />{t(label)}</span>;
}

interface LegalVersionsCardProps {
  type: LegalType;
  layout: SettingsLayout;
  rows: readonly VersionRow[];
  /** Yangi versiya sahifasida — tepada «Qoralama» qatori. */
  draft?: string | null;
  /** Versiyalar ro'yxati (taklif) yo'q — ro'yxat e'lonlar jurnalidan. */
  fromAudit: boolean;
  onView?: (row: VersionRow) => void;
  onCompare?: (row: VersionRow) => void;
}

/**
 * «Versiyalar» (superadmin-ofertalar): desktopda jadval, planshetda «Amalda» ustunida e'lon satri, telefonda ro'yxat.
 * PDF — faqat joriy versiya (backend `GET /legal/documents/{type}/pdf`).
 */
export function LegalVersionsCard({ type, layout, rows, draft = null, fromAudit, onView, onCompare }: LegalVersionsCardProps) {
  const { t } = useTranslation();
  const pdf = useLegalPdf();
  const current = rows.find((row) => row.status === 'CURRENT' || row.status === 'NO_TEXT') ?? null;
  const scheduled = rows.some((row) => row.status === 'SCHEDULED');

  const effectiveText = (row: VersionRow) => {
    if (row.status === 'SCHEDULED') return row.from ? t('lgd.versions.scheduledAt', { at: tashkentDateTime(row.from) }) : '—';
    if (row.status === 'NO_TEXT') return t('lgd.versions.notPublished');
    if (!row.from) return '—';
    return row.to ? t('lgd.versions.range', { from: tashkentDay(row.from), to: tashkentDay(row.to) }) : t('lgd.versions.from', { from: tashkentDay(row.from) });
  };
  const publishedAt = (row: VersionRow) => (row.publishedAt ? tashkentDateTime(row.publishedAt) : row.from ? tashkentDateTime(row.from) : '—');
  const publishedBy = (row: VersionRow) => (row.publishedAt ? shortOptionalName(row.publishedBy) ?? '—' : t('lgd.info.initial'));

  const actions = (row: VersionRow) => {
    const canPdf = row.status === 'CURRENT' && row.version === current?.version;
    const items = [
      ...(row.text && onView ? [{ key: 'view', icon: <FileText aria-hidden />, label: t('lgd.versions.viewText') }] : []),
      ...(row.text && onCompare && current?.text && row.version !== current.version ? [{ key: 'compare', icon: <GitCompareArrows aria-hidden />, label: t('lgd.versions.compareCurrent') }] : []),
    ];
    return (
      <div className={styles.rowActions}>
        {canPdf ? (
          <button
            type="button"
            className={styles.iconButton}
            aria-label={t('lgd.versions.pdf', { version: row.version })}
            title={t('lgd.versions.pdf', { version: row.version })}
            onClick={() => void pdf.download(type, row.version)}
            disabled={pdf.isBusy(type, row.version)}
            data-testid={`legal-version-pdf-${row.version}`}
          >
            <Download aria-hidden />
          </button>
        ) : null}
        {items.length ? <RowActions version={row.version} items={items} onAction={(key) => (key === 'view' ? onView?.(row) : onCompare?.(row))} /> : null}
      </div>
    );
  };

  const draftRow = draft ? (
    <tr data-testid="legal-version-draft">
      <td><strong>{draft}</strong></td>
      <td><VersionStatusChip status="DRAFT" /></td>
      {layout === 'desktop' ? <td>—</td> : null}
      <td>{t('lgd.versions.notPublished')}</td>
      <td className={styles.right}>—</td>
      <td />
    </tr>
  ) : null;

  const table = (
    <div className={styles.tableWrap}>
      <table className={styles.table}>
        <caption className={styles.srOnly}>{t('lgd.versions.title')}</caption>
        <thead>
          <tr>
            <th scope="col" className={styles.versionCol}>{t('lgd.col.version')}</th>
            <th scope="col">{t('lgd.col.status')}</th>
            {layout === 'desktop' ? <th scope="col">{t('lgd.col.published')}</th> : null}
            <th scope="col">{t('lgd.col.effective')}</th>
            <th scope="col" className={styles.right}>{t('lgd.col.accepted')}</th>
            <th scope="col" className={styles.actionsCol}><span className={styles.srOnly}>{t('common.actions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {draftRow}
          {rows.map((row) => (
            <tr key={row.version} data-testid={`legal-version-${row.version}`} data-status={row.status}>
              <td><strong>{row.version}</strong></td>
              <td><VersionStatusChip status={row.status} /></td>
              {layout === 'desktop' ? (
                <td>
                  <span className={styles.cellStack}>
                    <span className={styles.cellMain}>{publishedAt(row)}</span>
                    <span className={styles.cellSub}>{publishedBy(row)}</span>
                  </span>
                </td>
              ) : null}
              <td>
                {layout === 'desktop' ? effectiveText(row) : (
                  <span className={styles.cellStack}>
                    <span className={styles.cellStrong}>{effectiveText(row)}</span>
                    <span className={styles.cellSub}>{t('lgd.versions.publishedLine', { at: publishedAt(row), who: publishedBy(row) })}</span>
                  </span>
                )}
              </td>
              <td className={styles.right}>{row.acceptedCount ?? '—'}</td>
              <td className={styles.right}>{actions(row)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  const list = (
    <ul className={styles.vList}>
      {draft ? (
        <li className={styles.vItem} data-testid="legal-version-draft">
          <div className={styles.vBody}>
            <div className={styles.vTop}><span className={styles.vName}>{t('lgd.re.version', { version: draft })}</span><VersionStatusChip status="DRAFT" /></div>
            <span className={styles.vSub}>{t('lgd.versions.notPublished')}</span>
          </div>
        </li>
      ) : null}
      {rows.map((row) => (
        <li key={row.version} className={styles.vItem} data-testid={`legal-version-${row.version}`} data-status={row.status}>
          <div className={styles.vBody}>
            <div className={styles.vTop}><span className={styles.vName}>{t('lgd.re.version', { version: row.version })}</span><VersionStatusChip status={row.status} /></div>
            <span className={styles.vLine}>{effectiveText(row)}</span>
            <span className={styles.vSub}>{t('lgd.versions.publishedLine', { at: publishedAt(row), who: publishedBy(row) })}</span>
            {row.acceptedCount !== null ? <span className={styles.vCount}>{t('lgd.versions.acceptedCount', { count: row.acceptedCount })}</span> : null}
          </div>
          {actions(row)}
        </li>
      ))}
    </ul>
  );

  return (
    <section className={styles.card} data-layout={layout} data-gap="12" aria-labelledby="lgd-ver-h" data-testid="legal-versions">
      <div className={styles.head}><div className={styles.headText}><h2 id="lgd-ver-h" className={styles.title}>{t('lgd.versions.title')}</h2></div></div>
      {layout === 'phone' ? list : table}
      <p className={styles.small}>
        {draft && current ? t('lgd.versions.noteDraft', { version: current.version }) : scheduled && current ? t('lgd.versions.noteScheduled', { version: current.version }) : t('lgd.versions.note')}
        {fromAudit ? ` ${t('lgd.versions.noteHistory')}` : ''}
      </p>
    </section>
  );
}

function RowActions({ version, items, onAction }: { version: string; items: { key: string; icon: ReactNode; label: string }[]; onAction: (key: string) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const label = t('lgd.versions.more', { version });
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      open={open}
      onOpenChange={setOpen}
      menu={{
        items,
        onClick: ({ key }) => {
          setOpen(false);
          window.setTimeout(() => onAction(key));
        },
      }}
    >
      <button type="button" className={styles.iconButton} aria-label={label} title={label} aria-expanded={open} data-testid={`legal-version-menu-${version}`}>
        <Ellipsis aria-hidden />
      </button>
    </Dropdown>
  );
}
