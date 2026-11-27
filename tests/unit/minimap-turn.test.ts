// The minimap turns with you, heading up (specs/13-navigation.md#on-screen).
import { describe, expect, it } from 'vitest';
import { headingUp, northMarker, turnAround } from '../../src/engine/minimap-turn';
import { edgeTags, type EdgeFrame } from '../../src/engine/edge-tags';

/** Headings as the game measures them: 0 faces north (−z), positive turns left. */
const north = 0,
  east = -Math.PI / 2,
  south = Math.PI,
  west = Math.PI / 2;
const ahead = (yaw: number, d: number) => ({ dx: -Math.sin(yaw) * d, dz: -Math.cos(yaw) * d });

describe('the heading-up minimap', () => {
  it.each([
    ['north', north],
    ['east', east],
    ['south', south],
    ['west', west],
    ['north-north-west', 0.4],
  ])('puts the way you head, %s, straight up', (_, yaw) => {
    const { dx, dz } = ahead(yaw, 50);
    const p = headingUp(dx, dz, yaw);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(-50, 6);
    // And what's on your right, on the right.
    const r = headingUp(Math.cos(yaw) * 20, -Math.sin(yaw) * 20, yaw);
    expect(r.x).toBeCloseTo(20, 6);
    expect(r.y).toBeCloseTo(0, 6);
  });

  it('keeps north up while you head north', () => {
    expect(headingUp(30, -40, north)).toEqual({ x: 30, y: -40 });
  });

  it.each([
    ['north', north, { x: 90, y: 10 }],
    ['east', east, { x: 10, y: 65 }],
    ['south', south, { x: 90, y: 120 }],
    ['west', west, { x: 170, y: 65 }],
  ])('rides the N round the rim inside the edge: heading %s', (_, yaw, at) => {
    const n = northMarker(yaw, 180, 130, 10);
    expect(n.x).toBeCloseTo(at.x, 6);
    expect(n.y).toBeCloseTo(at.y, 6);
  });

  it('keeps the N inside the edge at any heading', () => {
    for (let yaw = -Math.PI; yaw <= Math.PI; yaw += 0.05) {
      const n = northMarker(yaw, 180, 130, 10);
      expect(n.x).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(n.x).toBeLessThanOrEqual(170 + 1e-9);
      expect(n.y).toBeGreaterThanOrEqual(10 - 1e-9);
      expect(n.y).toBeLessThanOrEqual(120 + 1e-9);
      // On the rim: touching one side's inset line.
      expect(Math.min(Math.abs(n.x - 10), Math.abs(n.x - 170), Math.abs(n.y - 10), Math.abs(n.y - 120))).toBeLessThan(1e-6);
    }
  });

  it("tabs a friend far ahead on the minimap's top edge, whichever way you face", () => {
    const frame: EdgeFrame = {
      width: 200,
      height: 150,
      map: { left: 10, top: 10, width: 180, height: 130 },
      metersPerPixel: 1,
      room: { top: 60, right: 60, bottom: 60, left: 60 },
    };
    const me = { x: 1000, z: -500 };
    for (const yaw of [north, east, south, west, 2.2]) {
      const { dx, dz } = ahead(yaw, 400);
      const friends = turnAround(me, [{ id: 'f', name: 'Mom', color: '#f00', x: me.x + dx, z: me.z + dz }], yaw);
      const tags = edgeTags(me, friends, frame, (t) => t.length * 6);
      expect(tags).toHaveLength(1);
      expect(tags[0].side).toBe('top');
      expect(tags[0].anchor.x).toBeCloseTo(100, 0);
      expect(tags[0].distance).toMatch(/mi|ft/);
    }
  });
});
