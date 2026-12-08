import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  app: import('playcanvas').AppBase;
  npcs: unknown;
};
type Actor = { root: import('playcanvas').Entity; part: (name: string) => import('playcanvas').Entity };
type Win = { simulator: Sim; target?: number; hit?: boolean };

test('drive into a townsperson: they go down as a rag doll, then get back up', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 160);
  await page.keyboard.press('e');
  await advanceTime(page, 160);
  // Once the Maluch is moving, keep the nearest townsperson on foot just ahead of its bumper.
  await page.evaluate(() => {
    const w = window as unknown as Win;
    const { game, traffic, app } = w.simulator;
    const car = game.car!;
    const p = car.body.position;
    const near = traffic.people
      .filter((q) => !q.cycle && !q.officer && !q.bench && q.down <= 0)
      .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))[0];
    w.target = near.id;
    app.on('update', () => {
      const person = traffic.people.find((q) => q.id === w.target);
      if (!person || person.doll || w.hit) return;
      // Hard enough to knock them flying: at 6 m/s a bump can leave them leaning on the bonnet.
      if (Math.abs(car.speed) < 9) return;
      const f = car.body.forward;
      const b = car.body.position;
      const ahead = 2.1;
      person.x = b.x + f.x * ahead;
      person.z = b.z + f.z * ahead;
      person.y = b.y - 0.5;
    });
  });
  await page.keyboard.down('w');
  let down = false;
  for (let i = 0; i < 40 && !down; i++) {
    await advanceTime(page, 100);
    down = await page.evaluate(() => {
      const w = window as unknown as Win;
      return Boolean(w.simulator.traffic.people.find((q) => q.id === w.target)?.doll);
    });
  }
  await page.keyboard.up('w');
  await page.keyboard.down('Space');
  expect(down).toBe(true);
  await page.evaluate(() => void ((window as unknown as Win).hit = true));
  await advanceTime(page, 600);
  await page.keyboard.up('Space');
  // Drawn as a doll: off its feet, limbs out of the standing pose.
  const drawn = await page.evaluate(() => {
    const w = window as unknown as Win;
    const actor = (w.simulator.npcs as { people: Map<number, Actor> }).people.get(w.target!)!;
    const up = actor.root.up;
    const thigh = actor.part('leftThigh').getLocalEulerAngles();
    const arm = actor.part('rightUpperArm').getLocalEulerAngles();
    return { up: up.y, bent: Math.abs(thigh.x) + Math.abs(thigh.z) + Math.abs(arm.x) + Math.abs(arm.z) };
  });
  expect(drawn.up).toBeLessThan(0.8);
  expect(drawn.bent).toBeGreaterThan(15);
  // They come to rest, lie a moment, then get up.
  let up = false;
  for (let i = 0; i < 20 && !up; i++) {
    await advanceTime(page, 500);
    up = await page.evaluate(() => {
      const w = window as unknown as Win;
      const person = w.simulator.traffic.people.find((q) => q.id === w.target)!;
      return !person.doll && person.down <= 0;
    });
  }
  expect(up).toBe(true);
});
