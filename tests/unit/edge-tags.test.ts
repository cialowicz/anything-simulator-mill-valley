import { describe, expect, it } from 'vitest';
import { edgeTags, type EdgeFriend, type EdgeTag } from '../../src/engine/edge-tags';
import { distanceText } from '../../src/gameplay/units';

// Friends off the minimap, tagged on its edge (specs/31-multiplayer.md#the-map).
const view = { width: 180, height: 130, metersPerPixel: 3 };
const me = { x: 1000, z: -500 };
const row = 14;
/** Six pixels a character and 10 of padding, near enough to the real font. */
const measure = (text: string) => text.length * 6 + 10;
const friend = (id: string, dx: number, dz: number, name = id): EdgeFriend => ({ id, name, color: '#f2c230', x: me.x + dx, z: me.z + dz });
const tags = (friends: EdgeFriend[], v = view) => edgeTags(me, friends, v, measure, row);
const inside = (t: EdgeTag, v = view) => t.left >= 0 && t.top >= 0 && t.left + t.width <= v.width + 1e-9 && t.top + t.height <= v.height + 1e-9;
const overlap = (a: EdgeTag, b: EdgeTag) => a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
const middle = (t: EdgeTag) => ({ x: t.left + t.width / 2, y: t.top + t.height / 2 });

describe('edge tags', () => {
  it('gives no tag to a friend whose dot is on the minimap', () => {
    // 80 px east is 10 px inside the right edge; 62 px north is 3 px from the top, within the 4 px margin.
    expect(tags([friend('near', 80 * 3, 0)])).toEqual([]);
    expect(tags([friend('here', 0, 0)])).toEqual([]);
    expect(tags([friend('edge', 0, -62 * 3)])).toHaveLength(1);
  });

  it('puts a friend due north, east, south or west on the middle of that edge', () => {
    const far = 3000;
    const [n] = tags([friend('n', 0, -far)]),
      [e] = tags([friend('e', far, 0)]),
      [s] = tags([friend('s', 0, far)]),
      [w] = tags([friend('w', -far, 0)]);
    expect(n.top).toBe(0);
    expect(middle(n).x).toBeCloseTo(90);
    expect(e.left + e.width).toBeCloseTo(180);
    expect(middle(e).y).toBeCloseTo(65);
    expect(s.top + s.height).toBeCloseTo(130);
    expect(middle(s).x).toBeCloseTo(90);
    expect(w.left).toBe(0);
    expect(middle(w).y).toBeCloseTo(65);
    expect([n.arrow, e.arrow, s.arrow, w.arrow]).toEqual(['↑', '→', '↓', '←']);
  });

  it('puts a friend off a corner near that corner, pointing at them', () => {
    const [ne] = tags([friend('ne', 2000, -2000)]),
      [sw] = tags([friend('sw', -2000, 2000)]);
    expect(ne.arrow).toBe('↗');
    expect(ne.left + ne.width).toBeCloseTo(180);
    expect(ne.top).toBe(0);
    expect(sw.arrow).toBe('↙');
    expect(sw.left).toBe(0);
    expect(sw.top + sw.height).toBeCloseTo(130);
  });

  it('keeps every tag inside the minimap, a small one included', () => {
    const small = { width: 112, height: 81, metersPerPixel: 4.8 };
    const friends = [];
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      friends.push(friend('f' + k, Math.sin(a) * 5000, -Math.cos(a) * 5000, 'Somebody' + k));
    }
    friends.push(friend('long', 4000, 4000, 'Sixteen letters!'));
    for (const v of [view, small]) {
      const out = tags(friends, v);
      expect(out).toHaveLength(12);
      for (const t of out) expect(inside(t, v), `${t.text} at ${t.left}, ${t.top}`).toBe(true);
    }
  });

  it('moves apart two friends in the same direction, the nearer keeping the spot', () => {
    for (const [dx, dz] of [
      [3000, 0],
      [0, -3000],
      [2000, 2000],
    ]) {
      const alone = tags([friend('near', dx, dz)])[0];
      const out = tags([friend('far', dx * 2, dz * 2), friend('near', dx, dz)]);
      expect(out).toHaveLength(2);
      const near = out.find((t) => t.id === 'near')!,
        far = out.find((t) => t.id === 'far')!;
      expect(overlap(near, far)).toBe(false);
      expect({ left: near.left, top: near.top }).toEqual({ left: alone.left, top: alone.top });
      expect(inside(far)).toBe(true);
    }
  });

  it('reads arrow, name and distance across the ground, in the game’s units, underlined in their color', () => {
    const [t] = tags([{ id: 'm', name: 'Mom', color: '#e56fb5', x: me.x + 600, z: me.z - 800 }]);
    expect(t.name).toBe('Mom');
    expect(t.distance).toBe(distanceText(1000));
    expect(t.text).toBe(`↗ Mom ${distanceText(1000)}`);
    expect(t.color).toBe('#e56fb5');
    expect(t.width).toBe(measure(t.text));
    expect(t.height).toBe(row);
  });
});
