import { CircleCheck, FilePen } from 'lucide-react';
import type { AcademyCourseStatus } from '../../../features/adminAcademy/model/adminAcademyTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';

/** Kurs holati (№187): «Qoralama» — sotuvchiga ko'rinmaydi; «E’lon qilingan» — Akademiyada chiqadi. So'z doim yoziladi. */
export function CourseStatusBadge({ status }: { status: AcademyCourseStatus }) {
  const { t } = useTranslation();
  return status === 'PUBLISHED'
    ? <Badge tone="success" icon={CircleCheck} testId="aac-status">{t('aac.status.PUBLISHED')}</Badge>
    : <Badge tone="warning" icon={FilePen} testId="aac-status">{t('aac.status.DRAFT')}</Badge>;
}
