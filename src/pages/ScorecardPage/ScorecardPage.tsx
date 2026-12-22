import { App } from 'antd';
import { CalendarCheck, CircleX, ClipboardList, Gauge, History, Info, ListPlus, Lock, Pencil, Save, TriangleAlert, Users } from 'lucide-react';
import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { isRouteMissing } from '../../features/callEvaluation/api/evaluationApi';
import { useEvaluationTemplateQuery, useSaveTemplateMutation } from '../../features/callEvaluation/api/evaluationQueries';
import { draftFromTemplate, draftTotal, templateBody, templateError } from '../../features/callEvaluation/lib/evaluationRules';
import { TEMPLATE_LIMITS, WEEKLY_QUOTA, type EvaluationTemplate, type TemplateDraftCriterion } from '../../features/callEvaluation/model/evaluationTypes';
import { errorCodeOf } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { AddCriterionDialog, CriteriaEditor } from './components/CriteriaEditor';
import styles from './ScorecardPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/**
 * «Baholash varaqasi» (nazoratchi-varaqa №130, TEL-12): mezonlar va ballar (yig'indi 100). Nazoratchi ko'radi
 * («‹ Qo‘ng‘iroq yozuvlari»), admin va superadmin tahrirlaydi (`/admin/recordings/scorecard`; ega qarori 2026-12-22).
 * Taklif API: `GET|PUT /call-evaluations/template`; server bermasa — halol izoh, qoidalar kartasi qoladi.
 */
export default function ScorecardPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const admin = useLocation().pathname.startsWith('/admin/');
  const query = useEvaluationTemplateQuery();
  const mutation = useSaveTemplateMutation();
  const [draft, setDraft] = useState<TemplateDraftCriterion[] | null>(null);
  const [draftVersion, setDraftVersion] = useState(0);
  const [touched, setTouched] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [adding, setAdding] = useState(false);
  const missing = query.data?.available === false;
  const template = query.data?.available ? query.data.data : null;

  // 409: boshqa admin varaqani o'zgartirdi — yangisi kelgach qoralama shundan qaytadan boshlanadi.
  if (conflict && draft && template && template.version !== draftVersion) {
    setDraft(draftFromTemplate(template));
    setDraftVersion(template.version);
    setTouched(false);
  }

  const startEdit = (source: EvaluationTemplate, add = false) => {
    setDraft(draftFromTemplate(source));
    setDraftVersion(source.version);
    setTouched(false);
    setConflict(false);
    setAdding(add);
  };
  const cancel = () => {
    setDraft(null);
    setTouched(false);
    setConflict(false);
  };
  const placement = phone ? 'top' : 'bottomRight';
  const save = () => {
    if (!draft) return;
    setTouched(true);
    if (templateError(draft) !== null || mutation.isPending) return;
    mutation.mutate(templateBody(draftVersion, draft), {
      onSuccess: (saved) => {
        notification.success({ title: t('cev.sc.saved'), description: t('cev.sc.savedText', { version: saved.version }), placement, duration: 5 });
        cancel();
      },
      onError: (error) => {
        if (errorCodeOf(error) === 'TEMPLATE_VERSION_CONFLICT') {
          setConflict(true);
          void query.refetch();
          return;
        }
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
  } else if (!template) {
    content = <div className={styles.errorBox}><LoadError variant="row" error={query.error} onRetry={() => void query.refetch()} title={t('cev.sc.loadError')} /></div>;
  } else if (editing) {
    content = (
      <>
        {conflict ? <p className={styles.alert} role="alert" data-testid="scorecard-conflict"><TriangleAlert aria-hidden /><span>{t('cev.sc.conflict')}</span></p> : null}
        <CriteriaEditor draft={draft} onChange={setDraft} touched={touched} disabled={mutation.isPending} />
        <EditFoot t={t} draft={draft} touched={touched} saving={mutation.isPending} onAdd={() => setAdding(true)} onCancel={cancel} onSave={save} />
      </>
    );
  } else if (template.criteria.length === 0) {
    content = (
      <div className={styles.state} data-testid="scorecard-empty">
        <span className={styles.stateIcon} aria-hidden><ClipboardList /></span>
        <h3>{t('cev.sc.empty')}</h3>
        <p>{t('cev.sc.emptyText')}</p>
        {admin ? <button type="button" className={styles.outline} onClick={() => startEdit(template, true)}><ListPlus aria-hidden />{t('cev.sc.add')}</button> : null}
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
              {template ? <p data-testid="scorecard-meta">{t('cev.sc.meta', { total: template.maxTotal, version: template.version })}</p> : null}
              {template?.updatedAt ? (
                <p>{template.updatedByName
                  ? t('cev.sc.updated', { when: tashkentDateTime(template.updatedAt), name: template.updatedByName })
                  : t('cev.sc.updatedNoName', { when: tashkentDateTime(template.updatedAt) })}
                </p>
              ) : null}
            </div>
            {!admin ? (
              <span className={styles.lock}><Lock aria-hidden />{t('cev.sc.adminOnly')}</span>
            ) : template && !editing && template.criteria.length > 0 ? (
              <button type="button" className={styles.outline} onClick={() => startEdit(template)} data-testid="scorecard-edit"><Pencil aria-hidden />{t('cev.sc.edit')}</button>
            ) : null}
          </div>
          {content}
        </section>
        <RulesCard t={t} target={template?.weeklyQuota ?? WEEKLY_QUOTA} />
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

/** Ko'rish: № · mezon (izoh bilan) · ball; pastda «Jami». */
function CriteriaList({ t, template }: { t: Translate; template: EvaluationTemplate }) {
  return (
    <>
      <div className={styles.listHead} aria-hidden>
        <span>№</span><span>{t('cev.sc.colCriterion')}</span><span>{t('cev.sc.colScore')}</span>
      </div>
      <ol className={styles.rows} aria-label={t('cev.sc.criteria')}>
        {template.criteria.map((criterion, index) => (
          <li key={criterion.id} className={styles.row} data-testid="scorecard-row">
            <span className={styles.num}>{index + 1}</span>
            <span className={styles.criterion}>
              <strong>{criterion.title}</strong>
              {criterion.description ? <span>{criterion.description}</span> : null}
            </span>
            <span className={styles.points}>{t('cev.sc.points', { count: criterion.maxScore })}</span>
          </li>
        ))}
      </ol>
      <div className={styles.totalRow} data-testid="scorecard-total">
        <span /><span>{t('cev.sc.total')}</span><span className={styles.points}>{t('cev.sc.points', { count: template.maxTotal })}</span>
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

/** Yig'indi ko'rsatkichi (100 bo'lishi shart), varaqa xatosi, «Mezon qo‘shish», «Bekor qilish» va «Varaqani saqlash». */
function EditFoot({ t, draft, touched, saving, onAdd, onCancel, onSave }: EditFootProps) {
  const total = draftTotal(draft);
  const state = total === TEMPLATE_LIMITS.total ? 'ok' : total < TEMPLATE_LIMITS.total ? 'left' : 'over';
  const error = touched ? templateError(draft) : null;
  return (
    <div className={styles.editFoot}>
      <div className={styles.sum} data-state={state} role="status" data-testid="scorecard-sum">
        <span>{t('cev.sc.sum', { total })}</span>
        <span className={styles.sumState}>
          {state === 'ok' ? t('cev.sc.sumOk') : state === 'left' ? t('cev.sc.sumLeft', { count: TEMPLATE_LIMITS.total - total }) : t('cev.sc.sumOver', { count: total - TEMPLATE_LIMITS.total })}
        </span>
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

/** «Qoidalar»: kvota (TEL-12), 100 ballik shkala va rang chegaralari, varaqa o'zgarsa eski baholar, kim nima qiladi. */
function RulesCard({ t, target }: { t: Translate; target: number }) {
  return (
    <section className={`${styles.card} ${styles.side}`} aria-labelledby="scorecard-rules">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}><h2 id="scorecard-rules">{t('cev.sc.rules')}</h2></div>
      </div>
      <ul className={styles.rules}>
        <li><CalendarCheck aria-hidden /><span>{t('cev.sc.rule.quota', { target })}</span></li>
        <li><Gauge aria-hidden /><span>{t('cev.sc.rule.scale')}</span></li>
        <li><History aria-hidden /><span>{t('cev.sc.rule.version')}</span></li>
        <li><Users aria-hidden /><span>{t('cev.sc.rule.who')}</span></li>
      </ul>
    </section>
  );
}
