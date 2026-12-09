import { describe, expect, it } from 'vitest';
import { heroHQInterior, heroHQLegs, heroHQMesh, heroHQModel, heroHQRules, runwayDeck, toSite } from '../../src/world/hero-hq';

// The model in its own site frame (x east, z south, y above the plaza), on flat ground.
const flat = () => 0;
const r = heroHQRules;

describe('Hero Headquarters heights (specs/53-hero-headquarters.md#the-tower)', () => {
  it('is 1,750 ft from the plaza to the spire tip, with the collar a third and the launch platform two-thirds up', () => {
    expect(r.height).toBeCloseTo(533.4, 1);
    expect(r.collar).toBeCloseTo(r.height / 3, 0);
    expect(r.launch).toBeCloseTo(355.6, 1);
    expect(r.deck).toBeLessThan(r.observation);
    expect(r.observation).toBeLessThan(r.roof);
    expect(r.roof).toBeLessThan(r.height);
  });

  it('draws up to the spire tip and no higher', () => {
    const b = heroHQMesh(flat).bounds();
    expect(b.max[1]).toBeGreaterThan(r.height - 0.1);
    expect(b.max[1]).toBeLessThan(r.height + 0.1);
  });

  it('keeps the exterior within its triangle budget', () => {
    expect(heroHQMesh(flat).triangleCount).toBeLessThanOrEqual(14_000);
  });

  it('keeps the inside (lobby, garage, lounge) within its triangle budget', () => {
    expect(heroHQInterior().triangleCount).toBeLessThanOrEqual(10_000);
  });
});

describe('the legs', () => {
  const legs = heroHQLegs(flat);
  // Which side of the runway's line (through the axis at its bearing) a point is on.
  const side = (p: { x: number; z: number }) => {
    const b = (r.runwayBearing * Math.PI) / 180;
    const ux = Math.sin(b),
      uz = -Math.cos(b);
    return Math.sign(ux * p.z - uz * p.x);
  };

  it('are eight, four either side of the runway line', () => {
    expect(legs).toHaveLength(8);
    const sides = legs.map((l) => side({ x: l.foot[0], z: l.foot[2] }));
    expect(sides.filter((s) => s > 0)).toHaveLength(4);
    expect(sides.filter((s) => s < 0)).toHaveLength(4);
  });

  it('each spring from the collar, rise to a knee above it and come down to a footing 125–170 m out', () => {
    for (const leg of legs) {
      expect(leg.path[0][1]).toBeCloseTo(r.collar, 0);
      expect(leg.knee[1]).toBeGreaterThan(r.collar + 20);
      const out = Math.hypot(leg.foot[0], leg.foot[2]);
      expect(out).toBeGreaterThanOrEqual(125);
      expect(out).toBeLessThanOrEqual(170);
      expect(leg.foot[1]).toBeCloseTo(0, 5);
    }
  });

  it('stand on the ground they are given', () => {
    const hill = (x: number, z: number) => 0.1 * x - 0.05 * z;
    for (const leg of heroHQLegs(hill)) expect(leg.foot[1]).toBeCloseTo(hill(leg.foot[0], leg.foot[2]), 5);
  });

  // A steep, uneven site: 40 m from the low side to the high side, as around the real knoll.
  const knoll = (x: number, z: number) => 0.14 * x + 0.05 * z + 6 * Math.sin(x / 40);
  const length = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

  it('are all the same leg: every segment the same length on uneven ground', () => {
    const steep = heroHQLegs(knoll, null);
    const segments = (l: (typeof steep)[0]) => l.path.slice(1).map((p, i) => length(p, l.path[i]));
    const first = segments(steep[0]);
    for (const leg of [...steep, ...legs]) segments(leg).forEach((s, i) => expect(s).toBeCloseTo(first[i], 2));
  });

  it('stand where the site layout places them, turned off their nominal bearing and moved in or out', () => {
    const placements = r.legs.bearings.map((b, i) => ({ bearing: b + (i % 2 ? 8 : -6), out: 130 + i * 5 }));
    heroHQLegs(knoll, placements).forEach((leg, i) => {
      const { bearing, out } = placements[i];
      expect(leg.bearing).toBe(bearing);
      expect(Math.hypot(leg.foot[0], leg.foot[2])).toBeCloseTo(out, 3);
      expect((Math.atan2(leg.foot[0], -leg.foot[2]) * 180) / Math.PI + 360).toBeCloseTo(bearing + 360 * (bearing < 180 ? 1 : 0), 3);
    });
  });

  it('look like a spider: each knee stands well above and beyond its hip', () => {
    for (const leg of heroHQLegs(knoll)) {
      const out = (p: number[]) => Math.hypot(p[0], p[2]);
      expect(leg.knee[1] - leg.path[1][1]).toBeGreaterThan(35);
      expect(out(leg.knee) - out(leg.path[1])).toBeGreaterThan(40);
    }
  });

  it('leave the elevator tube clear: at least 1 m between it and the truss of every leg', () => {
    const tube = toSite([r.elevator.x, 0, r.elevator.z]);
    for (const leg of heroHQLegs(knoll)) {
      let nearest = Infinity;
      for (let i = 1; i < leg.path.length; i++) {
        const [a, b] = [leg.path[i - 1], leg.path[i]];
        for (let s = 0; s <= 1; s += 0.01) {
          const x = a[0] + (b[0] - a[0]) * s,
            z = a[2] + (b[2] - a[2]) * s;
          nearest = Math.min(nearest, Math.hypot(x - tube[0], z - tube[2]));
        }
      }
      expect(nearest - r.legs.depth / 2 - r.elevator.radius).toBeGreaterThan(1);
    }
  });

  it('pivot to reach their ground: the higher the footing, the more the knee bends', () => {
    const steep = heroHQLegs(knoll, null);
    for (const leg of steep) {
      expect(leg.foot[1]).toBeCloseTo(knoll(leg.foot[0], leg.foot[2]), 5);
      expect(leg.knee[1]).toBeGreaterThan(r.collar + 20);
      const out = Math.hypot(leg.foot[0], leg.foot[2]);
      expect(out).toBeGreaterThanOrEqual(125);
      expect(out).toBeLessThanOrEqual(170);
    }
    // The knee's angle between hip and footing: smaller is more bent.
    const bend = (l: (typeof steep)[0]) => {
      const [hip, knee, foot] = [l.path[1], l.knee, l.path[l.path.length - 1]];
      const a = [hip[0] - knee[0], hip[1] - knee[1], hip[2] - knee[2]],
        b = [foot[0] - knee[0], foot[1] - knee[1], foot[2] - knee[2]];
      return Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)));
    };
    const byHeight = [...steep].sort((a, b) => a.foot[1] - b.foot[1]);
    expect(byHeight[7].foot[1] - byHeight[0].foot[1]).toBeGreaterThan(30);
    for (let i = 1; i < 8; i++) expect(bend(byHeight[i])).toBeLessThan(bend(byHeight[i - 1]) + 1e-9);
    // Visibly so: the highest and lowest knees differ by over 5°.
    expect(bend(byHeight[0]) - bend(byHeight[7])).toBeGreaterThan((5 * Math.PI) / 180);
  });
});

