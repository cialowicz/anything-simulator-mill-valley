// The map build's bridges over roads (specs/03-mill-valley-map.md#bridges-over-roads).
import { describe, expect, it } from 'vitest';
// @ts-expect-error: a plain JavaScript build script
import { crossings, raiseDecks, rampLength } from '../../scripts/bridge-decks.mjs';

interface P {
  x: number;
  z: number;
}
interface Piece {
  a: number;
  b: number;
  points: P[];
  deck: number[];
}

const line = (...at: [number, number][]): P[] => at.map(([x, z]) => ({ x, z }));
const level = (a: number, b: number, points: P[], y = 0): Piece => ({ a, b, points, deck: points.map(() => y) });

/** A raised piece's height `s` meters along it. */
function heightAlong(piece: { points: P[]; deck: number[] }, s: number) {
  let run = 0;
  for (let i = 1; i < piece.points.length; i++) {
    const len = Math.hypot(piece.points[i].x - piece.points[i - 1].x, piece.points[i].z - piece.points[i - 1].z);
    if (s <= run + len + 1e-9) return piece.deck[i - 1] + ((piece.deck[i] - piece.deck[i - 1]) * (s - run)) / len;
    run += len;
  }
  return piece.deck[piece.deck.length - 1];
}
const grades = (piece: { points: P[]; deck: number[] }) =>
  piece.points.slice(1).map((p, i) => (piece.deck[i + 1] - piece.deck[i]) / Math.hypot(p.x - piece.points[i].x, p.z - piece.points[i].z));

describe('where a bridge crosses a road', () => {
  it('spans the road for its whole width, wider where they cross at a slant', () => {
    const square = crossings({ points: line([0, 0], [100, 0]), half: 1 }, { points: line([40, -50], [40, 50]), width: 10 });
    expect(square).toHaveLength(1);
    expect(square[0].s).toBeCloseTo(40);
    expect(square[0].from).toBeLessThanOrEqual(35);
    expect(square[0].to).toBeGreaterThanOrEqual(45);
    const slant = crossings({ points: line([0, 0], [100, 0]), half: 1 }, { points: line([0, -40], [80, 40]), width: 10 });
    expect(slant[0].to - slant[0].from).toBeGreaterThan(square[0].to - square[0].from);
    expect(crossings({ points: line([0, 0], [100, 0]), half: 1 }, { points: line([0, 20], [100, 20]), width: 10 })).toEqual([]);
  });
});

