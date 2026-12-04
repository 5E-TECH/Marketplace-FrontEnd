import { App, Button } from 'antd';
import { Ban, Check, ChevronRight, CircleX, Clock4, FilePlus, Hourglass, Package, Upload, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useCabinetDashboardQuery, useCabinetDocumentsQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canProposeProducts } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { useOpenDocument } from '../../features/wholesalerCabinet/lib/useOpenDocument';
import type { WholesalerProfile } from '../../features/wholesalerCabinet/model/cabinetTypes';
import { GatePage } from '../../features/wholesalerCabinet/ui/CabinetGate';
import { DocumentRow } from '../../features/wholesalerCabinet/ui/gate/DocumentUpload';
import { GateShell } from '../../features/wholesalerCabinet/ui/gate/GateShell';
import styles from '../../features/wholesalerCabinet/ui/gate/gate.module.css';
import { UploadDocumentDialog } from '../../features/wholesalerCabinet/ui/gate/UploadDocumentDialog';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { groupMoneyDigits } from '../../shared/lib/money';
import { tashkentDateTime } from '../../shared/lib/tashkentTime';
import formStyles from '../../shared/ui/AuthLayout/authForm.module.css';

/**
 * Kabinet yopiq (optovik-yopiq; OPT-1, BE-30): ariza tekshiruvda (hujjat so'ralgan bo'lishi mumkin), rad etilgan yoki
 * kabinet to'xtatilgan. Holat admin tomonda o'zgaradi — profil 60 s da yangilanadi va darvoza o'zi yo'naltiradi.
 */
export default function WholesalerStatusPage() {
  return (
    <GatePage kinds={['pending', 'rejected', 'suspended']}>
      {(gate) => (gate.kind === 'pending' || gate.kind === 'rejected' || gate.kind === 'suspended' ? <StatusView kind={gate.kind} profile={gate.profile} /> : null)}
    </GatePage>
  );
}

