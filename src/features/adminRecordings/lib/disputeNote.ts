import { DISPUTE_NOTE_MAX } from '../../supervisor/model/supervisorTypes';

/**
 * «Nizoli deb belgilash» izohi → backend `note` (BE-52 `SetCallDisputeDto`, 3–300 belgi). Nizo turi alohida maydon
 * emas — izoh boshiga yoziladi: «Mijoz e’tirozi — Mijoz buyurtmani bermaganini aytmoqda».
 */
const SEPARATOR = ' — ';

export function disputeNoteOf(kindLabel: string, text: string): string {
  const note = `${kindLabel.trim()}${SEPARATOR}${text.trim()}`;
  return note.length > DISPUTE_NOTE_MAX ? note.slice(0, DISPUTE_NOTE_MAX).trimEnd() : note;
}

/** Izoh maydonining eng ko'p uzunligi: eng uzun tur nomi va « — » bilan birga 300 dan oshmaydi. */
export function disputeTextMax(kindLabels: readonly string[]): number {
  const longest = Math.max(0, ...kindLabels.map((label) => label.trim().length));
  return DISPUTE_NOTE_MAX - longest - SEPARATOR.length;
}
