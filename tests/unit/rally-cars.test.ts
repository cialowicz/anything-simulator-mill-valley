// The GRP-B and WR-C rally cars (specs/86-rally-cars.md).
import { describe, expect, it } from 'vitest';
import { engineForStyle, Gearbox } from '../../src/audio/mix';
import { toughnessOf } from '../../src/gameplay/explosions';
import { driveAs } from '../../src/gameplay/driving-model';
import { specs, type CarSpec } from '../../src/gameplay/vehicles';
import { carSections, sanitizeCar } from '../../src/gameplay/your-car';
import { Car } from '../../src/physics/car';
import { V3 } from '../../src/physics/math';
import { flatWorld, type Surface } from '../../src/physics/world';
import { exhaustTips } from '../../src/world/models/rally-cars';
import { carModel, closeRoadWheel } from '../../src/world/models/vehicles';
import type { MeshData } from '../../src/world/lowpoly';

const mph = 0.44704, dt = 1 / 120;
const both = ['grpb', 'wrc'] as const;
const spec = (id: 'grpb' | 'wrc' | 'sport' | 'rs6' | 'rstron') => specs[id] as CarSpec;

function drive(id: Parameters<typeof spec>[0], surface: Surface = 'pavement', speed = 0) {
  const car = new Car(spec(id)), world = flatWorld({ surface });
  driveAs(car, 'default');
  car.driven = car.controls.player = true;
  car.place(world, 0, 0, 0);
  car.body.wake();
  car.body.velocity = new V3(0, 0, -speed);
  const run = (seconds: number, keys: Partial<Car['controls']>) => {
    car.controls = { throttle: 0, brake: 0, steer: 0, handbrake: false, player: true, playerKeys: true, ...keys };
    for (let i = 0; i < Math.round(seconds / dt); i++) car.step(dt, world);
  };
  return { car, run };
}

/** The nose's angle to the way it's going, rad. */
const slip = ({ body }: Car) => {
  const a = body.yaw - Math.atan2(-body.velocity.x, -body.velocity.z);
  return Math.abs(Math.atan2(Math.sin(a), Math.cos(a)));
};

/** Seconds from rest to 60 mph. */
const sixty = (id: Parameters<typeof spec>[0]) => {
  const { car, run } = drive(id);
  let t = 0;
  for (; t < 15 && car.speed < 60 * mph; t += dt) run(dt, { throttle: 1 });
  return t;
};

