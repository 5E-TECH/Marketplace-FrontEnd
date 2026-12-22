import { App } from 'antd';
import { CalendarCheck, ChevronDown, CircleX, ClipboardList, Gauge, History, Info, ListPlus, Lock, Pencil, Save, Users } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { isRouteMissing } from '../../features/callEvaluation/api/evaluationApi';
import { useReviewTemplateQuery, useSaveTemplateMutation, useTemplateVersionsQuery } from '../../features/callEvaluation/api/evaluationQueries';
import { draftFromTemplate, templateBody, templateError, totalWeightOf, weightShare } from '../../features/callEvaluation/lib/evaluationRules';
import { TEMPLATE_LIMITS, WEEKLY_QUOTA, type ReviewTemplate, type TemplateDraftCriterion } from '../../features/callEvaluation/model/evaluationTypes';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { AddCriterionDialog, CriteriaEditor } from './components/CriteriaEditor';
import styles from './ScorecardPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * «Baholash varaqasi» (nazoratchi-varaqa №130 «Mezonlar va og‘irliklar», TEL-12; backend BE-89): mezon nomi, og'irligi
 * (umumiy balldagi ulushi) va eng yuqori bali (1–10). Nazoratchi ko'radi («‹ Qo‘ng‘iroq yozuvlari»), admin va superadmin
 * kiritadi va o'zgartiradi (`/admin/recordings/scorecard`) — har saqlash yangi versiya, eski baholar o'z versiyasi bilan
 * qoladi; adminda versiyalar tarixi. Varaqa hali kiritilmagan — bo'sh holat; server bermasa — halol izoh, qoidalar qoladi.
 */
export default function ScorecardPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const admin = useLocation().pathname.startsWith('/admin/');
  const query = useReviewTemplateQuery();
  const versions = useTemplateVersionsQuery(admin);
  const mutation = useSaveTemplateMutation();
  const [draft, setDraft] = useState<TemplateDraftCriterion[] | null>(null);
  const [touched, setTouched] = useState(false);
  const [adding, setAdding] = useState(false);
  const missing = query.data?.available === false;
  const loaded = query.data?.available ? query.data : null;
  const template = loaded?.data ?? null;

  const startEdit = (source: ReviewTemplate | null, add = false) => {
    setDraft(source ? draftFromTemplate(source) : []);
    setTouched(false);
    setAdding(add);
  };
  const cancel = () => {
    setDraft(null);
    setTouched(false);
  };
  const placement = phone ? 'top' : 'bottomRight';
  const save = () => {
    if (!draft) return;
    setTouched(true);
    if (templateError(draft) !== null || mutation.isPending) return;
    mutation.mutate(templateBody(draft), {
      onSuccess: (saved) => {
        notification.success({ title: t('cev.sc.saved'), description: t('cev.sc.savedText', { version: saved.version }), placement, duration: 5 });
        cancel();
      },
      onError: (error) => {
        notification.error({ title: t('cev.sc.failed'), description: isRouteMissing(error) ? t('cev.sc.missingTitle') : getApiErrorMessage(error), placement });
      },
    });
  };

  const editing = admin && draft !== null;
  let content;
  if (missing) {
    content = (
      <div className={styles.state} role="status" data-testid="scorecard-missing">
        <span className={styles.stateIcon} aria-hidden><ClipboardList /></span>
        <h3>{t('cev.sc.missingTitle')}</h3>
        <p>{t('cev.sc.missingText')}</p>
      </div>
    );
  } else if (query.isPending) {
    content = <div className={styles.loading} aria-hidden><span className={styles.bar} /><span className={styles.bar} /><span className={styles.bar} /></div>;
  } else if (!loaded) {
    content = <div className={styles.errorBox}><LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('cev.sc.loadError')} /></div>;
  } else if (editing) {
    content = (
      <>
        <CriteriaEditor draft={draft} onChange={setDraft} touched={touched} disabled={mutation.isPending} />
        <EditFoot t={t} draft={draft} touched={touched} saving={mutation.isPending} onAdd={() => setAdding(true)} onCancel={cancel} onSave={save} />
      </>
    );
  } else if (!template) {
    content = (
      <div className={styles.state} data-testid="scorecard-empty">
        <span className={styles.stateIcon} aria-hidden><ClipboardList /></span>
        <h3>{t('cev.sc.empty')}</h3>
        <p>{t(admin ? 'cev.sc.emptyAdmin' : 'cev.sc.emptyText')}</p>
        {admin ? <button type="button" className={styles.outline} onClick={() => startEdit(null, true)} data-testid="scorecard-create"><ListPlus aria-hidden />{t('cev.sc.add')}</button> : null}
      </div>
    );
  } else {
    content = <CriteriaList t={t} template={template} />;
  }

  return (
    <div className={styles.page} data-testid="scorecard-page">
      <div className={styles.columns}>
        <section className={`${styles.card} ${styles.main}`} aria-labelledby="scorecard-criteria" aria-busy={mutation.isPending || undefined}>
          <div className={styles.cardHead}>
            <div className={styles.cardTitle}>
              <h2 id="scorecard-criteria">{t('cev.sc.criteria')}</h2>
              {template ? (
                <>
                  <p data-testid="scorecard-meta">{t('cev.sc.meta', { count: template.criteria.length, weight: template.totalWeight, version: template.version })}</p>
                  <p>{t('cev.sc.updated', { when: tashkentDateTime(template.createdAt) })}</p>
                </>
              ) : null}
            </div>
            {!admin ? (
              <span className={styles.lock}><Lock aria-hidden />{t('cev.sc.adminOnly')}</span>
            ) : template && !editing ? (
              <button type="button" className={styles.outline} onClick={() => startEdit(template)} data-testid="scorecard-edit"><Pencil aria-hidden />{t('cev.sc.edit')}</button>
            ) : null}
          </div>
          {content}
        </section>
        <div className={styles.side}>
          <RulesCard t={t} />
          {admin && !missing ? <VersionsCard t={t} versions={versions.data ?? null} loading={versions.isPending} error={versions.error} onRetry={() => void versions.refetch()} /> : null}
        </div>
      </div>
      {adding && draft ? (
        <AddCriterionDialog
          draft={draft}
          onClose={() => setAdding(false)}
          onAdd={(item) => {
            setDraft([...draft, item]);
            setAdding(false);
          }}
        />
      ) : null}
    </div>
  );
}

