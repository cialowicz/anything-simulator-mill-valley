import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type P = { x: number; y: number; z: number };
type Held = { hands: { left: P; right: P }; grips: { left: P; right: P }; muzzle: P; behindMuzzle: P };
type Part = { getPosition(): P; up: P };
type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  walker: { held(): Held | null; person: { part(name: string): Part } };
  effects: { shot(s: { from: P }): void };
  world: import('../../src/world/map').MillValley;
};

const sub = (a: P, b: P) => ({ x: a.x - b.x, y: a.y - b.y, z: a.z - b.z });
const length = (a: P) => Math.hypot(a.x, a.y, a.z);
const toSegment = (p: P, a: P, b: P) => {
  const ab = sub(b, a),
    ap = sub(p, a);
  const t = Math.max(0, Math.min(1, (ap.x * ab.x + ap.y * ab.y + ap.z * ab.z) / (ab.x ** 2 + ab.y ** 2 + ab.z ** 2)));
  return length(sub(p, { x: a.x + ab.x * t, y: a.y + ab.y * t, z: a.z + ab.z * t }));
};

test('the hero holds the shotgun in both hands and fires from its muzzle', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('3');
  await advanceTime(page, 600);
  await expect(page.locator('#ammo')).toHaveText('Shotgun · 6 / 6');

  const { held, walker, pitch } = await page.evaluate(() => {
    const { game, walker } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    return { held: walker.held(), walker: { x: w.x, y: w.y, z: w.z, yaw: w.yaw }, pitch: game.lookPitch };
  });
  expect(held).not.toBeNull();
  const h = held!;
  // Both hands are on the gun.
  expect(length(sub(h.hands.right, h.grips.right))).toBeLessThan(0.03);
  expect(toSegment(h.hands.left, h.grips.right, h.grips.left)).toBeLessThan(0.05);
  // The muzzle is out in front of the hero and points where you aim.
  const forward = { x: -Math.sin(walker.yaw), y: 0, z: -Math.cos(walker.yaw) };
  const ahead = sub(h.muzzle, walker);
  expect(ahead.x * forward.x + ahead.z * forward.z).toBeGreaterThan(0.4);
  const dir = sub(h.muzzle, h.behindMuzzle);
  const aim = { x: forward.x * Math.cos(pitch), y: Math.sin(pitch), z: forward.z * Math.cos(pitch) };
  const cos = (dir.x * aim.x + dir.y * aim.y + dir.z * aim.z) / length(dir);
  expect(cos).toBeGreaterThan(Math.cos((5 * Math.PI) / 180));

  // Fire: the flash starts at the gun's muzzle.
  await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { flashes: P[] } }).simulator;
    sim.flashes = [];
    const shot = sim.effects.shot.bind(sim.effects);
    sim.effects.shot = (s) => {
      sim.flashes.push({ x: s.from.x, y: s.from.y, z: s.from.z });
      shot(s);
    };
  });
  await page.mouse.down();
  await advanceTime(page, 60);
  await page.mouse.up();
  await advanceTime(page, 100);
  const { flashes, muzzle } = await page.evaluate(() => {
    const sim = (window as unknown as { simulator: Sim & { flashes: P[] } }).simulator;
    return { flashes: sim.flashes, muzzle: sim.walker.held()!.muzzle };
  });
  expect(flashes.length).toBeGreaterThan(0);
  // Recoil has moved the gun a little since the shot.
  expect(length(sub(flashes[0], muzzle))).toBeLessThan(0.25);
});

test('the hero strides with the walk clips, and swims flat in the bay', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  // Knees, ahead of the hips (+) or behind (-), through a second of walking.
  const knees = async () =>
    page.evaluate(() => {
      const { game, walker } = (window as unknown as { simulator: Sim }).simulator;
      const w = game.walker;
      const ahead = (p: P) => (p.x - w.x) * -Math.sin(w.yaw) + (p.z - w.z) * -Math.cos(w.yaw);
      return { left: ahead(walker.person.part('leftShin').getPosition()), right: ahead(walker.person.part('rightShin').getPosition()) };
    });
  await page.keyboard.down('w');
  await advanceTime(page, 500);
  const samples: { left: number; right: number }[] = [];
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 80);
    samples.push(await knees());
  }
  await page.keyboard.up('w');
  const left = samples.map((s) => s.left),
    right = samples.map((s) => s.right);
  expect(Math.max(...left) - Math.min(...left)).toBeGreaterThan(0.2);
  expect(Math.max(...right) - Math.min(...right)).toBeGreaterThan(0.2);
  // When one knee is out in front, the other is behind it.
  const crossed = samples.filter((s) => Math.sign(s.left - s.right) !== Math.sign(samples[0].left - samples[0].right)).length;
  expect(crossed).toBeGreaterThan(1);
  expect(crossed).toBeLessThan(samples.length - 1);

  // Swim forward out in the bay: the body lies flat.
  await page.evaluate(() => {
    const { game, world } = (window as unknown as { simulator: Sim }).simulator;
    const t = world.terrain;
    let best = { x: 0, z: 0, h: 0 };
    for (let x = t.minX; x < t.maxX; x += 40)
      for (let z = t.minZ; z < t.maxZ; z += 40) {
        const h = t.heightAt(x, z);
        if (h < best.h) best = { x, z, h };
      }
    Object.assign(game.walker, { x: best.x, z: best.z, y: 0, vy: 0 });
  });
  await advanceTime(page, 1000);
  await page.keyboard.down('w');
  await advanceTime(page, 1200);
  const { swimming, up } = await page.evaluate(() => {
    const { game, walker } = (window as unknown as { simulator: Sim }).simulator;
    const u = walker.person.part('torso').up;
    return { swimming: game.walker.swimming, up: { x: u.x, y: u.y, z: u.z } };
  });
  await page.keyboard.up('w');
  expect(swimming).toBe(true);
  expect(Math.abs(up.y)).toBeLessThan(0.5);
});

test('a townsperson in your sights puts their hands up', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 500);
  type Npcs = { handOf(id: number): P | null };
  type Town = { people: { id: number; x: number; y: number; z: number; yaw: number; held: number; cycle: unknown; officer: boolean; child: boolean; down: number; pace: number; dog: unknown }[] };
  const id = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim & { traffic: Town } }).simulator;
    const w = game.walker;
    const p = traffic.people
      .filter((q) => !q.cycle && !q.officer && !q.child && !q.dog && q.down <= 0)
      .sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: (p as unknown as { side: number }).side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    // Stand 8 m in front of them, facing them.
    const fx = -Math.sin(p.yaw),
      fz = -Math.cos(p.yaw);
    Object.assign(w, { x: p.x + fx * 8, z: p.z + fz * 8, y: p.y, yaw: Math.atan2(fx, fz) });
    game.lookPitch = Math.atan2(p.y + 1.2 - (p.y + 1.5), 8);
    return p.id;
  });
  await page.keyboard.press('2');
  await advanceTime(page, 1200);
  const { held, hand, top } = await page.evaluate((id) => {
    const { traffic, npcs } = (window as unknown as { simulator: Sim & { traffic: Town; npcs: Npcs } }).simulator;
    const p = traffic.people.find((q) => q.id === id)!;
    return { held: p.held, hand: npcs.handOf(id), top: p.y + 1.5 };
  }, id);
  expect(held).toBeGreaterThan(0);
  expect(hand).not.toBeNull();
  expect(hand!.y).toBeGreaterThan(top);
});
