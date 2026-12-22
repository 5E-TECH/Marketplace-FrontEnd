import { ChevronRight, CircleX, Lock, Plus, TriangleAlert, UserPlus, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useOwnOperatorsQuery } from '../../../features/leadDistribution/api/distributionQueries';
import { fallsBackToQueue } from '../../../features/leadDistribution/lib/distributionRules';
import { DISTRIBUTION_MODES, SELECTED_MAX, type DistributionMode, type DistributionOperator, type OwnOperator } from '../../../features/leadDistribution/model/distributionTypes';
import { AddOwnOperatorDialog } from '../../../features/leadDistribution/ui/AddOwnOperatorDialog';
import { AvailabilityBadge, Avatar, MissingNote } from '../../../features/leadDistribution/ui/DistributionParts';
import { MODE_ICONS, modeKey, useStatText } from '../../../features/leadDistribution/ui/distributionView';
import ld from '../../../features/leadDistribution/ui/leadDistribution.module.css';
import { OperatorPickerDialog } from '../../../features/leadDistribution/ui/OperatorPickerDialog';
import { draftOperators, type DistributionDraftState } from '../../../features/leadDistribution/ui/useDistributionDraft';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import styles from '../AffiliatePageSettingsPage.module.css';

const asOperator = (item: OwnOperator): DistributionOperator => ({ id: item.id, name: item.name, rating: item.rating, confirmRate: item.confirmRate, availability: item.availability });

/**
 * «Lid taqsimoti» (FE-56; sahifalar-royxati №93 `sotuvchi-lid-taqsimoti`): bu sahifa lidlariga kim qo'ng'iroq qiladi —
 * umumiy navbat (sukut), tanlangan bozor operatorlari yoki o'z operatori. Dizayn taxtasi yo'q: rejim kartalari —
 * shu sahifadagi shablon kartalari nusxasi. Saqlash — sahifaning umumiy «Saqlash» tugmasi bilan.
 */
