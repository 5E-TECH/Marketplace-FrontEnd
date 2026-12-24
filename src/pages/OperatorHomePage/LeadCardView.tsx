import { Dropdown } from 'antd';
import { CalendarClock, Check, ChevronDown, ChevronUp, CircleAlert, CodeXml, Ellipsis, GitMerge, Keyboard, Lock, MessageSquareWarning, Package, PackageX, Phone, RotateCcw, ShoppingCart, Timer } from 'lucide-react';
import { useState, type SyntheticEvent } from 'react';
import { clock, dayLabel, mmss, outcomeLabel, rejectLabel, sourceMark, statusLabel, sum } from '../../features/operator/lib/leadFormat';
import { CALLBACK_GRACE_MINUTES, isNoAnswer, leadKind, scriptSteps } from '../../features/operator/lib/leadRules';
import { isMultiItem } from '../../features/operator/lib/orderLines';
import { applicationRows, isOpenLead, needsChoice, previousWithoutLinked } from '../../features/operator/lib/linkedLeads';
import { useNow } from '../../shared/lib/useNow';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { isCallLive } from '../../features/operator/lib/callRules';
import { lastFourMasked } from '../../features/operator/lib/remoteWork';
import { displayE164Phone, toE164Phone } from '../../shared/lib/phone';
import { CopyButton } from '../../shared/ui/CopyButton/CopyButton';
import { shortPersonName } from '../../shared/lib/personName';
import { formatAudioTime } from '../../shared/ui/AudioPlayer/audioTime';
import type { LeadAddressChange, LeadAttempt, LeadCard, LeadHistoryEntry } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import styles from './OperatorWorkspace.module.css';
import { Badge } from '../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { leadNumber } from '../../shared/lib/leadNumber';
import { AttemptRecording, NoticeSkippedBanner } from './CallInfo';
import { liveAttemptText, liveHistoryText, noticeSkipped } from './callText';
import { RecordingDialog, type RecordingTarget } from './RecordingDialog';
import type { Complaint } from '../../features/complaints/model/complaintTypes';
import { parseComplaintText } from '../../features/complaints/lib/complaintRules';
import rowMenu from '../../shared/ui/RowMenu/RowMenu.module.css';

const escape = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Skriptdagi o'zgaruvchi qiymatlari qalin (dizayndagidek): summalar «262 000 so‘m» («262 000 сум»), 4-qadamda manzil va
 * yetkazish turi («yetkazish markazgacha», «доставка до центра»). Ekran faqat ma'lum qiymatlarni ajratadi.
 */
