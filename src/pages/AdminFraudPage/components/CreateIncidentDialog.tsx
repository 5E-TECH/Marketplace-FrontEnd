import { App } from 'antd';
import axios from 'axios';
import { ChevronDown, CircleX, Info, Plus } from 'lucide-react';
import { useId, useState } from 'react';
import { useCreateIncidentMutation, usePeopleQuery } from '../../../features/adminFraud/api/fraudQueries';
import { conflictIncidentId } from '../../../features/adminFraud/lib/fraudLogic';
import type { FraudCreateBody, FraudRule } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { parseLeadInput } from '../model/incidentText';
import styles from '../AdminFraudPage.module.css';

/** Qo'lda ochiladigan xavflar (chegarasi TZ'da yo'q) va ularning obyekti. */
const MANUAL: ReadonlyArray<readonly [FraudRule, 'OPERATOR' | 'AFFILIATE' | 'LEAD']> = [
  ['FAKE_CONFIRM', 'OPERATOR'],
  ['CUSTOMER_THEFT', 'AFFILIATE'],
  ['MISLEADING_AD', 'AFFILIATE'],
  ['SELF_ORDER', 'LEAD'],
  ['COURIER_CASH', 'LEAD'],
];

interface CreateIncidentDialogProps {
  phone: boolean;
  onClose: () => void;
  /** Yangi yoki mavjud (409) hodisani tanlash. */
  onOpenIncident: (id: string) => void;
}

