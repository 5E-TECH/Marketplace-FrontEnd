import { useState } from 'react';
import type { ActivityKind, WorkState } from '../../../features/staff/model/operatorTypes';

/** Holati o'zgargan operator qatori ko'k fonda 5 soniya turadi (nazoratchi-operatorlar «Real vaqt», FE-11 TC2). */
export const CHANGED_MS = 5_000;

interface LiveItem {
  operatorId: string;
  state: WorkState;
  activity: { kind: ActivityKind; leadId: string | null } | null;
}

/** Holat o'zgarishi: qachon, oldingi holat va oldingi faoliyat («L-1256 natijasi saqlandi»). */
export interface StateChange {
  operatorId: string;
  at: number;
  before: WorkState;
  beforeActivity: ActivityKind | null;
  beforeLeadId: string | null;
}

interface ChangedState {
  key: string | null;
  snapshot: ReadonlyMap<string, LiveItem> | null;
  changes: ReadonlyMap<string, StateChange>;
}

export interface ChangedOperators {
  isChanged: (id: string) => boolean;
  /** O'zgarishdan oldingi holat (5 s davomida) — qator joyidan sakramasin. */
  before: (id: string) => WorkState | null;
  changes: ReadonlyMap<string, StateChange>;
}

/**
 * Operator holati (onlayn / tanaffus / oflayn) birinchi yuklanishdan keyin o'zgarsa — `CHANGED_MS` davomida
 * «o'zgardi». Holat render paytida solishtiriladi (effekt siz), `useFreshLeads` bilan bir xil yo'l.
 */
export function useChangedOperators(items: readonly LiveItem[] | null, now: number): ChangedOperators {
  const key = items ? items.map((item) => `${item.operatorId}:${item.state}:${item.activity?.kind ?? ''}:${item.activity?.leadId ?? ''}`).sort().join(',') : null;
  const [state, setState] = useState<ChangedState>({ key: null, snapshot: null, changes: new Map() });
  if (items && key !== state.key) {
    const known = state.snapshot;
    const changes = new Map([...state.changes].filter(([, change]) => now - change.at < CHANGED_MS));
    if (known) {
      for (const item of items) {
        const previous = known.get(item.operatorId);
        if (previous && previous.state !== item.state) {
          changes.set(item.operatorId, {
            operatorId: item.operatorId,
            at: now,
            before: previous.state,
            beforeActivity: previous.activity?.kind ?? null,
            beforeLeadId: previous.activity?.leadId ?? null,
          });
        }
      }
    }
    setState({ key, snapshot: new Map(items.map((item) => [item.operatorId, item])), changes });
  }
  const active = (id: string) => {
    const change = state.changes.get(id);
    return change && now - change.at < CHANGED_MS ? change : null;
  };
  return { isChanged: (id) => active(id) !== null, before: (id) => active(id)?.before ?? null, changes: state.changes };
}

/** Nazoratchining o'zi o'zgartirgan holat — «… oflayn qilindi» toasti bor, jonli xabar takrorlanmasin. */
const ownChanges = new Map<string, number>();
const OWN_CHANGE_MS = 30_000;

export function markOwnStateChange(operatorId: string): void {
  ownChanges.set(operatorId, Date.now());
}

export function consumeOwnStateChange(operatorId: string): boolean {
  const at = ownChanges.get(operatorId);
  ownChanges.delete(operatorId);
  return at !== undefined && Date.now() - at < OWN_CHANGE_MS;
}