/** Ko'rish: № · mezon · og'irlik (ulushi) · ball (0–N); pastda «Jami og‘irlik». */
function CriteriaList({ t, template }: { t: Translate; template: ReviewTemplate }) {
  return (
    <>
      <div className={styles.listHead} aria-hidden>
        <span>№</span><span>{t('cev.sc.colCriterion')}</span><span>{t('cev.sc.colWeight')}</span><span>{t('cev.sc.colScore')}</span>
      </div>
      <ol className={styles.rows} aria-label={t('cev.sc.criteria')}>
        {template.criteria.map((criterion, index) => (
          <li key={criterion.key} className={styles.row} data-testid="scorecard-row">
            <span className={styles.num}>{index + 1}</span>
            <span className={styles.criterion}><strong>{criterion.title}</strong></span>
            <span className={styles.points} data-testid="scorecard-weight">
              {criterion.weight}<small>{t('cev.sc.share', { value: weightShare(criterion.weight, template.totalWeight) })}</small>
            </span>
            <span className={styles.points} data-testid="scorecard-scale">{t('cev.sc.scale', { max: criterion.maxScore })}</span>
          </li>
        ))}
      </ol>
      <div className={styles.totalRow} data-testid="scorecard-total">
        <span /><span>{t('cev.sc.total')}</span><span className={styles.points}>{template.totalWeight}<small>100%</small></span><span />
      </div>
    </>
  );
}

interface EditFootProps {
  t: Translate;
  draft: TemplateDraftCriterion[];
  touched: boolean;
  saving: boolean;
  onAdd: () => void;
  onCancel: () => void;
  onSave: () => void;
}

