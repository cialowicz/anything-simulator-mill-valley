import { it, expect } from 'vitest';
import { frontDepth } from './front-depth';
import { gradient } from '../../src/world/lowpoly';
import { specs } from '../../src/gameplay/vehicles';
import { carModel, planeModel } from '../../src/world/models/vehicles';

it.each(['maluch', 'sedan', 'pickup'] as const)('%s has a recessed dish inside both polished lips and a distinct tire shoulder', id => {
  const spec = specs[id];
  const { wheel } = carModel(spec);
  const w = spec.wheelWidth / 2;
  const colors = new Set<string>();
  for (const side of [-1, 1]) {
    let lip = 0, dish = 0;
    for (let i = 0; i < wheel.vertexCount; i++) {
      const [x, y, z] = wheel.positions.slice(i * 3, i * 3 + 3);
      if (x * side <= 0) continue;
      const r = Math.hypot(y, z) / spec.wheelRadius;
      if (Math.abs(r - 0.58) < 0.001) lip = Math.max(lip, Math.abs(x));
      if (Math.abs(r - 0.5) < 0.001 && Math.abs(x) < w + 0.01) dish = Math.max(dish, Math.abs(x));
      if (r > 0.8) colors.add(wheel.colors.slice(4 * i, 4 * i + 3).join());
    }
    expect(dish).toBeGreaterThan(w);
    expect(lip - dish).toBeGreaterThan(0.004);
  }
  expect(colors.size).toBeGreaterThanOrEqual(3);
  expect(wheel.triangleCount).toBeLessThan(300);
});

it.each(['maluch', 'sedan', 'pickup'] as const)('%s keeps a dark lip behind each rear lens', id => {
  const { body, lamps } = carModel(specs[id]);
  const p = body.positions;
  const lens = [], surround = [];
  for (let i = 0; i < body.vertexCount; i++) {
    const rgb = body.colors.slice(i * 4, i * 4 + 3).join();
    if (rgb === '212,58,46') lens.push(p.slice(i * 3, i * 3 + 3));
    if (rgb === '63,26,30') surround.push(p.slice(i * 3, i * 3 + 3));
  }
  for (const side of [-1, 1]) {
    expect(lens.some(([x]) => side * x > 0)).toBe(true);
    expect(surround.some(([x]) => side * x > 0)).toBe(true);
  }
  expect(Math.max(...lens.map(v => v[2]))).toBeGreaterThan(Math.max(...surround.map(v => v[2])));
  expect(lamps!.bounds().max[2]).toBeGreaterThan(Math.max(...lens.map(v => v[2])));
});

it.each([['sedan', 0.55], ['pickup', 0.85], ['maluch', 0.415]] as const)('%s rear plate sits above the bumper and on the tail', (id, bumperTop) => {
  const { body } = carModel(specs[id]);
  const p = body.positions;
  const plate = [];
  for (let i = 0; i < body.vertexCount; i++) {
    if (body.colors.slice(i * 4, i * 4 + 3).join() === '243,241,234') plate.push(p.slice(i * 3, i * 3 + 3));
  }
  expect(plate.length).toBeGreaterThanOrEqual(6);
  expect(Math.min(...plate.map(v => v[1]))).toBeGreaterThan(bumperTop);
  expect(Math.max(...plate.map(v => v[2]))).toBeGreaterThan(body.bounds().max[2] - 0.14);
});

it('closes the air gap above the sedan’s rear valance', () => {
  const { body } = carModel(specs.sedan);
  const tail = body.bounds().max[2];
  const p = body.positions;
  let joined = false;
  for (let i = 0; i < p.length; i += 9) {
    const y = [p[i+1], p[i+4], p[i+7]];
    if (p[i+2] > tail - 0.1 && Math.min(...y) < 0.2 && Math.max(...y) > 0.31) joined = true;
  }
  expect(joined).toBe(true);
});

