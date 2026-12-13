import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  wildlife: import('../../src/gameplay/animals').Wildlife;
  traffic: import('../../src/gameplay/traffic').Traffic;
  app: import('playcanvas').AppBase;
};

test('deer graze on the hills and townspeople walk dogs on leashes', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await advanceTime(page, 500);
  const seen = await page.evaluate(() => {
    const { wildlife, traffic, app } = (window as unknown as { simulator: Sim }).simulator;
    const enabled = (name: string) => app.root.find((e) => e.name === name && e.enabled).length;
    const actors = app.root.find(e => e.name === 'Animal' && e.enabled) as import('playcanvas').Entity[];
    const distinct = actors.some(actor => {
      const reach = (name: string) => (actor.findByName(name) as import('playcanvas').Entity)?.render?.meshInstances[0].mesh?.aabb.halfExtents.z ?? 0;
      return reach('frontLeftUpper') > 0 && reach('backLeftUpper') > 1.1 * reach('frontLeftUpper');
    });
    return {
      distinct,
      herds: wildlife.groups.filter((g) => g.type === 'deer').length,
      fawns: wildlife.animals.filter((a) => a.species === 'fawn').length,
      dogs: traffic.people.filter((p) => p.dog).length,
      drawnAnimals: enabled('Animal'),
      leashes: enabled('Leash'),
    };
  });
  expect(seen.distinct).toBe(true);
  expect(seen.herds).toBeGreaterThan(0);
  expect(seen.fawns).toBeGreaterThan(0);
  expect(seen.dogs).toBeGreaterThan(5);
  expect(seen.drawnAnimals).toBeGreaterThan(0);
  expect(seen.leashes).toBeGreaterThan(0);
});

test('a walking dog keeps its feet on the ground, on a leash from its owner’s hand', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 1000);
  type P = { x: number; y: number; z: number };
  type Probe = { soles: P[]; leash: P; hand: P | null } | null;
  const checks = await page.evaluate(() => {
    const sim = (window as unknown as { simulator: { traffic: import('../../src/gameplay/traffic').Traffic; game: { walker: P }; animals: { dog(id: number): Probe } } }).simulator;
    const w = sim.game.walker;
    const walkers = [...sim.traffic.people].filter((p) => p.dog && !p.cycle && p.dog.down <= 0).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z));
    return walkers.slice(0, 5).map((p) => ({ probe: sim.animals.dog(p.id), dogY: p.dog!.y }));
  });
  const drawn = checks.filter((c) => c.probe && c.probe.hand);
  expect(drawn.length).toBeGreaterThan(0);
  for (const { probe, dogY } of drawn) {
    const lowest = Math.min(...probe!.soles.map((s) => s.y));
    expect(Math.abs(lowest - dogY)).toBeLessThan(0.03);
    const h = probe!.hand!;
    expect(Math.hypot(probe!.leash.x - h.x, probe!.leash.y - h.y, probe!.leash.z - h.z)).toBeLessThan(0.03);
  }
});

test('a dog pauses with its owner and tilts its head while sitting', async ({ page, browserName }) => {
  test.setTimeout(120_000);
  await startPlaying(page, browserName);
  await skipDrawing(page);
  await advanceTime(page, 500);
  const span = await page.evaluate(() => {
    const { traffic, animals, app } = (window as unknown as {
      simulator: Sim & { animals: import('../../src/engine/animals').AnimalRenderer };
    }).simulator;
    const owner = traffic.people.find(p => p.dog && !p.cycle && p.dog.down <= 0 && animals.dog(p.id))!;
    const dog = owner.dog!;
    owner.speed = dog.speed = 0;
    const rolls: number[] = [];
    for (let frame = 0; frame < 72; frame++) {
      animals.update(0.1, owner, 12, true);
      if (frame < 26) continue;
      const root = app.root.findOne(e => {
        if (e.name !== 'Animal') return false;
        const at = e.getPosition();
        return Math.hypot(at.x - dog.x, at.z - dog.z) < 0.01;
      }) as import('playcanvas').Entity;
      rolls.push(root.findByName('head')!.getLocalEulerAngles().z);
    }
    return Math.max(...rolls) - Math.min(...rolls);
  });
  expect(span).toBeGreaterThan(9);
});
