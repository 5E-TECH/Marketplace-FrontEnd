import type { MouseEvent } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import styles from '../SupervisorQueuePage.module.css';

/**
 * Lid raqami — bosilsa tafsilot paneli ochiladi (nazoratchi-navbat «Lidni bosing — tafsiloti o‘ngda ochiladi»).
 * Havola manzili — lid kartasi: yangi oynada ochish (Ctrl/⌘ + bosish) ham ishlaydi.
 */
export function LeadLink({ id, onOpen }: { id: string; onOpen: (id: string) => void }) {
  const { t } = useTranslation();
  const label = leadNumber(id);
  const open = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
    event.preventDefault();
    onOpen(id);
  };
  return (
    <Link to={`/supervisor/leads/${encodeURIComponent(id)}`} className={styles.leadLink} aria-haspopup="dialog" title={t('nq.leadDetails', { id: label })} onClick={open}>
      {label}
    </Link>
  );
}
