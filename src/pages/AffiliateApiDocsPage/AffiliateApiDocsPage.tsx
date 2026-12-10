import { CircleCheck, ChevronRight, KeyRound, ShieldAlert, TriangleAlert, Webhook } from 'lucide-react';
import { Fragment, useEffect, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useApiKeysQuery } from '../../features/affiliateIntegrations/api/integrationsQueries';
import { DEFAULT_RATE_LIMIT, MAX_ATTEMPTS, maskedKey, partnerLeadsUrl } from '../../features/affiliateIntegrations/lib/integrations';
import ui from '../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { httpClient } from '../../shared/api/httpClient';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { Badge } from '../../shared/ui/Badge/Badge';
import { CopyButton } from '../../shared/ui/CopyButton/CopyButton';
import styles from './AffiliateApiDocsPage.module.css';

const SECTIONS = ['overview', 'headers', 'send', 'fields', 'codes', 'repeat', 'limit', 'postback', 'hmac'] as const;
type Section = (typeof SECTIONS)[number];

const FIELDS: readonly { name: string; type: 'text' | 'enum'; required: boolean }[] = [
  { name: 'code', type: 'text', required: true },
  { name: 'name', type: 'text', required: true },
  { name: 'phone', type: 'text', required: true },
  { name: 'regionSoato', type: 'text', required: false },
  { name: 'districtSoato', type: 'text', required: false },
  { name: 'addressLine', type: 'text', required: false },
  { name: 'whereDeliver', type: 'enum', required: false },
  { name: 'sub1 … sub5', type: 'text', required: false },
];

const CODES = ['201', '201d', '400', '401', '403', '404', '409', '429', '5xx'] as const;
const POSTBACK_EVENTS = ['lead', 'confirmed', 'delivered', 'rejected'] as const;

const SAMPLE_KEY = '5f0c2a8e-3b1d-4c7a-9e62-1d4b8f0a7c35';

/**
 * «Lid API hujjati» (FE-28; SOT-6; sotuvchi-api-hujjat): dasturchi uchun. Tuzilishi dizayndagidek (9 bo'lim, chapda
 * mundarija va «Kalitlaringiz»), mazmuni — haqiqiy backend: `POST /partner/leads` (BE-43, `PartnerLeadDto`), javob
 * `{ statusCode, message, data: { leadId, duplicate } }`, xato `{ statusCode, message, errorCode, details?, requestId }`;
 * postback — GET, URL makrolari, `X-Elchi-Timestamp` va `X-Elchi-Signature: sha256=HMAC(«vaqt.url»)` (BE-14).
 */
