import { Check, ChevronDown, Clock, ExternalLink, Minus } from 'lucide-react';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import type { AffiliateStream } from '../../../features/affiliate/api/offersApi';
import { isJustCreated } from '../../../features/affiliate/lib/streamStatus';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useNow } from '../../../shared/lib/useNow';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog } from '../../../shared/ui/Dialog/Dialog';
import { moneyText } from '../../../features/affiliateIntegrations/ui/deliveryText';
import { streamIntegrations } from '../model/postbackForm';
import styles from '../AffiliatePostbackPage.module.css';

interface StreamPickerProps {
  streams: readonly AffiliateStream[];
  selected: AffiliateStream;
  deliveryFee: number | null;
  phone: boolean;
  onSelect: (stream: AffiliateStream) => void;
}

/**
 * «Sahifa» (sotuvchi-postback-piksel): postback va piksellar har sahifada alohida. Desktop va planshetda kartalar
 * (radiogroup), telefonda — tanlangan sahifa tugmasi, bosilsa varaqda shu kartalar.
 */
export function StreamPicker({ streams, selected, deliveryFee, phone, onSelect }: StreamPickerProps) {
  const { t } = useTranslation();
  const id = useId();
  const [sheet, setSheet] = useState(false);
  const host = selected.link.replace(/^https?:\/\//, '').replace(/\/[^/]*$/, '');
  const price = moneyText(t, selected.salePrice);
  const delivery = deliveryFee !== null ? t('pb.picker.delivery', { fee: moneyText(t, deliveryFee) }) : '';

  return (
    <section className={ui.card} aria-labelledby={`${id}-h`} data-testid="stream-picker">
      <div className={ui.cardHead}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.picker.title')}</h2>
          <p>
            {t('pb.picker.text')}
            {' '}
            <Link to="/affiliate/pages">{t('nav.myPages')}</Link>
            {' '}
            {t('pb.picker.textEnd')}
          </p>
        </div>
        {phone ? null : (
          <a className={ui.link} href={selected.link} target="_blank" rel="noreferrer">
            <span><span className={styles.muted}>{host}</span>/{selected.code}</span>
            <ExternalLink aria-hidden />
          </a>
        )}
      </div>
      {phone ? (
        <>
          <button
            type="button"
            className={styles.pickerButton}
            aria-haspopup="dialog"
            aria-expanded={sheet}
            aria-label={t('pb.picker.change', { code: selected.code })}
            onClick={() => setSheet(true)}
          >
            <span className={styles.pickerButtonText}>
              <strong>{selected.code}</strong>
              <span>{selected.productName} · {price}{delivery}</span>
              <Indicators stream={selected} />
            </span>
            <ChevronDown aria-hidden />
          </button>
          <a className={ui.link} href={selected.link} target="_blank" rel="noreferrer">
            <span><span className={styles.muted}>{host}</span>/{selected.code}</span>
            <ExternalLink aria-hidden />
          </a>
          <Dialog open={sheet} title={t('pb.picker.sheetTitle')} description={t('pb.picker.sheetText', { product: selected.productName })} icon={<Check />} onClose={() => setSheet(false)}>
            <StreamCards streams={streams} selected={selected} labelledBy={`${id}-h`} onSelect={(stream) => { setSheet(false); onSelect(stream); }} />
            <p className={styles.pickerNote}>{t('pb.picker.sheetNote')}</p>
          </Dialog>
        </>
      ) : (
        <>
          <StreamCards streams={streams} selected={selected} labelledBy={`${id}-h`} onSelect={onSelect} />
          <p className={styles.pickerFoot}>
            {t('pb.picker.selected')} <strong>{selected.code}</strong> · {selected.productName} · {price}{delivery}
          </p>
        </>
      )}
    </section>
  );
}

function StreamCards({ streams, selected, labelledBy, onSelect }: { streams: readonly AffiliateStream[]; selected: AffiliateStream; labelledBy: string; onSelect: (stream: AffiliateStream) => void }) {
  const { t } = useTranslation();
  const now = useNow();
  return (
    <div role="radiogroup" aria-labelledby={labelledBy} className={styles.streams}>
      {streams.map((stream) => {
        const checked = stream.id === selected.id;
        return (
          <button
            key={stream.id}
            type="button"
            role="radio"
            aria-checked={checked}
            className={styles.stream}
            data-testid={`stream-${stream.code}`}
            onClick={() => { if (!checked) onSelect(stream); }}
          >
            <span className={styles.streamHead}>
              <span className={styles.radio} aria-hidden>{checked ? <span /> : null}</span>
              <span className={styles.streamCode}>{stream.code}</span>
              {isJustCreated(stream, now) ? <Badge tone="info" icon={Clock}>{t('streams.justCreated')}</Badge> : null}
            </span>
            <span className={styles.streamMeta}>{stream.productName} · {moneyText(t, stream.salePrice)}</span>
            <Indicators stream={stream} />
          </button>
        );
      })}
    </div>
  );
}

function Indicators({ stream }: { stream: AffiliateStream }) {
  const { t } = useTranslation();
  const set = streamIntegrations(stream);
  const items = [
    { on: set.postback, label: t('pb.ind.postback') },
    { on: set.meta, label: t('pb.ind.meta') },
    { on: set.capi, label: t('pb.ind.capi') },
    { on: set.tiktok, label: t('pb.ind.tiktok') },
  ];
  return (
    <span className={styles.indicators}>
      {items.map((item) => (
        <span key={item.label} className={styles.indicator} data-on={item.on || undefined}>
          {item.on ? <Check aria-hidden /> : <Minus aria-hidden />}
          {item.label}
          {item.on ? null : <span className={ui.visuallyHidden}>{t('pb.ind.off')}</span>}
        </span>
      ))}
    </span>
  );
}
