import { App, Button } from 'antd';
import { Info, RefreshCw, TriangleAlert, Truck } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { defectActNumber, fetchDefectActPdf, fetchReceiptPdf } from '../../features/returns/api/returnsApi';
import {
  useDefectActsQuery, useGradedReturnsQuery, useGradeReturnMutation, useReceiptsQuery, useReportParcelMutation, useReturnParcelsQuery,
  useScanReceiptMutation, useStartReceiptMutation, useUploadDefectPhotosMutation,
} from '../../features/returns/api/returnsQueries';
import { buildRows, gradedFrom, gradeItems, matchReturnScan, type ReturnGrade } from '../../features/returns/lib/returnRules';
import type { GradedReturn, ReturnParcel, ReturnReceipt, StartReceiptInput } from '../../features/returns/model/returnTypes';
import { ScanField } from '../../features/warehouse/ui/ScanField';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock, tashkentDate, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import shared from '../WarehousePickingPage/WarehousePickingPage.module.css';
import { DefectActsCard, type ActRow } from './components/DefectActsCard';
import { ActCreatedDialog, ConfirmDefectDialog, PhotoDialog } from './components/GradeDialogs';
import { ReceiptsCard, ReceivingCard, StartReceiptDialog } from './components/ReceiptsCard';
import { ReturnsList } from './components/ReturnsList';
import { NoticeBox, ScanNotice, type Notice } from './components/ScanNotice';
import { SortCard } from './components/SortCard';
import styles from './WarehouseReturnsPage.module.css';

interface Draft { grade: ReturnGrade | null; note: string; photos: File[] }
interface Opened { orderId: string; scannedAt: string }
type PrintTarget = { kind: 'defect'; orderId: string; number: string } | { kind: 'receipt'; receipt: ReturnReceipt };

const EMPTY: Draft = { grade: null, note: '', photos: [] };
const clock = (iso: string) => tashkentClock(Date.parse(iso));

/**
 * «Qaytganlarni saralash» (FE-18; ombor-qaytganlar, OMB-6): Elchi olib kelgan posilka skanerlanadi va o'sha kuni
 * saralanadi — sotuvga yaroqli (qoldiqqa) yoki brak (akt, optovikka). Saralanmagani ro'yxatda qoladi; kun oxiri
 * o'tsa — qizil, ertaga ham ro'yxat boshida. «Qaytib keldi» — yakuniy holat, baho o'zgarmaydi.
 */
