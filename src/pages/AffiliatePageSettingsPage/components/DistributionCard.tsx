import { ChevronRight, CircleX, Lock, Plus, TriangleAlert, X } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { allInactive, operatorName } from '../../../features/leadDistribution/lib/distributionRules';
import { DISTRIBUTION_MODES, SELECTED_MAX, type DistributionMode, type DistributionOperator } from '../../../features/leadDistribution/model/distributionTypes';
import { Avatar, InactiveBadge, MissingNote, OwnBadge } from '../../../features/leadDistribution/ui/DistributionParts';
import { MODE_ICONS, modeKey } from '../../../features/leadDistribution/ui/distributionView';
import ld from '../../../features/leadDistribution/ui/leadDistribution.module.css';
import { OperatorPickerDialog } from '../../../features/leadDistribution/ui/OperatorPickerDialog';
import type { DistributionDraftState } from '../../../features/leadDistribution/ui/useDistributionDraft';
import { getApiErrorFields, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import styles from '../AffiliatePageSettingsPage.module.css';

/**
 * Saqlash xatosi matni: backend 400 `details[].field` (`operatorIds` — operator faol emas yoki boshqa sotuvchiniki,
 * `mode` — OWN yoqilmagan yoki o'z operatori yo'q) va 404 — o'z matnimiz (server matnida ichki belgilar bor).
 */
function useSaveErrorText() {
  const { t } = useTranslation();
  return (error: unknown) => {
    const fields = getApiErrorFields(error);
    if (fields.includes('operatorIds')) return t('ld.err.operatorIds');
    if (fields.includes('mode')) return t('ld.err.mode');
    if (getApiErrorStatus(error) === 404) return t('ld.err.notFound');
    return getApiErrorMessage(error);
  };
}

/**
 * «Lid taqsimoti» (FE-56, BE-82; sahifalar-royxati №93 `sotuvchi-lid-taqsimoti`): bu sahifa lidlariga kim qo'ng'iroq
 * qiladi — umumiy navbat (sukut), tanlangan operatorlar (1–20) yoki o'z operatorlarim (faqat sozlamada yoqilgan bo'lsa).
 * Dizayn taxtasi yo'q: rejim kartalari — shu sahifadagi shablon kartalari nusxasi. Saqlash — sahifaning umumiy «Saqlash»
 * tugmasi bilan.
 */
export function DistributionCard({ state, readOnly }: { state: DistributionDraftState; readOnly: boolean }) {
  const { t } = useTranslation();
  const ids = useId();
  const saveErrorText = useSaveErrorText();
  const [picking, setPicking] = useState(false);
  const { draft, query, server, operators } = state;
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
  if (!draft || !server) {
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

  const minutes = server.fallbackMinutes;
  const ownOperators = (operators.data ?? []).filter((item) => item.own);
  // OWN: backend sozlamasi (`ownModeEnabled`) bo'yicha ko'rinadi; o'chiq, lekin sahifa OWN da qolgan — ko'rinadi va o'chiq.
  const ownVisible = server.ownModeEnabled || server.mode === 'OWN';
  const ownBlocked = !server.ownModeEnabled || (operators.data !== undefined && operators.data !== null && !ownOperators.length);
  const modes = DISTRIBUTION_MODES.filter((mode) => mode !== 'OWN' || ownVisible);
  const setMode = (mode: DistributionMode) => state.set({ mode });
  const remove = (id: string) => state.set({ selected: draft.selected.filter((item) => item.id !== id) });
  const removeInactive = () => state.set({ selected: draft.selected.filter((item) => !state.inactive.some((off) => off.id === item.id)) });
  const names = state.inactive.map((item) => shortPersonName(operatorName(item))).join(', ');
  const fallback = draft.mode === 'SELECTED' ? t('ld.fallback.SELECTED', { minutes }) : draft.mode === 'OWN' && !ownBlocked ? t('ld.fallback.OWN', { minutes }) : null;

  const operatorRow = (operator: DistributionOperator, removable: boolean) => {
    const off = state.inactive.some((item) => item.id === operator.id);
    const name = operatorName(operator);
    return (
      <li key={operator.id}>
        <div className={ld.row} data-off={off || undefined} data-testid="distribution-operator">
          <Avatar name={name} />
          <span className={ld.rowMain}>
            <span className={ld.rowName}>
              {name}
              {operator.own ? <OwnBadge /> : null}
              {off ? <InactiveBadge /> : null}
            </span>
          </span>
          {removable && !readOnly ? (
            <button type="button" className={ld.iconBtn} onClick={() => remove(operator.id)} aria-label={t('ld.removeName', { name })}>
              <X aria-hidden />
            </button>
          ) : null}
        </div>
      </li>
    );
  };

  return (
    <section id="lid-taqsimoti" className={styles.card} aria-labelledby={`${ids}-ld`} data-testid="distribution-card">
      {title}
      <div className={ld.modes} role="radiogroup" aria-labelledby={`${ids}-ld`}>
        {modes.map((mode) => {
          const Icon = MODE_ICONS[mode];
          const disabled = readOnly || (mode === 'OWN' && ownBlocked && draft.mode !== 'OWN');
          return (
            <label key={mode} className={ld.mode} data-checked={draft.mode === mode || undefined} data-disabled={disabled || undefined}>
              <input type="radio" name={`${ids}-mode`} value={mode} checked={draft.mode === mode} disabled={disabled} onChange={() => setMode(mode)} className={ld.visuallyHidden} />
              <span className={ld.radio} aria-hidden />
              <span className={ld.modeText}>
                <span className={ld.modeName}><Icon aria-hidden />{t(modeKey(mode))}</span>
                <span className={ld.modeHint}>
                  {mode === 'OWN' && !server.ownModeEnabled
                    ? t('ld.modeHint.OWNoff')
                    : mode === 'OWN' && ownBlocked
                      ? t('ld.modeHint.OWNnone')
                      : t(`ld.modeHint.${mode}` as TranslationKey)}
                </span>
              </span>
            </label>
          );
        })}
      </div>

      {readOnly ? <p className={styles.note}><Lock aria-hidden />{t('ld.card.stopped')}</p> : null}

      {state.inactive.length ? (
        <div className={ui.warnNote} role="status" data-testid="distribution-warning">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('ld.card.warnTitle')}</p>
            <p>{allInactive(draft.selected, state.activeIds) ? t('ld.card.warnAllText', { names, minutes }) : t('ld.card.warnText', { names })}</p>
            {readOnly ? null : (
              <div className={ld.warnActions}>
                <button type="button" className={ui.btn} onClick={removeInactive}>{t('ld.card.removeUnavailable')}</button>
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
              <button type="button" className={ui.btn} onClick={() => setPicking(true)}>
                <Plus aria-hidden />
                {draft.selected.length ? t('ld.card.change') : t('ld.card.choose')}
              </button>
            )}
          </div>
          {draft.selected.length ? <ul className={ld.list}>{draft.selected.map((operator) => operatorRow(operator, true))}</ul> : null}
        </div>
      ) : null}

      {draft.mode === 'OWN' ? (
        <div className={ld.block}>
          <div className={ld.blockHead}>
            <span>{t('ld.card.ownOperators')}</span>
            <Link to="/affiliate/distribution?tab=own" className={ui.link}>{t('ld.card.manageOwn')}<ChevronRight aria-hidden /></Link>
          </div>
          {!server.ownModeEnabled ? (
            <MissingNote title={t('ld.card.ownOffTitle')} text={t('ld.card.ownOffText')} testId="own-off" />
          ) : operators.data === null ? (
            <MissingNote title={t('ld.catalog.missingTitle')} text={t('ld.catalog.missingText')} />
          ) : operators.isError && !operators.data ? (
            <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={operators.error} onRetry={() => void operators.refetch()} retrying={operators.isFetching} />
          ) : !operators.data ? (
            <FraudSpinner>{t('ld.loading')}</FraudSpinner>
          ) : ownOperators.length ? (
            <ul className={ld.list}>{ownOperators.map((operator) => operatorRow(operator, false))}</ul>
          ) : (
            <MissingNote title={t('ld.card.noOwnTitle')} text={t('ld.card.noOwnText')} testId="own-empty" />
          )}
        </div>
      ) : null}

      {state.problem === 'NO_OPERATOR' || state.problem === 'TOO_MANY' ? (
        <p className={ld.fieldError} role="alert"><CircleX aria-hidden />{state.problem === 'TOO_MANY' ? t('ld.card.tooMany', { max: SELECTED_MAX }) : t('ld.card.noOperator')}</p>
      ) : null}
      {fallback ? <p className={ld.hint}>{fallback}</p> : null}
      {state.saveError ? (
        <div className={ui.alert} role="alert" data-testid="distribution-save-error">
          <CircleX aria-hidden />
          <p><strong>{t('ld.card.saveFailed')}</strong> {saveErrorText(state.saveError)}</p>
        </div>
      ) : null}

      {picking ? (
        <OperatorPickerDialog
          selected={draft.selected}
          onClose={() => setPicking(false)}
          onApply={(picked) => {
            state.set({ selected: picked });
            setPicking(false);
          }}
        />
      ) : null}
    </section>
  );
}