describe('the runway (specs/53-hero-headquarters.md#aircraft-level-440-m)', () => {
  it('is level from its start through the arch, then slopes down 8° to end in open air', () => {
    expect(runwayDeck(r.runway.start)).toBeCloseTo(r.deck, 5);
    expect(runwayDeck(0)).toBeCloseTo(r.deck, 5);
    expect(runwayDeck(r.runway.level)).toBeCloseTo(r.deck, 5);
    const end = r.runway.level + r.runway.ramp;
    expect(runwayDeck(end)).toBeCloseTo(r.deck - r.runway.ramp * Math.tan((8 * Math.PI) / 180), 3);
    expect(runwayDeck(end + 1)).toBeNull();
    expect(runwayDeck(r.runway.start - 1)).toBeNull();
  });

  it('runs through an arch at least 32 m wide and 12 m high with nothing drawn in it', () => {
    const m = heroHQMesh(flat);
    const P = m.positions;
    const half = r.arch.width / 2;
    let inside = 0;
    for (let t = 0; t < P.length; t += 9) {
      // Each triangle's corners and middle, in the runway's frame.
      const pts = [0, 3, 6].map((o) => [P[t + o], P[t + o + 1], P[t + o + 2]]);
      pts.push([0, 1, 2].map((k) => (pts[0][k] + pts[1][k] + pts[2][k]) / 3));
      for (const [x, y, z] of pts) {
        const b = (r.runwayBearing * Math.PI) / 180;
        // Undo toSite: along the bearing, and across to its left (north-east).
        const along = x * Math.sin(b) - z * Math.cos(b);
        const across = x * Math.cos(b) + z * Math.sin(b);
        if (Math.abs(across) < half - 0.6 && y > r.deck + 0.6 && y < r.deck + r.arch.clear - 0.1 && Math.abs(along) < 9) inside++;
      }
    }
    expect(r.arch.width).toBeGreaterThanOrEqual(32);
    expect(r.arch.clear).toBeGreaterThanOrEqual(12);
    expect(inside, 'points drawn inside the arch').toBe(0);
  });

  it('maps the runway frame onto the site at its bearing', () => {
    const [x, , z] = toSite([0, 0, 100]);
    const bearing = (Math.atan2(x, -z) * 180) / Math.PI;
    expect(bearing).toBeCloseTo(r.runwayBearing, 5);
    const [nx, , nz] = toSite([10, 0, 0]);
    expect((Math.atan2(nx, -nz) * 180) / Math.PI).toBeCloseTo(r.runwayBearing - 90, 5);
  });
});

describe('the panes', () => {
  it('stand where their decks are: the glass on the apron parapet meets its far corner on the site', () => {
    const { glass } = heroHQModel(flat);
    const corner = toSite([r.apron.x[0], r.deck, r.apron.z[0]]);
    const P = glass.positions;
    let nearest = Infinity;
    for (let i = 0; i < P.length; i += 3) nearest = Math.min(nearest, Math.hypot(P[i] - corner[0], P[i + 1] - corner[1], P[i + 2] - corner[2]));
    expect(nearest).toBeLessThan(0.5);
  });
});
