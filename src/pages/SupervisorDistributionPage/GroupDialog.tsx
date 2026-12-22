import { App } from 'antd';
import { CircleX, UsersRound } from 'lucide-react';
import { useId, useState } from 'react';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useCreateGroupMutation, useGroupCandidatesQuery } from '../../features/leadDistribution/api/distributionQueries';
import { GROUP_MEMBERS_MAX, GROUP_NAME_MAX, GROUP_NAME_MIN, GROUP_NOTE_MAX } from '../../features/leadDistribution/model/distributionTypes';
import { AvailabilityBadge, Avatar, MissingNote } from '../../features/leadDistribution/ui/DistributionParts';
import ld from '../../features/leadDistribution/ui/leadDistribution.module.css';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { CheckBox } from '../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';

/**
 * «Guruh yaratish» (nazoratchi-taqsimot, oyna): nom, izoh (ixtiyoriy) va operatorlar — shtatdagi va bozor operatorlari.
 * Server xatosi (nom band) — oyna ichida.
 */
export function GroupDialog({ onClose }: { onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const ids = useId();
  const candidates = useGroupCandidatesQuery(true);
  const create = useCreateGroupMutation();
  const [name, setName] = useState('');
  const [note, setNote] = useState('');
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [tried, setTried] = useState(false);
  const trimmed = name.trim();
  const nameBad = trimmed.length < GROUP_NAME_MIN || trimmed.length > GROUP_NAME_MAX;
  const membersBad = picked.length === 0;
  const list = (candidates.data ?? []).filter((item) => !search.trim() || item.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()));
  const toggle = (id: string) => {
    create.reset();
    setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : current.length >= GROUP_MEMBERS_MAX ? current : [...current, id]));
  };

  const submit = () => {
    setTried(true);
    if (nameBad || membersBad) return;
    create.mutate({ name: trimmed, note: note.trim() || null, operatorIds: picked }, {
      onSuccess: (group) => {
        notification.success({ title: t('ld.grp.created'), description: t('ld.grp.createdText', { name: group.name, count: group.operators.length }), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        onClose();
      },
    });
  };

  return (
    <Dialog
      open
      onClose={create.isPending ? () => undefined : onClose}
      locked={create.isPending}
      title={t('ld.grp.create')}
      description={t('ld.grp.hint')}
      icon={<UsersRound />}
      width={600}
      testId="group-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={create.isPending}>{t('ld.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={create.isPending} savingLabel={t('ld.saving')} onClick={submit}>{t('ld.grp.create')}</DialogPrimary>
        </>
      }
    >
      <div className={ld.dlgBody}>
        <div className={ld.field}>
          <label className={ld.label} htmlFor={`${ids}-name`}>{t('ld.grp.name')}</label>
          <input
            id={`${ids}-name`}
            className={ld.input}
            value={name}
            maxLength={GROUP_NAME_MAX}
            placeholder={t('ld.grp.namePlaceholder')}
            onChange={(event) => {
              setName(event.target.value);
              create.reset();
            }}
            aria-invalid={tried && nameBad}
          />
          {tried && nameBad ? <p className={ld.fieldError}><CircleX aria-hidden />{t('ld.grp.nameError', { min: GROUP_NAME_MIN, max: GROUP_NAME_MAX })}</p> : null}
        </div>
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={`${ids}-note`}>{t('ld.grp.note')} <span className={ui.muted}>({t('ld.grp.optional')})</span></label>
            <span className={ui.muted}>{t('ld.grp.noteCount', { count: note.length, max: GROUP_NOTE_MAX })}</span>
          </div>
          <textarea id={`${ids}-note`} className={ui.textarea} value={note} maxLength={GROUP_NOTE_MAX} onChange={(event) => setNote(event.target.value)} />
        </div>
        <div className={ld.field}>
          <span className={ld.label} id={`${ids}-ops`}>{t('ld.grp.operators')}</span>
          {candidates.data === null ? (
            <MissingNote title={t('ld.grp.missingTitle')} text={t('ld.grp.missingText')} />
          ) : candidates.isError && !candidates.data ? (
            <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={candidates.error} onRetry={() => void candidates.refetch()} retrying={candidates.isFetching} />
          ) : !candidates.data ? (
            <FraudSpinner>{t('ld.loading')}</FraudSpinner>
          ) : (
            <>
              <SearchInput value={search} onValueChange={setSearch} placeholder={t('ld.picker.search')} aria-label={t('ld.picker.search')} />
              <p className={ld.pickCount} aria-live="polite"><span>{t('ld.grp.selected', { count: picked.length })}</span></p>
              <ul className={ld.pickList} aria-labelledby={`${ids}-ops`}>
                {list.map((item) => (
                  <li key={item.id}>
                    <label className={ld.pick}>
                      <CheckBox checked={picked.includes(item.id)} onChange={() => toggle(item.id)} aria-label={t('ld.picker.choose', { name: item.name })} />
                      <Avatar name={item.name} online={item.online} />
                      <span className={ld.rowMain}>
                        <span className={ld.rowName}>{item.name}<AvailabilityBadge availability={item.availability} /></span>
                        <span className={ld.rowSub}>
                          <span>{t(`ld.sv.kind.${item.kind}`)}</span>
                          <span>{item.online ? t('ld.online') : t('ld.offline')}</span>
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
                {list.length ? null : <li className={ld.pick}>{t('ld.picker.empty')}</li>}
              </ul>
            </>
          )}
          {tried && membersBad ? <p className={ld.fieldError}><CircleX aria-hidden />{t('ld.grp.membersError')}</p> : null}
        </div>
        {create.isError ? <p className={ld.fieldError} role="alert"><CircleX aria-hidden />{getApiErrorMessage(create.error)}</p> : null}
      </div>
    </Dialog>
  );
}