export function DistributionCard({ state, readOnly, fallbackMinutes }: { state: DistributionDraftState; readOnly: boolean; fallbackMinutes: number | null }) {
  const { t } = useTranslation();
  const ids = useId();
  const stat = useStatText();
  const [dialog, setDialog] = useState<'picker' | 'add' | null>(null);
  const { draft, query } = state;
  const own = useOwnOperatorsQuery(draft?.mode === 'OWN');
  const operators = draft ? draftOperators(draft) : [];
  const title = (
    <div className={styles.cardHead}>
      <h2 id={`${ids}-ld`}>{t('ld.card.title')}</h2>
      <span>{t('ld.card.hint')}</span>
    </div>
  );

  if (state.missing) {
    return (
      <section id="lid-taqsimoti" className={styles.card} aria-labelledby={`${ids}-ld`} data-testid="distribution-card">
        {title}
        <MissingNote title={t('ld.card.missingTitle')} text={t('ld.card.missingText')} testId="distribution-missing" />
      </section>
    );
  }
  if (!draft) {
    return (
      <section id="lid-taqsimoti" className={styles.card} aria-labelledby={`${ids}-ld`} data-testid="distribution-card">
        {title}
        {query.isError ? (
          <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        ) : (
          <FraudSpinner>{t('ld.loading')}</FraudSpinner>
        )}
      </section>
    );
  }

  const setMode = (mode: DistributionMode) => state.set({ mode });
  const remove = (id: string) => (draft.mode === 'SELECTED'
    ? state.set({ selected: draft.selected.filter((item) => item.id !== id) })
    : state.set({ own: draft.own.filter((item) => item.id !== id) }));
  const removeUnavailable = () => (draft.mode === 'SELECTED'
    ? state.set({ selected: draft.selected.filter((item) => item.availability === 'ACTIVE') })
    : state.set({ own: draft.own.filter((item) => item.availability === 'ACTIVE') }));
  const ownList = own.data ?? [];
  const toggleOwn = (operator: DistributionOperator) => state.set({
    own: draft.own.some((item) => item.id === operator.id) ? draft.own.filter((item) => item.id !== operator.id) : [...draft.own, operator],
  });
  const fallback = draft.mode === 'SELECTED'
    ? (fallbackMinutes === null ? t('ld.fallback.SELECTEDnoTime') : t('ld.fallback.SELECTED', { minutes: fallbackMinutes }))
    : draft.mode === 'OWN' ? t('ld.fallback.OWN') : null;
  const names = state.unavailable.map((item) => `${shortPersonName(item.name)} — ${t(`ld.availability.${item.availability}` as TranslationKey).toLocaleLowerCase()}`).join('; ');

  const operatorRow = (operator: DistributionOperator, action: 'remove' | 'check') => {
    const checked = draft.own.some((item) => item.id === operator.id);
    const off = operator.availability !== 'ACTIVE';
    const body = (
      <>
        {action === 'check' ? (
          <CheckBox checked={checked} disabled={readOnly || (!checked && off)} onChange={() => toggleOwn(operator)} aria-label={operator.name} />
        ) : null}
        <Avatar name={operator.name} />
        <span className={ld.rowMain}>
          <span className={ld.rowName}>
            {operator.name}
            <AvailabilityBadge availability={operator.availability} />
          </span>
          <span className={ld.rowSub}>
            <span>{t('ld.rating')}: <strong>{stat.rating(operator.rating)}</strong></span>
            <span>{t('ld.confirm')}: <strong>{stat.percent(operator.confirmRate)}</strong></span>
          </span>
        </span>
      </>
    );
    return (
      <li key={operator.id}>
        {action === 'check' ? (
          <label className={ld.row} data-off={off || undefined} data-testid="distribution-operator">{body}</label>
        ) : (
          <div className={ld.row} data-off={off || undefined} data-testid="distribution-operator">
            {body}
            {readOnly ? null : (
              <button type="button" className={ld.iconBtn} onClick={() => remove(operator.id)} aria-label={t('ld.removeName', { name: operator.name })}>
                <X aria-hidden />
              </button>
            )}
          </div>
        )}
      </li>
    );
  };

  const ownRows = [...ownList.map(asOperator), ...draft.own.filter((item) => !ownList.some((row) => row.id === item.id))];

  return (
    <section id="lid-taqsimoti" className={styles.card} aria-labelledby={`${ids}-ld`} data-testid="distribution-card">
      {title}
      <div className={ld.modes} role="radiogroup" aria-labelledby={`${ids}-ld`}>
        {DISTRIBUTION_MODES.map((mode) => {
          const Icon = MODE_ICONS[mode];
          return (
            <label key={mode} className={ld.mode} data-checked={draft.mode === mode || undefined} data-disabled={readOnly || undefined}>
              <input type="radio" name={`${ids}-mode`} value={mode} checked={draft.mode === mode} disabled={readOnly} onChange={() => setMode(mode)} className={ld.visuallyHidden} />
              <span className={ld.radio} aria-hidden />
              <span className={ld.modeText}>
                <span className={ld.modeName}><Icon aria-hidden />{t(modeKey(mode))}</span>
                <span className={ld.modeHint}>{t(`ld.modeHint.${mode}` as TranslationKey)}</span>
              </span>
            </label>
          );
        })}
      </div>

      {readOnly ? <p className={styles.note}><Lock aria-hidden />{t('ld.card.stopped')}</p> : null}

      {state.unavailable.length ? (
        <div className={ui.warnNote} role="status" data-testid="distribution-warning">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('ld.card.warnTitle')}</p>
            <p>{fallsBackToQueue(draft.mode, operators) ? t('ld.card.warnAllText', { names }) : t('ld.card.warnText', { names })}</p>
            {readOnly ? null : (
              <div className={ld.warnActions}>
                <button type="button" className={ui.btn} onClick={removeUnavailable}>{t('ld.card.removeUnavailable')}</button>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {draft.mode === 'SELECTED' ? (
        <div className={ld.block}>
          <div className={ld.blockHead}>
            <span>{t('ld.card.operators', { count: `${draft.selected.length.toString()} / ${SELECTED_MAX.toString()}` })}</span>
            {readOnly ? null : (
              <button type="button" className={ui.btn} onClick={() => setDialog('picker')}>
                <Plus aria-hidden />
                {draft.selected.length ? t('ld.card.change') : t('ld.card.choose')}
              </button>
            )}
          </div>
          {draft.selected.length ? <ul className={ld.list}>{draft.selected.map((operator) => operatorRow(operator, 'remove'))}</ul> : null}
        </div>
      ) : null}

      {draft.mode === 'OWN' ? (
        <div className={ld.block}>
          <div className={ld.blockHead}>
            <span>{t('ld.card.ownOperators')}</span>
            <div className={ld.blockActions}>
              <Link to="/affiliate/distribution?tab=own" className={ui.link}>{t('ld.card.manageOwn')}<ChevronRight aria-hidden /></Link>
              {readOnly || own.data === null ? null : (
                <button type="button" className={ui.btn} onClick={() => setDialog('add')}>
                  <UserPlus aria-hidden />
                  {t('ld.card.addOwn')}
                </button>
              )}
            </div>
          </div>
          {own.data === null ? (
            <MissingNote title={t('ld.own.missingTitle')} text={t('ld.own.missingText')} />
          ) : own.isError && !own.data ? (
            <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={own.error} onRetry={() => void own.refetch()} retrying={own.isFetching} />
          ) : !own.data ? (
            <FraudSpinner>{t('ld.loading')}</FraudSpinner>
          ) : ownRows.length ? (
            <ul className={ld.list}>{ownRows.map((operator) => operatorRow(operator, 'check'))}</ul>
          ) : (
            <MissingNote title={t('ld.card.noOwnTitle')} text={t('ld.card.noOwnText')} testId="own-empty" />
          )}
        </div>
      ) : null}

      {state.problem ? (
        <p className={ld.fieldError} role="alert"><CircleX aria-hidden />{state.problem === 'TOO_MANY' ? t('ld.card.tooMany', { max: SELECTED_MAX }) : t('ld.card.noOperator')}</p>
      ) : null}
      {fallback ? <p className={ld.hint}>{fallback}</p> : null}
      {state.saveError ? (
        <div className={ui.alert} role="alert" data-testid="distribution-save-error">
          <CircleX aria-hidden />
          <p><strong>{t('ld.card.saveFailed')}</strong> {getApiErrorMessage(state.saveError)}</p>
        </div>
      ) : null}

      {dialog === 'picker' ? (
        <OperatorPickerDialog
          selected={draft.selected}
          onClose={() => setDialog(null)}
          onApply={(picked) => {
            state.set({ selected: picked });
            setDialog(null);
          }}
        />
      ) : null}
      {dialog === 'add' ? (
        <AddOwnOperatorDialog
          count={ownList.length}
          onClose={() => setDialog(null)}
          onAdded={(operator) => {
            if (operator.availability === 'ACTIVE' && !draft.own.some((item) => item.id === operator.id)) state.set({ own: [...draft.own, asOperator(operator)] });
          }}
        />
      ) : null}
    </section>
  );
}
