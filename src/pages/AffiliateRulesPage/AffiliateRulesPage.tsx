import { ArrowRight, Ban, BookOpen, ChevronDown, ChevronRight, CircleAlert, CircleCheck, CircleX, FileSignature, FileText, Hourglass, Info, Lock, Package, Pill, Scale } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useLegalDocumentQuery } from '../../features/sellerAuth/api/useLegalDocumentQuery';
import { LegalDocumentModal } from '../../features/sellerAuth/ui/LegalDocumentModal';
import { useSellerProfileQuery } from '../../features/sellerProfile/api/sellerProfileApi';
import { useSellerAdRulesQuery } from '../../features/moderationRules/api/moderationRulesQueries';
import { extraSellerChecks } from '../../features/moderationRules/lib/moderationRules';
import type { SellerAdRules } from '../../features/moderationRules/model/moderationRulesTypes';
import { sellerRulesTranslations } from '../../shared/i18n/sellerRulesTranslations';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatDateTime } from '../../shared/lib/date';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { CheckBox } from '../../shared/ui/CheckBox/CheckBox';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import styles from './AffiliateRulesPage.module.css';

/** «Mumkin va taqiqlangan — hamma toifa uchun» (taxta tartibida). */
const TOPICS = [
  { key: 'product', allowed: 2, banned: 2 },
  { key: 'price', allowed: 2, banned: 2 },
  { key: 'trust', allowed: 1, banned: 1 },
  { key: 'promises', allowed: 1, banned: 1 },
  { key: 'traffic', allowed: 2, banned: 2 },
  { key: 'customer', allowed: 1, banned: 1 },
] as const;

type Tone = 'ok' | 'no' | 'info' | 'must';

/** Toifa bo'yicha qo'shimcha talablar; `toifa` URL parametri — shu kalitlar. */
const CATEGORIES = [
  { key: 'bad', icon: Pill, lines: [['must', 'sr.cat.bad.1'], ['no', 'sr.cat.bad.2'], ['info', 'sr.cat.bad.3']] },
  { key: 'cosmetics', icon: Hourglass, lines: [['info', 'sr.cat.cosmetics.1']] },
  { key: 'other', icon: Package, lines: [['info', 'sr.cat.other.1']] },
  { key: 'banned', icon: Ban, lines: [['info', 'sr.cat.banned.1']] },
] as const satisfies readonly { key: string; icon: unknown; lines: readonly (readonly [Tone, TranslationKey])[] }[];

const SELECTABLE = ['bad', 'cosmetics', 'other'] as const;
type CategoryKey = (typeof SELECTABLE)[number];

const PENALTIES = ['quality', 'self', 'misleading', 'theft'] as const;
const CHECKS = ['price', 'cure', 'reviews', 'discount', 'bad', 'subTag'] as const;
/** Toifa tanlanganda umumiy jadvalda ko'rinadigan mavzular (qolgani «Yana N ta mavzu»). */
const SHORT_TOPICS = 2;

const ICONS: Record<Tone, typeof CircleCheck> = { ok: CircleCheck, no: CircleX, info: Info, must: CircleAlert };

function Marks({ lines }: { lines: readonly (readonly [Tone, TranslationKey])[] }) {
  const { t } = useTranslation();
  return (
    <ul className={styles.marks}>
      {lines.map(([tone, key]) => {
        const Icon = ICONS[tone];
        return <li key={key} data-tone={tone}><Icon aria-hidden />{t(key)}</li>;
      })}
    </ul>
  );
}

const topicLines = (key: string, tone: 'ok' | 'no', count: number) => Array.from({ length: count }, (_, index) => [tone, `sr.topic.${key}.${tone === 'ok' ? 'a' : 'b'}${index + 1}` as TranslationKey] as const);

function Card({ title, sub, children, testId }: { title: string; sub?: string; children: ReactNode; testId?: string }) {
  return (
    <section className={styles.card} aria-label={title} data-testid={testId}>
      <div className={styles.cardHead}><h2>{title}{sub ? <span>{sub}</span> : null}</h2></div>
      {children}
    </section>
  );
}

