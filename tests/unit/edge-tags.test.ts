import { describe, expect, it } from 'vitest';
import { edgeTags, type EdgeFrame, type EdgeFriend, type EdgeTag } from '../../src/engine/edge-tags';
import { distanceText } from '../../src/gameplay/units';

// Friends off the minimap, tabbed outside its frame (specs/31-multiplayer.md#the-map).
/** A desktop minimap: 180 × 130 inside its panel, room above and right, a little below and left. */
const frame: EdgeFrame = {
  width: 194,
  height: 166,
  map: { left: 7, top: 7, width: 180, height: 130 },
  metersPerPixel: 3,
  room: { top: 300, right: 800, bottom: 20, left: 22 },
};
/** A phone's: shrunk, with hardly any room above or to the left. */
const small: EdgeFrame = {
  width: 126,
  height: 117,
  map: { left: 7, top: 7, width: 112, height: 81 },
  metersPerPixel: 4.8,
  room: { top: 9, right: 600, bottom: 25, left: 9 },
};
const me = { x: 1000, z: -500 };
/** Six pixels a character, near enough to the real font. */
const measure = (text: string) => text.length * 6;
const friend = (id: string, dx: number, dz: number, name = id, color = '#f2c230'): EdgeFriend => ({ id, name, color, x: me.x + dx, z: me.z + dz });
const tags = (friends: EdgeFriend[], f = frame) => edgeTags(me, friends, f, measure);
const one = (fr: EdgeFriend, f = frame) => tags([fr], f)[0];
const sideways = (t: EdgeTag) => t.side === 'left' || t.side === 'right';
/** The tab's length along its side, and where along the side it starts and ends, in reading order. */
const along = (t: EdgeTag, f = frame) => {
  if (t.side === 'left') return { start: f.height - t.top - t.height, end: f.height - t.top };
  return sideways(t) ? { start: t.top, end: t.top + t.height } : { start: t.left, end: t.left + t.width };
};
/** How much of `back`'s start, in reading order, shows before `front` covers it. */
const shown = (back: EdgeTag, front: EdgeTag) => {
  const b = along(back),
    f = along(front);
  if (back.side !== front.side || back.row !== front.row || f.end <= b.start || f.start >= b.end) return b.end - b.start;
  return Math.max(0, f.start - b.start);
};
const overlap = (a: EdgeTag, b: EdgeTag) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const middle = (t: EdgeTag) => ({ x: t.left + t.width / 2, y: t.top + t.height / 2 });
/** The stem's spot on the frame, from where the tab says its stem is. */
const stemSpot = (t: EdgeTag) => (sideways(t) ? t.top + t.stemAt : t.left + t.stemAt);

