import { expect, test } from '@playwright/test';
import { advanceTime, startPlaying } from './controls';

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
    return {
      herds: wildlife.groups.filter((g) => g.type === 'deer').length,
      fawns: wildlife.animals.filter((a) => a.species === 'fawn').length,
      dogs: traffic.people.filter((p) => p.dog).length,
      drawnAnimals: enabled('Animal'),
      leashes: enabled('Leash'),
    };
  });
  expect(seen.herds).toBeGreaterThan(0);
  expect(seen.fawns).toBeGreaterThan(0);
  expect(seen.dogs).toBeGreaterThan(5);
  expect(seen.drawnAnimals).toBeGreaterThan(0);
  expect(seen.leashes).toBeGreaterThan(0);
});