it('keeps the Maluch sill stripe between the wheels as the body rises toward the bumpers', () => {
  const { body, wheels } = carModel(specs.maluch);
  const p = body.positions;
  const z = p.filter((_, i) => i % 3 === 2 && Math.abs(p[i - 1] - 0.17) < 1e-6 && Math.abs(p[i - 2]) > specs.maluch.width / 2);
  expect(z.length).toBeGreaterThan(0);
  expect(Math.max(...z)).toBeLessThan(Math.max(...wheels.map(w => w.position[2])));
});

it.each([['maluch', 1650], ['sedan', 1600], ['pickup', 1720]] as const)('%s seats the running lights inside a dark bezel around the reflectors', (id, budget) => {
  const { body, lamps } = carModel(specs[id]);
  for (const side of [-1, 1]) {
    const points = (m: typeof body, rgb: number) => {
      const out = [];
      for (let i = 0; i < m.vertexCount; i++) {
        const [r, g, b] = m.colors.slice(i * 4, i * 4 + 3);
        if ((r << 16 | g << 8 | b) !== rgb || side * m.positions[i * 3] <= 0) continue;
        out.push(m.positions.slice(i * 3, i * 3 + 3));
      }
      return out;
    };
    const rim = points(body, gradient(0x2c2f34).bottom), glass = points(body, 0xe3edf0), glow = points(lamps!, gradient(0xfffbe8).top);
    const front = (ps: number[][]) => Math.min(...ps.map(p => p[2]));
    const span = (ps: number[][]) => Math.max(...ps.map(p => p[0])) - Math.min(...ps.map(p => p[0]));
    expect(glass.length).toBeGreaterThan(0);
    expect(front(rim)).toBeLessThan(front(glass));
    expect(span(rim)).toBeGreaterThan(span(glow));
    expect(front(glow)).toBeLessThan(front(glass));
    expect(Math.max(...glow.map(p => p[2]))).toBeGreaterThan(front(glass));
  }
  expect(body.triangleCount).toBeLessThanOrEqual(budget);
});

it('breaks the sedan’s lower intake into three sloped openings with inset round fog lights', () => {
  const { body } = carModel(specs.sedan);
  const front = (x: number, y: number) => frontDepth(body.positions, x, y, body.vertexCount);
  expect(front(0, 0.27) - front(0, 0.34)).toBeGreaterThan(0.01);
  for (const side of [-1, 1]) {
    const divider = front(side * 0.394, 0.33);
    expect(divider).toBeGreaterThan(front(0, 0.33) + 0.005);
    expect(divider).toBeGreaterThan(front(side * 0.55, 0.33) + 0.005);
    expect(front(side * 0.675, 0.35)).toBeLessThan(front(side * 0.55, 0.35) - 0.002);
  }
});

it('opens up the speedboat helm with three metal spokes and a separate rim', async () => {
  const { boatModel } = await import('../../src/world/models/boats');
  const spec = specs.speedboat;
  const body = boatModel(spec).body;
  const steel = [];
  const tones = Object.values(gradient(0xc8cdd1));
  for (let i = 0; i < body.vertexCount; i++) {
    const [x, y, z] = body.positions.slice(i * 3, i * 3 + 3);
    const [r, g, b] = body.colors.slice(4 * i, 4 * i + 3);
    if (Math.hypot(x - spec.eye[0], y - 1.26, z - spec.eye[2] + 0.35) < 0.17 &&
      tones.includes(r << 16 | g << 8 | b)) steel.push([x - spec.eye[0], y - 1.26]);
  }
  for (const side of [-1, 1]) expect(steel.some(([x, y]) => x * side > 0.12 && y > 0.04)).toBe(true);
  expect(steel.some(([x, y]) => Math.abs(x) < 0.015 && y < -0.09)).toBe(true);
  expect(body.triangleCount).toBeLessThan(2500);
});

