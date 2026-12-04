import { App } from 'antd';
import { CircleX, Download, EllipsisVertical, MessageSquareText, Pencil, TriangleAlert, Truck } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { downloadCabinetShipmentAct } from '../../features/wholesalerCabinet/api/cabinetApi';
import { useCabinetProfileQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import type { ShipmentCardView } from '../../features/wholesalerCabinet/api/shipmentCardApi';
import { useShipmentCardQuery } from '../../features/wholesalerCabinet/api/shipmentCardQueries';
import { canDeclareShipments } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { useShipmentProduct } from '../../features/wholesalerCabinet/lib/shipmentView';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { ShipmentCancelDialog, ShipmentSentDialog } from '../../features/wholesalerCabinet/ui/shipment/ShipmentDialogs';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog } from '../../shared/ui/Dialog/Dialog';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { statusKey } from '../../shared/ui/StatusBadge/statusConfig';
import { ActSection, DeclaredLines, PhoneLines } from './components/ActSection';
import { DisputeDialog, DisputeSection } from './components/Dispute';
import { EditForm } from './components/EditForm';
import { DefectReturnSection, RequestSection } from './components/SideSections';
import { StatusCard, type CardAction } from './components/StatusCard';
import { CardSkeleton, ErrorCard, ForbiddenCard } from './components/States';
import { awaitingPhase, becameDiscrepancy, cardSteps, hasActPhase, isoDay, shipmentPhase, summaryLine, type ShipmentPhase } from './model/shipmentCard';
import styles from './WholesalerShipmentPage.module.css';

const NOT_FOUND = new Set([403, 404]);

/**
 * Postavka kartasi (optovik-postavka-karta, OPT-4, OMB-1): ariza, «Postavka yo'li», qabul akti va brak qaytarish.
 * `GET /wholesaler/shipments/{id}` + taklif maydonlari; «Jo'natdim», bekor va tahrir — taklif §6; e'tiroz — taklif.
 */
export default function WholesalerShipmentPage() {
  const { shipmentId = '' } = useParams();
  const { t } = useTranslation();
  const query = useShipmentCardQuery(shipmentId);
  usePageTitle(query.data ? t('wc.shipCard.title', { number: query.data.number }) : null);

  if (query.isPending) return <CardSkeleton />;
  if (!query.data) {
    if (NOT_FOUND.has(httpStatus(query.error) ?? 0)) return <ForbiddenCard />;
    return <ErrorCard onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  }
  return <ShipmentCard key={query.data.id} shipment={query.data} />;
}

type OpenDialog = 'sent' | 'cancel' | 'dispute' | 'sheet' | null;

