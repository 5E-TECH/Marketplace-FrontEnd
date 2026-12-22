import { describe, expect, it } from 'vitest';
import { DISPUTE_NOTE_MAX } from '../../supervisor/model/supervisorTypes';
import { disputeNoteOf, disputeTextMax } from './disputeNote';

/** BE-52 `PUT /calls/{id}/dispute {note}` — nizo turi izohga qo'shiladi, 3–300 belgi. */
describe('nizo izohi', () => {
  it('«<tur> — <izoh>», bo‘shliqlarsiz', () => {
    expect(disputeNoteOf(' Mijoz e’tirozi ', '  narxni boshqacha eshitgan ')).toBe('Mijoz e’tirozi — narxni boshqacha eshitgan');
  });

  it('izoh maydoni chegarasi — eng uzun tur bilan ham 300 dan oshmaydi', () => {
    const kinds = ['Boshqa', 'Noto‘g‘ri ma’lumot aytilgan'];
    const max = disputeTextMax(kinds);
    expect(max).toBe(DISPUTE_NOTE_MAX - 'Noto‘g‘ri ma’lumot aytilgan'.length - 3);
    expect(disputeNoteOf(kinds[1], 'x'.repeat(max))).toHaveLength(DISPUTE_NOTE_MAX);
    // Chegaradan oshsa ham (eski brauzer maxLength ni e’tiborsiz qoldirsa) — 300 da kesiladi.
    expect(disputeNoteOf(kinds[1], 'y'.repeat(400)).length).toBeLessThanOrEqual(DISPUTE_NOTE_MAX);
  });
});
