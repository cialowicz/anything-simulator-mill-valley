// What the shared town costs on the wire (docs/object-model-inventory.md#measured-on-the-wire):
// the object model's added state stays within its budget.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MapJson } from '../../src/world/map';
import { TownHost } from '../../src/net/town-host';
import { fitPose, outboxRules } from '../../src/net/outbox';
import type { FootPose, RidePose } from '../../src/net/presence';
import { readTerrain } from './map-files';

const json = JSON.parse(readFileSync('public/data/mill-valley.json', 'utf8')) as MapJson;
const bin = readTerrain();
const foot = (x: number, z: number, y = 0): FootPose => ({ k: 'foot', x, y, z, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null });

describe('the wire', () => {
  it('keeps a busy downtown snapshot within 24 KB: 10% over its size before the object model (21.3 KB), and room for a knocked-down person', () => {
    const h = TownHost.fromMap(json, bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    const streets = h.world.edges.map((e) => e.points[e.points.length >> 1]).sort((a, b) => Math.hypot(a.x, a.z) - Math.hypot(b.x, b.z));
    // Two players, as measured then: Sam downtown and Leo a street 300 m off.
    const a = streets[0],
      b = streets.find((p) => Math.hypot(p.x - a.x, p.z - a.z) > 300)!;
    const sam = foot(a.x, a.z, h.world.ground(a.x, a.z, 500).y),
      leo = foot(b.x, b.z, h.world.ground(b.x, b.z, 500).y);
    let now = 0;
    let largest = 0;
    for (let t = 0; t < 40; t += 1 / 30) {
      now += 1 / 30;
      h.pose('sam', sam, now);
      h.pose('leo', leo, now);
      h.step(1 / 30, now);
      if (t > 30) largest = Math.max(largest, JSON.stringify({ t: 'town', time: now, s: h.snapshot('sam') }).length);
    }
    expect(largest).toBeGreaterThan(15_000);
    // 10% over the 21.3 KB before the object model, plus one knocked-down person's rag-doll pose
    // (about 420 B): traffic sometimes knocks someone down in the measured window.
    expect(largest).toBeLessThan(24_000);
  }, 300_000);

  it('keeps a pose with four chase cars and a burst of shots under the 4 KB limit', () => {
    const ride: RidePose = { k: 'ride', model: 'police', vid: 'police-chase-12', paint: 0x123456, x: 1234.56, y: 12.34, z: -2345.67, q: [0.1234, 0.5678, 0.0123, 0.8123], yaw: 1.234, speed: 23.45, steer: 0.12, siren: true, ramp: 0, th: 0.8, cd: 54, fi: 1, dn: 3 } as RidePose;
    const shot = { k: 'shot' as const, w: 'pistol' as const, f: [1234.5, 12.3, -2345.6] as [number, number, number], t: [1300.2, 12.1, -2400.9] as [number, number, number], h: 'car' };
    const size = JSON.stringify({ t: 'pose', ...fitPose(ride, [shot, shot, shot, shot], [], [ride, ride, ride, ride]) }).length;
    expect(size).toBeLessThan(outboxRules.maxBytes);
    expect(JSON.stringify({ t: 'pose', ...fitPose(foot(1234.5, -2345.6), [], [], []) }).length).toBeLessThan(250);
  });
});