export default function AffiliateApiDocsPage() {
  const { t } = useTranslation();
  const url = partnerLeadsUrl(httpClient.defaults.baseURL, window.location.origin);
  const keys = useApiKeysQuery();
  const active = (keys.data ?? []).filter((key) => !key.revokedAt);
  const limit = keys.data?.[0]?.rateLimitPerMinute ?? DEFAULT_RATE_LIMIT;
  const current = useActiveSection();
  const [lang, setLang] = useState<'node' | 'php'>('node');
  const title = (section: Section, index: number) => `${index + 1}. ${t(`pb.docs.s.${section}` as TranslationKey)}`;

  const request = [
    `POST ${url}`,
    'X-Api-Key: [kalitingiz]',
    `Idempotency-Key: ${SAMPLE_KEY}`,
    'Content-Type: application/json',
    '',
    '{',
    '  "code": "k7m2qa",',
    '  "name": "Aziza",',
    '  "phone": "+998901234567",',
    '  "regionSoato": "1730",',
    '  "districtSoato": "1730401",',
    '  "addressLine": "Mustaqillik ko‘chasi, 12-uy",',
    '  "whereDeliver": "ADDRESS",',
    '  "sub1": "fb-reels-1"',
    '}',
  ].join('\n');
  const response = ['201 Created', '', '{', '  "statusCode": 201,', '  "message": "OK",', '  "data": {', '    "leadId": "1284",', '    "duplicate": false', '  }', '}'].join('\n');
  const errorSample = [
    '400 Bad Request',
    '',
    '{',
    '  "statusCode": 400,',
    '  "message": ["phone +998XXXXXXXXX formatida bo\'lishi kerak"],',
    '  "errorCode": "VALIDATION_ERROR",',
    '  "details": [{ "field": "phone", "error": "phone +998XXXXXXXXX formatida bo\'lishi kerak" }],',
    '  "requestId": "[so‘rov raqami]"',
    '}',
  ].join('\n');
  const postbackSample = [
    `# ${t('pb.docs.pbSampleSetting')}`,
    'https://treker.example.com/postback?status={status}&lead={lead_id}&click={click_id}&sub1={sub1}',
    '',
    `# ${t('pb.docs.pbSampleRequest')}`,
    'GET https://treker.example.com/postback?status=delivered&lead=1183&click=&sub1=fb-reels-1',
    'User-Agent: Elchi-Postback/1.0',
    'X-Elchi-Timestamp: 1799919720',
    'X-Elchi-Signature: sha256=[HMAC-SHA256, hex]',
  ].join('\n');
  const nodeCode = [
    'const crypto = require("crypto");',
    '',
    '// url — so‘rovning to‘liq manzili (makrolar qiymati bilan), vaqt — X-Elchi-Timestamp,',
    '// imzo — X-Elchi-Signature, sir — postback siri',
    'function imzoTogri(url, vaqt, imzo, sir) {',
    '  const kutilgan = "sha256=" + crypto',
    '    .createHmac("sha256", sir)',
    '    .update(`${vaqt}.${url}`, "utf8")',
    '    .digest("hex");',
    '  const yangi = Math.abs(Date.now() / 1000 - Number(vaqt)) < 300;',
    '  const a = Buffer.from(kutilgan);',
    '  const b = Buffer.from(String(imzo));',
    '  return yangi && a.length === b.length && crypto.timingSafeEqual(a, b);',
    '}',
  ].join('\n');
  const phpCode = [
    '<?php',
    '// $url — so‘rovning to‘liq manzili (makrolar qiymati bilan), $vaqt — X-Elchi-Timestamp,',
    '// $imzo — X-Elchi-Signature, $sir — postback siri',
    'function imzoTogri(string $url, string $vaqt, string $imzo, string $sir): bool {',
    '    $kutilgan = \'sha256=\' . hash_hmac(\'sha256\', $vaqt . \'.\' . $url, $sir);',
    '    $yangi = abs(time() - (int) $vaqt) < 300;',
    '    return $yangi && hash_equals($kutilgan, $imzo);',
    '}',
  ].join('\n');

  const body: Record<Section, ReactNode> = {
    overview: (
      <>
        <p className={styles.text}>{t('pb.docs.overview')}</p>
        <div className={styles.tiles}>
          <Tile label={t('pb.docs.tileUrl')} value={<span className={styles.tileUrl}>{url}</span>} />
          <Tile label={t('pb.docs.tileFormat')} value="JSON, UTF-8" />
          <Tile label={t('pb.docs.tileAnswer')} value={t('pb.docs.tileAnswerValue')} />
          <Tile label={t('pb.docs.tileLimit')} value={t('pb.docs.tileLimitValue', { limit })} />
        </div>
      </>
    ),
    headers: (
      <>
        <DocTable
          caption={t('pb.docs.headersCaption')}
          minWidth={640}
          columns={[t('pb.docs.colHeader'), t('pb.docs.colValue'), t('pb.docs.colNote')]}
          rows={[
            [<Chip key="a">X-Api-Key</Chip>, t('pb.docs.hKeyValue'), t('pb.docs.hKeyNote')],
            [<Chip key="a">Idempotency-Key</Chip>, t('pb.docs.hIdemValue'), t('pb.docs.hIdemNote')],
            [<Chip key="a">Content-Type</Chip>, <Chip key="b">application/json</Chip>, '—'],
          ]}
        />
        <div className={ui.callout} data-tone="warning" role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p>{t('pb.docs.browserTitle')}</p>
            <p>{t('pb.docs.browserText')}</p>
          </div>
        </div>
      </>
    ),
    send: (
      <>
        <p className={styles.text}>{t('pb.docs.send')}</p>
        <div className={styles.codePair}>
          <CodeBlock label={t('pb.docs.request')} code={request} wide />
          <CodeBlock label={t('pb.docs.response')} code={response} />
        </div>
      </>
    ),
    fields: (
      <>
        <DocTable
          caption={t('pb.docs.fieldsCaption')}
          minWidth={680}
          columns={[t('pb.docs.colField'), t('pb.docs.colType'), t('pb.docs.colRequired'), t('pb.docs.colRule')]}
          rows={FIELDS.map((field) => [
            <Chip key="f">{field.name}</Chip>,
            t(field.type === 'enum' ? 'pb.docs.typeEnum' : 'pb.docs.typeText'),
            t(field.required ? 'pb.docs.yes' : 'pb.docs.no'),
            t(`pb.docs.f.${field.name.startsWith('sub') ? 'subs' : field.name}` as TranslationKey),
          ])}
        />
        <p className={styles.note}>{t('pb.docs.fieldsNote')}</p>
      </>
    ),
    codes: (
      <>
        <DocTable
          caption={t('pb.docs.codesCaption')}
          minWidth={640}
          columns={[t('pb.docs.colCode'), t('pb.docs.colWhen'), t('pb.docs.colDo')]}
          rows={CODES.map((code) => [
            <strong key="c" className={styles.code} data-bad={code !== '201' && code !== '201d' ? true : undefined}>{code === '201d' ? '201' : code}</strong>,
            t(`pb.docs.c.${code}` as TranslationKey),
            t(`pb.docs.c.${code}Do` as TranslationKey),
          ])}
        />
        <CodeBlock label={t('pb.docs.errorSample')} code={errorSample} />
      </>
    ),
    repeat: (
      <>
        <p className={styles.text}>{t('pb.docs.repeat')}</p>
        <p className={styles.note}>{t('pb.docs.repeatNote')}</p>
      </>
    ),
    limit: <p className={styles.text}>{t('pb.docs.limit', { limit })}</p>,
    postback: (
      <>
        <p className={styles.text}>{t('pb.docs.postback', { max: MAX_ATTEMPTS })}</p>
        <DocTable
          caption={t('pb.docs.eventsCaption')}
          minWidth={560}
          columns={[t('pb.docs.colEvent'), '{status}', t('pb.docs.colWhenShort')]}
          rows={POSTBACK_EVENTS.map((event) => [t(`pb.event.${event}`), <Chip key="s">{event}</Chip>, t(`pb.docs.e.${event}`)])}
        />
        <DocTable
          caption={t('pb.docs.macrosCaption')}
          minWidth={560}
          columns={[t('pb.docs.colMacro'), t('pb.docs.colMeaning')]}
          rows={['status', 'lead_id', 'click_id', 'product_id', 'sub1'].map((macro) => [
            <Chip key="m">{macro === 'sub1' ? '{sub1} … {sub5}' : `{${macro}}`}</Chip>,
            t(`pb.docs.m.${macro}` as TranslationKey),
          ])}
        />
        <CodeBlock label={t('pb.docs.pbSample')} code={postbackSample} />
        <div className={ui.callout} data-tone="success" role="note">
          <CircleCheck aria-hidden />
          <div>
            <p>{t('pb.docs.noClientTitle')}</p>
            <p>{t('pb.docs.noClientText')}</p>
          </div>
        </div>
      </>
    ),
    hmac: (
      <>
        <ol className={styles.steps}>
          {(['1', '2', '3'] as const).map((step) => (
            <li key={step}><span aria-hidden>{step}</span><p>{t(`pb.docs.hmac${step}`)}</p></li>
          ))}
        </ol>
        <div className={styles.langRow}>
          <span id="docs-lang" className={styles.langLabel}>{t('pb.docs.lang')}</span>
          <div role="radiogroup" aria-labelledby="docs-lang" className={styles.segment}>
            <button type="button" role="radio" aria-checked={lang === 'node'} onClick={() => setLang('node')}>Node.js</button>
            <button type="button" role="radio" aria-checked={lang === 'php'} onClick={() => setLang('php')}>PHP</button>
          </div>
        </div>
        <CodeBlock label={lang === 'node' ? 'Node.js' : 'PHP'} code={lang === 'node' ? nodeCode : phpCode} />
      </>
    ),
  };

  return (
    <div className={ui.page}>
      <div className={styles.top}>
        <p>{t('pb.docs.lead')}</p>
        <div className={styles.topActions}>
          <Link to="/affiliate/postback/keys" className={ui.btn} data-size="sm"><KeyRound aria-hidden />{t('pb.tab.keys')}</Link>
          <Link to="/affiliate/postback" className={ui.btn} data-size="sm"><Webhook aria-hidden />{t('pb.docs.setupPostback')}</Link>
        </div>
      </div>
      <div className={styles.layout}>
        <div className={styles.tocColumn}>
          <nav className={styles.toc} aria-label={t('pb.docs.tocLabel')}>
            <p className={styles.tocTitle}>{t('pb.docs.toc')}</p>
            <ol>
              {SECTIONS.map((section, index) => (
                <li key={section}>
                  <a href={`#${section}`} aria-current={current === section ? 'location' : undefined}>
                    <span>{index + 1}</span>
                    {t(`pb.docs.s.${section}` as TranslationKey)}
                  </a>
                </li>
              ))}
            </ol>
            <div className={styles.tocKeys}>
              <span>{t('pb.docs.yourKeys')}</span>
              <span className={styles.tocKeyRow}>
                {active.length ? <Badge tone="success" icon={CircleCheck}>{t('pb.docs.activeCount', { count: active.length })}</Badge> : <Badge tone="neutral">{t('pb.docs.noActive')}</Badge>}
                {active[0] ? <span className={styles.keyChip}>{maskedKey(active[0])}</span> : null}
              </span>
              <Link to="/affiliate/postback/keys" className={ui.link}>{t('pb.tab.keys')}<ChevronRight aria-hidden /></Link>
            </div>
          </nav>
        </div>
        <div className={styles.sections}>
          {SECTIONS.map((section, index) => (
            <section key={section} id={section} className={styles.section} aria-labelledby={`${section}-t`} data-docs-section>
              <h2 id={`${section}-t`}>{title(section, index)}</h2>
              {body[section]}
            </section>
          ))}
          <p className={styles.foot}><ShieldAlert aria-hidden />{t('pb.docs.foot')}</p>
        </div>
      </div>
    </div>
  );
}

