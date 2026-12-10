import { describe, expect, it } from 'vitest';
import { freeSeat, playersAboard, seatPoints, settleSeat } from '../../src/gameplay/seats';
import { specs, type ModelId } from '../../src/gameplay/vehicles';

const all = Object.keys(specs) as ModelId[];

describe('seats', () => {
  it('seats as many as each vehicle really does', () => {
    const expected: Partial<Record<ModelId, number>> = {
      suv: 5,
      sport: 2,
      hatchback: 5,
      pickup: 3,
      plane: 4,
      jet: 2,
      rs6: 5,
      minivan: 7,
      maluch: 4,
      spooky: 12,
      bmx: 1,
      roadBike: 1,
      mountainBike: 1,
      dirtBike: 1,
      sportBike: 2,
      scooter: 2,
      cruiser: 2,
    };
    for (const [id, seats] of Object.entries(expected)) expect(specs[id as ModelId].seats, id).toBe(seats);
    for (const id of all) expect(specs[id].seats, id).toBeGreaterThanOrEqual(1);
  });

  it.each(all)('%s: a distinct seat for everyone aboard, inside the vehicle, the driver at the eye', (id) => {
    const spec = specs[id];
    const points = seatPoints(spec);
    expect(points).toHaveLength(spec.seats);
    expect(points[0]).toEqual(spec.eye);
    for (let i = 0; i < points.length; i++)
      for (let j = i + 1; j < points.length; j++) expect(Math.hypot(...points[i].map((v, k) => v - points[j][k])), `${i} and ${j}`).toBeGreaterThan(0.35);
    const half = spec.kind === 'plane' ? spec.wingspan / 2 : spec.width / 2;
    for (const [x, y, z] of points) {
      expect(Math.abs(x)).toBeLessThan(half);
      expect(y).toBeGreaterThan(0.3);
      // A tank's commander stands head and shoulders out of the hatch (specs/58-seat-view.md#where-the-eye-sits).
      expect(y).toBeLessThan(spec.height + (spec.kind === 'car' && spec.turret?.hatch ? 1 : 0));
      expect(Math.abs(z)).toBeLessThan(spec.length / 2 + 1);
    }
  });

  it('puts the C-130 passengers in the hold, and a pillion rider behind the motorcycle rider', () => {
    const hold = specs.spooky.hold!;
    for (const [x, y, z] of seatPoints(specs.spooky).slice(2)) {
      expect(Math.abs(x)).toBeLessThan(hold.width / 2);
      expect(y).toBeGreaterThan(hold.floor);
      expect(z).toBeGreaterThan(hold.front);
      expect(z).toBeLessThan(hold.back);
    }
    const [rider, pillion] = seatPoints(specs.sportBike);
    expect(pillion[2]).toBeGreaterThan(rider[2] + 0.25);
    expect(pillion[0]).toBe(0);
  });

  it('takes the free seat nearest you, never the driver’s', () => {
    expect(freeSeat(specs.suv, [])).toBe(1);
    expect(freeSeat(specs.suv, [1, 2])).toBe(3);
    expect(freeSeat(specs.sport, [1])).toBeNull();
    expect(freeSeat(specs.bmx, [])).toBeNull();
    // Seats 2–4 are the back row from left to right; standing by the back right door picks 4.
    const points = seatPoints(specs.suv);
    expect(points[4][0]).toBeGreaterThan(0);
    expect(points[4][2]).toBeGreaterThan(points[1][2]);
    expect(freeSeat(specs.suv, [], [3, 1, 3])).toBe(4);
  });

  it('lets whoever joined the lobby first keep a seat two players took at once', () => {
    // p2 joined before p10: p2 keeps seat 1 and p10 moves to the next free one.
    expect(settleSeat(specs.suv, { id: 'p2', seat: 1 }, [{ id: 'p10', seat: 1 }])).toBe(1);
    expect(settleSeat(specs.suv, { id: 'p10', seat: 1 }, [{ id: 'p2', seat: 1 }])).toBe(2);
    expect(settleSeat(specs.suv, { id: 'p10', seat: 1 }, [{ id: 'p2', seat: 1 }, { id: 'p3', seat: 2 }])).toBe(3);
    // Nobody else in it: keep it.
    expect(settleSeat(specs.suv, { id: 'p5', seat: 4 }, [{ id: 'p1', seat: 2 }])).toBe(4);
    // A two-seater with the seat taken by someone earlier: no seat left.
    expect(settleSeat(specs.sport, { id: 'p4', seat: 1 }, [{ id: 'p3', seat: 1 }])).toBeNull();
    // A seat past the vehicle's count (a different car than expected) isn't a seat.
    expect(settleSeat(specs.sport, { id: 'p4', seat: 3 }, [])).toBe(1);
  });
});

// Other players riding with you, for the Aboard list (specs/08-player-and-carjacking.md#whos-aboard).
describe('players aboard', () => {
  const sam = { id: 'sam', name: 'Sam', color: '#f00' };
  const ana = { id: 'ana', name: 'Ana', color: '#0f0' };
  const bo = { id: 'bo', name: 'Bo', color: '#00f' };

  it('lists, while you drive, everyone in your seats, front to back', () => {
    const players = [
      { ...sam, in: 'me', seat: 3 },
      { ...ana, in: 'me', seat: 1 },
      { ...bo, in: 'other', seat: 1 },
    ];
    expect(playersAboard('me', 'me', players)).toEqual([
      { name: 'Ana', color: '#0f0' },
      { name: 'Sam', color: '#f00' },
    ]);
  });

  it('lists, riding along, the driver first and then the other passengers, not you', () => {
    const players = [
      { ...sam, in: 'ana', seat: 2 },
      { ...ana, in: null, seat: 0 },
      { ...bo, in: null, seat: 0 },
      { id: 'me', name: 'Me', color: '#fff', in: 'ana', seat: 1 },
    ];
    expect(playersAboard('me', 'ana', players)).toEqual([
      { name: 'Ana (driving)', color: '#0f0' },
      { name: 'Sam', color: '#f00' },
    ]);
  });

  it('lists no one on foot, or when no one else is aboard', () => {
    expect(playersAboard('me', null, [{ ...sam, in: 'me', seat: 1 }])).toEqual([]);
    expect(playersAboard('me', 'me', [{ ...sam, in: null, seat: 0 }])).toEqual([]);
  });

  it('still lists the passengers when the driver has left the game', () => {
    expect(playersAboard('me', 'gone', [{ ...sam, in: 'gone', seat: 2 }])).toEqual([{ name: 'Sam', color: '#f00' }]);
  });
});
