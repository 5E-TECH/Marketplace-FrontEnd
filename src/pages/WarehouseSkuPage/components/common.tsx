import styles from '../WarehouseSkuPage.module.css';

export function Skeleton({ rows = 4, label }: { rows?: number; label: string }) {
  return (
    <div className={styles.skeleton} role="status" aria-label={label}>
      {Array.from({ length: rows }, (_, index) => <span key={index} />)}
    </div>
  );
}