describe('edge tabs', () => {
  it('gives no tab to a friend whose dot is on the minimap', () => {
    // 80 px east is 10 px inside the right edge; 62 px north is 3 px from the top, within the 4 px margin.
    expect(tags([friend('near', 80 * 3, 0)])).toEqual([]);
    expect(tags([friend('here', 0, 0)])).toEqual([]);
    expect(tags([friend('edge', 0, -62 * 3)])).toHaveLength(1);
  });

  it('puts a friend due north, east, south or west outside the middle of that side', () => {
    const far = 3000;
    const n = one(friend('n', 0, -far)),
      e = one(friend('e', far, 0)),
      s = one(friend('s', 0, far)),
      w = one(friend('w', -far, 0));
    expect([n.side, e.side, s.side, w.side]).toEqual(['top', 'right', 'bottom', 'left']);
    // The minimap's middle is 7 + 90 across and 7 + 65 down, in the panel.
    expect(n.anchor).toEqual({ x: 97, y: 0 });
    expect(e.anchor).toEqual({ x: 194, y: 72 });
    expect(s.anchor).toEqual({ x: 97, y: 166 });
    expect(w.anchor).toEqual({ x: 0, y: 72 });
    expect(middle(n).x).toBeCloseTo(97);
    expect(middle(s).x).toBeCloseTo(97);
    expect(middle(e).y).toBeCloseTo(72);
    expect(middle(w).y).toBeCloseTo(72);
    // Above and below read across; the sides stand on end.
    expect([n.height, s.height, e.width, w.width]).toEqual([15, 15, 15, 15]);
    // Outside the frame, a 5 px stem away; below, 20 px of room leaves 4.
    expect(n.top + n.height).toBe(-5);
    expect(n.stem).toBe(5);
    expect(e.left).toBe(194 + 5);
    expect(w.left + w.width).toBe(-5);
    expect(s.top).toBe(166 + 4);
    expect(s.stem).toBe(4);
    for (const t of [n, e, s, w]) expect(stemSpot(t)).toBeCloseTo(sideways(t) ? t.anchor.y : t.anchor.x);
  });

  it('puts a friend off a corner on the side their line leaves by, near that corner', () => {
    const ne = one(friend('ne', 2000, -2000)),
      sw = one(friend('sw', -2000, 2000)),
      ene = one(friend('ene', 3000, -1000));
    // Corner-wise, the line leaves through the top (the minimap is wider than tall), 65 px right of the middle.
    expect(ne.side).toBe('top');
    expect(ne.anchor.x).toBeCloseTo(97 + 65);
    expect(ne.left + ne.width).toBeGreaterThan(97 + 65);
    expect(sw.side).toBe('bottom');
    expect(sw.anchor.x).toBeCloseTo(97 - 65);
    expect(sw.left).toBeLessThan(97 - 65);
    // Three times as far east as north: the right side, 30 px above the middle.
    expect(ene.side).toBe('right');
    expect(ene.anchor.y).toBeCloseTo(72 - 30);
  });

  it('keeps every tab over its stem and within its side, on a phone too', () => {
    const friends = [];
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      friends.push(friend('f' + k, Math.sin(a) * (5000 + k * 400), -Math.cos(a) * (5000 + k * 400), 'Somebody' + k));
    }
    friends.push(friend('long', 4000, 4000, 'A name much too long for any side of the map'));
    for (const f of [frame, small]) {
      const out = tags(friends, f);
      expect(out).toHaveLength(12);
      for (const t of out) {
        const span = sideways(t) ? f.height : f.width;
        const { start, end } = along(t, f);
        expect(start, t.text).toBeGreaterThanOrEqual(-1e-9);
        expect(end, t.text).toBeLessThanOrEqual(span + 1e-9);
        expect(t.stemAt, t.text).toBeGreaterThanOrEqual(6 - 1e-9);
        expect(t.stemAt, t.text).toBeLessThanOrEqual((sideways(t) ? t.height : t.width) - 6 + 1e-9);
        expect(stemSpot(t)).toBeCloseTo(sideways(t) ? t.anchor.y : t.anchor.x);
      }
      // Tabs on different sides never meet, and a tab behind never shows past the end of the one in front.
      for (const a of out)
        for (const b of out) {
          if (a === b || !overlap(a, b)) continue;
          expect(a.side, `${a.text} / ${b.text}`).toBe(b.side);
          const [back, front] = a.z < b.z ? [a, b] : [b, a];
          expect(along(back, f).end, `${back.text} behind ${front.text}`).toBeLessThanOrEqual(along(front, f).end + 1e-9);
        }
    }
  });

  it('moves the farther of two friends in one direction out a row, the nearer keeping the spot', () => {
    const alone = one(friend('near', 0, -3000));
    const out = tags([friend('far', 0, -6000), friend('near', 0, -3000)]);
    const near = out.find((t) => t.id === 'near')!,
      far = out.find((t) => t.id === 'far')!;
    expect(near).toEqual(alone);
    expect(near.row).toBe(0);
    expect(far.row).toBe(1);
    expect(far.top + far.height).toBe(near.top - 3);
    expect(far.stem).toBe(5 + 15 + 3);
    expect(far.anchor).toEqual(near.anchor);
    expect(overlap(near, far)).toBe(false);
    // Nearer the frame is in front: the farther tab's stem passes behind the nearer tab.
    expect(near.z).toBeGreaterThan(far.z);
  });

  it('overlaps two friends in one direction, both names showing, when a side has one row', () => {
    // Due west, where the left side has room for one row.
    const out = tags([friend('near', -3000, 0, 'Arthur'), friend('far', -6000, 0, 'Roman')]);
    const near = out.find((t) => t.id === 'near')!,
      far = out.find((t) => t.id === 'far')!;
    expect([near.row, far.row]).toEqual([0, 0]);
    expect(near.anchor).toEqual(far.anchor);
    expect(overlap(near, far)).toBe(true);
    // The farther comes first, reading upward, and tucks its end behind the nearer: its start, padding and name, shows.
    expect(along(far).start).toBeLessThan(along(near).start);
    expect(near.z).toBeGreaterThan(far.z);
    expect(shown(far, near)).toBeGreaterThanOrEqual(4 + measure('Roman'));
  });

  it('slides a friend a little along the side clear of a nearer one', () => {
    // On the top side, stems 60 px apart: 140 and 80 across the panel.
    const near = friend('near', 43 * 3 * 20, -65 * 3 * 20),
      far = friend('far', -17 * 3 * 40, -65 * 3 * 40);
    const out = tags([far, near]);
    const n = out.find((t) => t.id === 'near')!,
      f = out.find((t) => t.id === 'far')!;
    expect(n.anchor.x).toBeCloseTo(140);
    expect(f.anchor.x).toBeCloseTo(80);
    expect(middle(n).x).toBeCloseTo(140);
    expect([n.row, f.row]).toEqual([0, 0]);
    expect(overlap(n, f)).toBe(false);
    expect(middle(f).x).toBeLessThan(80);
  });

  it('overlaps three crowding one side evenly, each in front of the one before, names and stems showing', () => {
    // Stems at 40, 97 and 154 across the top; three 83 px tabs don't fit in 194.
    const out = tags([friend('c', 57 * 3 * 30, -65 * 3 * 30, 'Calvin'), friend('a', -57 * 3 * 20, -65 * 3 * 20, 'Arthur'), friend('b', 0, -65 * 3 * 25, 'Bertha')]);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => out.find((t) => t.id === id)!);
    expect([a.anchor.x, b.anchor.x, c.anchor.x].map(Math.round)).toEqual([40, 97, 154]);
    expect([a.row, b.row, c.row]).toEqual([0, 0, 0]);
    expect([a.width, b.width, c.width]).toEqual([83, 83, 83]);
    expect(overlap(a, b)).toBe(true);
    expect(overlap(b, c)).toBe(true);
    expect(b.z).toBeGreaterThan(a.z);
    expect(c.z).toBeGreaterThan(b.z);
    // Evenly: (3 × 83 - 194) / 2 each.
    expect(a.left + a.width - b.left).toBeCloseTo(27.5);
    expect(b.left + b.width - c.left).toBeCloseTo(27.5);
    for (const [back, front] of [
      [a, b],
      [b, c],
    ]) {
      expect(shown(back, front)).toBeGreaterThanOrEqual(4 + measure(back.name));
      expect(back.stemAt + 3).toBeLessThanOrEqual(shown(back, front));
    }
  });

  it('puts friends in one spot, such as a car’s driver and passengers, in one tab', () => {
    const out = tags([
      friend('roman', -15110, 0, 'Roman', '#e56fb5'),
      friend('arthur', -15100, 0, 'Arthur', '#4fb3e5'),
      friend('calvin', -15105, 0, 'Calvin', '#7ad36b'),
      friend('beyond', -19000, 0, 'Beyond'),
    ]);
    expect(out).toHaveLength(2);
    const car = out.find((t) => t.id === 'arthur')!;
    expect(car.ids).toEqual(['arthur', 'calvin', 'roman']);
    expect(car.name).toBe('Arthur +2');
    expect(car.distance).toBe(distanceText(15100));
    expect(car.text).toBe(`Arthur +2 ${distanceText(15100)}`);
    expect(car.colors).toEqual(['#4fb3e5', '#7ad36b', '#e56fb5']);
    // Farther the same way is a tab of its own.
    expect(out.find((t) => t.id === 'beyond')!.ids).toEqual(['beyond']);
  });

  it('lays tabs over the frame where there is no room outside it', () => {
    const w = one(friend('w', -3000, 0), small),
      n = one(friend('n', 0, -3000), small);
    // 9 px of room: an 8 px rim outside the frame, the rest over it, and no stem.
    expect(w.left).toBe(-8);
    expect(w.stem).toBe(0);
    expect(n.top).toBe(-8);
    expect(n.stem).toBe(0);
    const none = one(friend('w', -3000, 0), { ...small, room: { ...small.room, left: 0 } });
    expect(none.left).toBe(0);
  });

  const goal = (dx: number, dz: number): EdgeFriend => ({ ...friend('goal', dx, dz, '★', '#ffd23a'), goal: true });

  it('gives the objective a tab of its own that keeps its spot, whoever is nearer', () => {
    const alone = one(goal(0, -3000));
    expect(alone.goal).toBe(true);
    expect(alone.text).toBe(`★ ${distanceText(3000)}`);
    const out = tags([friend('near', -60, -900, 'Nearer'), goal(0, -3000), friend('same', 0, -3000, 'Same')]);
    expect(out.map((t) => t.ids).sort()).toEqual([['goal'], ['near'], ['same']]);
    const t = out.find((o) => o.goal)!;
    expect(t.row).toBe(0);
    expect(middle(t).x).toBeCloseTo(middle(alone).x);
    expect(out.filter((o) => o.goal)).toHaveLength(1);
    // None once it's on the minimap, as for a friend.
    expect(tags([goal(0, -30)])).toEqual([]);
  });

  it("lies on the map's bottom edge, off the forecast and the place, where there is no room below", () => {
    const tight = { ...small, room: { ...small.room, bottom: 6 } };
    for (const dx of [-3000, 0, 3000]) {
      const t = one(goal(dx, 9000), tight);
      expect(t.side).toBe('bottom');
      expect(t.top + t.height).toBe(tight.map.top + tight.map.height);
      expect(t.stem).toBe(0);
      expect(stemSpot(t)).toBeCloseTo(t.anchor.x);
    }
    // One to the side keeps off it.
    const both = tags([goal(0, 9000), friend('w', -3000, 1500, 'Mom')], tight);
    expect(overlap(both[0], both[1])).toBe(false);
    // With nobody below, the sides have their whole length.
    expect(one(friend('w', -3000, 0, 'Bartholomew'), tight).height).toBeGreaterThan(80);
  });

  it('cuts a long name short at 84 pixels', () => {
    const t = one(friend('long', 0, -3000, 'Bartholomew the Great'));
    expect(t.name).toBe('Bartholomew the Great');
    expect(t.width).toBe(4 + 84 + 3 + measure(distanceText(3000)) + 4);
  });

  it('reads name and distance across the ground, in the game’s units, edged in their color', () => {
    const t = one({ id: 'm', name: 'Mom', color: '#e56fb5', x: me.x + 600, z: me.z - 800 });
    expect(t.ids).toEqual(['m']);
    expect(t.name).toBe('Mom');
    expect(t.distance).toBe(distanceText(1000));
    expect(t.text).toBe(`Mom ${distanceText(1000)}`);
    expect(t.colors).toEqual(['#e56fb5']);
    // Padding, name, a gap and the distance.
    expect(t.width).toBe(4 + measure('Mom') + 3 + measure(distanceText(1000)) + 4);
    expect(t.height).toBe(15);
  });
});