/** Mundarijada joriy bo'lim: ekranning yuqori qismiga eng yaqin sarlavha. */
function useActiveSection(): Section {
  const [active, setActive] = useState<Section>('overview');
  useEffect(() => {
    const nodes = Array.from(document.querySelectorAll<HTMLElement>('[data-docs-section]'));
    if (!nodes.length || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver((entries) => {
      const visible = entries.filter((entry) => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]) setActive(visible[0].target.id as Section);
    }, { rootMargin: '0px 0px -70% 0px' });
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, []);
  return active;
}

function Tile({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className={styles.tile}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}

function Chip({ children }: { children: ReactNode }) {
  return <span className={styles.chip}>{children}</span>;
}

function DocTable({ caption, columns, rows, minWidth }: { caption: string; columns: string[]; rows: ReactNode[][]; minWidth: number }) {
  return (
    <div className={ui.tableWrap}>
      <table className={`${ui.table} ${styles.table}`} style={{ minWidth }}>
        <caption>{caption}</caption>
        <thead>
          <tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>{row.map((cell, cellIndex) => <td key={cellIndex}>{cell}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Kod bloki: sarlavha va «nusxa olish»; sarlavha nomlari va JSON kalitlari qalin (dizayndagidek). */
function CodeBlock({ label, code, wide = false }: { label: string; code: string; wide?: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.codeBox} data-wide={wide || undefined}>
      <div className={styles.codeHead}>
        <span>{label}</span>
        <CopyButton text={code} ariaLabel={t('pb.docs.copy', { label })} size="sm" />
      </div>
      <pre className={styles.pre}><code>{code.split('\n').map((line, index) => <Fragment key={index}>{index ? '\n' : null}{highlight(line)}</Fragment>)}</code></pre>
    </div>
  );
}

function highlight(line: string): ReactNode {
  const json = /^(\s*)("[^"]+")(:.*)$/.exec(line);
  if (json) return <>{json[1]}<b>{json[2]}</b>{json[3]}</>;
  const header = /^([A-Za-z][A-Za-z-]+)(: .*)$/.exec(line);
  if (header) return <><b>{header[1]}</b>{header[2]}</>;
  const method = /^(GET|POST)( .*)$/.exec(line);
  if (method) return <><b>{method[1]}</b>{method[2]}</>;
  if (line.startsWith('#') || line.trimStart().startsWith('//')) return <span className={styles.comment}>{line}</span>;
  return line;
}
