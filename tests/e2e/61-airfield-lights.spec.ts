import { expect, test } from '@playwright/test';
import { advanceTime, drawNow, skipDrawing, startPlaying } from './controls';

// Runway lights, PAPIs and beacons (specs/61-airfield-lights.md).

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  clock: { follow: (h: number, t: string) => void };
  airfieldLights: import('../../src/engine/airfield-lights').AirfieldLights;
};

test('the PAPI reads the glide slope by day, and the runway lights and beacons come on at night', async ({ page, browserName }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || /shader|webgl: invalid/i.test(m.text())) errors.push(m.text());
  });
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  const hour = (h: number) => page.evaluate((h) => (window as unknown as { simulator: Sim }).simulator.clock.follow(h, 'cycle'), h);
  const shown = () => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.airfieldLights.shown);
  // Into the Cessna, on 31's approach: its eye `off` m over the glide slope, 2.5 km out.
  const onApproach = (off: number) =>
    page.evaluate((off) => {
      const { game, airfieldLights } = (window as unknown as { simulator: Sim }).simulator;
      const p = airfieldLights.papis.find((q) => q.runway === 31)!;
      const entry = game.vehicles.find((v) => v.model === 'plane')!;
      game.mode = entry.id;
      const b = entry.physics.body;
      const at = { x: p.center.x - p.landing.x * 2500, y: p.center.y + 2500 * Math.tan((p.slope * Math.PI) / 180) + off, z: p.center.z - p.landing.z * 2500 };
      const eye = entry.physics.toWorld(Object.assign(b.position.scale(0), { x: entry.spec.eye[0], y: entry.spec.eye[1], z: entry.spec.eye[2] }));
      b.position = Object.assign(b.position.scale(1), { x: b.position.x + at.x - eye.x, y: b.position.y + at.y - eye.y, z: b.position.z + at.z - eye.z });
      b.velocity = Object.assign(b.velocity.scale(0), { x: p.landing.x * 35, z: p.landing.z * 35 });
    }, off);
  const row = async () => {
    const p = (await shown()).papis.find((q) => q.runway === 31)!;
    return { light: p.light, reads: p.white.map((w) => (w > 0.9 ? 'W' : w < 0.1 ? 'R' : 'P')).join('') };
  };

  await hour(12);
  await advanceTime(page, 400);
  await onApproach(0);
  await advanceTime(page, 50);
  const noon = await shown();
  expect(noon.runwayLights).toBe(false);
  expect(noon.beacons.every((b) => !b.turning && b.light === 0)).toBe(true);
  expect(await row()).toEqual({ light: 1, reads: 'WWRR' });
  await onApproach(-60);
  await advanceTime(page, 50);
  expect((await row()).reads).toBe('RRRR');
  await onApproach(60);
  await advanceTime(page, 50);
  expect((await row()).reads).toBe('WWWW');

  // The sky follows the clock a few times a second.
  await hour(22);
  await advanceTime(page, 400);
  await onApproach(0);
  await advanceTime(page, 50);
  const night = await shown();
  expect(night.runwayLights).toBe(true);
  expect(night.beacons.map((b) => b.kind).sort()).toEqual(['civil', 'military', 'seaplane', 'seaplane']);
  expect(night.beacons.every((b) => b.turning)).toBe(true);
  expect((await row()).reads).toBe('WWRR');
  // Drawn, with no shader failing to build.
  await drawNow(page);
  expect(errors).toEqual([]);
});
