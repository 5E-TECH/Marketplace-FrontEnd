import { CalendarClock, CircleCheck, FileWarning, GitCompareArrows, Info, Lock, Plus, TriangleAlert } from 'lucide-react';
import { Link } from 'react-router-dom';
import { summaryKind } from '../../../features/legalDocuments/lib/legalRules';
import type { LegalAcceptancePage, LegalPublishEntry, LegalType, VersionRow } from '../../../features/legalDocuments/model/legalTypes';
import type { LegalDocument } from '../../../features/sellerAuth/api/sellerAuthApi';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import type { SettingsLayout } from '../components/FraudSection';
import { DOC_DESC, editorPath, isContract, legalDocName, pdfName } from './legalCatalog';
import { useLegalPdf } from './legalHooks';
import styles from './Legal.module.css';

interface LegalDocCardProps {
  type: LegalType;
  layout: SettingsLayout;
  current: LegalDocument;
  rows: readonly VersionRow[];
  /** Joriy versiyaning e'lon yozuvi (audit); dastlabki versiyada yo'q. */
  entry: LegalPublishEntry | null;
  scheduled: VersionRow | null;
  /** Qabul sonlari (taklif jurnali): `null` — endpoint yo'q, `undefined` — yuklanmoqda yoki xato. */
  counts: LegalAcceptancePage | null | undefined;
  canPublish: boolean;
  onCompare: () => void;
}

/**
 * Joriy versiya kartasi (superadmin-ofertalar «Sotuvchi ofertasi»): holat, e'lon va kuchga kirish, qayta qabul, PDF,
 * qabul sonlari va «nima o'zgardi» xulosasi. Admin — «Yangi versiya» o'rnida «Faqat superadmin e’lon qiladi».
 */