/** Jami og'irlik (ulush shundan hisoblanadi), varaqa xatosi, «Mezon qo‘shish», «Bekor qilish» va «Varaqani saqlash». */
function EditFoot({ t, draft, touched, saving, onAdd, onCancel, onSave }: EditFootProps) {
  const error = touched ? templateError(draft) : null;
  return (
    <div className={styles.editFoot}>
      <div className={styles.sum} role="status" data-testid="scorecard-sum">
        <span>{t('cev.sc.sum', { total: totalWeightOf(draft) })}</span>
        <span className={styles.sumState}>{t('cev.sc.sumNote')}</span>
      </div>
      {error ? <p className={styles.formError} role="alert" data-testid="scorecard-error"><CircleX aria-hidden /><span>{t(`cev.sc.err.${error}`)}</span></p> : null}
      <p className={styles.note}><Info aria-hidden /><span>{t('cev.sc.editNote')}</span></p>
      <div className={styles.footActions}>
        <button type="button" className={styles.outline} onClick={onAdd} disabled={saving || draft.length >= TEMPLATE_LIMITS.maxCriteria} data-testid="scorecard-add">
          <ListPlus aria-hidden />{t('cev.sc.add')}
        </button>
        <div className={styles.footRight}>
          <button type="button" className={styles.ghost} onClick={onCancel} disabled={saving}>{t('cev.sc.cancel')}</button>
          <button type="button" className={`${styles.primary} ${saving ? styles.saving : ''}`} onClick={onSave} aria-disabled={saving || undefined} data-testid="scorecard-save">
            <Save aria-hidden />{saving ? t('cev.sc.saving') : t('cev.sc.save')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** «Qoidalar»: kvota (TEL-12), ball formulasi va rang chegaralari, varaqa o'zgarsa eski baholar, kim nima qiladi. */
function RulesCard({ t }: { t: Translate }) {
  return (
    <section className={styles.card} aria-labelledby="scorecard-rules">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="scorecard-rules">{t('cev.sc.rules')}</h2></div>
      </div>
      <ul className={styles.rules}>
        <li><CalendarCheck aria-hidden /><span>{t('cev.sc.rule.quota', { target: WEEKLY_QUOTA })}</span></li>
        <li><Gauge aria-hidden /><span>{t('cev.sc.rule.scale')}</span></li>
        <li><History aria-hidden /><span>{t('cev.sc.rule.version')}</span></li>
        <li><Users aria-hidden /><span>{t('cev.sc.rule.who')}</span></li>
      </ul>
    </section>
  );
}

interface VersionsCardProps {
  t: Translate;
  versions: ReviewTemplate[] | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

/** «Versiyalar» (admin): har saqlash — yangi versiya; yangisi tepada, ochilsa — o'sha versiya mezonlari. */
function VersionsCard({ t, versions, loading, error, onRetry }: VersionsCardProps) {
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section className={styles.card} aria-labelledby="scorecard-versions" data-testid="scorecard-versions">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="scorecard-versions">{t('cev.sc.versions')}</h2></div>
      </div>
      {loading ? (
        <div className={styles.loading} aria-hidden><span className={styles.bar} /><span className={styles.bar} /></div>
      ) : !versions ? (
        <div className={styles.errorBox}><LoadError variant="row" error={error} onRetry={onRetry} title={t('cev.sc.versionsError')} /></div>
      ) : versions.length === 0 ? (
        <p className={styles.versionsEmpty}>{t('cev.sc.versionsEmpty')}</p>
      ) : (
        <ul className={styles.versions}>
          {versions.map((version) => {
            const expanded = open === version.id;
            const id = `scorecard-version-${version.id}`;
            return (
              <li key={version.id} data-testid="scorecard-version">
                <button type="button" className={styles.versionRow} aria-expanded={expanded} aria-controls={id} onClick={() => setOpen(expanded ? null : version.id)}>
                  <span className={styles.versionName}>
                    {t('cev.sc.versionName', { version: version.version })}
                    {version.current ? <span className={styles.currentTag}>{t('cev.sc.current')}</span> : null}
                  </span>
                  <span className={styles.versionMeta}>{t('cev.sc.versionMeta', { when: tashkentDateTime(version.createdAt), count: version.criteria.length })}</span>
                  <ChevronDown aria-hidden data-open={expanded || undefined} />
                </button>
                {expanded ? (
                  <ol id={id} className={styles.versionCriteria}>
                    {version.criteria.map((criterion) => (
                      <li key={criterion.key}>
                        <span>{criterion.title}</span>
                        <span>{t('cev.sc.versionCriterion', { weight: criterion.weight, share: weightShare(criterion.weight, version.totalWeight), max: criterion.maxScore })}</span>
                      </li>
                    ))}
                  </ol>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
