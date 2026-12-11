import { Plus as PlusOutlined } from 'lucide-react';
import { Button, Empty } from 'antd';
import type { ReactNode } from 'react';
import { useTranslation } from '../../i18n/useTranslation';

interface EmptyStateProps {
  title?: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Tugma ikonkasi — sukut «+» (qo'shish). Qaytish kabi amallarda boshqasi beriladi. */
  actionIcon?: ReactNode;
  image?: ReactNode;
  compact?: boolean;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  actionIcon,
  image,
  compact = false,
}: EmptyStateProps) {
  const { t } = useTranslation();
  const resolvedTitle = title ?? t('state.empty.title');
  const resolvedDescription = description ?? t('state.empty.description');
  const resolvedActionLabel = actionLabel ?? t('common.add');
  return (
    <Empty
      image={image ?? Empty.PRESENTED_IMAGE_SIMPLE}
      styles={compact ? { image: { height: 44 } } : undefined}
      description={
        <span>
          <strong>{resolvedTitle}</strong>
          {resolvedDescription ? (
            <>
              <br />
              <span>{resolvedDescription}</span>
            </>
          ) : null}
        </span>
      }
    >
      {onAction ? (
        <Button type="primary" icon={actionIcon ?? <PlusOutlined />} onClick={onAction}>
          {resolvedActionLabel}
        </Button>
      ) : null}
    </Empty>
  );
}