/** «Hodisa ochish» (POST /admin/fraud/incidents): xavf, obyekt, majburiy sabab; 409 — mavjud ochiq hodisa havolasi. */
export function CreateIncidentDialog({ phone, onClose, onOpenIncident }: CreateIncidentDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const riskId = useId();
  const objectId = useId();
  const reasonId = useId();
  const objectErrorId = useId();
  const reasonErrorId = useId();
  const [rule, setRule] = useState<FraudRule>('FAKE_CONFIRM');
  const kind = MANUAL.find(([key]) => key === rule)?.[1] ?? 'AFFILIATE';
  const [objectValue, setObjectValue] = useState('');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const [objectError, setObjectError] = useState<string | null>(null);
  const [conflict, setConflict] = useState<string | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const people = usePeopleQuery(kind === 'LEAD' ? null : kind);
  const create = useCreateIncidentMutation();
  const leadId = kind === 'LEAD' ? parseLeadInput(objectValue) : null;
  const objectMissing = kind === 'LEAD' ? !leadId : !objectValue;
  const reasonMissing = !reason.trim();
  const shownObjectError = objectError ?? (touched && objectMissing ? (kind === 'LEAD' && objectValue.trim() ? t('fr.dlg.create.required.LEAD') : t(`fr.dlg.create.required.${kind}`)) : null);

  const changeRule = (value: FraudRule) => {
    setRule(value);
    setObjectValue('');
    setObjectError(null);
    setConflict(null);
  };

  const submit = () => {
    setTouched(true);
    setFailure(null);
    if (objectMissing || reasonMissing || create.isPending) return;
    const body: FraudCreateBody = { rule, reason: reason.trim() };
    if (kind === 'OPERATOR') body.operatorId = objectValue;
    else if (kind === 'AFFILIATE') body.affiliateId = objectValue;
    else if (leadId) body.leadId = leadId;
    create.mutate(body, {
      onSuccess: (incident) => {
        notification.success({ title: t('fr.toast.created'), description: t('fr.toast.createdText'), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        onOpenIncident(incident.id);
        onClose();
      },
      onError: (error) => {
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        const message = getApiErrorMessage(error);
        if (status === 409) setConflict(conflictIncidentId(message) ?? '');
        else if (status === 404) setObjectError(message);
        else setFailure(message);
      },
    });
  };

  const objectLabel = t(`fr.dlg.create.${kind}`);
  return (
    <Dialog
      open
      title={t('fr.dlg.create.title')}
      description={t('fr.dlg.create.desc')}
      icon={<Plus />}
      tone="action"
      width={520}
      locked={create.isPending}
      onClose={onClose}
      testId="fraud-create-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('fr.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={create.isPending} savingLabel={t('fr.dec.saving')} shortcut={false} icon={<Plus />}>
            {t('fr.dlg.create.title')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.createBody}>
        {conflict !== null ? (
          <div className={ui.alert} role="alert" data-testid="fraud-create-conflict">
            <CircleX aria-hidden />
            <div>
              <p><strong>{t('fr.dlg.create.conflict')}</strong></p>
              {conflict ? (
                <p>
                  <button type="button" className={styles.alertLink} onClick={() => { onOpenIncident(conflict); onClose(); }}>
                    {t('fr.dlg.create.conflictLink', { id: conflict })}
                  </button>
                </p>
              ) : null}
            </div>
          </div>
        ) : null}
        {failure ? (
          <div className={ui.alert} role="alert">
            <CircleX aria-hidden />
            <div><p><strong>{t('fr.dlg.create.failed')}</strong></p><p>{failure}</p></div>
          </div>
        ) : null}
        <div className={ui.field}>
          <div className={ui.labelRow}><label htmlFor={riskId}>{t('fr.dlg.create.risk')} <span className={ui.required} aria-hidden>*</span></label></div>
          <span className={styles.select}>
            <select id={riskId} value={rule} onChange={(event) => changeRule(event.target.value as FraudRule)}>
              {MANUAL.map(([key]) => <option key={key} value={key}>{t(`fr.risk.${key}`)}</option>)}
            </select>
            <ChevronDown aria-hidden />
          </span>
        </div>
        <div className={ui.field}>
          <div className={ui.labelRow}><label htmlFor={objectId}>{objectLabel} <span className={ui.required} aria-hidden>*</span></label></div>
          {kind === 'LEAD' ? (
            <input
              id={objectId}
              className={styles.input}
              value={objectValue}
              inputMode="text"
              autoComplete="off"
              placeholder={t('fr.dlg.create.leadPlaceholder')}
              aria-invalid={Boolean(shownObjectError) || undefined}
              aria-describedby={shownObjectError ? objectErrorId : undefined}
              onChange={(event) => { setObjectValue(event.target.value); setObjectError(null); setConflict(null); }}
            />
          ) : (
            <span className={styles.select} data-invalid={Boolean(shownObjectError) || undefined}>
              <select
                id={objectId}
                value={objectValue}
                aria-invalid={Boolean(shownObjectError) || undefined}
                aria-describedby={shownObjectError ? objectErrorId : undefined}
                disabled={people.isPending}
                onChange={(event) => { setObjectValue(event.target.value); setObjectError(null); setConflict(null); }}
              >
                <option value="">{t('fr.dlg.create.pick')}</option>
                {(people.data ?? []).map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
              </select>
              <ChevronDown aria-hidden />
            </span>
          )}
          {shownObjectError
            ? <p id={objectErrorId} className={ui.fieldError}><CircleX aria-hidden /><span>{shownObjectError}</span></p>
            : people.isError ? <p className={ui.fieldError}><CircleX aria-hidden /><span>{t('fr.dlg.create.peopleError')}</span></p>
              : <p className={styles.hint}>{t('fr.dlg.create.objectHint')}</p>}
        </div>
        <div className={ui.field}>
          <div className={ui.labelRow}><label htmlFor={reasonId}>{t('fr.dec.reason')} <span className={ui.required} aria-hidden>*</span></label></div>
          <textarea
            id={reasonId}
            className={ui.textarea}
            value={reason}
            maxLength={500}
            aria-invalid={(touched && reasonMissing) || undefined}
            aria-describedby={touched && reasonMissing ? reasonErrorId : undefined}
            onChange={(event) => setReason(event.target.value)}
          />
          {touched && reasonMissing ? <p id={reasonErrorId} className={ui.fieldError}><CircleX aria-hidden /><span>{t('fr.dec.reasonRequired')}</span></p> : null}
        </div>
        <p className={ui.note}><Info aria-hidden /><span>{t('fr.dlg.create.note')}</span></p>
      </div>
    </Dialog>
  );
}