describe('raising a bridge over the roads it crosses', () => {
  const ends = new Map([
    [1, 0],
    [2, 0],
  ]);

  it('climbs at one steady grade from each end to a level span over the roads', () => {
    // A 40 m ramp, a 50 m span over two roads, and a 60 m ramp down.
    const pieces = [level(1, 3, line([0, 0], [40, 0])), level(3, 4, line([40, 0], [90, 0])), level(4, 2, line([90, 0], [150, 0]))];
    const over = [
      { piece: 1, from: 2, to: 18, height: 5 },
      { piece: 1, from: 30, to: 48, height: 5 },
    ];
    const [up, span, down] = raiseDecks(pieces, { ends, over, grade: 0.175 }) as Piece[];
    expect(up.deck[0]).toBeCloseTo(0);
    expect(down.deck[down.deck.length - 1]).toBeCloseTo(0);
    // Pieces meet at the same height.
    expect(up.deck[up.deck.length - 1]).toBeCloseTo(span.deck[0]);
    expect(span.deck[span.deck.length - 1]).toBeCloseTo(down.deck[0]);
    for (const s of [2, 10, 18, 24, 30, 48]) expect(heightAlong(span, s)).toBeCloseTo(5, 1);
    for (const g of grades(up)) expect(g).toBeCloseTo(5 / 42, 2);
    for (const g of grades(down)) expect(g).toBeCloseTo(-5 / 62, 2);
  });

  it('keeps the original points, adding others only where the grade changes', () => {
    const pieces = [level(1, 2, line([0, 0], [33, 0], [100, 0]))];
    const [deck] = raiseDecks(pieces, { ends, over: [{ piece: 0, from: 45, to: 55, height: 5 }], grade: 0.175 }) as Piece[];
    expect(deck.points.some((p) => p.x === 33)).toBe(true);
    expect(deck.points.length).toBeLessThanOrEqual(6);
    expect(deck.points).toHaveLength(deck.deck.length);
  });

  it('gets only as high as the grade allows on a short bridge, and leaves its ends on the ground', () => {
    const [deck] = raiseDecks([level(1, 2, line([0, 0], [20, 0]))], { ends, over: [{ piece: 0, from: 6, to: 14, height: 5 }], grade: 0.1 }) as Piece[];
    expect(Math.max(...deck.deck)).toBeCloseTo(1, 1);
    expect(deck.deck[0]).toBeCloseTo(0);
    expect(deck.deck[deck.deck.length - 1]).toBeCloseTo(0);
    for (const g of grades(deck)) expect(Math.abs(g)).toBeLessThan(0.105);
  });

  it('rounds a road off at the top of its ramps, still clear of the road below', () => {
    const over = [{ piece: 0, from: 90, to: 110, height: 5 }];
    const sharp = raiseDecks([level(1, 2, line([0, 0], [200, 0]))], { ends, over, grade: 0.08 }) as Piece[];
    const round = raiseDecks([level(1, 2, line([0, 0], [200, 0]))], { ends, over, grade: 0.08, smooth: true }) as Piece[];
    const steepest = (p: Piece) => {
      const g = grades(p);
      return Math.max(...g.slice(1).map((v, i) => Math.abs(v - g[i])));
    };
    expect(steepest(round[0])).toBeLessThan(steepest(sharp[0]) / 3);
    expect(Math.min(...[90, 100, 110].map((s) => heightAlong(round[0], s)))).toBeGreaterThan(4.6);
    expect(round[0].deck[0]).toBeCloseTo(0);
  });

  it('keeps a ramp level with the road it leaves until it has parted from it', () => {
    // A road over a freeway, and a ramp that leaves it at (60, 0) and drifts away to the south, then down.
    const pieces = [
      { ...level(1, 3, line([0, 0], [60, 0])), half: 6, rank: 2 },
      { ...level(3, 2, line([60, 0], [200, 0])), half: 6, rank: 2 },
      { ...level(3, 4, line([60, 0], [90, 6], [120, 20], [150, 60])), half: 3, rank: 9 },
    ];
    const [, road, ramp] = raiseDecks(pieces, {
      ends: new Map([...ends, [4, 0]]),
      over: [{ piece: 1, from: 60, to: 80, height: 5 }],
      grade: 0.08,
      smooth: true,
    }) as Piece[];
    let run = 0;
    for (let i = 0; i < ramp.points.length; i++) {
      const p = ramp.points[i];
      if (i) run += Math.hypot(p.x - ramp.points[i - 1].x, p.z - ramp.points[i - 1].z);
      if (p.z < 9) expect(ramp.deck[i], `${run} m along`).toBeCloseTo(heightAlong(road, p.x - 60), 1);
    }
    expect(ramp.deck[ramp.deck.length - 1]).toBeCloseTo(0);
  });

  it('never lowers a deck that already stands higher', () => {
    const [deck] = raiseDecks([level(1, 2, line([0, 0], [50, 0], [100, 0]), 6)], {
      ends: new Map([
        [1, 6],
        [2, 6],
      ]),
      over: [{ piece: 0, from: 45, to: 55, height: 5 }],
      grade: 0.08,
    }) as Piece[];
    expect(Math.min(...deck.deck)).toBeCloseTo(6);
  });
});

describe('the run before a deck stands clear of the ground', () => {
  it('is short on trails and short bridges, and longer on a long road bridge', () => {
    expect(rampLength(300, true)).toBe(6);
    expect(rampLength(40, false)).toBe(15);
    expect(rampLength(400, false)).toBe(40);
    expect(rampLength(900, false)).toBe(60);
  });
});