export default function WarehouseReturnsPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const user = useAppSelector(selectAuthUser);
  const me = shortPersonName(user?.name ?? '');
  const now = useNow();
  const today = tashkentDate(now);
  const parcelsQuery = useReturnParcelsQuery();
  const gradedQuery = useGradedReturnsQuery(today);
  const actsQuery = useDefectActsQuery();
  const receiptsQuery = useReceiptsQuery(today);
  const parcels = useMemo(() => parcelsQuery.data ?? [], [parcelsQuery.data]);
  const graded = useMemo(() => gradedQuery.data?.rows ?? [], [gradedQuery.data]);
  const [opened, setOpened] = useState<Opened | null>(null);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [notice, setNotice] = useState<Notice | null>(null);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [created, setCreated] = useState<{ row: GradedReturn; parcel: ReturnParcel; note: string; photos: number } | null>(null);
  const [print, setPrint] = useState<PrintTarget | null>(null);
  const [starting, setStarting] = useState(false);
  const [checking, setChecking] = useState(false);
  const [activeId, setActiveId] = useState<string | null>(null);

  const current = opened ? parcels.find((item) => item.orderId === opened.orderId) ?? null : null;
  const draft = (current && drafts[current.orderId]) || EMPTY;
  const setDraft = (patch: Partial<Draft>) => {
    if (!current) return;
    setDrafts((all) => ({ ...all, [current.orderId]: { ...(all[current.orderId] ?? EMPTY), ...patch } }));
  };

  const grade = useGradeReturnMutation(today, (inspection) => {
    const parcel = parcels.find((item) => item.orderId === inspection.orderId);
    return parcel ? gradedFrom(parcel, inspection, { inspectedBy: inspection.inspectedByName ?? me, defectAct: inspection.defectAct ?? defectActNumber(parcel.orderId) }) : null;
  });
  const photos = useUploadDefectPhotosMutation();
  const startReceipt = useStartReceiptMutation();
  const scanReceipt = useScanReceiptMutation();
  const report = useReportParcelMutation();

  const receipts = receiptsQuery.data ?? null;
  // Backend (BE-25) bir vaqtda bir nechta ochiq aktga ruxsat beradi (masalan, ikki qurilma). Ishlanayotgan akt barqaror:
  // shu qurilmada ochilgan yoki skanerlangani (`activeId`), bo'lmasa eng eskisi (ro'yxat yangisi tepada) — yangilanishda
  // boshqa aktga sakramaydi. Qolgan ochiq aktlar ogohlantirishda ko'rinadi va bittasiga o'tish mumkin.
  const openReceipts = receipts?.items.filter((item) => item.status === 'OPEN') ?? [];
  const openReceipt = openReceipts.find((item) => item.id === activeId) ?? openReceipts[openReceipts.length - 1] ?? null;
  const otherOpen = openReceipt ? openReceipts.filter((item) => item.id !== openReceipt.id) : [];
  const rows = useMemo(() => buildRows(parcels, graded, now), [parcels, graded, now]);
  const acts = useMemo<ActRow[] | null>(() => {
    if (actsQuery.data) return actsQuery.data.map((act) => ({ number: act.number, orderId: act.orderId, productName: act.productName, quantity: act.quantity, createdAt: act.createdAt, wholesalerActId: act.wholesalerActId, state: act.handoverState }));
    // Taklif ro'yxati yo'q — bugun shu qurilmada saralangan brak (PDF real endpointdan).
    if (actsQuery.isSuccess) return graded.filter((row) => row.defective > 0).map((row) => ({ number: row.defectAct ?? defectActNumber(row.orderId), orderId: row.orderId, productName: row.productName, quantity: row.defective, createdAt: row.inspectedAt, wholesalerActId: null, state: 'NEXT' }));
    return null;
  }, [actsQuery.data, actsQuery.isSuccess, graded]);

  if (parcelsQuery.isError && !parcelsQuery.data) return <LoadError error={parcelsQuery.error} onRetry={() => void parcelsQuery.refetch()} />;
  if (parcelsQuery.isPending || gradedQuery.isPending) return <PageLoader compact />;

  const toast = (kind: 'success' | 'warning' | 'error', title: string, description?: string, extra: { key?: string; actions?: ReactNode } = {}) =>
    notification[kind]({ title, description, placement: phone ? 'top' : 'bottomRight', duration: kind === 'error' ? 0 : 5, ...extra });

  const open = (orderId: string) => {
    setOpened({ orderId, scannedAt: new Date().toISOString() });
    setNotice(null);
  };

  const onScan = (code: string) => {
    if (openReceipt) {
      setActiveId(openReceipt.id);
      scanReceipt.mutateAsync({ id: openReceipt.id, code })
        .then((result) => {
          const line = result.receipt.lines.find((item) => item.orderId === result.orderId);
          setNotice({ kind: result.result === 'ACCEPTED' ? 'accepted' : result.result === 'DUPLICATE' ? 'duplicate' : 'notListed', code, orderId: result.orderId, productName: line?.productName ?? null });
        })
        .catch((error: unknown) => toast('error', t('rtn.recv.scanError'), getApiErrorMessage(error)));
      return;
    }
    const match = matchReturnScan(code, parcels.filter((item) => item.arrived), graded);
    if (match.kind === 'PARCEL') open(match.parcel.orderId);
    else if (match.kind === 'GRADED') setNotice({ kind: 'graded', code, row: match.row });
    else if (match.kind === 'PRODUCT') setNotice({ kind: 'product', code: match.code, productName: match.productName });
    else setNotice({ kind: 'unknown', code: match.code });
  };

  const onReport = (code: string) => {
    report.mutateAsync(code)
      .then(() => { toast('success', t('rtn.notice.reported'), t('rtn.notice.reportedText', { code })); setNotice(null); })
      .catch((error: unknown) => toast('error', t('rtn.notice.reportError'), getApiErrorMessage(error)));
  };

  // «Elchi’dan qabul» — avval kuryer hujjati (ro'yxat raqami va soni, ixtiyoriy), keyin akt ochiladi. Oyna ochiq turganda
  // boshqa qurilma akt ochgan bo'lishi mumkin — yaratishdan oldin ro'yxat yangilanadi va ochiq akt bo'lsa, shunga o'tiladi.
  const onStartReceipt = () => setStarting(true);
  const startWith = (input: StartReceiptInput) => {
    setChecking(true);
    void receiptsQuery.refetch()
      .then(({ data }) => {
        const existing = data?.items.filter((item) => item.status === 'OPEN').at(-1);
        if (existing) {
          setActiveId(existing.id);
          setStarting(false); setOpened(null); setNotice(null);
          toast('warning', t('rtn.recv.alreadyOpen', { id: existing.id }), t('rtn.recv.alreadyOpenText'));
          return;
        }
        return startReceipt.mutateAsync(input).then((receipt) => {
          setActiveId(receipt.id);
          setStarting(false); setOpened(null); setNotice(null);
          toast('success', t('rtn.recv.started', { id: receipt.id }), t('rtn.recv.startedText'));
        });
      })
      .catch((error: unknown) => toast('error', t('rtn.recv.startError'), getApiErrorMessage(error)))
      .finally(() => setChecking(false));
  };

  const finishGrade = (parcel: ReturnParcel, value: ReturnGrade, note: string, files: File[]) => {
    const comment = value === 'DEFECTIVE' ? note.trim() : '';
    grade.mutateAsync({ orderId: parcel.orderId, items: gradeItems(parcel, value), comment: comment || undefined })
      .then(async (inspection) => {
        const row = gradedFrom(parcel, inspection, { inspectedBy: inspection.inspectedByName ?? me, defectAct: inspection.defectAct ?? defectActNumber(parcel.orderId) });
        setConfirmOpen(false);
        setOpened(null);
        setDrafts((all) => { const next = { ...all }; delete next[parcel.orderId]; return next; });
        if (value === 'DEFECTIVE') {
          // Rasm yuklanmasa ham saralash saqlangan — alohida ogohlantirish.
          if (files.length) await photos.mutateAsync({ orderId: parcel.orderId, files }).catch(() => toast('warning', t('rtn.photo.failed'), t('rtn.photo.failedText')));
          setCreated({ row, parcel, note: comment, photos: files.length });
          return;
        }
        toast('success', t('rtn.done.title', { id: leadNumber(parcel.orderId) }), t('rtn.done.sellable', { cell: row.cell ?? '—' }));
      })
      .catch((error: unknown) => {
        setConfirmOpen(false);
        toast('error', t('rtn.save.error', { id: leadNumber(parcel.orderId) }), getApiErrorMessage(error));
      });
  };

  const onSave = () => {
    if (!current || !draft.grade || grade.isPending) return;
    if (draft.grade === 'DEFECTIVE') setConfirmOpen(true);
    else finishGrade(current, 'SELLABLE', '', []);
  };

  const closeCreated = (printNow: boolean) => {
    if (!created) return;
    const { row } = created;
    const number = row.defectAct ?? defectActNumber(row.orderId);
    setCreated(null);
    if (printNow) {
      setPrint({ kind: 'defect', orderId: row.orderId, number });
      return;
    }
    const key = `graded-${row.orderId}`;
    toast('success', t('rtn.done.title', { id: leadNumber(row.orderId) }), t('rtn.done.defective', { act: number, time: clock(row.inspectedAt) }), {
      key,
      actions: <Button size="small" onClick={() => { notification.destroy(key); setPrint({ kind: 'defect', orderId: row.orderId, number }); }}>{t('rtn.done.openAct')}</Button>,
    });
  };

  const weekday = t(`wtd.weekday.${new Date(`${today}T12:00:00Z`).getUTCDay()}` as 'wtd.weekday.0');
  const saveButton = (
    <button type="button" className={`${shared.primary} ${styles.save}`} data-size="large" disabled={!draft.grade || grade.isPending} onClick={onSave} data-testid="returns-save">
      {grade.isPending ? t('rtn.save.saving') : t('rtn.save.button')}
    </button>
  );

  return (
    <div className={shared.page} data-testid="returns-page">
      <section className={shared.card} aria-label={t('rtn.scan.aria')} data-tight>
        <div className={styles.scanRow}>
          <div className={styles.scanField}>
            <ScanField
              label={t('rtn.scan.label')}
              placeholder={t('rtn.scan.placeholder')}
              onScan={onScan}
              invalidCode={notice && (notice.kind === 'unknown' || notice.kind === 'product' || notice.kind === 'notListed') ? notice.code : null}
              onInvalidClear={() => setNotice(null)}
              testId="returns-scan"
            />
          </div>
          {openReceipt ? null : (
            <button type="button" className={`${shared.secondary} ${styles.scanButton}`} onClick={onStartReceipt} disabled={startReceipt.isPending} data-testid="receipt-start">
              <Truck aria-hidden />{t('rtn.scan.receipt')}
            </button>
          )}
        </div>
        {notice ? <ScanNotice notice={notice} onReport={onReport} reporting={report.isPending} /> : null}
        <p className={styles.hint}>{t(openReceipt ? 'rtn.scan.hintReceiving' : 'rtn.scan.hint')}</p>
      </section>

      <div className={styles.dateRow}>
        <p>{t('rtn.date', { weekday, date: tashkentDay(now) })}</p>
        <div className={shared.updated}>
          <span>{t('rtn.updated')} <strong>{parcelsQuery.dataUpdatedAt ? tashkentClock(parcelsQuery.dataUpdatedAt) : '—'}</strong></span>
          <button type="button" className={shared.refresh} onClick={() => { void parcelsQuery.refetch(); void gradedQuery.refetch(); void receiptsQuery.refetch(); void actsQuery.refetch(); }}>
            <RefreshCw aria-hidden />{t('rtn.refresh')}
          </button>
        </div>
      </div>

      {otherOpen.length ? (
        <NoticeBox
          tone="warning"
          icon={<TriangleAlert aria-hidden />}
          title={t('rtn.recv.otherOpen', { ids: otherOpen.map((item) => item.id).join(', ') })}
          action={otherOpen.map((item) => (
            <button key={item.id} type="button" className={shared.secondary} onClick={() => { setActiveId(item.id); setNotice(null); }}>{t('rtn.recv.switchTo', { id: item.id })}</button>
          ))}
          testId="receipt-other-open"
        >
          {t('rtn.recv.otherOpenText')}
        </NoticeBox>
      ) : null}
      {openReceipt ? <ReceivingCard receipt={openReceipt} onPrint={(receipt) => setPrint({ kind: 'receipt', receipt })} /> : null}

      {current && !openReceipt ? (
        <SortCard
          parcel={current}
          scannedAt={opened?.scannedAt ?? null}
          scannedBy={me}
          grade={draft.grade}
          note={draft.note}
          photoCount={draft.photos.length}
          onGrade={(value) => setDraft({ grade: value })}
          onNote={(note) => setDraft({ note })}
          onPhotos={() => setPhotoOpen(true)}
          saveButton={phone ? null : saveButton}
        />
      ) : null}

      {receipts && !openReceipt ? <ReceiptsCard day={receipts} onPrint={(receipt) => setPrint({ kind: 'receipt', receipt })} /> : null}

      <ReturnsList
        rows={rows}
        receipts={receipts}
        currentId={current?.orderId ?? null}
        receiving={Boolean(openReceipt)}
        now={now}
        onOpen={open}
        phone={phone}
      />

      {acts && acts.length ? <DefectActsCard acts={acts} onPrint={(act) => setPrint({ kind: 'defect', orderId: act.orderId, number: act.number })} /> : null}

      <p className={styles.footnote}><Info aria-hidden /><span>{t('rtn.footnote')}</span></p>

      {current && !openReceipt ? <PageActionBar>{saveButton}</PageActionBar> : null}

      {photoOpen && current ? (
        <PhotoDialog
          parcel={current}
          note={draft.note}
          photos={draft.photos}
          onClose={() => setPhotoOpen(false)}
          onSave={(note, files) => { setDraft({ note, photos: files }); setPhotoOpen(false); }}
        />
      ) : null}
      {confirmOpen && current ? (
        <ConfirmDefectDialog
          parcel={current}
          note={draft.note}
          photoCount={draft.photos.length}
          saving={grade.isPending}
          onClose={() => setConfirmOpen(false)}
          onConfirm={() => finishGrade(current, 'DEFECTIVE', draft.note, draft.photos)}
        />
      ) : null}
      {starting ? <StartReceiptDialog saving={startReceipt.isPending || checking} onClose={() => setStarting(false)} onStart={startWith} /> : null}
      {created ? <ActCreatedDialog row={created.row} parcel={created.parcel} note={created.note} photoCount={created.photos} onLater={() => closeCreated(false)} onPrint={() => closeCreated(true)} /> : null}
      {print?.kind === 'defect' ? (
        <PrintDialog
          open
          title={t('rtn.print.defectTitle', { number: print.number })}
          description={t('rtn.print.defectSub', { id: leadNumber(print.orderId) })}
          load={() => fetchDefectActPdf(print.orderId, `brak-akti_${print.orderId}.pdf`)}
          facts={[[t('rtn.print.order'), leadNumber(print.orderId)], [t('rtn.print.copies'), t('rtn.print.copiesValue')]]}
          previewCaption={t('rtn.print.defectCaption')}
          onClose={() => setPrint(null)}
          testId="defect-act-print"
        />
      ) : null}
      {print?.kind === 'receipt' ? (
        <PrintDialog
          open
          title={t('rtn.print.receiptTitle', { id: print.receipt.id })}
          description={t('rtn.print.receiptSub', { time: clock(print.receipt.arrivedAt) })}
          load={() => fetchReceiptPdf(print.receipt.id, `qabul-akti-${print.receipt.id}.pdf`)}
          facts={[[t('rtn.print.copies'), t('rtn.print.copiesValue')]]}
          previewCaption={t('rtn.print.receiptCaption')}
          onClose={() => setPrint(null)}
          testId="receipt-print"
        />
      ) : null}
    </div>
  );
}
