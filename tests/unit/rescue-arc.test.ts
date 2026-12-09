// The rescue launch's computed arc (specs/57-rescues.md#the-rescue-launch): it leaves along the
// platform's heading at 30° up, climbs, and comes down slowing to the drop point at its set speed
// and angle, in 20 s plus 2 s a km.
import { describe, expect, it } from 'vitest';
import { rescueArc, rescueArcRules as R, dropPoint } from '../../src/gameplay/rescue-arc';

const start = { x: 0, y: 585, z: 0 };
const heading = { x: Math.sin((152 * Math.PI) / 180), z: -Math.cos((152 * Math.PI) / 180) };

function arcTo(dx: number, dz: number, y = 10) {
  const landing = { x: dx, y, z: dz };
  const drop = dropPoint(start, landing);
  return { landing, drop, arc: rescueArc(start, heading, drop, { speed: R.drop.speed, angle: R.drop.angle }) };
}

describe('the rescue launch’s arc', () => {
  it('puts the drop point 300 m over the landing spot and 80 m short of it', () => {
    const { landing, drop } = arcTo(6000, 9000);
    expect(drop.y).toBeCloseTo(landing.y + R.drop.above, 6);
    expect(Math.hypot(drop.x - landing.x, drop.z - landing.z)).toBeCloseTo(R.drop.short, 6);
    // Short of it along the way from the platform.
    expect(Math.hypot(drop.x - start.x, drop.z - start.z)).toBeLessThan(Math.hypot(landing.x - start.x, landing.z - start.z));
  });

  it.each([
    ['downtown, 9.5 km', 6000, 7400],
    ['Sausalito, 17 km', 11500, 12600],
    ['Stinson, 8 km', -3300, 7300],
    ['close by, 1.5 km', 800, 1300],
  ])('to %s: 20 s + 2 s a km, reaching the drop point at 30 m/s heading 40° down', (_, dx, dz) => {
    const { drop, arc } = arcTo(dx, dz);
    const km = Math.hypot(drop.x - start.x, drop.z - start.z) / 1000;
    expect(arc.duration).toBeCloseTo(R.base + R.perKm * km, 6);
    const end = arc.at(arc.duration);
    expect(Math.hypot(end.x - drop.x, end.y - drop.y, end.z - drop.z)).toBeLessThan(0.01);
    const speed = Math.hypot(end.vx, end.vy, end.vz);
    expect(speed).toBeCloseTo(R.drop.speed, 1);
    const down = (Math.atan2(-end.vy, Math.hypot(end.vx, end.vz)) * 180) / Math.PI;
    expect(down).toBeCloseTo(R.drop.angle, 1);
    // Out along the platform's heading, 30° up.
    const s = arc.at(0);
    expect(Math.hypot(s.x - start.x, s.y - start.y, s.z - start.z)).toBeLessThan(0.01);
    const h = Math.hypot(s.vx, s.vz);
    expect((s.vx * heading.x + s.vz * heading.z) / h).toBeGreaterThan(0.9999);
    expect((Math.atan2(s.vy, h) * 180) / Math.PI).toBeCloseTo(R.pitch, 1);
  });

  it('climbs at least 300 m over the higher end, and about a sixth of the way far off', () => {
    for (const [dx, dz] of [[800, 1300], [6000, 7400], [11500, 12600]]) {
      const { drop, arc } = arcTo(dx, dz);
      let top = -Infinity;
      for (let t = 0; t <= arc.duration; t += 0.25) top = Math.max(top, arc.at(t).y);
      const climb = top - Math.max(start.y, drop.y);
      const km = Math.hypot(drop.x - start.x, drop.z - start.z) / 1000;
      expect(climb).toBeGreaterThanOrEqual(R.minClimb - 1);
      if (km > 5) expect(climb / (km * 1000)).toBeGreaterThan(0.12);
    }
  });

  it('moves smoothly: no step jumps, and the speed only ever eases off toward the end', () => {
    const { arc } = arcTo(6000, 7400);
    let last = arc.at(0);
    for (let t = 1 / 60; t <= arc.duration; t += 1 / 60) {
      const p = arc.at(t);
      const moved = Math.hypot(p.x - last.x, p.y - last.y, p.z - last.z);
      const v = Math.hypot(p.vx, p.vy, p.vz);
      // The step taken matches the velocity given.
      expect(Math.abs(moved * 60 - v)).toBeLessThan(Math.max(2, v * 0.02));
      last = p;
    }
    const v = (t: number) => {
      const p = arc.at(t);
      return Math.hypot(p.vx, p.vy, p.vz);
    };
    expect(v(arc.duration * 0.95)).toBeGreaterThan(v(arc.duration));
  });
});
