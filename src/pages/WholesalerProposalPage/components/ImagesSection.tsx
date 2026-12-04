import { CircleX, Clock4, ImageIcon, Info, Trash2, Upload } from 'lucide-react';
import { useId, useState, type DragEvent } from 'react';
import type { ProductDraftImage } from '../../../features/wholesalerCabinet/lib/productDraft';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { SafeImage } from '../../../shared/ui/SafeImage/SafeImage';
import styles from '../WholesalerProposalPage.module.css';
import { IMAGE_TYPES, type PendingImage } from '../model/useImageUploads';
import { OfferSection } from './OfferParts';

interface Props {
  images: readonly ProductDraftImage[];
  pending: readonly PendingImage[];
  error?: string;
  disabled?: boolean;
  inputId: string;
  onAdd: (files: File[]) => void;
  onRemoveImage: (url: string) => void;
  onRetry: (id: string) => void;
  onRemovePending: (id: string) => void;
}

/** «Rasmlar» (optovik-taklif): 4:5 plitkalar, birinchisi — «Asosiy»; yuklanmoqda, xato va «Rasm qo'shish» plitkasi. */
export function ImagesSection({ images, pending, error, disabled, inputId, onAdd, onRemoveImage, onRetry, onRemovePending }: Props) {
  const { t } = useTranslation();
  const headingId = useId();
  const [dragging, setDragging] = useState(false);
  const uploading = pending.filter((item) => item.status === 'uploading');
  const sub = uploading.length
    ? t('wc.offer.images.progress', { done: images.length, count: uploading.length })
    : images.length ? t('wc.offer.images.count', { count: images.length }) : t('wc.offer.images.none');

  const drop = (event: DragEvent) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const files = [...event.dataTransfer.files];
    if (files.length) onAdd(files);
  };

  const problems = pending.filter((item) => item.status !== 'uploading');
  return (
    <OfferSection id={headingId} sectionId="offer-images" title={t('wc.offer.images')} description={sub}>
      <div className={styles.stack12}>
        <ul
          className={styles.tiles}
          onDragOver={(event) => {
            if (disabled) return;
            event.preventDefault();
            setDragging(true);
          }}
          onDragLeave={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setDragging(false);
          }}
          onDrop={drop}
        >
          {images.map((image, index) => (
            <li key={image.url}>
              <div className={styles.tile}>
                <ImageIcon aria-hidden />
                <SafeImage src={image.url} alt="" loading="lazy" />
                {index === 0 ? <span className={styles.mainChip}>{t('wc.offer.images.main')}</span> : null}
                <button type="button" className={styles.tileButton} disabled={disabled} aria-label={t('wc.offer.images.remove', { name: image.fileName })} title={t('wc.offer.images.remove', { name: image.fileName })} onClick={() => onRemoveImage(image.url)}>
                  <Trash2 aria-hidden />
                </button>
              </div>
              <p className={styles.tileName} title={image.fileName}>{image.fileName}</p>
            </li>
          ))}
          {pending.map((item) => (
            <li key={item.id}>
              {item.status === 'uploading' ? (
                <div className={styles.tile} aria-busy>
                  <span className={styles.ring} aria-hidden />
                  <span className={styles.tileText}>{t('wc.offer.images.uploading')}</span>
                  <span className={styles.progress}>
                    <span className={styles.progressTrack} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={item.progress} aria-label={item.file.name}>
                      <span style={{ width: `${item.progress}%` }} />
                    </span>
                    <span className={styles.progressValue}>{item.progress}%</span>
                  </span>
                </div>
              ) : (
                <div className={styles.tile} data-failed>
                  <CircleX aria-hidden className={styles.tileFailIcon} />
                  <span className={styles.tileFail}>{t('wc.offer.images.failed')}</span>
                  {item.status === 'failed' ? (
                    <button type="button" className={styles.tileRetry} disabled={disabled} onClick={() => onRetry(item.id)}>{t('wc.offer.images.retry')}</button>
                  ) : null}
                  <button type="button" className={styles.tileButton} aria-label={t('wc.offer.images.remove', { name: item.file.name })} title={t('wc.offer.images.remove', { name: item.file.name })} onClick={() => onRemovePending(item.id)}>
                    <Trash2 aria-hidden />
                  </button>
                </div>
              )}
              <p className={styles.tileName} data-failed={item.status === 'uploading' ? undefined : true} title={item.file.name}>{item.file.name}</p>
            </li>
          ))}
          <li>
            <div className={styles.addTile} data-invalid={error ? true : undefined} data-dragging={dragging || undefined} data-disabled={disabled || undefined}>
              <label htmlFor={inputId}>
                <Upload aria-hidden />
                {t('wc.offer.images.add')}
              </label>
              <input
                id={inputId}
                type="file"
                accept={IMAGE_TYPES.join(',')}
                multiple
                disabled={disabled}
                aria-invalid={error ? true : undefined}
                aria-describedby={error ? `${inputId}-h` : undefined}
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = '';
                  if (files.length) onAdd(files);
                }}
              />
            </div>
            <p className={styles.tileName} data-wrap>{t('wc.offer.images.drop')}</p>
          </li>
        </ul>
        {error ? <p className={styles.error} id={`${inputId}-h`}><CircleX aria-hidden /><span>{error}</span></p> : null}
        {problems.length || uploading.length ? (
          <div className={styles.lines}>
            {problems.map((item) => (
              <span key={item.id} className={styles.lineDanger}>
                <CircleX aria-hidden />
                <span>
                  {item.problem === 'type'
                    ? t('wc.offer.images.badType', { name: item.file.name })
                    : item.problem === 'size'
                      ? t('wc.offer.images.tooBig', { name: item.file.name })
                      : t('wc.offer.images.failedLine', { name: item.file.name, reason: item.reason ?? '' })}
                </span>
              </span>
            ))}
            {uploading.map((item) => (
              <span key={item.id} className={styles.lineMuted}>
                <Clock4 aria-hidden />
                <span>{t('wc.offer.images.wait', { name: item.file.name })}</span>
              </span>
            ))}
          </div>
        ) : null}
        <p className={styles.info}><Info aria-hidden /><span>{t('wc.offer.images.note')}</span></p>
      </div>
    </OfferSection>
  );
}