export function LegalDocCard({ type, layout, current, rows, entry, scheduled, counts, canPublish, onCompare }: LegalDocCardProps) {
  const { t } = useTranslation();
  const pdf = useLegalPdf();
  const contract = isContract(type);
  const hasText = current.sections.length > 0;
  const phone = layout === 'phone';
  const large = layout !== 'desktop';
  const currentRow = rows.find((row) => row.version === current.version) ?? null;
  const previousText = currentRow?.previous ? rows.find((row) => row.version === currentRow.previous)?.text ?? null : null;
  const unit = contract ? t('lgd.stats.wholesaler') : t('lgd.stats.seller');

  const published = entry
    ? <>{tashkentDateTime(entry.publishedAt)}<br />{shortOptionalName(entry.actorName) ?? '—'}</>
    : <>{current.effectiveAt ? <>{tashkentDateTime(current.effectiveAt)}<br /></> : null}<span className={styles.infoMuted}>{t('lgd.info.initial')}</span></>;
  const effective = !hasText
    ? <span className={styles.infoMuted}>{t('lgd.versions.notPublished')}</span>
    : entry
      ? (entry.effectiveAt ? tashkentDateTime(entry.effectiveAt) : t('lgd.info.now'))
      : (current.effectiveAt ? tashkentDateTime(current.effectiveAt) : '—');

  const compareButton = (
    <button type="button" className={`${styles.button} ${styles.secondary} ${large ? styles.large : ''}`} onClick={onCompare} data-testid="legal-compare-open">
      <GitCompareArrows aria-hidden />{phone ? t('lgd.compareShort') : t('lgd.compare')}
    </button>
  );
  const publishButton = canPublish ? (
    <Link to={editorPath(type)} className={`${styles.button} ${styles.primary} ${large ? styles.large : ''}`} data-testid="legal-new-version">
      <Plus aria-hidden />{t('lgd.newVersion')}
    </Link>
  ) : (
    <span className={styles.locked} data-testid="legal-only-super"><Lock aria-hidden />{t('lgd.onlySuper')}</span>
  );

  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="lgd-doc-h" data-testid="legal-doc">
      <div className={styles.head}>
        <div className={styles.headText}>
          <div className={styles.titleRow}>
            <h2 id="lgd-doc-h" className={styles.title}>{t(legalDocName(type))}</h2>
            {hasText ? (
              <span className={styles.chip} data-tone="success" data-testid="legal-doc-status"><CircleCheck aria-hidden />{t('lgd.chip.current', { version: current.version })}</span>
            ) : (
              <span className={styles.chip} data-tone="warning" data-testid="legal-doc-status"><FileWarning aria-hidden />{t('lgd.chip.noText', { version: current.version })}</span>
            )}
            {scheduled ? (
              <span className={styles.chip} data-tone="info" data-testid="legal-doc-scheduled">
                <CalendarClock aria-hidden />{t('lgd.chip.scheduled', { version: scheduled.version, at: scheduled.from ? tashkentDateTime(scheduled.from) : '—' })}
              </span>
            ) : null}
          </div>
          <p className={styles.desc}>{t(DOC_DESC[type])}</p>
        </div>
        {phone ? (canPublish ? null : <div className={styles.actions}>{publishButton}</div>) : <div className={styles.actions}>{compareButton}{publishButton}</div>}
      </div>

      <dl className={styles.info}>
        <div className={styles.infoItem}><dt>{t('lgd.info.published')}</dt><dd data-testid="legal-info-published">{published}</dd></div>
        <div className={styles.infoItem}><dt>{t('lgd.info.effective')}</dt><dd>{effective}</dd></div>
        <div className={styles.infoItem}><dt>{t('lgd.info.reaccept')}</dt><dd>{contract ? t('lgd.info.reacceptContract') : t('lgd.info.reacceptSeller')}</dd></div>
        <div className={styles.infoItem}>
          <dt>{t('lgd.info.file')}</dt>
          <dd>
            {hasText ? (
              <button
                type="button"
                className={styles.fileLink}
                onClick={() => void pdf.download(type, current.version)}
                disabled={pdf.isBusy(type, current.version)}
                aria-label={t('lgd.info.download', { name: pdfName(type, current.version) })}
                data-testid="legal-doc-pdf"
              >
                {pdfName(type, current.version)}
              </button>
            ) : <span className={styles.infoMuted}>{t('lgd.info.noFile')}</span>}
          </dd>
        </div>
      </dl>

      {counts ? (
        <div className={styles.stats} data-testid="legal-stats">
          <div className={styles.stat}>
            <span className={styles.statLabel}>{t('lgd.stats.accepted', { version: current.version })}</span>
            <span className={styles.statValue} data-tone="success" data-testid="legal-stat-current">{counts.counts.current}<span className={styles.statUnit}>&nbsp;{unit}</span></span>
            <span className={styles.statSub}>
              {counts.last
                ? t('lgd.stats.of', { all: counts.counts.all, name: shortOptionalName(counts.last.name), at: tashkentClock(Date.parse(counts.last.acceptedAt)) })
                : t('lgd.stats.ofNone', { all: counts.counts.all })}
            </span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{t('lgd.stats.reaccept')}</span>
            <span className={styles.statValue} data-tone="warning" data-testid="legal-stat-reaccept">{counts.counts.reaccept}<span className={styles.statUnit}>&nbsp;{unit}</span></span>
            <span className={styles.statSub}>{contract ? t('lgd.stats.reacceptContractSub') : t('lgd.stats.reacceptSub')}</span>
          </div>
          <div className={styles.stat}>
            <span className={styles.statLabel}>{t('lgd.stats.blocked')}</span>
            <span className={styles.statValue}>{counts.counts.blocked}<span className={styles.statUnit}>&nbsp;{unit}</span></span>
            <span className={styles.statSub}>{t('lgd.stats.blockedSub')}</span>
          </div>
        </div>
      ) : counts === null ? (
        <div className={styles.note} role="note" data-testid="legal-stats-none"><Info aria-hidden /><div className={styles.noteBody}><p className={styles.noteText}>{t('lgd.stats.none')}</p></div></div>
      ) : null}

      {hasText ? (
        <div className={styles.summary} data-testid="legal-summary">
          <p className={styles.summaryTitle}>{t('lgd.summary.title', { version: current.version })}</p>
          <p className={styles.small}>{contract ? t('lgd.summary.descContract') : t('lgd.summary.desc')}</p>
          {current.summary.length ? (
            <ul className={styles.summaryList}>
              {current.summary.map((item, index) => {
                const kind = previousText ? summaryKind(item, previousText.summary) : null;
                return (
                  <li key={`${item.term}-${index}`} className={styles.summaryItem}>
                    <div className={styles.summaryTerm}>
                      <span className={styles.summaryTermName}>{item.term}</span>
                      {kind && kind !== 'SAME' ? <span className={styles.tag} data-kind={kind}>{t(kind === 'NEW' ? 'lgd.kind.NEW' : 'lgd.kind.CHANGED')}</span> : null}
                    </div>
                    <p className={styles.summaryText}>{item.text}</p>
                  </li>
                );
              })}
            </ul>
          ) : <p className={styles.empty}>{t('lgd.summary.empty')}</p>}
        </div>
      ) : (
        <div className={styles.note} data-tone="warning" role="note" data-testid="legal-no-text">
          <TriangleAlert aria-hidden />
          <div className={styles.noteBody}>
            <p className={styles.noteTitle}>{t('lgd.noText.title')}</p>
            <p className={styles.noteText}>{t('lgd.noText.text', { version: current.version })}{contract ? ` ${t('lgd.noText.contract')}` : ''}</p>
          </div>
        </div>
      )}
      {phone ? <div className={styles.bar} data-testid="legal-bar">{compareButton}{canPublish ? publishButton : null}</div> : null}
    </section>
  );
}