function StatusView({ kind, profile }: { kind: 'pending' | 'rejected' | 'suspended'; profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const question = <p className={styles.question}>{t('wc.gate.questions', { contact: t('wc.gate.contact') })}</p>;
  return (
    <GateShell note="apply" name={profile.name}>
      <div className={`${styles.column} ${styles.wide}`}>
        {kind === 'pending' ? profile.documentRequest ? <DocumentRequested profile={profile} /> : <Pending profile={profile} /> : null}
        {kind === 'rejected' ? <Rejected profile={profile} /> : null}
        {kind === 'suspended' ? <Suspended profile={profile} /> : null}
        {question}
      </div>
    </GateShell>
  );
}

function StatusHead({ tone, icon: Icon, badgeIcon: BadgeIcon, badge, title, text }: { tone: 'warning' | 'danger'; icon: LucideIcon; badgeIcon: LucideIcon; badge: string; title: string; text: string }) {
  return (
    <>
      <div className={styles.statusHead} data-tone={tone}>
        <span className={styles.statusIcon} aria-hidden><Icon size={24} /></span>
        <span className={styles.statusBadge}>
          <BadgeIcon size={14} aria-hidden />
          {badge}
        </span>
      </div>
      <div className={styles.heading}>
        <h1>{title}</h1>
        <p>{text}</p>
      </div>
    </>
  );
}

function Facts({ title, rows, children }: { title?: string; rows?: ReadonlyArray<readonly [string, ReactNode]>; children?: ReactNode }) {
  return (
    <div className={styles.facts}>
      {title ? <p className={styles.factsTitle}>{title}</p> : null}
      {rows ? (
        <dl>
          {rows.map(([term, value]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      ) : null}
      {children}
    </div>
  );
}

const LEGAL_TYPE: Record<string, TranslationKey> = { LEGAL_ENTITY: 'wc.reg.legalEntity', SOLE_PROPRIETOR: 'wc.reg.soleProprietor' };

/** «Ariza»: tur, nom, STIR, bank va MFO, hisob oxiri, shartnoma. */
function Application({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const rows: Array<readonly [string, ReactNode]> = [];
  if (profile.legalType) rows.push([t('wc.closed.type'), t(LEGAL_TYPE[profile.legalType])]);
  rows.push([t('wc.closed.name'), profile.name]);
  if (profile.tin) rows.push([t('wc.closed.tin'), profile.tin]);
  if (profile.bankName) rows.push([t('wc.closed.bank'), profile.bankMfo ? t('wc.closed.bankValue', { bank: profile.bankName, mfo: profile.bankMfo }) : profile.bankName]);
  if (profile.bankAccount) rows.push([t('wc.closed.account'), `···· ${profile.bankAccount.slice(-4)}`]);
  if (profile.contractVersion) rows.push([t('wc.closed.contract'), t('wc.closed.contractValue', { version: profile.contractVersion })]);
  return <Facts title={t('wc.closed.application')} rows={rows} />;
}

/** Yuklangan KYC hujjatlari + «Hujjat qo‘shish» (oyna). */
function Documents({ profile, title, addLabel }: { profile: WholesalerProfile; title: string; addLabel: string }) {
  const { t } = useTranslation();
  const documents = useCabinetDocumentsQuery();
  const openDocument = useOpenDocument();
  const [uploading, setUploading] = useState(false);
  const kyc = (documents.data ?? []).filter((document) => document.kind === 'KYC');
  return (
    <div className={styles.docs}>
      <p className={styles.docsTitle}>{title}</p>
      {kyc.length ? (
        <ul className={styles.docList}>
          {kyc.map((document) => <DocumentRow key={document.id} document={document} onOpen={openDocument} />)}
        </ul>
      ) : null}
      <Button className={styles.addButton} icon={<Upload size={18} aria-hidden />} onClick={() => setUploading(true)}>{addLabel}</Button>
      {uploading ? <UploadDocumentDialog open name={profile.name} onClose={() => setUploading(false)} /> : null}
      {documents.isError ? <p className={styles.privateNote}>{t('wc.doc.listFailed')}</p> : null}
    </div>
  );
}

function Pending({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const contractDone = Boolean(profile.contractVersion || profile.contractAcceptedAt);
  const steps: ReadonlyArray<{ state: 'done' | 'current' | 'next'; title: string; sub: ReactNode }> = [
    { state: 'done', title: t('wc.closed.timelineSent'), sub: tashkentDateTime(profile.createdAt) },
    { state: contractDone ? 'done' : 'next', title: t('wc.closed.timelineContract'), sub: t('wc.closed.timelineContractSub') },
    { state: 'current', title: t('wc.closed.timelineReview'), sub: t('wc.closed.timelineReviewSub') },
    { state: 'next', title: t('wc.closed.timelineOpen'), sub: t('wc.closed.timelineOpenSub') },
  ];
  return (
    <>
      <StatusHead tone="warning" icon={Hourglass} badgeIcon={Clock4} badge={t('wc.closed.pendingBadge')} title={t('wc.closed.pendingTitle')} text={t('wc.closed.pendingText')} />
      <ol className={styles.timeline}>
        {steps.map((step, index) => (
          <li key={step.title} data-state={step.state} aria-current={step.state === 'current' ? 'step' : undefined}>
            {index < steps.length - 1 ? <span className={styles.timelineLine} aria-hidden /> : null}
            <span className={styles.timelineDot} aria-hidden>{step.state === 'done' ? <Check size={10} strokeWidth={3} /> : null}</span>
            <span className={styles.timelineText}>
              <span className={styles.timelineTitle}>{step.title}</span>
              <span className={styles.timelineSub}>{step.sub}</span>
            </span>
          </li>
        ))}
      </ol>
      <Application profile={profile} />
      <Documents profile={profile} title={t('wc.closed.documents')} addLabel={t('wc.closed.addDocument')} />
      {canProposeProducts(profile) ? (
        <div className={styles.callout}>
          <Package size={20} aria-hidden />
          <div>
            <p className={styles.calloutTitle}>{t('wc.closed.prepareTitle')}</p>
            <p className={styles.calloutText}>{t('wc.closed.prepareText')}</p>
            <Link className={styles.calloutLink} to="/wholesaler/products/new">
              {t('wc.closed.propose')}
              <ChevronRight size={16} aria-hidden />
            </Link>
          </div>
        </div>
      ) : null}
    </>
  );
}

function DocumentRequested({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const request = profile.documentRequest;
  return (
    <>
      <StatusHead tone="warning" icon={FilePlus} badgeIcon={Clock4} badge={t('wc.closed.requestBadge')} title={t('wc.closed.requestTitle')} text={t('wc.closed.requestText')} />
      {request ? (
        <Facts>
          <p className={styles.factsTitle}>{t('wc.closed.requestNote', { time: tashkentDateTime(request.at) })}</p>
          <p className={styles.factsQuote}>«{request.note}»</p>
        </Facts>
      ) : null}
      <Documents profile={profile} title={t('wc.closed.documentsUploaded')} addLabel={t('wc.closed.uploadDocument')} />
      <p className={styles.privateNote}>{t('wc.doc.privateNote')}</p>
    </>
  );
}

/** «Sabab · Nodira K., admin» / «Sabab · admin, 14.01.2027». */
function reasonWho(profile: WholesalerProfile, admin: string): string {
  const by = profile.statusChangedBy?.trim();
  return by ? `${by}, ${admin}` : profile.statusChangedAt ? `${admin}, ${tashkentDateTime(profile.statusChangedAt).slice(0, 10)}` : admin;
}

function Rejected({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  return (
    <>
      <StatusHead tone="danger" icon={CircleX} badgeIcon={CircleX} badge={t('wc.closed.rejectedBadge')} title={t('wc.closed.rejectedTitle')} text={t('wc.closed.rejectedText')} />
      {profile.moderationNote ? (
        <Facts>
          <p className={styles.factsTitle}>{t('wc.closed.reason', { who: reasonWho(profile, t('wc.closed.reasonAdmin')) })}</p>
          <p className={styles.factsQuoteLarge}>«{profile.moderationNote}»</p>
        </Facts>
      ) : null}
      <Application profile={profile} />
      <div className={formStyles.actions}>
        <Button type="primary" block className={formStyles.submit} onClick={() => void navigate('/wholesaler/register')}>{t('wc.closed.fix')}</Button>
        <p className={formStyles.caption}>{t('wc.closed.fixNote')}</p>
      </div>
    </>
  );
}

function Suspended({ profile }: { profile: WholesalerProfile }) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const dashboard = useCabinetDashboardQuery();
  const onHand = dashboard.data?.stockTotals.onHand;
  const payable = dashboard.data?.money.payable;
  const reason = profile.suspendReason ?? profile.moderationNote;
  return (
    <>
      <StatusHead
        tone="danger"
        icon={Ban}
        badgeIcon={CircleX}
        badge={t('wc.closed.suspendedBadge')}
        title={t('wc.closed.suspendedTitle')}
        text={profile.statusChangedAt ? t('wc.closed.suspendedText', { name: profile.name, time: tashkentDateTime(profile.statusChangedAt) }) : t('wc.closed.suspendedTextNoTime', { name: profile.name })}
      />
      {reason ? (
        <Facts>
          <p className={styles.factsTitle}>{t('wc.closed.reason', { who: reasonWho(profile, t('wc.closed.reasonAdmin')) })}</p>
          <p className={styles.factsQuoteLarge}>«{reason}»</p>
        </Facts>
      ) : null}
      <Facts
        title={t('wc.closed.goodsAndMoney')}
        rows={[
          [t('wc.closed.onHand'), onHand === undefined ? '—' : onHand === 0 ? t('wc.closed.onHandReturned') : t('wc.closed.onHandValue', { count: groupMoneyDigits(String(onHand)) })],
          [t('wc.closed.payable'), payable === undefined ? '—' : payable === 0 ? t('wc.closed.payableClosed') : t('wc.closed.payableValue', { amount: groupMoneyDigits(String(payable)) })],
          [t('wc.closed.acts'), t('wc.closed.actsTbd')],
        ]}
      />
      {/* Aloqa TZ'da yo'q — tugma kontaktni ko'rsatadi (egaga savol). */}
      <Button className={styles.addButton} onClick={() => void message.info(t('wc.gate.questions', { contact: t('wc.gate.contact') }))}>{t('wc.closed.contactAdmin')}</Button>
    </>
  );
}
