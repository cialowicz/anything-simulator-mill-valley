// The results card's words (specs/55-muir-woods.md#free-ride-and-the-timed-run): a Canopy Line run's arrivals and time, out of 60 and 40.
import { describe, expect, it } from 'vitest';
import { canopyCard } from '../../src/engine/challenge-card';

describe('the Canopy Line results card', () => {
  it('shows arrivals and time out of their shares, the total and medal, and Delete to ride again', () => {
    const card = canopyCard({
      score: { arrivals: 52.5, time: 33.1, total: 86, medal: 'silver' },
      time: 171.2,
      par: 158,
      grades: ['smooth', 'smooth', 'smooth', 'smooth', 'smooth', 'smooth', 'smooth', 'slam'],
      compare: ' · 3.2 s ahead of your best',
      shown: 12,
    });
    expect(card.title).toBe('Canopy Line · Finished');
    expect(card.rows).toEqual([
      ['Arrivals · 7 smooth, 1 slam', '52.5 / 60'],
      ['Time · 2:51.2, par 2:38.0', '33.1 / 40'],
    ]);
    expect(card.total).toBe('86 points · Silver');
    expect(card.medal).toBe('silver');
    expect(card.compare).toBe('3.2 s ahead of your best · Delete to ride again');
  });

  it('counts bumpy and slammed arrivals, and says no medal under 50', () => {
    const card = canopyCard({ score: { arrivals: 20, time: 0, total: 20, medal: null }, time: 400, par: 158, grades: ['bumpy', 'bumpy', 'slam', 'slam', 'smooth'], compare: '', shown: 12 });
    expect(card.rows[0][0]).toBe('Arrivals · 1 smooth, 2 bumpy, 2 slams');
    expect(card.total).toBe('20 points · No medal');
    expect(card.compare).toBe('Delete to ride again');
  });
});
