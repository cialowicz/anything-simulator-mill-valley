import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type P = { x: number; y: number; z: number };
type Held = { hands: { left: P; right: P }; grips: { left: P; right: P }; muzzle: P; behindMuzzle: P };
type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  walker: { held(): Held | null };
  effects: { shot(s: { from: P }): void };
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
