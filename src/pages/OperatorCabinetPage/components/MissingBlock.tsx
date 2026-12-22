import { ServerOff } from 'lucide-react';
import styles from '../OperatorCabinetPage.module.css';

/** Server bu ma'lumotni hali bermaydi (404): halol izoh, soxta raqam yo'q; sahifaning qolgan bloklari ishlayveradi. */
export function MissingBlock({ title, text, testId }: { title: string; text: string; testId?: string }) {
  return (
    <div className={styles.missing} role="status" data-testid={testId}>
      <ServerOff aria-hidden />
      <div>
        <p className={styles.missingTitle}>{title}</p>
        <p className={styles.missingText}>{text}</p>
      </div>
    </div>
  );
}
