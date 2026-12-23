import { App } from 'antd';
import { CircleCheck, CircleX, Flag, Hash, TriangleAlert } from 'lucide-react';
import { useId, useMemo, useRef, useState } from 'react';
import { useFinishCountMutation, useScanCountMutation, useSetCountLineMutation } from '../../../features/inventoryCount/api/inventoryCountQueries';
import type { CountLine, InventoryCount } from '../../../features/inventoryCount/model/inventoryCountTypes';
import styles from '../../../features/inventoryCount/ui/InventoryCount.module.css';
import { ScanField, type ScanFieldHandle } from '../../../features/warehouse/ui/ScanField';
import { ScannerStatus } from '../../../features/warehouse/ui/WarehouseTopStatus';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';

type Filter = 'ALL' | 'UNCOUNTED' | 'COUNTED';
const MAX_COUNT = 1_000_000;

const byCell = (a: CountLine, b: CountLine) => (a.cell ?? '~').localeCompare(b.cell ?? '~') || a.productName.localeCompare(b.productName);

/** «Sonni kiritish»: quti yoki ko‘p tovar; 0 — topilmadi. Kiritilgan son skanlar sonini almashtiradi. */
function ManualDialog({ count, line, phone, onClose }: { count: InventoryCount; line: CountLine | null; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const setLine = useSetCountLineMutation(count.id);
  const id = useId();
  const [value, setValue] = useState(() => (line?.counted === null || line?.counted === undefined ? '' : String(line.counted)));
  const [touched, setTouched] = useState(false);
  const amount = Number(value);
  const invalid = value === '' || !Number.isInteger(amount) || amount < 0 || amount > MAX_COUNT;
  const submit = () => {
    setTouched(true);
    if (!line || invalid || setLine.isPending) return;
    setLine.mutate({ variantId: line.variantId, counted: amount }, {
      onSuccess: onClose,
      onError: (error) => notification.error({ title: t('ivc.manual.error'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };
  return (
    <Dialog
      open={line !== null}
      title={t('ivc.manual.title')}
      description={line ? [line.productName, line.cell].filter(Boolean).join(' · ') : undefined}
      icon={<Hash size={20} />}
      width={440}
      locked={setLine.isPending}
      onClose={onClose}
      testId="count-manual-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={setLine.isPending}>{t('common.cancel')}</DialogCancel>
          <DialogPrimary saving={setLine.isPending} onClick={submit}>{t('ivc.manual.save')}</DialogPrimary>
        </>
      )}
    >
      <div>
        <label className={styles.label} htmlFor={`${id}-n`}>{t('ivc.manual.label')}</label>
        <input
          id={`${id}-n`}
          className={styles.input}
          inputMode="numeric"
          autoComplete="off"
          // Oyna ochilganda maydon tayyor: omborchi darhol sonni yozadi.
          autoFocus
          value={value}
          aria-invalid={(touched && invalid) || undefined}
          onChange={(event) => setValue(event.target.value.replace(/\D/g, '').slice(0, 7))}
          onKeyDown={(event) => { if (event.key === 'Enter') submit(); }}
        />
        {touched && invalid
          ? <p className={styles.error}><CircleX aria-hidden />{t('ivc.manual.invalid')}</p>
          : <p className={styles.fieldHint}>{t('ivc.manual.hint')}</p>}
      </div>
    </Dialog>
  );
}

/**
 * Sanash (ombor-inventarizatsiya «sanalmoqda»): skan — +1, qatorda «Sonni kiritish». Tizimdagi son ko‘rinmaydi
 * (ko‘r-ko‘rona sanash) — farq faqat yakunlangach. «Yakunlash» hamma tovar sanalgach ochiladi.
 */
export function CountingPanel({ count, phone }: { count: InventoryCount; phone: boolean }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const scan = useScanCountMutation(count.id);
  const finish = useFinishCountMutation();
  const field = useRef<ScanFieldHandle>(null);
  const noticeId = useId();
  const [filter, setFilter] = useState<Filter>('ALL');
  const [last, setLast] = useState<CountLine | null>(null);
  const [problem, setProblem] = useState<{ code: string; message: string } | null>(null);
  const [manualId, setManualId] = useState<string | null>(null);
  const [confirm, setConfirm] = useState(false);
  const lines = useMemo(() => [...count.lines].sort(byCell), [count.lines]);
  const counted = lines.filter((line) => line.counted !== null).length;
  const left = lines.length - counted;
  const visible = lines.filter((line) => filter === 'ALL' || (filter === 'COUNTED') === (line.counted !== null));
  const manual = lines.find((line) => line.variantId === manualId) ?? null;
  const fresh = last ? lines.find((line) => line.variantId === last.variantId) ?? last : null;

  const onScan = (code: string) => {
    setProblem(null);
    scan.mutate(code, {
      onSuccess: (result) => setLast(result.line),
      onError: (error) => { setLast(null); setProblem({ code, message: getApiErrorMessage(error) }); },
    });
  };
  const closeManual = () => { setManualId(null); field.current?.focus(); };
  const submitFinish = () => {
    finish.mutate(count.id, {
      onSuccess: (result) => {
        setConfirm(false);
        notification.success({
          title: t('ivc.finish.done'),
          description: result.summary.differenceLines ? t('ivc.finish.doneDiff', { count: result.summary.differenceLines }) : t('ivc.finish.doneEqual'),
          placement: phone ? 'top' : 'bottomRight',
          duration: 4,
        });
      },
      onError: (error) => notification.error({ title: t('ivc.finish.error'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
    });
  };
  const enter = (line: CountLine) => (
    <button type="button" className={`${styles.secondary} ${styles.small}`} aria-label={t('ivc.enterFor', { product: line.productName })} onClick={(event) => { event.stopPropagation(); setManualId(line.variantId); }}>
      {t('ivc.enter')}
    </button>
  );
  const countedCell = (line: CountLine) => (line.counted === null ? <span className={styles.muted}>{t('ivc.notCounted')}</span> : <span className={styles.strong}>{line.counted}</span>);

  return (
    <>
      <section className={styles.card} aria-label={t('ivc.scan.label')} data-testid="count-scan">
        <div className={styles.scanRow}>
          <ScanField
            ref={field}
            label={t('ivc.scan.label')}
            labelExtra={phone ? <ScannerStatus /> : undefined}
            placeholder={t('ivc.scan.placeholder')}
            onScan={onScan}
            invalidCode={problem?.code ?? null}
            onInvalidClear={() => setProblem(null)}
            describedBy={problem ? noticeId : undefined}
            testId="count-scan-field"
          />
        </div>
        {problem ? (
          <div className={styles.notice} data-tone="warning" id={noticeId} role="alert" data-testid="count-scan-problem">
            <div className={styles.noticeBody}>
              <TriangleAlert aria-hidden />
              <p><strong>{t('ivc.scan.problem')}</strong>{problem.message}</p>
            </div>
          </div>
        ) : fresh && fresh.counted !== null ? (
          <div className={styles.notice} data-tone="success" role="status" data-testid="count-scan-done">
            <div className={styles.noticeBody}>
              <CircleCheck aria-hidden />
              <p><strong>{t('ivc.scan.done', { product: fresh.productName, count: fresh.counted })}</strong>{fresh.cell ? t('ivc.scan.doneCell', { cell: fresh.cell }) : null}</p>
            </div>
          </div>
        ) : null}
        <div className={styles.progress} data-testid="count-progress">
          <div className={styles.progressHead}>
            <span>{t('ivc.progress.label')}: <strong>{t('ivc.progress.value', { counted, lines: lines.length })}</strong></span>
            <span data-tone={left ? undefined : 'success'}>{left ? t('ivc.progress.left', { count: left }) : t('ivc.progress.all')}</span>
          </div>
          <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={lines.length} aria-valuenow={counted} aria-label={t('ivc.progress.label')}>
            <span style={{ width: `${lines.length ? (counted / lines.length) * 100 : 0}%` }} />
          </div>
        </div>
        <p className={styles.hint}>{t('ivc.scan.hint')}</p>
      </section>

      <section className={styles.card} data-testid="count-lines-card">
        <div className={styles.cardHead}>
          <div className={styles.cardTitle}>
            <h2>{t('ivc.lines.title')}</h2>
            <span>{t('ivc.lines.sub')}</span>
          </div>
        </div>
        <div className={styles.chips} role="tablist" aria-label={t('ivc.lines.aria')}>
          {([['ALL', 'ivc.lines.all', lines.length], ['UNCOUNTED', 'ivc.lines.uncounted', left], ['COUNTED', 'ivc.lines.counted', counted]] as const).map(([key, label, value]) => (
            <button key={key} type="button" role="tab" className={styles.chip} aria-selected={filter === key} onClick={() => setFilter(key)}>
              {t(label)}<span className={styles.count}>{value}</span>
            </button>
          ))}
        </div>
        {!visible.length ? <p className={styles.empty}>{t('ivc.lines.empty')}</p> : phone ? (
          <ul className={styles.cards}>
            {visible.map((line) => (
              <li key={line.variantId} data-line={line.sku ?? line.variantId} data-counted={line.counted !== null || undefined}>
                <div className={styles.cardRow}>
                  <span className={styles.stack}>
                    <span className={styles.strong}>{line.productName}</span>
                    <span className={styles.sub}>{[line.cell, line.sku].filter(Boolean).join(' · ')}</span>
                  </span>
                  {countedCell(line)}
                </div>
                <div>{enter(line)}</div>
              </li>
            ))}
          </ul>
        ) : (
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>{t('ivc.col.cell')}</th>
                  <th>{t('ivc.col.product')}</th>
                  <th className={styles.num}>{t('ivc.col.counted')}</th>
                  <th className={styles.actions}><span className={styles.visuallyHidden}>{t('common.actions')}</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((line) => (
                  <tr key={line.variantId} data-line={line.sku ?? line.variantId} data-counted={line.counted !== null || undefined}>
                    <td className={styles.strong}>{line.cell ?? '—'}</td>
                    <td>
                      <span className={styles.stack}>
                        <span className={styles.strong}>{line.productName}</span>
                        <span className={styles.sub}>{[line.sku, line.barcode].filter(Boolean).join(' · ') || '—'}</span>
                      </span>
                    </td>
                    <td className={styles.num}>{countedCell(line)}</td>
                    <td className={styles.actions}>{enter(line)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className={styles.finishBar}>
          <p data-testid="count-finish-hint">{left ? t('ivc.finish.blocked', { count: left }) : t('ivc.finish.ready')}</p>
          <button type="button" className={styles.primary} data-size="large" disabled={left > 0} onClick={() => setConfirm(true)} data-testid="count-finish">
            <Flag aria-hidden />{t('ivc.finish')}
          </button>
        </div>
      </section>

      <ManualDialog key={manualId ?? 'closed'} count={count} line={manual} phone={phone} onClose={closeManual} />
      <Dialog
        open={confirm}
        title={t('ivc.finish.title')}
        description={t('ivc.finish.text', { count: counted })}
        icon={<Flag size={20} />}
        width={460}
        locked={finish.isPending}
        onClose={() => setConfirm(false)}
        testId="count-finish-dialog"
        footer={(
          <>
            <DialogCancel onClick={() => setConfirm(false)} disabled={finish.isPending}>{t('common.cancel')}</DialogCancel>
            <DialogPrimary saving={finish.isPending} onClick={submitFinish}>{t('ivc.finish.submit')}</DialogPrimary>
          </>
        )}
      >
        <p className={styles.footnote}>{t('ivc.finish.ready')}</p>
      </Dialog>
    </>
  );
}
