import { App } from 'antd';
import { CircleAlert, CircleCheck, Info } from 'lucide-react';
import { useId, useState } from 'react';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import dialogStyles from '../../orders/ui/OrderDialogs.module.css';
import { useProblemHistoryQuery, useResolveProblemMutation } from '../api/problemOrdersQueries';
import { noteProblem } from '../lib/problemOrderView';
import { PROBLEM_RULES, type ProblemOrder } from '../model/problemOrderTypes';
import styles from './ProblemOrders.module.css';

interface ResolveProblemDialogProps {
  row: ProblemOrder;
  /** Muammo matni (qatordagi kabi): «"Yetkazildi" holatida 12 kun», «Operator belgisi: …». */
  detail: string;
  place: string | null;
  onClose: () => void;
}

/**
 * «Hal qilindi» (BE-96 `POST /supervisor/problem-orders/{orderId}/resolve {reason, note}`): izoh majburiy (3–1000 belgi),
 * tarixga kim, qachon, nima qilindi va o'sha paytdagi holat yoziladi. Oynada shu buyurtmaning oldingi yozuvlari
 * (`…/history`): hal qilinganlar va signallar. 409 — boshqa nazoratchi allaqachon hal qilgan: ro'yxat yangilanadi.
 */
export function ResolveProblemDialog({ row, detail, place, onClose }: ResolveProblemDialogProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const placement = phone ? 'top' : 'bottomRight';
  const fieldId = useId();
  const errorId = useId();
  const resolve = useResolveProblemMutation();
  const history = useProblemHistoryQuery(row.orderId);
  const [text, setText] = useState('');
  const [tried, setTried] = useState(false);
  const problem = noteProblem(text);
  const reason = t(`prb.reason.${row.reason}`);
  const error = tried && problem ? t(problem === 'short' ? 'prb.dlg.noteShort' : 'prb.dlg.noteLong') : null;

  const submit = () => {
    setTried(true);
    if (problem) return;
    resolve.mutate({ orderId: row.orderId, reason: row.reason, note: text.trim() }, {
      onSuccess: (result) => {
        notification.success({
          title: t('prb.done', { id: row.orderNumber }),
          description: t('prb.doneText', { who: result.resolvedByName, when: dayTime(result.resolvedAt, t, undefined, true) }),
          placement,
          duration: 5,
        });
        onClose();
      },
      onError: (failure) => {
        if (getApiErrorStatus(failure) === 409) {
          notification.warning({ title: t('prb.conflict'), description: t('prb.conflictText', { id: row.orderNumber }), placement, duration: 5 });
          onClose();
          return;
        }
        notification.error({ title: t('prb.error'), description: getApiErrorMessage(failure), placement });
      },
    });
  };

  const entries = history.data ? [
    ...history.data.resolutions.map((item) => ({
      key: `r-${item.id}`,
      at: item.resolvedAt,
      title: t('prb.hist.resolved', { reason: t(`prb.reason.${item.reason}`), who: item.resolvedByName, when: dayTime(item.resolvedAt, t, undefined, true) }),
      note: item.note ? `«${item.note}» · ${t('prb.hist.resolvedStatus', { status: t(`status.order.${item.orderStatus}`) })}` : t('prb.hist.resolvedStatus', { status: t(`status.order.${item.orderStatus}`) }),
    })),
    ...history.data.signals.map((item, index) => ({
      key: `s-${index}`,
      at: item.at,
      title: t(item.source === 'LEAD' ? 'prb.hist.signal.LEAD' : item.source === 'ELCHI' ? 'prb.hist.signal.ELCHI' : 'prb.hist.signal.OPERATOR', {
        who: item.actorName ?? t('prb.hist.someone'),
        lead: leadNumber(item.leadId) || '—',
        when: dayTime(item.at, t, undefined, true),
      }),
      note: item.note ? `«${item.note}»` : null,
    })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)) : [];

  return (
    <Dialog
      open
      title={t('prb.dlg.title')}
      description={t('prb.dlg.description', { id: row.orderNumber, reason })}
      icon={<CircleCheck />}
      tone="success"
      width={520}
      locked={resolve.isPending}
      onClose={onClose}
      testId="resolve-problem-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={resolve.isPending}>{t('ordc.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={resolve.isPending} savingLabel={t('ordc.dlg.saving')} shortcut={false}>{t('prb.resolve')}</DialogPrimary>
        </>
      )}
    >
      <div className={dialogStyles.body}>
        <div className={dialogStyles.box}>
          <dl className={dialogStyles.facts}>
            <div><dt>{t('prb.dlg.problem')}</dt><dd>{reason}<span className={dialogStyles.note}>{detail}</span></dd></div>
            <div>
              <dt>{t('prb.dlg.order')}</dt>
              <dd>
                {t('prb.dlg.orderLine', { id: row.orderNumber, name: row.customer.name || '—' })}
                <span className={dialogStyles.note}>
                  <StatusBadge family="order" code={row.status} />
                  {place ? ` ${place}` : null}
                </span>
              </dd>
            </div>
          </dl>
        </div>
        <div>
          <div className={dialogStyles.labelRow}>
            <label htmlFor={fieldId}>{t('prb.dlg.noteLabel')} <span className={dialogStyles.required} aria-hidden>*</span></label>
            <span className={styles.counter} aria-hidden>{t('prb.dlg.counter', { count: text.trim().length, max: PROBLEM_RULES.noteMax })}</span>
          </div>
          <textarea
            id={fieldId}
            className={dialogStyles.textarea}
            value={text}
            maxLength={PROBLEM_RULES.noteMax}
            required
            autoFocus
            placeholder={t('prb.dlg.notePlaceholder')}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            onChange={(event) => setText(event.target.value)}
          />
          {error ? <p id={errorId} className={dialogStyles.error}><CircleAlert aria-hidden />{error}</p> : null}
        </div>
        <p className={dialogStyles.hint}><Info aria-hidden />{t(`prb.dlg.hint.${row.reason}`)}</p>
        <section className={styles.history} aria-label={t('prb.hist.title')} data-testid="problem-history">
          <h3 className={styles.historyTitle}>{t('prb.hist.title')}</h3>
          {history.isPending ? <p className={styles.historyEmpty} role="status">{t('prb.hist.loading')}</p>
            : history.isError ? <p className={styles.historyEmpty}>{t('prb.hist.error')}</p>
              : entries.length ? (
                <ul className={styles.historyList}>
                  {entries.map((entry) => (
                    <li key={entry.key}>
                      <span>{entry.title}</span>
                      {entry.note ? <span>{entry.note}</span> : null}
                    </li>
                  ))}
                </ul>
              ) : <p className={styles.historyEmpty}>{t('prb.hist.empty')}</p>}
        </section>
      </div>
    </Dialog>
  );
}
