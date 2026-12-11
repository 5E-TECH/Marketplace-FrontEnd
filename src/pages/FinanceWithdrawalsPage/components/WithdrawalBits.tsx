import { initials } from '../../../shared/lib/initials';
import styles from '../FinanceWithdrawalsPage.module.css';

export { StateChip } from '../../../features/financeWithdrawals/ui/StateChip';

export function Avatar({ name, small = false }: { name: string; small?: boolean }) {
  return <span className={styles.avatar} data-size={small ? 'small' : undefined} aria-hidden>{initials(name)}</span>;
}
