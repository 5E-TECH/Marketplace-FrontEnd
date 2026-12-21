import { App, Button } from 'antd';
import { Check, CircleX, Info, PackageX, RefreshCw, TriangleAlert, UserCheck } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { fetchWholesalerActPdf } from '../../features/returns/api/returnsApi';
import {
  useCancelWholesalerActMutation, useCreateWholesalerActMutation, useHandOverWholesalerActMutation, useUploadSignedActMutation, useWholesalerBoardQuery,
} from '../../features/returns/api/returnsQueries';
import { actTotals, handoverTotals, lineProgress, matchHandoverScan, scansPayload } from '../../features/returns/lib/handoverRules';
import type { WholesalerAct, WholesalerGroup } from '../../features/returns/model/returnTypes';
import { ScanField } from '../../features/warehouse/ui/ScanField';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import shared from '../WarehousePickingPage/WarehousePickingPage.module.css';
import { NoticeBox } from '../WarehouseReturnsPage/components/ScanNotice';
import returnsStyles from '../WarehouseReturnsPage/WarehouseReturnsPage.module.css';
import { ActCard } from './components/ActCard';
import { EmptyReadyCard, HandedCard, NextCard, ReadyCard, SummaryTiles, TakeBackCard } from './components/BoardCards';
import { CancelActDialog, CreateActDialog, FinishHandoverDialog } from './components/HandoverDialogs';
import styles from './WarehouseWholesalerPage.module.css';

interface JournalEntry { at: number; code: string; productName: string; scanned: number; expected: number }
type Notice =
  | { kind: 'notInAct'; code: string; act: WholesalerAct }
  | { kind: 'extra'; code: string; productName: string; scanned: number; expected: number }
  | { kind: 'noAct'; code: string };
interface Session { actId: string; counts: Record<string, number>; journal: JournalEntry[]; representative: string; proxyNo: string }

const isToday = (iso: string | null, today: string) => Boolean(iso && tashkentDate(Date.parse(iso)) === today);
/** Imzoli skan chegarasi (backend multer: 10 MB) — katta fayl yuborilmaydi. */
const SIGNED_MAX_BYTES = 10 * 1024 * 1024;

/**
 * «Optovikka topshirish» (FE-18 ekrani, FE-38 — real BE-57; ombor-optovikka): brak va optovik so‘ragan partiya optovik
 * bo‘yicha OT-aktga yig‘iladi, vakil kelganda har tovar skanerlanadi (aktda yo‘q — bloklanadi, ortig‘i — yozilmaydi),
 * «Topshirildi» dan keyin brak va qoldiq kamayadi (`RETURN_TO_SUPPLIER`). Admin ham shu sahifada (`/admin/inventory/
 * wholesaler-returns`): akt tuzadi, chop etadi, bekor qiladi; vakilga topshirish va imzoli skan — omborchi va superadmin.
 * Eski serverda yo‘l yo‘q (404) — «hali ulanmagan».
 */