function withValues(text: string, address: string | null) {
  const parts = ['\\d[\\d\\s\\u00a0]*\\d\\s?(?:so[‘\']m|сум)', '(?<=yetkazish )(?:markazgacha|eshikkacha)', '(?<=доставка )(?:до центра|до двери)', ...(address ? [escape(address)] : [])];
  return text.split(new RegExp(`(${parts.join('|')})`)).map((part, index) => (index % 2 ? <strong key={index} className={/(?:so[‘']m|сум)$/.test(part) ? styles.amount : styles.scriptValue}>{part}</strong> : part));
}

const preventCopy = (event: SyntheticEvent) => event.preventDefault();

interface LeadCardViewProps {
  card: LeadCard;
  onProductInfo: () => void;
  onHelp: () => void;
  /**
   * Telefoniya ulangan (FE-10): joriy qo'ng'iroq — «Urinishlar»da hali saqlanmagan qator, lid tarixida «Qo'ng'iroq — tizim
   * orqali…», ogohlantirish eshittirilmasa sariq xabar (11-kadr). Yo'q bo'lsa — FE-08 ko'rinishi.
   */
  call?: LeadCallModel | null;
  /** Softfon aloqasi uzildi (16-kadr) — joriy urinish «suhbat davom etmoqda». */
  lost?: boolean;
  /**
   * FE-50 (operator-masofaviy): telefon va planshetda mijoz raqami — faqat oxirgi 4 raqam, belgilab nusxalanmaydi.
   * Kompyuterda (DZ-03) raqam umuman ko'rsatilmaydi — o'zgarmaydi. FE-106: server to'liq raqamni (`phone`) bersa —
   * hamma qurilmada to'liq raqam, «Nusxalash» va «Qo'ng'iroq qilish» (`tel:`).
   */
  remote?: boolean;
  /** FE-47: ⋯ menyusidagi «Mijoz shikoyati» — oynani ochadi. */
  onComplaint?: () => void;
  /**
   * Shu lid bo'yicha operator yuborgan shikoyatlar (yangisi birinchi): sarlavhada «Shikoyat yuborildi · 14:38» belgisi,
   * lid tarixida qator. Backend shikoyatni lid tarixiga yozmaydi va operatorga qaytarmaydi — POST javobidan (sessiya).
   */
  complaints?: readonly Complaint[];
  /**
   * FE-108 (BE-141 taklifi): «Mijoz shuni tanladi» — bog'langan arizani asosiy qilib, shu lidni «Takror» bilan yopish
   * oynasini ochadi. Berilmasa tugma ko'rinmaydi.
   */
  onChooseLinked?: (leadId: string) => void;
}

/**
 * Lid kartasi (operator-lid-kartasi, DZ-12): sarlavha — ism (API va sayt lidida «· Viloyat (API orqali)»), holat
 * belgilari, lid turi izohi; manzil va yetkazish «(formadan)» yoki «(operator tuzatdi)», manba, mahsulot va narx
 * rejimi bilan, suhbat skripti, oldingi lidlar, urinishlar va tarix (manzil tuzatishi — eski va yangi qiymat,
 * FE-09 TC5). S1/S3 varianti operatorga ko'rsatilmaydi (ko'r sinov).
 */
export function LeadCardView({ card, onProductInfo, onHelp, call = null, lost = false, remote = false, onComplaint, complaints = [], onChooseLinked }: LeadCardViewProps) {
  const { t } = useTranslation();
  const me = useCurrentUserQuery().data;
  // «Qo'ng'iroq yozuvi» oynasi (operator-lid-kartasi 17); suhbat paytida yozuv ijro etilmaydi.
  const [listen, setListen] = useState<RecordingTarget | null>(null);
  const inCall = Boolean(call?.call && isCallLive(call.call));
  // TEL-7: operator faqat o'z urinishining yozuvini tinglaydi. `operatorId` — taklif; kelmasa qisqa ism bo'yicha.
  const mine = (attempt: LeadAttempt) => (attempt.operatorId ? attempt.operatorId === me?.id : Boolean(me && shortPersonName(attempt.operatorName) === shortPersonName(me.name)));
  const openLabel = (n: number, seconds: number | null) => (seconds
    ? t('osp.rec.openLabelDuration', { lead: leadNumber(card.id), n, duration: formatAudioTime(seconds) })
    : t('osp.rec.openLabel', { lead: leadNumber(card.id), n }));
  const now = useNow();
  const [previousOpen, setPreviousOpen] = useState(true);
  const [attemptsOpen, setAttemptsOpen] = useState(true);
  const kind = leadKind(card);
  const steps = scriptSteps(card.callScript);
  const left = card.bookedUntil ? Date.parse(card.bookedUntil) - now : null;
  const scheduledAt = card.status === 'CALLBACK' ? card.nextAttemptAt : null;
  const lastAttempt = card.attempts.at(-1);
  const failed = card.attempts.filter((attempt) => isNoAnswer(attempt.outcome)).length;
  const sameDay = (value: string) => dayLabel(value) === dayLabel(now);
  const at = (value: string) => (sameDay(value) ? clock(value) : `${dayLabel(value)}, ${clock(value)}`);
  // O'zgarishsiz manzil tasdig'i (`changes: []`) tarixda ko'rinmaydi — buyurtma tasdig'i o'zi aytadi (20-kadr).
  const history = card.history.filter((entry) => !entry.changes || entry.changes.length > 0);
  // Yuborilgan shikoyatlar tarixda vaqt bo'yicha (eskisi tepada) — server tarixidan keyin.
  const sent = [...complaints].reverse();
  const whereChanged = card.history.some((entry) => entry.changes?.some((change) => change.field === 'whereDeliver'));
  const addressText = card.address ? [card.address.regionName, card.address.districtName, card.address.addressLine].join(', ') : null;
  // Joriy qo'ng'iroq natijasi hali saqlanmagan: urinish va tarix qatori ekranda (backend natija bilan yozadi).
  const live = call?.call ? { attempt: liveAttemptText(call, t, lost), history: liveHistoryText(call, t), at: call.call.requestedAt, operator: call.call.operatorName, call: call.call } : null;
  // FE-29 (BE-34, operator-lid-kartasi 12): saytdagi savatdan bir nechta mahsulot — bitta lid, bitta posilka.
  const multi = isMultiItem(card);
  const siteCart = multi && card.source === 'SITE';
  const fromMark = card.source === 'SITE' ? t('opw.fromSite') : t('opw.fromForm');
  // FE-106 (BE-139, telefoniyasiz rejim): to'liq raqam faqat server bergan va E.164 ga tushgan bo'lsa; aks holda avvalgidek.
  // Raqam faqat bron davomida: muddat (`bookedUntil`) o'tsa karta yopilguncha ham ekrandan olinadi (BE-139 talabi).
  const bookingLive = card.status === 'BOOKED' && Date.parse(card.bookedUntil ?? '') > now;
  const fullPhone = bookingLive ? toE164Phone(card.phone) : null;
  // FE-108 (BE-141 taklifi): boshqa sotuvchi sahifasidan bog'langan arizalar — server bermasa blok yo'q.
  const applications = applicationRows(card);
  const others = applications.filter((row) => !row.self);
  const latestOther = others.reduce<(typeof others)[number] | null>((latest, row) => (!latest || Date.parse(row.createdAt) > Date.parse(latest.createdAt) ? row : latest), null);
  const asking = needsChoice(card);
  const previous = previousWithoutLinked(card);

  return (
    <section className={`${styles.panel} ${styles.card}`} aria-labelledby="lead-card-title" data-testid="lead-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitleRow}>
          <h2 id="lead-card-title" className={styles.cardTitle}>
            {card.customerName}
            {card.source === 'LANDING' || siteCart ? null : (
              <>
                {card.address ? <span className={styles.cardRegion}> · {card.address.regionName}</span> : null}{' '}
                <span className={styles.cardSource}>({sourceMark(card, t)})</span>
              </>
            )}
          </h2>
          <Dropdown
            trigger={['click']}
            placement="bottomRight"
            rootClassName={rowMenu.root}
            menu={{
              items: [
                { key: 'product', icon: <Package aria-hidden />, label: t('opw.productInfo'), onClick: onProductInfo },
                ...(onComplaint ? [{ key: 'complaint', icon: <MessageSquareWarning aria-hidden />, label: t('cmp.menu'), onClick: onComplaint }] : []),
                { key: 'help', icon: <Keyboard aria-hidden />, label: t('opw.help'), extra: <kbd className={styles.kbd}>?</kbd>, onClick: onHelp },
              ],
            }}
          >
            <button type="button" className={styles.iconButton} aria-label={t('opw.leadActions')} title={t('opw.leadActions')}>
              <Ellipsis size={20} aria-hidden />
            </button>
          </Dropdown>
        </div>
        <div className={styles.cardMeta}>
          <span className={styles.leadId}>{t('opw.leadNumber', { id: leadNumber(card.id) })}</span>
          <StatusBadge family="lead" code={card.status} titlePrefix={t('opw.statusTitle')} />
          {left !== null ? (
            <Badge tone={left <= 60_000 ? 'warning' : 'neutral'} icon={Timer} testId="booking-left" title={t('opw.bookingUntil', { time: clock(card.bookedUntil ?? '') })}>
              {left > 0 ? t('opw.bookingLeft', { time: mmss(left) }) : t('opw.bookingEnded')}
            </Badge>
          ) : null}
          {kind === 'scheduled' && scheduledAt ? (
            <>
              <Badge tone="info" icon={CalendarClock}>{t('opw.kind.scheduled', { time: clock(scheduledAt) })}</Badge>
              <Badge tone="neutral" icon={Timer}>{t('opw.scheduledUntil', { time: clock(Date.parse(scheduledAt) + CALLBACK_GRACE_MINUTES * 60_000) })}</Badge>
            </>
          ) : null}
          {kind === 'retry' ? <Badge tone="warning" icon={RotateCcw}>{t('opw.kind.retry', { n: card.attemptsCount + 1 })}</Badge> : null}
          {kind === 'last' ? <Badge tone="danger" icon={CircleAlert}>{t('opw.kind.last', { n: card.attemptsCount + 1 })}</Badge> : null}
          {card.source === 'API' ? <Badge tone="neutral" icon={CodeXml}>{t('opw.apiTitle')}</Badge> : null}
          {complaints[0] ? <Badge tone="neutral" icon={MessageSquareWarning} testId="complaint-badge">{t('cmp.badge', { time: clock(complaints[0].createdAt) })}</Badge> : null}
          {siteCart ? <Badge tone="neutral" icon={ShoppingCart} testId="site-cart">{t('opm.siteCart')}</Badge> : null}
          {latestOther ? (
            <Badge tone="info" icon={GitMerge} testId="linked-badge">
              {others.length > 1 ? t('obl.badgeMany', { count: others.length }) : t('obl.badge', { time: at(latestOther.createdAt) })}
            </Badge>
          ) : null}
          {card.stockShortage ? <Badge tone="danger" icon={PackageX}>{t('opw.stockTitle')}</Badge> : null}
        </div>
      </div>

      {noticeSkipped(call?.call) ? <NoticeSkippedBanner /> : null}
      {kind === 'scheduled' && scheduledAt ? (
        <div className={styles.notice}>
          <CalendarClock aria-hidden />
          <div>
            {lastAttempt?.comment ? <strong>{t('opw.kindScheduledSaid', { time: clock(lastAttempt.at), comment: lastAttempt.comment })}</strong> : null}
            <p>{t('opw.kindScheduledText', { time: clock(scheduledAt) })}</p>
          </div>
        </div>
      ) : null}
      {kind === 'retry' && lastAttempt ? (
        <div className={styles.notice}>
          <RotateCcw aria-hidden />
          <div><strong>{t('opw.kindRetryTitle', { count: failed || card.attemptsCount })}</strong><p>{t('opw.kindRetryText', { time: clock(lastAttempt.at) })}</p></div>
        </div>
      ) : null}
      {kind === 'last' ? (
        <div className={styles.notice} data-tone="warning">
          <CircleAlert aria-hidden />
          <div><strong>{t('opw.kindLastTitle')}</strong><p>{t('opw.kindLastText')}</p></div>
        </div>
      ) : null}
      {card.source === 'API' ? (
        <div className={styles.notice} data-tone="info">
          <CodeXml aria-hidden />
          <div><strong>{t('opw.apiLead')}</strong><p>{t('opw.apiText')}{card.address ? '' : ` ${t('opw.apiNoAddress')}`}</p></div>
        </div>
      ) : null}
      {siteCart ? (
        <div className={styles.notice} data-tone="info" role="note" data-testid="site-cart-notice">
          <ShoppingCart aria-hidden />
          <div><strong>{t('opm.siteCartTitle', { count: card.items.length })}</strong><p>{t('opm.siteCartText')}</p></div>
        </div>
      ) : null}
      {card.stockShortage ? (
        <div className={styles.notice} data-tone="danger" role="alert">
          <PackageX aria-hidden />
          <div><strong>{t('opw.stockLead', { product: card.product.name })}</strong><p>{t('opw.stockText')}</p></div>
        </div>
      ) : null}

      {applications.length ? (
        <div className={styles.section} data-testid="linked-leads">
          {/* operator-lid-kartasi.holatlar 7-kadr («Takroriy ariza») uslubida; BE-141 holati taxtada chizilmagan. */}
          {asking && latestOther ? (
            <div className={styles.notice} data-tone="info" role="note" data-testid="linked-notice">
              <GitMerge aria-hidden />
              <div><strong>{t('obl.askTitle', { time: at(latestOther.createdAt) })}</strong><p>{t('obl.askText')}</p></div>
            </div>
          ) : null}
          <h3>{t('obl.title')}</h3>
          <div className={styles.rows} role="list" aria-label={t('obl.listLabel')}>
            {applications.map((row) => {
              const page = row.streamCode ? t('obl.page', { code: row.streamCode }) : t('obl.pageNone');
              return (
                <div key={row.id} className={styles.row} role="listitem" data-testid={`linked-row-${row.id}`} data-self={row.self || undefined}>
                  <span className={styles.attemptTime} data-wide={!sameDay(row.createdAt) || undefined}>{at(row.createdAt)}</span>
                  <span className={`${styles.rowGrow} ${styles.linkedText}`}>
                    <strong>{page}</strong>
                    <span className={styles.muted}>
                      {leadNumber(row.id)} · {row.productName}{row.quantity > 1 ? ` × ${row.quantity}` : ''} · <span className={`${styles.tabular} ${styles.nowrap}`}>{sum(row.salePrice, t)}</span>
                    </span>
                  </span>
                  <span className={styles.rowTail}>
                    <StatusBadge family="lead" code={row.status} titlePrefix={t('opw.statusTitle')} />
                    {row.self ? <Badge tone="neutral">{t('obl.self')}</Badge> : null}
                    {!row.self && asking && isOpenLead(row.status) && onChooseLinked ? (
                      <button
                        type="button"
                        className={styles.smallButton}
                        aria-label={t('obl.chooseLabel', { lead: leadNumber(row.id), page: row.streamCode ?? '—' })}
                        onClick={() => onChooseLinked(row.id)}
                      >
                        <Check aria-hidden />
                        {t('obl.choose')}
                      </button>
                    ) : null}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <dl className={styles.facts}>
        <dt>{t('opw.phone')}</dt>
        {fullPhone ? (
          <dd data-testid="lead-phone-full">
            <span className={styles.phoneLine}>
              <strong className={styles.phoneNumber} data-testid="lead-phone-number">{displayE164Phone(fullPhone)}</strong>
              <span className={styles.phoneActions}>
                <CopyButton text={fullPhone} label={t('opw.phoneCopy')} successMessage={t('opw.phoneCopied')} />
                {/* Telefon va planshetda bir bosishda qo'ng'iroq oynasi; natija avvalgidek qo'lda kiritiladi. */}
                <a className={styles.callLink} href={`tel:${fullPhone}`} data-testid="lead-phone-call">
                  <Phone aria-hidden />
                  {t('opw.phoneCall')}
                </a>
              </span>
            </span>
          </dd>
        ) : remote ? (
          <dd data-testid="lead-phone-masked">
            <span className={styles.hidden}>
              <Lock size={16} aria-hidden />
              <span>
                {/* Nusxa olinmaydi: belgilash o'chiq, nusxa/kesish/sudrash va kontekst menyusi to'xtatiladi. */}
                <strong
                  className={styles.maskedPhone}
                  data-testid="lead-phone-digits"
                  onCopy={preventCopy}
                  onCut={preventCopy}
                  onDragStart={preventCopy}
                  onContextMenu={preventCopy}
                >
                  {lastFourMasked(card.phoneMasked)}
                </strong>
                {' · '}{t('orw.phoneHiddenNoCopy')}
              </span>
            </span>
          </dd>
        ) : (
          <dd><span className={styles.hidden}><Lock size={16} aria-hidden /><span>{t('opw.phoneHidden')}</span></span></dd>
        )}
        {card.address ? (
          <>
            <dt>{t('opw.address')}</dt>
            <dd data-testid="lead-address">
              {addressText}{' '}
              <span className={styles.formMark}>({card.address.editedByOperator ? t('opo.cardEdited') : fromMark})</span>
            </dd>
            <dt>{t('opw.delivery')}</dt>
            <dd data-testid="lead-delivery">
              {t(`opw.deliver.${card.address.whereDeliver}` as TranslationKey)}{' '}
              <span className={styles.formMark}>({whereChanged ? t('opo.changed').toLocaleLowerCase() : fromMark})</span>
            </dd>
          </>
        ) : null}
        <dt>{t('opw.source')}</dt>
        <dd>{siteCart ? t('opm.sourceCart') : `${t(`opw.source.${card.source}` as TranslationKey)} · ${t('opw.requestAt')}`} <span className={styles.tabular}>{at(card.createdAt)}</span></dd>
        <dt>{t('opw.product')}</dt>
        {multi ? (
          <dd>
            <ul className={styles.itemList} data-testid="lead-items">
              {card.items.map((item) => (
                <li key={item.itemId}>
                  <span className={styles.itemListName}>{item.name}</span>
                  <span className={styles.itemListPrice}>{t('opm.itemLine', { qty: item.quantity, price: sum(item.unitPrice, t) })}</span>
                  {item.upsell ? <span className={styles.itemListTag}>{t('opm.upsellTag')}</span> : null}
                </li>
              ))}
            </ul>
            <button type="button" className={`${styles.linkButton} ${styles.itemListLink}`} onClick={onProductInfo}>{t('opw.productInfo')}</button>
          </dd>
        ) : (
          <dd>
            <strong>{card.product.name}{card.quantity > 1 ? ` × ${card.quantity}` : ''}</strong>
            <button type="button" className={styles.linkButton} onClick={onProductInfo}>{t('opw.productInfo')}</button>
          </dd>
        )}
        <dt>{t('opw.price')}</dt>
        <dd>
          <span className={`${styles.tabular} ${styles.nowrap}`}>{sum(card.price?.subtotal ?? card.product.salePrice, t)}</span>
          {card.price ? <> + {t('opw.deliveryWord')} <span className={`${styles.tabular} ${styles.nowrap}`}>{card.price.deliveryFee === 0 ? t('opo.free') : sum(card.price.deliveryFee, t)}</span></> : null}
          {card.price?.deliveryMode ? <> <span className={styles.formMark}>({t(`opo.mode.${card.price.deliveryMode}` as TranslationKey)})</span></> : null}
        </dd>
      </dl>

      <div className={styles.section}>
        <h3>{t('opw.script')}</h3>
        {/* BE-90 (OPR-10): operator tilidagi skript yo'q — server o'zbekchasini berdi. */}
        {steps.length && card.callScriptLanguage && card.operatorLanguage && card.callScriptLanguage !== card.operatorLanguage ? (
          <p className={styles.note} data-testid="script-fallback">{t('opw.scriptFallback')}</p>
        ) : null}
        {steps.length ? (
          <ol className={styles.script}>
            {steps.map((step, index) => <li key={index} lang={card.callScriptLanguage === 'ru' ? 'ru' : card.callScriptLanguage === 'uz' ? 'uz-Latn' : undefined}><span>{index + 1}.</span><span>{withValues(step, addressText)}</span></li>)}
          </ol>
        ) : (
          <p className={styles.emptyBox}>{t('opw.scriptEmpty')}</p>
        )}
        {call && !noticeSkipped(call.call) ? <p className={styles.note}>{t('osp.scriptNote')}</p> : null}
      </div>

      <div className={styles.collapsibles}>
        <div>
          <button type="button" className={styles.collapseButton} aria-expanded={previousOpen} onClick={() => setPreviousOpen((value) => !value)}>
            <span>{t('opw.previous')}</span>
            {previousOpen ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
          </button>
          {previousOpen ? (
            previous.length ? (
              <div className={styles.rows} data-testid="previous-leads">
                {previous.map((lead) => (
                  <div key={lead.id} className={styles.row}>
                    <span className={styles.rowDate}>{dayLabel(lead.createdAt)}</span>
                    <span className={styles.rowGrow}>{lead.productName}</span>
                    <span className={styles.rowTail}>
                      <StatusBadge family="lead" code={lead.status} titlePrefix={t('opw.statusTitle')} />
                      {lead.rejectReason ? <span className={styles.rowTailText}>«{rejectLabel(lead.rejectReason, t)}»</span> : null}
                    </span>
                  </div>
                ))}
              </div>
            ) : (
              <p className={styles.emptyBox}>{t('opw.previousEmpty')}</p>
            )
          ) : null}
        </div>

        <div>
          <button type="button" className={styles.collapseButton} aria-expanded={attemptsOpen} onClick={() => setAttemptsOpen((value) => !value)}>
            <span>{t('opw.attemptsTitle')}{card.attempts.length ? <span> · {kind === 'last' ? `${card.attempts.length} / 6` : card.attempts.length}</span> : null}</span>
            {attemptsOpen ? <ChevronUp size={18} aria-hidden /> : <ChevronDown size={18} aria-hidden />}
          </button>
          {attemptsOpen ? (
            <div className={styles.attempts}>
              {card.attempts.length || live?.attempt ? (
                <div className={styles.rows}>
                  {card.attempts.map((attempt, index) => (
                    <div key={`${attempt.at}-${index}`} className={styles.row}>
                      <span className={styles.attemptNo}>{t('opw.attemptN', { n: index + 1 })}</span>
                      <span className={styles.attemptTime} data-wide={!sameDay(attempt.at) || undefined}>{at(attempt.at)}</span>
                      <span className={styles.rowGrow}>{attempt.operatorName}</span>
                      <span className={styles.rowTail}>
                        <span className={styles.rowTailText}>{outcomeLabel(attempt.outcome, t)}{attempt.comment ? ` · «${attempt.comment}»` : ''}</span>
                        {attempt.call && mine(attempt) ? (
                          <AttemptRecording
                            recording={attempt.call.recording}
                            label={openLabel(index + 1, attempt.call.durationSeconds)}
                            disabled={inCall}
                            onOpen={() => attempt.call && setListen({
                              callId: attempt.call.id,
                              leadId: card.id,
                              customerName: card.customerName,
                              operatorName: attempt.operatorName,
                              startedAt: attempt.call.startedAt,
                              durationSeconds: attempt.call.durationSeconds,
                              description: t('osp.rec.attemptDesc', { n: index + 1, time: clock(attempt.at), outcome: outcomeLabel(attempt.outcome, t) }),
                            })}
                          />
                        ) : null}
                      </span>
                    </div>
                  ))}
                  {live?.attempt ? (
                    <div className={styles.row} data-testid="live-attempt">
                      <span className={styles.attemptNo}>{t('opw.attemptN', { n: card.attempts.length + 1 })}</span>
                      <span className={styles.attemptTime}>{clock(live.at)}</span>
                      <span className={styles.rowGrow}>{live.operator}</span>
                      <span className={styles.rowTail}>
                        <span className={styles.rowTailText}>{live.attempt}</span>
                        {/* Suhbat tugadi, natija hali saqlanmagan — yozuv shu yerda (operator-natija: «suhbat 01:48» ▶). */}
                        {!inCall && live.call.answeredAt ? (
                          <AttemptRecording
                            recording={live.call.recording}
                            label={openLabel(card.attempts.length + 1, live.call.durationSeconds)}
                            disabled={false}
                            onOpen={() => setListen({
                              callId: live.call.id,
                              leadId: card.id,
                              customerName: card.customerName,
                              operatorName: live.operator,
                              startedAt: live.call.requestedAt,
                              durationSeconds: live.call.durationSeconds,
                              description: t('osp.rec.attemptDescLive', { n: card.attempts.length + 1, time: clock(live.at) }),
                            })}
                          />
                        ) : null}
                      </span>
                    </div>
                  ) : null}
                </div>
              ) : (
                <p className={styles.emptyBox}>{t('opw.attemptsEmpty')}</p>
              )}
              <p className={styles.note}>{t('opw.rulesText')}</p>
            </div>
          ) : null}
        </div>
      </div>

      <div className={styles.section}>
        <h3>{t('opw.history')}</h3>
        <ol className={styles.history}>
          {history.map((entry, index) => (
            <li key={`${entry.at}-${index}`}>
              <span className={styles.historyRail} aria-hidden><span />{index < history.length - 1 || sent.length || live?.history ? <span /> : null}</span>
              <span className={styles.historyBody}>
                <span>{clock(entry.at)}</span>
                <span>
                  {historyLabel(entry, leadNumber(card.id), t)}
                  {entry.note && !entry.changes && entry.fromStatus !== entry.toStatus ? <span className={styles.muted}> · {entry.note}</span> : null}
                </span>
                <StatusBadge family="lead" code={entry.toStatus} titlePrefix={t('opw.statusTitle')} />
                {entry.changes?.length ? (
                  <span className={styles.historyChanges} data-testid="history-address-change">
                    {entry.changes.map((change) => <span key={change.field}>{changeLabel(change, t)}</span>)}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
          {sent.map((complaint, index) => (
            <li key={complaint.id} data-testid="complaint-history">
              <span className={styles.historyRail} aria-hidden><span />{index < sent.length - 1 || live?.history ? <span /> : null}</span>
              <span className={styles.historyBody}>
                <span>{clock(complaint.createdAt)}</span>
                <span>{complaintHistory(complaint, me?.name ?? null, t)}</span>
              </span>
            </li>
          ))}
          {live?.history ? (
            <li data-testid="live-history">
              <span className={styles.historyRail} aria-hidden><span /></span>
              <span className={styles.historyBody}>
                <span>{clock(live.at)}</span>
                <span>{live.history}</span>
              </span>
            </li>
          ) : null}
        </ol>
      </div>
      {listen ? <RecordingDialog target={listen} onClose={() => setListen(null)} /> : null}
    </section>
  );
}

type T = ReturnType<typeof useTranslation>['t'];

/** Tarix yozuvi: lid keldi, bron, holat o'zgarishi, manzil tuzatildi (taklif `changes`), buyurtma tasdiqlandi. */
function historyLabel(entry: LeadHistoryEntry, leadId: string, t: T): string {
  if (entry.fromStatus === null) return t('opw.historyArrived');
  if (entry.changes?.length) return t('opo.historyAddress', { actor: entry.actor });
  if (entry.toStatus === 'CONFIRMED' && entry.fromStatus !== 'CONFIRMED') return t('opo.historyOrder', { lead: leadId });
  if (entry.toStatus === 'BOOKED' && entry.fromStatus !== 'BOOKED') return t('opw.historyBooked', { actor: entry.actor });
  // Holat o'zgarmagan yozuv (backend izohi, masalan «Operator manzilni tuzatdi») — izoh bilan.
  if (entry.fromStatus === entry.toStatus && entry.note) return t('opo.historyNote', { note: entry.note, actor: entry.actor });
  return t('opw.historyChanged', { status: statusLabel(entry.toStatus, t), actor: entry.actor });
}

/** «Shikoyat yuborildi — soxta chegirma yoki «faqat bugun» · Dilnoza R.» (operator-shikoyat holatlari, «Yuborildi»). */
function complaintHistory(complaint: Complaint, myName: string | null, t: T): string {
  const parsed = parseComplaintText(complaint.text);
  const reason = parsed.reason ? t(`cmp.reason.${parsed.reason}` as TranslationKey) : t('cmp.list.text');
  const actor = complaint.createdByName ?? myName;
  return t('cmp.history', { reason: reason.charAt(0).toLocaleLowerCase() + reason.slice(1), actor: actor ? shortPersonName(actor) : '—' });
}

/** «Tuman: Qo‘qon shahri → Farg‘ona shahri»; yetkazish — «Markazgacha → Eshikkacha». */
function changeLabel(change: LeadAddressChange, t: T): string {
  const value = (raw: string | null) => (raw === null ? '—' : change.field === 'whereDeliver' ? t(`opw.deliver.${raw}` as TranslationKey) : raw);
  return t(`opo.change.${change.field}` as TranslationKey, { from: value(change.from), to: value(change.to) });
}
