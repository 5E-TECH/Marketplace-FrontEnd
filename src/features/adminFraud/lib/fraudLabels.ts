import { Ban, CircleCheck, CircleDot, CircleMinus, CirclePause, Clock, Lock, LockOpen, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { FeeHoldStatus, FraudActionKind, FraudDisplayStatus } from '../model/fraudTypes';

interface Meta {
  tone: BadgeTone;
  icon: LucideIcon;
}

/** Hodisa holati belgisi (dizayn №174). */
export const STATUS_META: Record<FraudDisplayStatus, Meta> = {
  AWAITING: { tone: 'warning', icon: Clock },
  REVIEW: { tone: 'info', icon: CircleDot },
  FEE_HELD: { tone: 'warning', icon: Lock },
  RESOLVED: { tone: 'success', icon: CircleCheck },
  DISMISSED: { tone: 'neutral', icon: CircleMinus },
};

/** Chora belgisi (choralar tarixi «Chora» ustuni). */
export const ACTION_META: Record<FraudActionKind, Meta> = {
  REVIEW_HOLD: { tone: 'info', icon: CircleDot },
  REVIEW_QUEUE: { tone: 'info', icon: CircleDot },
  REVIEW_SPAM: { tone: 'danger', icon: Ban },
  BLACKLIST: { tone: 'danger', icon: Ban },
  HOLD_FEE: { tone: 'warning', icon: Lock },
  RELEASE_FEE: { tone: 'success', icon: LockOpen },
  BLOCK_AFFILIATE: { tone: 'danger', icon: Ban },
  STOP_STREAM: { tone: 'danger', icon: CirclePause },
  RESUME_STREAM: { tone: 'success', icon: CircleCheck },
  REMOVE_CREATIVE: { tone: 'danger', icon: Ban },
  WARN: { tone: 'warning', icon: TriangleAlert },
  REVOKE_BONUS: { tone: 'warning', icon: CircleMinus },
  DISMISS: { tone: 'neutral', icon: CircleMinus },
};

/** Ushlab turilgan haq holati. */
export const HOLD_META: Record<FeeHoldStatus, Meta> = {
  HELD: { tone: 'warning', icon: Lock },
  RELEASED: { tone: 'success', icon: LockOpen },
  CANCELLED: { tone: 'danger', icon: Ban },
};