export default function WarehouseWholesalerPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const today = tashkentDate(now);
  const boardQuery = useWholesalerBoardQuery();
  const createAct = useCreateWholesalerActMutation();
  const handOver = useHandOverWholesalerActMutation();
  const uploadSigned = useUploadSignedActMutation();
  const cancelAct = useCancelWholesalerActMutation();
  const role = useCurrentUserQuery().data?.role;
  // Backend: vakilga topshirish va imzoli skan — WAREHOUSE, SUPERADMIN (admin — 403).
  const canHandOver = role === 'WAREHOUSE' || role === 'SUPERADMIN';
  const [session, setSession] = useState<Session | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [nameError, setNameError] = useState(false);
  const [creating, setCreating] = useState<WholesalerGroup | null>(null);
  const [finishing, setFinishing] = useState(false);
  const [handedId, setHandedId] = useState<string | null>(null);
  const [print, setPrint] = useState<WholesalerAct | null>(null);
  const [cancelling, setCancelling] = useState<WholesalerAct | null>(null);

  const board = boardQuery.data ?? null;
  const acts = useMemo(() => board?.acts ?? [], [board]);
  const handed = useMemo(() => board?.handed ?? [], [board]);
  const scanningAct = session ? acts.find((act) => act.id === session.actId) ?? null : null;
  const progress = useMemo(() => (scanningAct && session ? lineProgress(scanningAct.lines, session.counts) : []), [scanningAct, session]);
  const totals = scanningAct && session ? handoverTotals(scanningAct.lines, session.counts) : null;

  if (boardQuery.isError && !boardQuery.data) return <LoadError error={boardQuery.error} onRetry={() => void boardQuery.refetch()} />;
  if (boardQuery.isPending) return <PageLoader compact />;

  const toast = (kind: 'success' | 'warning' | 'error', title: string, description?: string, extra: { key?: string; actions?: ReactNode } = {}) =>
    notification[kind]({ title, description, placement: phone ? 'top' : 'bottomRight', duration: kind === 'error' ? 0 : 5, ...extra });

  // Taklif endpointi yo'q — sahifa ishlamaydi, lekin brak aktlari «Qaytganlar» da chop etiladi.
  if (!board) {
    return (
      <div className={shared.page} data-testid="wholesaler-page">
        <section className={shared.card} aria-labelledby="wholesaler-missing" data-testid="wholesaler-missing">
          <div className={styles.emptyRow}>
            <span className={shared.iconCircle}><PackageX aria-hidden /></span>
            <div>
              <p id="wholesaler-missing">{t('owh.missing.title')}</p>
              <p>{t('owh.missing.text')}</p>
            </div>
          </div>
          {role === 'WAREHOUSE' ? <Link to="/warehouse/returns" className={shared.linkButton} data-touch>{t('owh.missing.link')}</Link> : null}
        </section>
      </div>
    );
  }

  const handedToday = handed.filter((act) => isToday(act.handedAt, today));
  const justHanded = handedId ? handed.find((act) => act.id === handedId) ?? null : null;
  const lotReturn = [...board.ready.flatMap((group) => group.lines), ...acts.flatMap((act) => act.lines)]
    .filter((line) => line.source === 'LOT_RETURN').reduce((sum, line) => sum + line.quantity, 0);

  const start = (act: WholesalerAct) => {
    setSession({ actId: act.id, counts: {}, journal: [], representative: '', proxyNo: '' });
    setNotice(null);
    setNameError(false);
    setHandedId(null);
  };
  const stop = () => {
    setSession(null);
    setNotice(null);
    setNameError(false);
  };
  const patchSession = (patch: Partial<Session>) => setSession((current) => (current ? { ...current, ...patch } : current));

  const onScan = (code: string) => {
    // To'xtatuvchi ogohlantirish: «Joyiga qaytardim» bosilmaguncha keyingi skan qabul qilinmaydi.
    if (notice?.kind === 'notInAct') return;
    let current = session;
    let act = scanningAct;
    if (!current || !act) {
      // Bitta akt imzo kutayotgan bo'lsa — vakil keldi: skan rejimi o'zi ochiladi.
      if (acts.length !== 1) { setNotice({ kind: 'noAct', code }); return; }
      act = acts[0];
      current = { actId: act.id, counts: {}, journal: [], representative: '', proxyNo: '' };
      setHandedId(null);
    }
    const result = matchHandoverScan(code, act.lines, current.counts);
    if (result.kind === 'NOT_IN_ACT') {
      setSession(current);
      setNotice({ kind: 'notInAct', code: result.code, act });
      return;
    }
    if (result.kind === 'EXTRA') {
      setSession(current);
      setNotice({ kind: 'extra', code: result.code, productName: result.productName, scanned: result.scanned, expected: result.expected });
      return;
    }
    setNotice(null);
    setSession({
      ...current,
      counts: { ...current.counts, [result.code]: result.scanned },
      journal: [{ at: Date.now(), code: result.code, productName: result.productName, scanned: result.scanned, expected: result.expected }, ...current.journal],
    });
  };

  const onCreate = (group: WholesalerGroup, lineIds: string[]) => {
    createAct.mutateAsync({ wholesalerId: group.wholesalerId, lineIds })
      .then((act) => {
        setCreating(null);
        toast('success', t('owh.create.done', { id: act.id }), t('owh.create.doneText', { count: actTotals(act.lines).quantity, wholesaler: act.wholesalerName }));
        setPrint(act);
      })
      .catch((error: unknown) => toast('error', t('owh.create.error'), getApiErrorMessage(error)));
  };

  const openFinish = () => {
    if (!session || !totals?.complete) return;
    if (!session.representative.trim()) { setNameError(true); return; }
    setFinishing(true);
  };

  const onFinish = (objection: string | null) => {
    if (!session || !scanningAct) return;
    const act = scanningAct;
    handOver.mutateAsync({
      id: act.id,
      representative: session.representative.trim(),
      proxyNo: session.proxyNo.trim() || undefined,
      objection: objection ?? undefined,
      scans: scansPayload(session.counts),
    })
      .then((result) => {
        setFinishing(false);
        stop();
        setHandedId(result.id);
        const key = `handed-${result.id}`;
        toast('success', t('owh.done.title', { id: result.id }), t('owh.done.text', { count: actTotals(result.lines).quantity, wholesaler: result.wholesalerName, time: tashkentClock(Date.parse(result.handedAt ?? new Date().toISOString())) }), {
          key,
          actions: <Button size="small" onClick={() => { notification.destroy(key); setPrint(result); }}>{t('owh.done.open')}</Button>,
        });
      })
      .catch((error: unknown) => {
        setFinishing(false);
        toast('error', t('owh.done.error', { id: act.id }), getApiErrorMessage(error));
      });
  };

  const onUpload = (act: WholesalerAct, file: File) => {
    if (file.size > SIGNED_MAX_BYTES) {
      toast('error', t('owh.handed.uploadError'), t('owh.handed.tooLarge'));
      return;
    }
    uploadSigned.mutateAsync({ id: act.id, file })
      .then(() => toast('success', t('owh.handed.uploaded'), t('owh.handed.uploadedText', { id: act.id, name: file.name })))
      .catch((error: unknown) => toast('error', t('owh.handed.uploadError'), getApiErrorMessage(error)));
  };

  const onCancelAct = (act: WholesalerAct, reason: string | null) => {
    cancelAct.mutateAsync({ id: act.id, reason: reason ?? undefined })
      .then((result) => {
        setCancelling(null);
        if (session?.actId === act.id) stop();
        toast('success', t('owh.cancel.done', { id: result.number }), t('owh.cancel.doneText'));
      })
      .catch((error: unknown) => toast('error', t('owh.cancel.error', { id: act.number }), getApiErrorMessage(error)));
  };

  // Topshirilganlar ro'yxatidan akt kartasini ochish (chop etish, imzoli skan) — karta ko'rinadigan joyga suriladi.
  const openHanded = (act: WholesalerAct) => {
    setHandedId(act.id);
    window.requestAnimationFrame(() => document.getElementById(`act-${act.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const weekday = t(`wtd.weekday.${new Date(`${today}T12:00:00Z`).getUTCDay()}` as 'wtd.weekday.0');
  const finishButton = totals ? (
    <button type="button" className={`${shared.primary} ${styles.grow}`} data-size="large" disabled={!totals.complete || handOver.isPending} onClick={openFinish} data-testid="wholesaler-finish">
      <Check aria-hidden />{t('owh.scan.finish')}<span className={styles.finishCount}>{t('owh.scan.progress', { scanned: totals.scanned, total: totals.expected })}</span>
    </button>
  ) : null;
  const scanActions = totals ? (
    <div className={styles.actions}>
      {phone ? null : finishButton}
      <button type="button" className={shared.secondary} onClick={stop}>{t('owh.scan.cancel')}</button>
      <p>{totals.complete ? t('owh.scan.readyHint') : t('owh.scan.waitHint', { scanned: totals.scanned, total: totals.expected })}</p>
    </div>
  ) : null;

  const awaitingAct = acts.length === 1 ? acts[0] : null;
  const actCards = acts.map((act) => {
    const scanning = scanningAct?.id === act.id;
    return (
      <ActCard
        key={act.id}
        act={act}
        mode={scanning ? 'scanning' : 'awaiting'}
        phone={phone}
        progress={scanning ? progress : undefined}
        representative={scanning ? session?.representative ?? '' : ''}
        proxyNo={scanning ? session?.proxyNo ?? '' : ''}
        nameError={scanning && nameError}
        canHandOver={canHandOver}
        onRepresentative={(value) => { patchSession({ representative: value }); if (value.trim()) setNameError(false); }}
        onProxy={(value) => patchSession({ proxyNo: value })}
        onStart={() => start(act)}
        onPrint={() => setPrint(act)}
        onCancel={scanning ? undefined : () => setCancelling(act)}
        onUpload={() => undefined}
        uploading={false}
        actions={scanning ? scanActions : undefined}
      />
    );
  });

  return (
    <div className={shared.page} data-testid="wholesaler-page">
      {canHandOver ? (
        <section className={shared.card} aria-label={t('owh.scan.aria')} data-tight>
          <ScanField
            label={t('owh.scan.label')}
            placeholder={t(session ? 'owh.scan.placeholderNext' : phone ? 'owh.scan.placeholderShort' : 'owh.scan.placeholder')}
            onScan={onScan}
            // To'xtatuvchi: yangi yozuv ogohlantirishni yopmaydi — faqat «Joyiga qaytardim».
            invalidCode={notice?.kind === 'notInAct' ? notice.code : null}
            testId="wholesaler-scan"
          />
          {notice?.kind === 'notInAct' ? (
            <div className={`${shared.stop} ${returnsStyles.scanNotice}`} role="alert" data-testid="wholesaler-notice">
              <div className={shared.stopHead}>
                <CircleX aria-hidden />
                <div>
                  <p>{t('owh.notice.notInAct', { id: notice.act.id })}</p>
                  <p>{t('owh.notice.notInActText', { code: notice.code, products: [...new Set(notice.act.lines.map((line) => line.productName))].join(', ') })}</p>
                </div>
              </div>
              <button type="button" className={shared.secondary} onClick={() => setNotice(null)} data-testid="wholesaler-returned"><Check aria-hidden />{t('owh.notice.returned')}</button>
            </div>
          ) : null}
          {notice?.kind === 'extra' ? (
            <div className={returnsStyles.scanNotice}>
              <NoticeBox tone="warning" icon={<TriangleAlert aria-hidden />} title={t('owh.notice.extra', { product: notice.productName, scanned: notice.scanned, total: notice.expected })} role="alert" testId="wholesaler-notice">
                {t('owh.notice.extraText', { total: notice.expected })}
              </NoticeBox>
            </div>
          ) : null}
          {notice?.kind === 'noAct' ? (
            <div className={returnsStyles.scanNotice}>
              <NoticeBox tone="neutral" icon={<TriangleAlert aria-hidden />} title={t(acts.length ? 'owh.notice.pickAct' : 'owh.notice.noAct', { code: notice.code })} role="status" testId="wholesaler-notice">
                {t(acts.length ? 'owh.notice.pickActText' : 'owh.notice.noActText')}
              </NoticeBox>
            </div>
          ) : null}
          <p className={returnsStyles.hint}>{t('owh.scan.hint')}</p>
        </section>
      ) : (
        <section className={shared.card} aria-labelledby="wholesaler-admin-note" data-tight data-testid="wholesaler-admin-note">
          <NoticeBox tone="neutral" icon={<Info aria-hidden />} title={<span id="wholesaler-admin-note">{t('owh.admin.title')}</span>} role="note">
            {t('owh.admin.text')}
          </NoticeBox>
        </section>
      )}

      <div className={returnsStyles.dateRow}>
        <p>{t('rtn.date', { weekday, date: tashkentDay(now) })}</p>
        <div className={shared.updated}>
          <span>{t('rtn.updated')} <strong>{boardQuery.dataUpdatedAt ? tashkentClock(boardQuery.dataUpdatedAt) : '—'}</strong></span>
          <button type="button" className={shared.refresh} onClick={() => void boardQuery.refetch()}>
            <RefreshCw aria-hidden />{t('rtn.refresh')}
          </button>
        </div>
      </div>

      <SummaryTiles acts={acts} ready={board.ready} upcoming={board.upcoming} handedToday={handedToday} />

      {board.truncated ? (
        <NoticeBox tone="warning" icon={<TriangleAlert aria-hidden />} title={t('owh.truncated.title')} role="status" testId="wholesaler-truncated">
          {t('owh.truncated.text')}
        </NoticeBox>
      ) : null}

      {board.ready.map((group) => <ReadyCard key={group.wholesalerId} group={group} updatedAt={boardQuery.dataUpdatedAt || now} phone={phone} onCreate={() => setCreating(group)} />)}

      {actCards}

      {justHanded && !session ? (
        <ActCard
          act={justHanded}
          mode="handed"
          phone={phone}
          progress={justHanded.lines.map((line) => line.quantity)}
          representative=""
          proxyNo=""
          nameError={false}
          canHandOver={canHandOver}
          onRepresentative={() => undefined}
          onProxy={() => undefined}
          onStart={() => undefined}
          onPrint={() => setPrint(justHanded)}
          onUpload={(file) => onUpload(justHanded, file)}
          uploading={uploadSigned.isPending}
        />
      ) : null}

      {!board.ready.length && !acts.length && !justHanded ? <EmptyReadyCard /> : null}

      {session && scanningAct && session.journal.length ? (
        <section className={shared.card} aria-labelledby="wholesaler-journal" data-testid="wholesaler-journal">
          <div className={shared.cardHead}>
            <div className={shared.cardTitle}>
              <h2 id="wholesaler-journal">{t('owh.journal.title')}</h2>
              <span>{t('owh.journal.sub', { id: scanningAct.id, count: session.journal.length })}</span>
            </div>
          </div>
          <ul className={styles.journal}>
            {session.journal.map((entry) => (
              <li key={`${entry.at}-${entry.code}-${entry.scanned}`}>
                <span>{tashkentClock(entry.at)}</span>
                <span className={shared.stack}><span>{entry.productName}</span><span>{entry.code}</span></span>
                <span>{t('owh.scan.progress', { scanned: entry.scanned, total: entry.expected })}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <div className={styles.pair}>
        <NextCard upcoming={board.upcoming} sortingReturns={board.sortingReturns} />
        <TakeBackCard lotReturn={lotReturn} />
      </div>

      <HandedCard handed={handed} pending={acts[0]?.id ?? null} onPdf={setPrint} onOpen={openHanded} />

      {phone && awaitingAct && !session && canHandOver ? (
        <PageActionBar>
          <button type="button" className={`${shared.primary} ${styles.grow}`} data-size="large" onClick={() => start(awaitingAct)} data-testid="wholesaler-start-phone">
            <UserCheck aria-hidden />{t('owh.act.startShort')}
          </button>
        </PageActionBar>
      ) : null}
      {phone && finishButton ? <PageActionBar>{finishButton}</PageActionBar> : null}

      {cancelling ? <CancelActDialog act={cancelling} saving={cancelAct.isPending} onClose={() => setCancelling(null)} onConfirm={(reason) => onCancelAct(cancelling, reason)} /> : null}
      {creating ? <CreateActDialog group={creating} saving={createAct.isPending} onClose={() => setCreating(null)} onCreate={(lineIds) => onCreate(creating, lineIds)} /> : null}
      {finishing && scanningAct && session && totals ? (
        <FinishHandoverDialog
          act={scanningAct}
          scanned={totals.scanned}
          representative={session.representative.trim()}
          proxyNo={session.proxyNo.trim()}
          saving={handOver.isPending}
          onClose={() => setFinishing(false)}
          onConfirm={onFinish}
        />
      ) : null}
      {print ? (
        <PrintDialog
          open
          title={t('owh.print.title', { id: print.id })}
          description={t('owh.print.sub', { wholesaler: print.wholesalerName, count: actTotals(print.lines).quantity })}
          load={() => fetchWholesalerActPdf(print.id, `optovikka-topshirish-${print.id}.pdf`)}
          facts={[[t('owh.print.wholesaler'), print.wholesalerName], [t('rtn.print.copies'), t('rtn.print.copiesValue')]]}
          previewCaption={t('owh.print.caption')}
          onClose={() => setPrint(null)}
          testId="wholesaler-act-print"
        />
      ) : null}
    </div>
  );
}