function ShipmentCard({ shipment }: { shipment: ShipmentCardView }) {
  const { t } = useTranslation();
  const { notification, message } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const product = useShipmentProduct();
  const profile = useCabinetProfileQuery();
  const [params, setParams] = useSearchParams();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const [editTotal, setEditTotal] = useState<number | null>(null);
  const [pdf, setPdf] = useState<'idle' | 'busy' | 'failed'>('idle');

  const today = tashkentDate();
  const phase = shipmentPhase(shipment);
  const canChange = canDeclareShipments(profile.data);
  const editRequested = params.get('edit') === '1';
  const editing = editRequested && phase === 'declared' && canChange;
  const productName = product(shipment);
  const placement = phone ? 'top' : 'bottomRight';

  const closeEdit = useCallback(() => setParams((current) => {
    const next = new URLSearchParams(current);
    next.delete('edit');
    return next;
  }, { replace: true }), [setParams]);

  // «?edit=1» faqat «E'lon qilindi»da — ariza jo'natilgan yoki qabul qilingan bo'lsa, tushuntirib tahrir yopiladi.
  useEffect(() => {
    if (!editRequested || profile.isPending || editing) return;
    if (phase !== 'declared' || !canChange) void message.warning(t('wc.shipCard.edit.locked'));
    closeEdit();
  }, [editRequested, editing, phase, canChange, profile.isPending, closeEdit, message, t]);

  const downloadAct = useCallback(() => {
    setPdf('busy');
    downloadCabinetShipmentAct(shipment.id, `${shipment.number}-akt.pdf`)
      .then(() => setPdf('idle'))
      .catch(() => setPdf('failed'));
  }, [shipment.id, shipment.number]);

  // Farq akti xabari (holatlar 3): kutilayotgan ariza jonli so'rovda «Farq bor» bo'lsa — bir marta.
  const previous = useRef<ShipmentPhase | null>(null);
  useEffect(() => {
    if (becameDiscrepancy(previous.current, phase)) {
      notification.warning({
        key: `shipment-act-${shipment.id}`,
        title: t('wc.shipCard.toast.title', { number: shipment.number }),
        description: t('wc.shipCard.toast.text', { declared: shipment.declared, accepted: shipment.accepted, defect: shipment.defect }),
        icon: <TriangleAlert aria-hidden />,
        actions: (
          <button type="button" className={cabinet.smallButton} onClick={() => { notification.destroy(`shipment-act-${shipment.id}`); downloadAct(); }}>
            {t('wc.shipCard.toast.open')}
          </button>
        ),
        placement,
        duration: 8,
      });
    }
    previous.current = phase;
  }, [phase, shipment.id, shipment.number, shipment.declared, shipment.accepted, shipment.defect, notification, placement, downloadAct, t]);

  const declared = phase === 'declared' && canChange;
  const dispute = shipment.dispute;
  const canDispute = phase === 'discrepancy' && !dispute;
  const actions: CardAction[] = declared ? ['cancel', 'edit', 'sent']
    : hasActPhase(phase) ? [...(canDispute ? (['dispute'] as const) : []), 'pdf'] : [];

  const onAction = (action: CardAction) => {
    if (action === 'pdf') downloadAct();
    else if (action === 'edit') setParams({ edit: '1' }, { replace: true });
    else setDialog(action);
  };

  const summary = summaryLine(t, shipment, productName, today, editing ? editTotal ?? shipment.declared : null, phone);
  const steps = cardSteps(t, shipment, today);
  const awaiting = awaitingPhase(phase);
  const showAct = hasActPhase(phase);
  const showDefect = showAct && shipment.defect > 0;

  return (
    <div className={styles.page}>
      <StatusCard
        shipment={shipment}
        phase={phase}
        summary={summary}
        steps={steps}
        editing={editing}
        actions={actions}
        pdfBusy={pdf === 'busy'}
        phoneMenu={phone && declared}
        onAction={onAction}
        onPhoneMenu={() => setDialog('sheet')}
      />

      {pdf === 'failed' ? (
        <div className={cabinet.banner} data-tone="danger" role="alert" data-testid="shipment-pdf-failed">
          <div className={cabinet.bannerBody}>
            <CircleX aria-hidden />
            <div>
              <p className={cabinet.bannerTitle}>{t('wc.shipCard.pdf.failed')}</p>
              <p className={cabinet.bannerText}>{t('wc.shipCard.pdf.failedText')}</p>
              <button type="button" className={styles.retryLink} onClick={downloadAct}>{t('wc.shipCard.pdf.retry')}</button>
            </div>
          </div>
        </div>
      ) : null}

      {phase === 'inTransit' ? <p className={styles.note}>{t(phone ? 'wc.shipCard.inTransitNoteShort' : 'wc.shipCard.inTransitNote')}</p> : null}

      {editing ? (
        <EditForm
          shipment={shipment}
          onCancel={closeEdit}
          onTotal={setEditTotal}
          onSaved={(next) => {
            closeEdit();
            notification.success({ title: t('wc.shipCard.edit.saved', { number: next.number }), description: t('wc.shipCard.edit.savedText'), placement, duration: 5 });
          }}
        />
      ) : (
        <div className={styles.columns}>
          <div className={styles.left}>
            {dispute ? <DisputeSection shipment={shipment} dispute={dispute} /> : null}
            {showAct ? <ActSection shipment={shipment} phone={phone} /> : null}
            {showAct && phone ? <PhoneLines shipment={shipment} /> : null}
            {!showAct && (!phone || shipment.items.length > 1) ? <DeclaredLines shipment={shipment} phone={phone} cancelled={phase === 'cancelled'} /> : null}
          </div>
          <div className={styles.right}>
            {showDefect ? <DefectReturnSection shipment={shipment} /> : null}
            <RequestSection shipment={shipment} awaiting={awaiting} />
          </div>
        </div>
      )}

      {/* Mobil dizayn: e'tiroz — sahifa oxirida to'liq kenglikdagi tugma, pastki panelda faqat PDF. */}
      {phone && canDispute && !editing ? (
        <button type="button" className={`${cabinet.button} ${styles.wideButton}`} onClick={() => setDialog('dispute')}>
          <MessageSquareText aria-hidden />{t('wc.shipCard.action.dispute')}
        </button>
      ) : null}

      {editing || !(declared || showAct) ? null : (
        <PageActionBar>
          {declared ? <button type="button" className={cabinet.barPrimary} onClick={() => setDialog('sent')}><Truck aria-hidden />{t('wc.shipCard.action.sent')}</button> : null}
          {showAct ? (
            <button type="button" className={cabinet.barPrimary} onClick={() => { if (pdf !== 'busy') downloadAct(); }} aria-busy={pdf === 'busy' || undefined}>
              {pdf === 'busy' ? <span className={styles.busySpinner} aria-hidden /> : <Download aria-hidden />}
              {t(pdf === 'busy' ? 'wc.shipCard.action.pdfBusy' : 'wc.shipCard.action.pdf')}
            </button>
          ) : null}
        </PageActionBar>
      )}

      {phone && declared ? (
        <Dialog
          open={dialog === 'sheet'}
          onClose={() => setDialog(null)}
          title={`${shipment.number} · ${productName}`}
          description={t('wc.shipCard.sheet.sub', { status: t(statusKey('shipment', shipment.status)), count: shipment.declared, date: isoDay(shipment.expectedAt) })}
          icon={<EllipsisVertical />}
          tone="neutral"
        >
          <ul className={styles.sheetMenu} role="menu">
            <li role="none">
              <button type="button" role="menuitem" onClick={() => { setDialog(null); onAction('edit'); }}><Pencil aria-hidden />{t('wc.shipCard.action.edit')}</button>
            </li>
            <li role="none">
              <button type="button" role="menuitem" data-danger onClick={() => setDialog('cancel')}><CircleX aria-hidden />{t('wc.shipCard.action.cancel')}</button>
            </li>
          </ul>
        </Dialog>
      ) : null}

      <ShipmentSentDialog
        shipment={dialog === 'sent' ? shipment : null}
        onClose={() => setDialog(null)}
        onDone={(next) => {
          setDialog(null);
          notification.success({ title: t('wc.ship.sent.done', { number: next.number }), description: t('wc.ship.sent.doneText'), placement, duration: 5 });
        }}
      />
      <ShipmentCancelDialog
        shipment={dialog === 'cancel' ? shipment : null}
        onClose={() => setDialog(null)}
        onDone={(next) => {
          setDialog(null);
          notification.success({ title: t('wc.ship.cancel.done', { number: next.number }), description: t('wc.ship.cancel.doneText', { product: productName, count: next.declared }), placement, duration: 5 });
        }}
      />
      {canDispute || dialog === 'dispute' ? (
        <DisputeDialog
          shipment={shipment}
          open={dialog === 'dispute'}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            notification.success({ title: t('wc.shipCard.dispute.sent'), description: t('wc.shipCard.dispute.sentText'), placement, duration: 5 });
          }}
        />
      ) : null}
    </div>
  );
}
