import { Award, CircleDashed, Clock } from 'lucide-react';
import type { CourseState } from '../../../features/sellerAcademy/lib/academyRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';

const VIEW = {
  notStarted: { tone: 'neutral', icon: CircleDashed },
  inProgress: { tone: 'info', icon: Clock },
  done: { tone: 'success', icon: Award },
} as const;

/** Kurs holati (№89): boshlanmagan · jarayonda · tugatilgan (belgi) — so'z doim yoziladi. */
export function CourseStateBadge({ state }: { state: CourseState }) {
  const { t } = useTranslation();
  const { tone, icon } = VIEW[state];
  return <Badge tone={tone} icon={icon} testId="acad-course-state">{t(`acad.state.${state}`)}</Badge>;
}