/** «Mumkin va taqiqlangan»: desktopda uch ustunli jadval, telefonda mavzu bloklari. */
function TopicsCard({ phone, short, title, sub }: { phone: boolean; short: boolean; title: string; sub: string }) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const topics = short && !expanded ? TOPICS.slice(0, SHORT_TOPICS) : TOPICS;
  const rest = TOPICS.length - SHORT_TOPICS;
  const ok = <><CircleCheck aria-hidden />{t('sr.allowed')}</>;
  const no = <><CircleX aria-hidden />{t('sr.banned')}</>;
  return (
    <Card title={title} sub={sub} testId="rules-topics">
      {phone ? (
        <div className={styles.topics}>
          {topics.map((topic) => (
            <div key={topic.key} className={styles.topic}>
              <h3>{t(`sr.topic.${topic.key}`)}</h3>
              <p className={styles.subhead} data-tone="ok">{ok}</p>
              <Marks lines={topicLines(topic.key, 'ok', topic.allowed)} />
              <p className={styles.subhead} data-tone="no">{no}</p>
              <Marks lines={topicLines(topic.key, 'no', topic.banned)} />
            </div>
          ))}
        </div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('sr.topic')}</th>
              <th scope="col"><span className={styles.thIcon} data-tone="ok">{ok}</span></th>
              <th scope="col"><span className={styles.thIcon} data-tone="no">{no}</span></th>
            </tr>
          </thead>
          <tbody>
            {topics.map((topic) => (
              <tr key={topic.key}>
                <td>{t(`sr.topic.${topic.key}`)}</td>
                <td><Marks lines={topicLines(topic.key, 'ok', topic.allowed)} /></td>
                <td><Marks lines={topicLines(topic.key, 'no', topic.banned)} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {short && !expanded ? (
        <button type="button" className={styles.more} onClick={() => setExpanded(true)} aria-expanded={false}>
          {t('sr.more', { count: rest })}
          <ChevronDown aria-hidden />
        </button>
      ) : null}
    </Card>
  );
}

/** «Taqiqlangan tovarlar» bloki: admin ro'yxati serverdan (`GET /affiliate/ad-rules` → `banned`) — TC3. */
function BannedItems({ items }: { items: SellerAdRules['banned'] }) {
  if (!items.length) return null;
  return (
    <ul className={styles.marks} data-testid="rules-banned-items">
      {items.map((item) => (
        <li key={item.name} data-tone="no">
          <CircleX aria-hidden />
          <span><strong>{item.name}</strong>{item.categoryName ? ` (${item.categoryName})` : ''} — {item.reason}</span>
        </li>
      ))}
    </ul>
  );
}

function CategoryBlocks({ keys, banned }: { keys: readonly string[]; banned: SellerAdRules['banned'] }) {
  const { t } = useTranslation();
  return (
    <div className={styles.cats}>
      {CATEGORIES.filter((category) => keys.includes(category.key)).map((category) => {
        const Icon = category.icon;
        return (
          <div key={category.key} className={styles.cat}>
            <span className={styles.catIcon} aria-hidden><Icon /></span>
            <div className={styles.catBody}>
              <h3>{t(`sr.cat.${category.key}`)}</h3>
              <Marks lines={category.lines} />
              {category.key === 'banned' ? <BannedItems items={banned} /> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

function PenaltiesCard({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  return (
    <Card title={t('sr.penalty.title')} sub={t('sr.penalty.sub')} testId="rules-penalties">
      <ol className={styles.steps}>
        {[1, 2, 3].map((step) => (
          <li key={step} className={styles.step}>
            <span className={styles.stepNum} aria-hidden>{step}</span>
            <strong>{t(`sr.step.${step}` as TranslationKey)}</strong>
            <span>{t(`sr.step.${step}.sub` as TranslationKey)}</span>
          </li>
        ))}
      </ol>
      {phone ? (
        <div>
          {PENALTIES.map((key) => (
            <div key={key} className={styles.penalty}>
              <strong>{t(`sr.pen.${key}`)}</strong>
              <span className={styles.secondary}>{t(`sr.pen.${key}.how`)}</span>
              <span className={styles.then}><ArrowRight aria-hidden />{t(`sr.pen.${key}.then`)}</span>
            </div>
          ))}
        </div>
      ) : (
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">{t('sr.pen.col.what')}</th>
              <th scope="col">{t('sr.pen.col.how')}</th>
              <th scope="col">{t('sr.pen.col.then')}</th>
            </tr>
          </thead>
          <tbody>
            {PENALTIES.map((key) => (
              <tr key={key}>
                <td>{t(`sr.pen.${key}`)}</td>
                <td className={styles.secondary}>{t(`sr.pen.${key}.how`)}</td>
                <td><span className={styles.then}><ArrowRight aria-hidden />{t(`sr.pen.${key}.then`)}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <p className={styles.foot}>{t('sr.penalty.foot')}</p>
    </Card>
  );
}

/** Sahifadagi bandlar matni (uz) — server bandlari bilan solishtirish uchun (server matni o'zbekcha). */
const STATIC_CHECK_TEXTS = CHECKS.map((key) => sellerRulesTranslations.uz[`sr.check.${key}`]);

/**
 * «Reklamani joylashdan oldin» — o'zi uchun tekshiruv; hech qayerga yuborilmaydi. Admin moderatsiya ro'yxatiga qo'shgan
 * bandlar (sahifada yo'qlari) oxirida — moderator ham shularni tekshiradi.
 */
function ChecklistCard({ server }: { server: SellerAdRules['checklist'] }) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const extra = extraSellerChecks(server, STATIC_CHECK_TEXTS);
  return (
    <section className={styles.card} aria-labelledby="rules-check-h" data-testid="rules-checklist">
      <div className={styles.cardHead}><h2 id="rules-check-h">{t('sr.check.title')}</h2></div>
      <p className={styles.asideSub}>{t('sr.check.sub')}</p>
      <ul className={styles.checklist}>
        {CHECKS.map((key) => (
          <li key={key}>
            <label>
              <CheckBox checked={Boolean(checked[key])} onChange={(event) => setChecked({ ...checked, [key]: event.target.checked })} />
              <span>{t(`sr.check.${key}`)}</span>
            </label>
          </li>
        ))}
        {extra.map((item) => (
          <li key={`server-${item.title}`} data-testid="rules-check-server">
            <label>
              <CheckBox checked={Boolean(checked[`server-${item.title}`])} onChange={(event) => setChecked({ ...checked, [`server-${item.title}`]: event.target.checked })} />
              <span>{item.title}{item.scope === 'BAD' ? ` (${t('sr.check.badOnly')})` : ''}</span>
            </label>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DocumentsCard({ onRead }: { onRead: () => void }) {
  const { t, locale } = useTranslation();
  const profile = useSellerProfileQuery();
  const current = profile.data?.agreements.find((item) => item.type === 'affiliate-offer' && item.current);
  return (
    <section className={styles.card} aria-labelledby="rules-docs-h" data-testid="rules-docs">
      <div className={styles.cardHead}><h2 id="rules-docs-h">{t('sr.docs.title')}</h2></div>
      <ul className={styles.docs}>
        <li>
          <Link to="/profile/offer" className={styles.doc}>
            <FileSignature aria-hidden />
            <span className={styles.docText}>
              <strong>{t('sr.docs.seller')}</strong>
              <span>{current ? t('sr.docs.sellerAccepted', { version: current.version, date: formatDateTime(current.acceptedAt, locale) }) : t('sr.docs.sellerRead')}</span>
            </span>
            <ChevronRight aria-hidden />
          </Link>
        </li>
        <li>
          <div className={styles.doc} data-static>
            <FileText aria-hidden />
            <span className={styles.docText}><strong>{t('sr.docs.customer')}</strong><span>{t('sr.docs.customerSub')}</span></span>
          </div>
        </li>
        <li>
          <button type="button" className={styles.doc} onClick={onRead} aria-haspopup="dialog">
            <Lock aria-hidden />
            <span className={styles.docText}><strong>{t('sr.docs.privacy')}</strong><span>{t('sr.docs.privacySub')}</span></span>
            <ChevronRight aria-hidden />
          </button>
        </li>
      </ul>
    </section>
  );
}

/**
 * «Reklama qoidalari» (FE-45, sotuvchi-reklama-qoidalari №86): sotuvchi o'zi tayyorlaydigan reklama uchun mumkin va
 * taqiqlangan narsalar, toifa talablari, trafik sifati va jazolar. «Toifa» tanlansa — maxsus qoidalar tepada, umumiylari
 * qisqartirilgan («Yana N ta mavzu»). Matn oferta asosida; taqiqlangan tovarlar va moderatsiya tekshiruv bandlari — serverdan
 * (`GET /affiliate/ad-rules`, TC3); hujjatlar — mavjud oferta va siyosat.
 */
export default function AffiliateRulesPage() {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const [params, setParams] = useSearchParams();
  const raw = params.get('toifa');
  const category: CategoryKey | null = SELECTABLE.includes(raw as CategoryKey) ? raw as CategoryKey : null;
  const offer = useLegalDocumentQuery('affiliate-offer');
  const [reading, setReading] = useState(false);
  const privacy = useLegalDocumentQuery('personal-data-consent');
  // Eski backendda yo'l yo'q (`null`) yoki xato — sahifa statik matn bilan qoladi.
  const serverRules = useSellerAdRulesQuery().data ?? null;
  const banned = serverRules?.banned ?? [];

  const setCategory = (value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set('toifa', value);
    else next.delete('toifa');
    setParams(next, { replace: true });
  };

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      <section className={styles.intro} aria-labelledby="rules-intro-h">
        <span className={styles.introIcon} aria-hidden><Scale /></span>
        <div className={styles.introText}>
          <h2 id="rules-intro-h">{t('sr.intro.title')}</h2>
          <p>{offer.data?.version ? t('sr.intro.textVersion', { version: offer.data.version }) : t('sr.intro.text')}</p>
        </div>
        <PillSelect
          label={t('sr.category')}
          value={category ?? ''}
          onChange={setCategory}
          options={[{ value: '', label: t('sr.category.all') }, ...SELECTABLE.map((key) => ({ value: key, label: t(`sr.category.${key}`) }))]}
          onClear={category ? () => setCategory('') : undefined}
          clearLabel={t('sr.category.clear')}
          className={styles.categoryPill}
        />
      </section>
      <div className={styles.columns}>
        <div className={styles.main}>
          {category ? (
            <>
              <Card title={t('sr.special.title')} sub={t('sr.special.sub', { name: t(`sr.category.${category}`) })} testId="rules-special">
                <CategoryBlocks keys={[category]} banned={banned} />
              </Card>
              <TopicsCard key={category} phone={phone} short title={t('sr.common.title')} sub={t('sr.common.sub')} />
            </>
          ) : (
            <>
              <TopicsCard phone={phone} short={false} title={t('sr.topics.title')} sub={t('sr.topics.sub')} />
              <Card title={t('sr.cats.title')} sub={t('sr.cats.sub')} testId="rules-categories">
                <CategoryBlocks keys={CATEGORIES.map((item) => item.key)} banned={banned} />
              </Card>
            </>
          )}
          <Card title={t('sr.traffic.title')} sub={t('sr.traffic.sub')} testId="rules-traffic">
            <div className={styles.kpis}>
              <div className={styles.kpi}><span>{t('sr.traffic.valid')}</span><strong>60%</strong><span>{t('sr.traffic.validSub')}</span></div>
              <div className={styles.kpi}><span>{t('sr.traffic.approve')}</span><strong>25%</strong><span>{t('sr.traffic.approveSub')}</span></div>
              <div className={styles.kpi}><span>{t('sr.traffic.counted')}</span><strong>{t('sr.traffic.leads', { count: 50 })}</strong><span>{t('sr.traffic.countedSub')}</span></div>
            </div>
            <p className={styles.text}>{t('sr.traffic.text1')}<strong>{t('sr.traffic.textStrong')}</strong>{t('sr.traffic.text2')}</p>
          </Card>
          <PenaltiesCard phone={phone} />
        </div>
        <aside className={styles.aside} aria-label={t('sr.aside')}>
          <ChecklistCard server={serverRules?.checklist ?? []} />
          <section className={styles.card} aria-labelledby="rules-creatives-h">
            <div className={styles.cardHead}><h2 id="rules-creatives-h">{t('sr.creatives.title')}</h2></div>
            <p className={styles.asideText}>{t('sr.creatives.text')}</p>
            <Link to="/affiliate/offers" className={styles.asideLink}>{t('sr.creatives.link')}<ChevronRight aria-hidden /></Link>
          </section>
          <DocumentsCard onRead={() => setReading(true)} />
          {/* FE-60: akademiya ochildi — izoh bo'limga olib boradi. */}
          <p className={styles.academy}><BookOpen aria-hidden /><span><strong>{t('sr.academy.title')}</strong> — <Link to="/affiliate/academy" className={styles.academyLink}>{t('sr.academy.text')}</Link></span></p>
        </aside>
      </div>
      {reading ? <LegalDocumentModal document={privacy.data ?? null} onClose={() => setReading(false)} /> : null}
    </div>
  );
}
