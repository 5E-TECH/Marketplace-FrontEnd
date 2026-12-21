import { App } from 'antd';
import { CircleX, Eye, FilePen, Info, Plus, Save, Send, Trash2 } from 'lucide-react';
import { useRef, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { loadLegalDraft, removeLegalDraft, saveLegalDraft } from '../../../features/legalDocuments/lib/legalDraftStorage';
import {
  LEGAL_LIMITS,
  draftAsDocument,
  draftErrorCount,
  draftFromDocument,
  draftKey,
  knownVersions,
  maxVersion,
  nextVersion,
  summaryKind,
  validateDraft,
  type DraftErrors,
  type FieldError,
  type LegalDraft,
} from '../../../features/legalDocuments/lib/legalRules';
import { LEGAL_TYPES, type LegalType } from '../../../features/legalDocuments/model/legalTypes';
import type { LegalDocument } from '../../../features/sellerAuth/api/sellerAuthApi';
import { LegalDocumentModal } from '../../../features/sellerAuth/ui/LegalDocumentModal';
import { useShellLayout } from '../../../layouts/AppShell/useShellLayout';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { addDays, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { usePageBack, usePageTitle } from '../../../shared/ui/PageHeader/pageTitle';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import type { SettingsLayout } from '../components/FraudSection';
import { LoadError, LoadingRow } from '../platform/SettingsParts';
import { docPath, isContract, legalDocName } from './legalCatalog';
import { layoutOf, useNavInfos } from './legalHooks';
import { LegalDocNav, LegalDocPicker } from './LegalNav';
import { LegalPublishDialog } from './LegalPublishDialog';
import { LegalVersionsCard } from './LegalVersionsCard';
import { useLegalDocData } from './useLegalDocData';
import styles from './Legal.module.css';

const LIST_QUERY = '(min-width: 1180px)';

/**
 * «Yangi versiya» (superadmin-ofertalar holatlar 1–4): `/admin/settings/offers/:type/new` — faqat SUPERADMIN (marshrut
 * roli; admin to'g'ridan-to'g'ri ochsa — 403 sahifa, server ham `PUT` ga 403 beradi). Qoralama shu brauzerda saqlanadi.
 */
export default function LegalEditorPage() {
  const { type } = useParams();
  if (!type || !(LEGAL_TYPES as readonly string[]).includes(type)) return <Navigate to="/admin/settings/offers" replace />;
  return <Editor key={type} type={type as LegalType} />;
}

function Editor({ type }: { type: LegalType }) {
  const { t } = useTranslation();
  const shell = useShellLayout();
  const layout = layoutOf(shell);
  const list = useMediaQuery(LIST_QUERY) && shell === 'desktop';
  usePageTitle(t('lgd.ed.title', { doc: t(legalDocName(type)) }));
  usePageBack({ path: docPath(type), label: t('lgd.ed.back') });
  const [now] = useState(() => Date.now());
  const data = useLegalDocData(type, now);
  const infos = useNavInfos();
  const me = useCurrentUserQuery().data;
  const navigate = useNavigate();

  const body = data.error ? (
    <section className={styles.card} data-layout={layout}><LoadError error={data.error} retrying={data.fetching} onRetry={data.refetch} /></section>
  ) : data.loading || !data.current.data ? (
    <section className={styles.card} data-layout={layout}><LoadingRow /></section>
  ) : (
    <DraftCard type={type} layout={layout} current={data.current.data} known={knownVersions(data.rows)} author={me ? shortPersonName(me.name) : '—'} rows={data.rows} fromAudit={data.fromAudit} />
  );

  if (list) {
    return (
      <div className={styles.page} data-testid="legal-editor">
        <div className={styles.side}><LegalDocNav current={type} infos={infos} onAudit={() => void navigate('/admin/audit-logs?action=legal.document.publish')} /></div>
        <div className={styles.main}>{body}</div>
      </div>
    );
  }
  return (
    <div className={styles.stack} data-layout={layout} data-bar="false" data-testid="legal-editor">
      <LegalDocPicker current={type} infos={infos} />
      {body}
    </div>
  );
}

interface DraftCardProps {
  type: LegalType;
  layout: SettingsLayout;
  current: LegalDocument;
  known: string[];
  author: string;
  rows: Parameters<typeof LegalVersionsCard>[0]['rows'];
  fromAudit: boolean;
}

function DraftCard({ type, layout, current, known, author, rows, fromAudit }: DraftCardProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const contract = isContract(type);
  const phone = layout === 'phone';
  const placement = phone ? 'top' : 'bottomRight';
  const cardRef = useRef<HTMLElement>(null);
  const [draft, setDraft] = useState<LegalDraft>(() => loadLegalDraft(type) ?? draftFromDocument(type, current, known, Date.now()));
  const [showErrors, setShowErrors] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [preview, setPreview] = useState<LegalDocument | null>(null);
  // «Vaqt kelajakda» — e'lon bosilgan paytga nisbatan (render toza qoladi).
  const [checkedAt, setCheckedAt] = useState(() => Date.now());
  const errors = validateDraft(draft, known, checkedAt);
  const errorCount = draftErrorCount(errors);
  const visible: DraftErrors = showErrors ? errors : { summaryRows: {}, sectionRows: {} };
  const top = maxVersion(known);

  const update = (patch: Partial<LegalDraft>) => setDraft((value) => ({ ...value, ...patch }));
  const updateSummary = (key: string, patch: Partial<LegalDraft['summary'][number]>) =>
    setDraft((value) => ({ ...value, summary: value.summary.map((row) => (row.key === key ? { ...row, ...patch } : row)) }));
  const updateSection = (key: string, patch: Partial<LegalDraft['sections'][number]>) =>
    setDraft((value) => ({ ...value, sections: value.sections.map((row) => (row.key === key ? { ...row, ...patch } : row)) }));

  const fieldError = (kind: string, error: FieldError | undefined, max: number) =>
    error ? <p className={styles.error} role="alert"><CircleX aria-hidden /><span>{t(`lgd.ed.err.${kind}.${error}` as TranslationKey, { max })}</span></p> : null;
  const blockError = (text: string | null) => (text ? <p className={styles.error} role="alert"><CircleX aria-hidden /><span>{text}</span></p> : null);

  const save = () => {
    const next = { ...draft, savedAt: new Date().toISOString() };
    if (saveLegalDraft(next)) {
      setDraft(next);
      notification.success({ title: t('lgd.ed.saved'), description: t('lgd.ed.savedText'), placement, duration: 4 });
    } else {
      notification.error({ title: t('lgd.ed.saveFailed'), description: t('lgd.ed.saveFailedText'), placement, duration: 5 });
    }
  };
  const remove = () => {
    removeLegalDraft(type);
    notification.info({ title: t('lgd.ed.deleted'), placement, duration: 3 });
    void navigate(docPath(type));
  };
  const publish = () => {
    const at = Date.now();
    setCheckedAt(at);
    setShowErrors(true);
    if (draftErrorCount(validateDraft(draft, known, at)) > 0) {
      window.requestAnimationFrame(() => cardRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.scrollIntoView({ block: 'center', behavior: 'smooth' }));
      return;
    }
    setConfirming(true);
  };

  const versionError = visible.version
    ? visible.version === 'taken' ? t('lgd.ed.err.version.taken', { version: draft.version.trim() })
      : visible.version === 'lower' ? t('lgd.ed.err.version.lower', { top: top ?? '' })
        : t(`lgd.ed.err.version.${visible.version}` as TranslationKey)
    : null;
  return (
    <>
      <section ref={cardRef} className={styles.card} data-layout={layout} aria-labelledby="lgd-draft-h" data-testid="legal-draft">
        <div className={styles.head}>
          <div className={styles.headText}>
            <div className={styles.titleRow}>
              <h2 id="lgd-draft-h" className={styles.title}>{t('lgd.ed.head', { version: draft.version.trim() || '…' })}</h2>
              <span className={styles.chip} data-tone="neutral"><FilePen aria-hidden />{t('lgd.ed.chip')}</span>
            </div>
            <p className={styles.desc}>
              {t('lgd.ed.meta', { who: author, at: tashkentDateTime(draft.openedAt) })}
              {draft.savedAt ? ` · ${t('lgd.ed.savedAt', { at: tashkentDateTime(draft.savedAt) })}` : ''}
            </p>
          </div>
        </div>

        <div className={styles.field}>
          <label htmlFor="lgd-version" className={styles.fieldLabel}>{t('lgd.ed.version')}</label>
          <input
            id="lgd-version"
            className={`${styles.input} ${styles.versionInput}`}
            value={draft.version}
            inputMode="decimal"
            maxLength={11}
            onChange={(event) => update({ version: event.target.value })}
            aria-invalid={versionError ? true : undefined}
            data-testid="legal-draft-version"
          />
          {blockError(versionError)}
          <p className={styles.hint}>{top ? t('lgd.ed.versionHint', { current: top, next: nextVersion(known) }) : t('lgd.ed.versionHintFirst')}</p>
        </div>

        <div className={styles.block} data-testid="legal-draft-sections">
          <div className={styles.fieldHead}>
            <p className={styles.blockTitle}>{t('lgd.ed.text')}</p>
            <button type="button" className={`${styles.button} ${styles.link}`} onClick={() => setPreview(draftAsDocument(draft))} data-testid="legal-draft-preview">
              <Eye aria-hidden />{t('lgd.ed.preview')}
            </button>
          </div>
          <p className={styles.small}>{t('lgd.ed.textDesc')}</p>
          {draft.sections.map((row, index) => {
            const rowErrors = visible.sectionRows[row.key] ?? {};
            const n = index + 1;
            return (
              <div key={row.key} className={styles.sectionRow} data-testid="legal-draft-section">
                <div className={styles.sectionFields}>
                  <div className={styles.field}>
                    <label htmlFor={`lgd-st-${row.key}`} className={styles.fieldLabel}>{t('lgd.ed.sectionN', { n })} · {t('lgd.ed.sectionTitle')}</label>
                    <input id={`lgd-st-${row.key}`} className={styles.input} value={row.title} maxLength={LEGAL_LIMITS.title + 50} onChange={(event) => updateSection(row.key, { title: event.target.value })} aria-invalid={rowErrors.title ? true : undefined} />
                    {fieldError('title', rowErrors.title, LEGAL_LIMITS.title)}
                  </div>
                  <div className={styles.field}>
                    <label htmlFor={`lgd-sb-${row.key}`} className={styles.fieldLabel}>{t('lgd.ed.sectionBody')}</label>
                    <textarea id={`lgd-sb-${row.key}`} className={`${styles.textarea} ${styles.textareaTall}`} value={row.body} onChange={(event) => updateSection(row.key, { body: event.target.value })} aria-invalid={rowErrors.body ? true : undefined} />
                    {fieldError('body', rowErrors.body, LEGAL_LIMITS.body)}
                  </div>
                </div>
                <button
                  type="button"
                  className={styles.iconButton}
                  aria-label={t('lgd.ed.removeSection', { n })}
                  title={t('lgd.ed.removeSection', { n })}
                  onClick={() => setDraft((value) => ({ ...value, sections: value.sections.filter((item) => item.key !== row.key) }))}
                >
                  <Trash2 aria-hidden />
                </button>
              </div>
            );
          })}
          {blockError(visible.sections ? t(`lgd.ed.err.sections.${visible.sections}` as TranslationKey, { max: LEGAL_LIMITS.sections }) : null)}
          <button
            type="button"
            className={`${styles.button} ${styles.link}`}
            onClick={() => setDraft((value) => ({ ...value, sections: [...value.sections, { key: draftKey('b'), id: null, title: '', body: '' }] }))}
            disabled={draft.sections.length >= LEGAL_LIMITS.sections}
            data-testid="legal-draft-add-section"
          >
            <Plus aria-hidden />{t('lgd.ed.addSection')}
          </button>
        </div>

        <div className={styles.block} data-testid="legal-draft-summary">
          <p className={styles.blockTitle}>{t('lgd.ed.summary')}</p>
          {draft.summary.map((row, index) => {
            const rowErrors = visible.summaryRows[row.key] ?? {};
            const kind = row.term.trim() ? summaryKind(row, current.summary) : null;
            const n = index + 1;
            return (
              <div key={row.key} className={styles.summaryGrid} data-testid="legal-draft-summary-row">
                <div className={styles.field}>
                  <label htmlFor={`lgd-sm-${row.key}`} className={styles.fieldLabel}>{t('lgd.ed.summaryTerm')}</label>
                  <input id={`lgd-sm-${row.key}`} className={styles.input} value={row.term} maxLength={LEGAL_LIMITS.term + 20} onChange={(event) => updateSummary(row.key, { term: event.target.value })} aria-invalid={rowErrors.term ? true : undefined} />
                  {fieldError('term', rowErrors.term, LEGAL_LIMITS.term)}
                </div>
                {phone ? null : (
                  <div className={styles.kindCell}>
                    <span className={styles.fieldLabel}>{t('lgd.ed.summaryKind')}</span>
                    <span className={styles.kindValue}>{kind ? <span className={styles.tag} data-kind={kind}>{t(`lgd.kind.${kind}` as TranslationKey)}</span> : '—'}</span>
                  </div>
                )}
                <div className={styles.field}>
                  <div className={styles.fieldHead}>
                    <label htmlFor={`lgd-sx-${row.key}`} className={styles.fieldLabel}>{contract ? t('lgd.ed.summaryTextContract') : t('lgd.ed.summaryText')}</label>
                    {phone && kind ? <span className={styles.tag} data-kind={kind}>{t(`lgd.kind.${kind}` as TranslationKey)}</span> : null}
                  </div>
                  <textarea id={`lgd-sx-${row.key}`} className={styles.textarea} value={row.text} onChange={(event) => updateSummary(row.key, { text: event.target.value })} aria-invalid={rowErrors.text ? true : undefined} />
                  {fieldError('text', rowErrors.text, LEGAL_LIMITS.text)}
                </div>
                <div className={styles.removeCell}>
                  <button
                    type="button"
                    className={styles.iconButton}
                    aria-label={t('lgd.ed.removeSummary', { n })}
                    title={t('lgd.ed.removeSummary', { n })}
                    onClick={() => setDraft((value) => ({ ...value, summary: value.summary.filter((item) => item.key !== row.key) }))}
                  >
                    <Trash2 aria-hidden />
                  </button>
                </div>
              </div>
            );
          })}
          {blockError(visible.summary ? t(`lgd.ed.err.summary.${visible.summary}` as TranslationKey, { max: LEGAL_LIMITS.summaryItems }) : null)}
          <p className={styles.hint}>{t('lgd.ed.summaryKindHint')}</p>
          <button
            type="button"
            className={`${styles.button} ${styles.link}`}
            onClick={() => setDraft((value) => ({ ...value, summary: [...value.summary, { key: draftKey('m'), term: '', text: '' }] }))}
            disabled={draft.summary.length >= LEGAL_LIMITS.summaryItems}
            data-testid="legal-draft-add-summary"
          >
            <Plus aria-hidden />{t('lgd.ed.addSummary')}
          </button>
        </div>

        <div className={styles.note} role="note">
          <Info aria-hidden />
          <div className={styles.noteBody}>
            <p className={styles.noteTitle}>{contract ? t('lgd.ed.noteContract.title') : t('lgd.ed.noteSeller.title')}</p>
            <p className={styles.noteText}>{contract ? t('lgd.ed.noteContract.text') : t('lgd.ed.noteSeller.text')}</p>
          </div>
        </div>

        <div className={styles.block}>
          <div className={styles.field}>
            <span id="lgd-when" className={styles.fieldLabel}>{t('lgd.ed.when')}</span>
            <div role="radiogroup" aria-labelledby="lgd-when" className={styles.segment} data-testid="legal-draft-when">
              <button type="button" role="radio" aria-checked={!draft.later} className={styles.segmentItem} onClick={() => update({ later: false })}>{t('lgd.ed.whenNow')}</button>
              <button
                type="button"
                role="radio"
                aria-checked={draft.later}
                className={styles.segmentItem}
                onClick={() => update({ later: true, date: draft.date ?? addDays(tashkentDate(), 1), time: draft.time ?? '09:00' })}
              >
                {t('lgd.ed.whenLater')}
              </button>
            </div>
          </div>
          {draft.later ? (
            <div className={styles.whenFields}>
              <div className={styles.field}>
                <label htmlFor="lgd-date" className={styles.fieldLabel}>{t('lgd.ed.date')}</label>
                <DateInput id="lgd-date" value={draft.date} onChange={(date) => update({ date })} min={tashkentDate()} status={visible.when ? 'error' : undefined} data-testid="legal-draft-date" />
              </div>
              <div className={styles.field}>
                <label htmlFor="lgd-time" className={styles.fieldLabel}>{t('lgd.ed.time')}</label>
                <TimeSelect id="lgd-time" value={draft.time} onChange={(time) => update({ time })} step={5} />
              </div>
            </div>
          ) : null}
          {blockError(visible.when ? t(`lgd.ed.err.when.${visible.when}` as TranslationKey) : null)}
          <p className={styles.hint}>{draft.later ? t('lgd.ed.whenLaterHint', { version: current.version }) : t('lgd.ed.whenNowHint')}</p>
        </div>

        <div className={styles.footer}>
          <button type="button" className={`${styles.button} ${styles.danger} ${styles.large}`} onClick={remove} data-testid="legal-draft-delete"><Trash2 aria-hidden />{t('lgd.ed.delete')}</button>
          <div className={styles.footerEnd}>
            {showErrors && errorCount > 0 ? <span className={styles.chip} data-tone="danger" data-testid="legal-draft-errors">{t('lgd.ed.errors', { count: errorCount })}</span> : null}
            <button type="button" className={`${styles.button} ${styles.secondary} ${styles.large}`} onClick={save} data-testid="legal-draft-save"><Save aria-hidden />{t('lgd.ed.save')}</button>
            <button type="button" className={`${styles.button} ${styles.primary} ${styles.large}`} onClick={publish} data-testid="legal-draft-publish"><Send aria-hidden />{t('lgd.ed.publish')}</button>
          </div>
        </div>
      </section>

      <LegalVersionsCard type={type} layout={layout} rows={rows} draft={draft.version.trim() || null} fromAudit={fromAudit} />

      <LegalDocumentModal document={preview} onClose={() => setPreview(null)} />
      {confirming ? (
        <LegalPublishDialog
          type={type}
          draft={draft}
          current={current}
          phone={phone}
          onClose={() => setConfirming(false)}
          onPublished={() => {
            removeLegalDraft(type);
            void navigate(docPath(type));
          }}
        />
      ) : null}
    </>
  );
}