it.each(['tanker', 'spooky'] as const)('%s closes both fuselage tips with outward faces', id => {
  const { body } = planeModel(specs[id]);
  const half = specs[id].length / 2;
  for (const [z, y, direction] of [[-half - 0.12, 2.55, -1], [half + 0.1, 5.325, 1]]) {
    const cap = [];
    for (let i = 0; i < body.positions.length; i += 9) {
      const triangle = body.positions.slice(i, i + 9);
      if (![2, 5, 8].every(j => Math.abs(triangle[j] - z) < 1e-6)) continue;
      expect(direction * body.normals[i + 2]).toBeGreaterThan(0.99);
      cap.push(...triangle);
    }
    for (const x of [-0.015, 0, 0.015]) expect(frontDepth(cap, x, y, cap.length / 3)).toBeCloseTo(z);
  }
});

it.each([
  ['snowmobile', 0.04, 0.66],
  ['coupe', 0.52, 0.66],
  ['compact', specs.compact.width * 0.345, 0.608],
  ['sportBike', 0.08, 0.765],
  ['bus', specs.bus.width / 2 - 0.29, 0.76],
] as const)('%s headlamps are visible across the centre and edges of each lens', (id, offset, height) => {
  const { body, lamps } = carModel(specs[id]);
  for (const side of [-1, 1]) for (const dy of [-0.016, 0, 0.016]) {
    const x = side * offset, y = height + dy;
    const skin = frontDepth(body.positions, x, y, body.vertexCount);
    expect(frontDepth(lamps!.positions, x, y, lamps!.vertexCount)).toBeLessThan(skin - 0.001);
  }
});

it('the dirt bike running and brake lamps clear the raised mudguard', () => {
  const { body, lamps, brakes } = carModel(specs.dirtBike);
  const rear = (p: number[], y: number) => -frontDepth(p.map((a, i) => i%3 === 2 ? -a : a), 0.03, y, p.length/3);
  for (const y of [0.974, 0.99, 1.006]) {
    expect(rear(lamps!.positions, y)).toBeGreaterThan(rear(body.positions, y));
    expect(rear(brakes!.positions, y)).toBeGreaterThan(rear(lamps!.positions, y));
  }
});

it('the Cayman carries swept headlights on its fenders and an open centre intake', () => {
  const { lamps, body } = carModel(specs.sport);
  for (const side of [-1, 1]) {
    const z: number[] = [];
    for (let i = 0; i < lamps!.positions.length; i += 3) {
      const [x, , depth] = lamps!.positions.slice(i, i + 3);
      if (side * x > 0 && depth < 0) z.push(depth);
    }
    expect(Math.max(...z) - Math.min(...z)).toBeGreaterThan(0.28);
    for (const y of [0.645, 0.7, 0.76]) {
      const x = side * 0.623;
      expect(frontDepth(lamps!.positions, x, y, lamps!.vertexCount)).toBeLessThan(frontDepth(body.positions, x, y, body.vertexCount));
    }
  }
  expect(frontDepth(body.positions, 0, 0.245, body.vertexCount)).toBeLessThan(frontDepth(body.positions, 0.42, 0.245, body.vertexCount));
});

it('joins the Cayman rear apron to the diffuser lip on both sides', () => {
  const spec = specs.sport, { body } = carModel(spec);
  const back = spec.length - spec.wheelbase/2 - spec.cgBehind - spec.frontOverhang;
  const reversed = body.positions.map((a, i) => i%3 === 2 ? -a : a);
  for (const side of [-1, 1]) {
    const z = -frontDepth(reversed, 0.711 * side, 0.173, body.vertexCount);
    expect(z).toBeGreaterThan(back - 0.08);
  }
});

it.each([['rs6', 0.73], ['minivan', 0.83]] as const)('%s swept lamps meet the nose and climb the hood', (id, height) => {
  const { lamps, body } = carModel(specs[id]);
  const p = lamps!.positions;
  for (const side of [-1, 1]) {
    const depth = (y: number) => frontDepth(p, side * 0.646, y, lamps!.vertexCount);
    for (const y of [height, height + 0.06]) {
      expect(depth(y)).toBeLessThan(frontDepth(body.positions, side * 0.646, y, body.vertexCount));
    }
    expect(depth(height + 0.06) - depth(height)).toBeGreaterThan(0.022);
  }
});