describe('how they drive', () => {
  it('launch hardest of all, the GRP-B ahead of the RS Tron and the WR-C just behind it', () => {
    const b = sixty('grpb'), c = sixty('wrc');
    expect(b).toBeGreaterThan(2.7);
    expect(b).toBeLessThan(3.1);
    expect(b).toBeLessThan(sixty('rstron'));
    expect(c).toBeGreaterThan(3.1);
    expect(c).toBeLessThan(3.6);
    expect(c).toBeLessThan(sixty('sport'));
  });

  it('stand high on long, firm suspension, and are the RS Wagon’s and sports car’s size or smaller', () => {
    for (const id of both) {
      const s = spec(id);
      expect(s.drive).toBe('all');
      expect(s.seats).toBe(2);
      expect(s.clearance).toBeGreaterThan(spec('sport').clearance + 0.05);
      expect(s.travel).toBeGreaterThanOrEqual(2 * spec('sport').travel);
      expect(s.travel).toBeLessThan(spec('rstron').travel);
      expect(s.springHz).toBeGreaterThan(1.5);
      expect(s.length).toBeLessThan(spec('sport').length);
    }
    expect(spec('grpb').wheelbase).toBeLessThan(spec('wrc').wheelbase);
    expect(spec('grpb').power / spec('grpb').mass).toBeGreaterThan(1.5 * (spec('wrc').power / spec('wrc').mass));
  });

  it.each(both)('the %s lands off a crest and settles within a second', (id) => {
    const { car, run } = drive(id, 'dirt', 25);
    run(0.3, { throttle: 0.3 });
    const rest = car.body.position.y;
    car.body.position = car.body.position.add(new V3(0, 0.8, 0));
    run(0.1, { throttle: 0.3 });
    expect(car.wheels.some((w) => w.contact)).toBe(false);
    run(0.3 + 1, { throttle: 0.3 });
    let high = -Infinity, low = Infinity;
    for (let i = 0; i < 60; i++) {
      run(dt, { throttle: 0.3 });
      expect(car.wheels.every((w) => w.contact)).toBe(true);
      high = Math.max(high, car.body.position.y);
      low = Math.min(low, car.body.position.y);
    }
    expect(high - low).toBeLessThan(0.04);
    expect(Math.abs(car.body.position.y - rest)).toBeLessThan(0.06);
    expect(car.body.up.y).toBeGreaterThan(0.99);
  });

  it('corner on dirt far harder than the sports car, the GRP-B as hard as the RS Tron', () => {
    const turned = (id: Parameters<typeof spec>[0]) => {
      const { car, run } = drive(id, 'dirt', 20);
      run(1, { throttle: 0.5, steer: 1 });
      let turn = 0;
      for (let i = 0; i < 120; i++) {
        run(dt, { throttle: 0.5, steer: 1 });
        turn += Math.abs(car.pathRate) * dt * car.body.velocity.length();
      }
      return turn;
    };
    const [b, c, sport, tron] = [turned('grpb'), turned('wrc'), turned('sport'), turned('rstron')];
    expect(b).toBeGreaterThan(sport * 1.25);
    expect(c).toBeGreaterThan(sport * 1.2);
    expect(b).toBeGreaterThan(c);
    expect(Math.abs(b / tron - 1)).toBeLessThan(0.05);
  });

  it.each(both)('a flick swings the %s wide on dirt, and it straightens up again', (id) => {
    const slide = (throttle: number) => {
      const { car, run } = drive(id, 'dirt', 20);
      run(0.35, { steer: -1, throttle: 0.4 });
      let most = 0;
      for (let i = 0; i < 100; i++) {
        run(dt, { steer: 1, throttle: i < 30 ? 0 : throttle });
        most = Math.max(most, slip(car));
      }
      const wide = most;
      run(1.6, { steer: 0, throttle: 0.5 });
      return { wide, after: slip(car), up: car.body.up.y };
    };
    const { wide, after, up } = slide(1);
    expect(wide).toBeGreaterThan((20 * Math.PI) / 180);
    expect(wide).toBeLessThan((75 * Math.PI) / 180);
    expect(after).toBeLessThan((8 * Math.PI) / 180);
    expect(up).toBeGreaterThan(0.97);
  });

  it('have engines of their own that rev through five gears', () => {
    const b = engineForStyle('grpb'), c = engineForStyle('wrc');
    expect(b.cylinders).toBe(5);
    expect(b.firing).toEqual([0, 144, 288, 432, 576]);
    expect(b.crackle).toBeGreaterThan(engineForStyle('sport').crackle);
    expect(c.cylinders).toBe(4);
    expect(c.name).not.toBe(engineForStyle('compact').name);
    // Unequal exhausts: the burble.
    expect(new Set(c.bank).size).toBe(2);
    expect(c.pipe[1]).toBeGreaterThan(1.3 * c.pipe[0]);
    for (const [e, id] of [[b, 'grpb'], [c, 'wrc']] as const) {
      const box = new Gearbox(spec(id).topSpeed, e);
      for (let v = 0; v < spec(id).topSpeed * 0.95; v += 0.05) {
        const rpm = box.update(v, 1, 0.05);
        expect(rpm).toBeGreaterThanOrEqual(e.idle);
        expect(rpm).toBeLessThanOrEqual(e.redline);
      }
      expect(box.gear).toBe(5);
    }
  });

  it('are in the Performance list, keep a chosen paint and tires, and can take a knock', () => {
    const list = carSections().find((s) => s.label === 'Performance')!.cars;
    expect(list.map((c) => [c.model, c.name])).toEqual(expect.arrayContaining([['grpb', 'GRP-B'], ['wrc', 'WR-C']]));
    expect(sanitizeCar({ model: 'grpb', paint: 0x123456, tires: 'snow' })).toEqual({ model: 'grpb', paint: 0x123456, tires: 'snow' });
    expect(toughnessOf.grpb).toBeGreaterThan(toughnessOf.sport);
    expect(toughnessOf.wrc).toBeGreaterThan(toughnessOf.grpb);
  });
});

/** Every triangle painted `color`, in any shade its sunlit gradient gives it, with its area and normal. */
function painted(m: MeshData, color: number, near = 10) {
  const rgb = [(color >> 16) & 255, (color >> 8) & 255, color & 255];
  const out: { p: number[][]; n: number[]; area: number; mid: number[] }[] = [];
  for (let t = 0; t < m.triangleCount; t++) {
    const c = m.colors.slice(t * 12, t * 12 + 3);
    const k = Math.max(...c) / Math.max(...rgb);
    if (k < 0.75 || k > 1.3 || c.some((v, i) => Math.abs(v - rgb[i] * k) > near)) continue;
    const p = [0, 1, 2].map((k) => m.positions.slice(t * 9 + k * 3, t * 9 + k * 3 + 3));
    const u = p[1].map((v, i) => v - p[0][i]), w = p[2].map((v, i) => v - p[0][i]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const l = Math.hypot(...n);
    out.push({ p, area: l / 2, n: n.map((v) => v / (l || 1)), mid: [0, 1, 2].map((i) => (p[0][i] + p[1][i] + p[2][i]) / 3) });
  }
  return out;
}
const area = (list: { area: number }[]) => list.reduce((a, t) => a + t.area, 0);

describe('what they look like', () => {
  const yellow = 0xf6c514, black = 0x1c1d20, white = 0xf3f1ea, red = 0xe0361f;

  it('the GRP-B wears yellow under the windows and on the sills, three stripes and a number 2, in any paint', () => {
    for (const paint of [spec('grpb').paint, 0x2f6f4f]) {
      const { body } = carModel(spec('grpb'), paint);
      const sides = painted(body, yellow).filter((t) => Math.abs(t.n[0]) > 0.7);
      for (const side of [-1, 1]) {
        const mine = sides.filter((t) => t.mid[0] * side > 0);
        expect(area(mine.filter((t) => t.mid[1] > 0.7))).toBeGreaterThan(0.25);
        expect(area(mine.filter((t) => t.mid[1] < 0.5))).toBeGreaterThan(0.2);
        // Red on the hood and on the pillar behind the side windows.
        const stripes = painted(body, red).filter((t) => t.mid[0] * side > 0);
        expect(area(stripes.filter((t) => t.mid[2] < -0.8 && t.n[1] > 0.8))).toBeGreaterThan(0.03);
        expect(area(stripes.filter((t) => t.mid[2] > 0.5 && t.mid[1] > 0.9))).toBeGreaterThan(0.02);
      }
    }
    expect(spec('grpb').paint).toBe(white);
  });

  it('the GRP-B has square arches standing out from its doors, six lamps and a wing level with its roof', () => {
    const s = spec('grpb'), { body, wheels, lamps } = carModel(s);
    const doors: number[] = [], arches: number[] = [];
    for (let i = 0; i < body.positions.length; i += 3) {
      const [x, y, z] = body.positions.slice(i, i + 3);
      if (y < 0.35 || y > 0.65) continue;
      if (Math.abs(z - (wheels[0].position[2] + wheels[2].position[2]) / 2) < 0.3) doors.push(Math.abs(x));
      if (wheels.some((w) => Math.abs(z - w.position[2]) < 0.42)) arches.push(Math.abs(x));
    }
    expect(Math.max(...arches)).toBeCloseTo(s.width / 2, 1);
    expect(Math.max(...arches) - Math.max(...doors)).toBeGreaterThan(0.04);
    // Each round lamp's glow is an eight-sided face, a fan from one corner: two high, four low.
    const fans = new Map<string, number[]>();
    for (let i = 0; i < lamps!.positions.length; i += 9) {
      const p = lamps!.positions.slice(i, i + 9);
      if (lamps!.normals[i + 2] > -0.95) continue;
      const key = p.slice(0, 3).map((v) => v.toFixed(4)).join();
      fans.set(key, [...(fans.get(key) ?? []), p[1], p[4], p[7]]);
    }
    const round = [...fans.values()].filter((ys) => ys.length === 18).map((ys) => (Math.min(...ys) + Math.max(...ys)) / 2);
    expect(round.filter((y) => y > 0.6)).toHaveLength(2);
    expect(round.filter((y) => y < 0.6)).toHaveLength(4);
    // The wing: something at roof height, behind the cabin, nearly as wide as the car.
    const wing: number[] = [];
    for (let i = 0; i < body.positions.length; i += 3) if (body.positions[i + 2] > body.bounds().max[2] - 0.45 && body.positions[i + 1] > 1.15) wing.push(body.positions[i]);
    expect(Math.max(...wing) - Math.min(...wing)).toBeGreaterThan(1.5);
  });

  it('the WR-C wears yellow strokes and a white number plate, with a scoop, roof vent and trunk wing', () => {
    for (const paint of [spec('wrc').paint, 0x992222]) {
      const { body } = carModel(spec('wrc'), paint);
      for (const side of [-1, 1]) {
        const strokes = painted(body, yellow).filter((t) => t.mid[0] * side > 0 && Math.abs(t.n[0]) > 0.7);
        expect(area(strokes)).toBeGreaterThan(0.05);
        expect(area(strokes)).toBeLessThan(0.6);
        const plate = painted(body, white, 10).filter((t) => t.mid[0] * side > 0.5 && Math.abs(t.n[0]) > 0.7);
        expect(area(plate)).toBeGreaterThan(0.08);
        expect(area(painted(body, black, 12).filter((t) => t.mid[0] * side > 0.5 && Math.abs(t.n[0]) > 0.7 && Math.abs(t.mid[2] - plate[0].mid[2]) < 0.3))).toBeGreaterThan(0.004);
      }
    }
    const { body } = carModel(spec('wrc'));
    const top = (z0: number, z1: number, half: number) => {
      let y = 0;
      for (let i = 0; i < body.positions.length; i += 3) {
        const [px, py, pz] = body.positions.slice(i, i + 3);
        if (pz > z0 && pz < z1 && Math.abs(px) < half) y = Math.max(y, py);
      }
      return y;
    };
    // The scoop stands on the hood, and the wing over the trunk.
    expect(top(-1.45, -1.05, 0.35)).toBeGreaterThan(top(-1.75, -1.6, 0.35) + 0.06);
    const back = body.bounds().max[2];
    expect(top(back - 0.4, back, 0.7)).toBeGreaterThan(1.05);
  });

  it('have white five-spoke and gold six-spoke wheels, near and far', () => {
    for (const [id, rim, spokes] of [['grpb', 0xf0eee6, 5], ['wrc', 0xc9a24a, 6]] as const) {
      for (const wheel of [carModel(spec(id)).wheel, closeRoadWheel(spec(id))]) {
        const faces = new Set<string>();
        const w = spec(id).wheelWidth / 2;
        for (let t = 0; t < wheel.triangleCount; t++) {
          const p = [0, 1, 2].map((k) => wheel.positions.slice(t * 9 + k * 3, t * 9 + k * 3 + 3));
          if (!p.every((q) => q[0] > w + 0.009)) continue;
          const y = (p[0][1] + p[1][1] + p[2][1]) / 3, z = (p[0][2] + p[1][2] + p[2][2]) / 3, r = Math.hypot(y, z) / spec(id).wheelRadius;
          if (r > 0.2 && r < 0.45) faces.add(String(Math.floor(((Math.atan2(y, z) + 2 * Math.PI) % (2 * Math.PI)) / ((2 * Math.PI) / spokes))));
        }
        expect(faces.size, id).toBe(spokes);
        expect(painted(wheel, rim, 14).length, id).toBeGreaterThan(5);
      }
    }
  });
});

it.each(both)('has the %s’s tailpipe drawn where its flames start', (id) => {
  const { body } = carModel(spec(id)), [x, y, z] = exhaustTips[id];
  // The pipe's open end: a ring of points round the tip, and nothing of the car behind it.
  const p = body.positions, ring: number[] = [];
  let back = -Infinity;
  for (let i = 0; i < p.length; i += 3) {
    const off = Math.hypot(p[i] - x, p[i + 1] - y);
    if (Math.abs(p[i + 2] - z) < 0.002 && off < 0.08) ring.push(off);
    if (off < 0.08) back = Math.max(back, p[i + 2]);
  }
  expect(ring.length).toBeGreaterThanOrEqual(6);
  expect(Math.max(...ring)).toBeGreaterThan(0.04);
  expect(back - z).toBeLessThan(0.02);
});
