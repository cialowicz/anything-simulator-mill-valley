// The Tide Things, the story's second act (specs/49-the-tide-things.md): Dr. Patel sends you to
// Frank, Frank's briefing brings the night, and from a plane with Frank aboard a glow is spotted;
// on Tide Pools, Coach Sam sends you to Muir Beach to smash the eggs as scuttlers come ashore;
// Dee's Sea Pickle takes you out on Run the Bay at night, with Kai aboard, to sink the pod rafts;
// on The Dive, Dee holds the boat off Fort Baker while you dive to the pods on the floor; on The
// Tide Mother, her barnacles are shot off Sausalito, she swims for it, and her last stand off the
// Mill Valley shore ends the act at Lytton Square.
import { expect, test, type Page } from '@playwright/test';
import { advanceTime, startPlaying, skipDrawing } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  story: import('../../src/gameplay/story').Story;
  sky: () => { daylight: number };
  app: import('playcanvas').AppBase;
  monsters: import('../../src/gameplay/monsters').Monsters;
};

/** Walks up to someone, talks with E, and takes the first choice each time until the talk ends. */
async function talkTo(page: Page, who: 'scientist' | 'pilot' | 'coach' | 'mechanic' | 'mayor') {
  await page.evaluate((id) => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const c = story.placeOf(id);
    if (game.mode !== 'foot') game.interact();
    Object.assign(game.walker, { x: c.x - Math.sin(c.yaw) * 1.5, z: c.z - Math.cos(c.yaw) * 1.5 });
  }, who);
  await advanceTime(page, 300);
  await page.keyboard.press('e');
  await expect(page.locator('#dialogue')).toBeVisible();
  for (let i = 0; i < 10 && (await page.locator('#dialogue').isVisible()); i++) await page.locator('#dialogue-choices button').first().click();
  await expect(page.locator('#dialogue')).toBeHidden();
  await advanceTime(page, 100);
}

test('Sea Smell to Glow Watch: Patel, Frank and the night, then a glow spotted with Frank aboard', async ({ page, browserName }) => {
  // The night's 11 s of frames crawl when the machine is busy.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  // Sea Smell, in front of Dr. Patel.
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'sea';
  });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText(/Visit Dr. Patel at the library/);
  await talkTo(page, 'scientist');
  await expect(page.locator('#objective')).toHaveText(/Talk to Pilot Frank at the airfield/);

  // Frank's briefing: the watch begins, and night falls.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeGreaterThan(0.5);
  await talkTo(page, 'pilot');
  await expect(page.locator('#objective')).toHaveText(/Fly the coast and spot the green glows · 0 \/ 3/);
  await advanceTime(page, 11_000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeLessThan(0.05);

  // Into a plane with a free seat beside him: he rides along.
  const plane = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const f = story.map.characters.pilot;
    const e = game.vehicles
      .filter((v) => v.spec.kind === 'plane' && v.spec.seats >= 2 && !('floats' in v.spec && v.spec.floats))
      .sort((a, b) => Math.hypot(a.physics.body.position.x - f.x, a.physics.body.position.z - f.z) - Math.hypot(b.physics.body.position.x - f.x, b.physics.body.position.z - f.z))[0];
    Object.assign(game.walker, game.entryPoint(e.id, -1));
    game.interact();
    e.physics.place(game.world, f.x + 12, f.z + 12, 0);
    return e.id;
  });
  await advanceTime(page, 400);
  await expect(page.locator('#aboard')).toContainText('Pilot Frank');

  // 150 m over the first glow: spotted.
  await page.evaluate((id) => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const g = story.map.glows[0];
    const p = game.entry(id)!.physics as import('../../src/physics/plane').Plane;
    // Straight there, level, 150 m over the sand (placed on the ground first, it could land among houses).
    const at = p.body.position;
    const y = Math.max(game.world.ground(g.x, g.z, 1e4).y, 0) + 150;
    p.body.position = at.scale(0).add({ x: g.x + 200, y, z: g.z } as typeof at);
    p.body.velocity = p.body.forward.scale(50);
    // It had settled, asleep, on the apron.
    p.body.wake();
    p.airborne = true;
    p.engine = 0.7;
    p.controls = { ...p.controls, throttle: 0.7 };
    game.center();
  }, plane);
  await advanceTime(page, 300);
  const after = await page.evaluate(() => ({ glows: (window as unknown as { simulator: Sim }).simulator.story.progress.glows, drawn: (window as unknown as { simulator: Sim }).simulator.story.map.glows.length }));
  expect(after.drawn).toBe(3);
  expect(after.glows).toEqual([0]);
  await expect(page.locator('#objective')).toHaveText(/· 1 \/ 3/);

  // The other two spotted, in the air: the story moves on, and Frank's still in his seat.
  await page.evaluate(() => {
    const { story } = (window as unknown as { simulator: Sim }).simulator;
    story.progress.glows = [1, 2];
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/Talk to Coach Sam/);
  await expect(page.locator('#aboard')).toContainText('Pilot Frank');
});

test("Tide Pools: Coach Sam's talk brings out the eggs at Muir Beach and scuttlers from the surf; smashing the three moves on", async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await advanceTime(page, 200);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'pools';
  });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText(/Talk to Coach Sam at Tam Valley Elementary/);
  await talkTo(page, 'coach');
  await expect(page.locator('#objective')).toHaveText(/Smash the eggs at Muir Beach · 0 \/ 3/);

  // On the sand a few steps from the first cluster: the clusters are out, drawn, and scuttlers come ashore.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const [e, f] = story.map.pools.eggs;
    const x = e.x + (e.x - f.x) * 0.2,
      z = e.z + (e.z - f.z) * 0.2;
    Object.assign(game.walker, { x, y: game.world.ground(x, z, 1e4).y, z });
  });
  await advanceTime(page, 1000);
  const out = await page.evaluate(() => {
    const { monsters, app } = (window as unknown as { simulator: Sim }).simulator;
    const kinds = monsters.monsters.map((m) => m.kind);
    return { clutches: kinds.filter((k) => k === 'clutch').length, scuttlers: kinds.filter((k) => k === 'scuttler').length, drawn: [app.root.findByName('Egg cluster') !== null, app.root.findByName('Scuttler') !== null] };
  });
  expect(out).toEqual({ clutches: 3, scuttlers: 2, drawn: [true, true] });

  // All three smashed: on to Dee's Boat.
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: Sim }).simulator;
    for (const m of monsters.monsters.filter((q) => q.kind === 'clutch')) monsters.hit(m, 9999, { x: 0, z: 0 }, true, 'bat');
  });
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('boat');
  await expect(page.locator('#objective')).toHaveText(/Talk to Dee at the garage/);
});

test("Dee's Boat to Run the Bay: the Sea Pickle, night, Kai aboard, then the rafts and swimmers on the bay; three sunk move on", async ({ page, browserName }) => {
  // The night's 11 s of frames crawl when the machine is busy.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'boat';
  });
  await advanceTime(page, 100);
  // Kept back until Dee's talk.
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.entry('marina-0-seaPickle') === undefined)).toBe(true);
  await expect(page.locator('#objective')).toHaveText(/Talk to Dee at the garage/);
  await talkTo(page, 'mechanic');
  await expect(page.locator('#objective')).toHaveText(/Take the Sea Pickle out at Schoonmaker Point Marina/);

  // At her helm: Run the Bay, and night falls.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('marina-0-seaPickle', -1));
    game.interact();
  });
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('bay');
  await expect(page.locator('#objective')).toHaveText(/Sink the pod rafts on Richardson Bay · 0 \/ 3/);
  // Kai hops in from the dock.
  await expect(page.locator('#aboard')).toContainText('Ranger Kai');
  await advanceTime(page, 11_000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeLessThan(0.05);

  // Out by the first raft: its pods on their mat, and swimmers coming.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const r = story.map.bay.rafts[0];
    const e = game.entry('marina-0-seaPickle')!;
    e.physics.place(game.world, r.x + 30, r.z, Math.PI / 2);
    e.physics.body.wake();
    game.center();
  });
  await advanceTime(page, 1000);
  const out = await page.evaluate(() => {
    const { monsters, app, story } = (window as unknown as { simulator: Sim }).simulator;
    const r = story.map.bay.rafts[0];
    const pods = monsters.monsters.filter((m) => m.kind === 'pod' && Math.hypot(m.x - r.x, m.z - r.z) < 8);
    return {
      pods: pods.length,
      floating: pods.every((m) => m.y > 0),
      swimmers: monsters.monsters.filter((m) => m.kind === 'swimmer').length,
      drawn: [app.root.findByName('Pod raft 1') !== null, app.root.findByName('Nest pod') !== null, app.root.findByName('Swimmer') !== null],
    };
  });
  expect(out).toEqual({ pods: 3, floating: true, swimmers: 2, drawn: [true, true, true] });

  // The first raft's pods shot: sunk.
  await page.evaluate(() => {
    const { monsters, story } = (window as unknown as { simulator: Sim }).simulator;
    const r = story.map.bay.rafts[0];
    for (const m of monsters.monsters.filter((q) => q.kind === 'pod' && Math.hypot(q.x - r.x, q.z - r.z) < 8)) monsters.hit(m, 9999, { x: 0, z: 0 }, true, 'pistol');
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/· 1 \/ 3/);
  // The rest: on to The Dive, and the night lets go.
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: Sim }).simulator;
    for (const m of monsters.monsters.filter((q) => q.kind === 'pod')) monsters.hit(m, 9999, { x: 0, z: 0 }, true, 'pistol');
  });
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('dive');
  await expect(page.locator('#objective')).toHaveText(/Talk to Dee on the dock at Schoonmaker Point/);
});

test('The Dive: Dee on the dock, aboard the Sea Pickle to Fort Baker, then diving with C to a pod pops it, and three move on', async ({ page, browserName }) => {
  test.setTimeout(180_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'dive';
  });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText(/Talk to Dee on the dock at Schoonmaker Point/);
  await talkTo(page, 'mechanic');
  await expect(page.locator('#objective')).toHaveText(/Dive for the pods off Fort Baker · 0 \/ 3/);

  // At the Sea Pickle's helm, by her dock: Dee hops in.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('marina-0-seaPickle', -1));
    game.interact();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#aboard')).toContainText('Dee');
  // Its gun is fired as a turret's is, and the keys say so.
  await expect(page.locator('#keys')).toContainText('Mouse aims the gun · Click fire');

  // Off Fort Baker: the pods glow on the floor, a column of light over them.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    const p = story.map.dive.pods[0];
    const e = game.entry('marina-0-seaPickle')!;
    e.physics.place(game.world, p.x + 15, p.z, 0);
    e.physics.body.wake();
    game.center();
  });
  await advanceTime(page, 1000);
  expect(await page.evaluate(() => ['Sunken pod 1', 'Dive glow beam'].map((n) => (window as unknown as { simulator: Sim }).simulator.app.root.findByName(n) !== null))).toEqual([true, true]);

  // Over the side, above the first pod, and down with C: it pops.
  await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    game.interact();
    const p = story.map.dive.pods[0];
    Object.assign(game.walker, { x: p.x + 0.5, z: p.z, y: game.world.waterLevel - 0.5, vy: 0 });
  });
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.swimming)).toBe(true);
  await page.keyboard.down('c');
  for (let i = 0; i < 16 && !(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.pods?.length)); i++) await advanceTime(page, 500);
  await page.keyboard.up('c');
  const under = await page.evaluate(() => {
    const { game, story } = (window as unknown as { simulator: Sim }).simulator;
    return { pods: story.progress.pods, underwater: game.walker.underwater };
  });
  expect(under).toEqual({ pods: [0], underwater: true });
  await expect(page.locator('#objective')).toHaveText(/· 1 \/ 3/);

  // The other two, swum to: on to The Tide Mother.
  for (const i of [1, 2]) {
    await page.evaluate((k) => {
      const { game, story } = (window as unknown as { simulator: Sim }).simulator;
      const p = story.map.dive.pods[k];
      Object.assign(game.walker, { x: p.x + 0.5, y: p.y, z: p.z });
    }, i);
    await advanceTime(page, 200);
  }
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('mother');
  await expect(page.locator('#objective')).toHaveText(/Talk to Dr\. Patel at the library/);
});

test("The Tide Mother to Homecoming: Patel's briefing and the night, her barnacles shot off Sausalito, her last stand off the shore, and Rosa's thanks", async ({ page, browserName }) => {
  // The night's 11 s of frames crawl when the machine is busy.
  test.setTimeout(300_000);
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await skipDrawing(page);
  await advanceTime(page, 200);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.step = 'mother';
  });
  await advanceTime(page, 100);
  await expect(page.locator('#objective')).toHaveText(/Talk to Dr\. Patel at the library/);
  await talkTo(page, 'scientist');
  await expect(page.locator('#objective')).toHaveText(/Stop the Tide Mother off Sausalito/);

  // At the Sea Pickle's helm: Kai hops in, and night falls.
  await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    Object.assign(game.walker, game.entryPoint('marina-0-seaPickle', -1));
    game.interact();
  });
  await advanceTime(page, 300);
  await expect(page.locator('#aboard')).toContainText('Ranger Kai');
  await advanceTime(page, 11_000);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.sky().daylight)).toBeLessThan(0.05);

  // Off Sausalito she rises, four barnacles glowing on her sides, and Frank circles overhead.
  const boatTo = (x: number, z: number) =>
    page.evaluate(
      ([x, z]) => {
        const { game } = (window as unknown as { simulator: Sim }).simulator;
        const e = game.entry('marina-0-seaPickle')!;
        e.physics.place(game.world, x, z, Math.PI / 2);
        e.physics.body.wake();
        game.center();
      },
      [x, z],
    );
  const spot = (i: number) => page.evaluate((k) => (window as unknown as { simulator: Sim }).simulator.story.map.mother.spots[k], i);
  const s1 = await spot(0);
  await boatTo(s1.x + 120, s1.z);
  await advanceTime(page, 1000);
  await expect(page.locator('#objective')).toHaveText(/Shoot the Tide Mother's glowing barnacles · 4 left/);
  expect(
    await page.evaluate(() => {
      const { app } = (window as unknown as { simulator: Sim }).simulator;
      return [app.root.findByName('Tide Mother') !== null, app.root.find((e) => e.name === 'Barnacle').length, app.root.findByName("Pilot Frank's plane") !== null];
    }),
  ).toEqual([true, 4, true]);

  // Her barnacles shot: she dives and swims up the bay.
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: Sim }).simulator;
    for (const m of monsters.monsters.filter((q) => q.kind === 'barnacle')) monsters.hit(m, 9999, { x: 0, z: 0 }, false, 'pistol');
  });
  await advanceTime(page, 300);
  await expect(page.locator('#objective')).toHaveText(/After her! She's heading up the bay/);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.tide)).toBe(1);

  // Her last stand off the Mill Valley shore (stage 2 won, saved): she takes hits, and sinks for good.
  // (Off there, far from her swim, she goes under until the saved stage brings her up there.)
  const s3 = await spot(2);
  await boatTo(s3.x + 60, s3.z);
  await advanceTime(page, 300);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.story.progress.tide = 2;
  });
  await advanceTime(page, 500);
  await expect(page.locator('#objective')).toHaveText(/Finish the Tide Mother · 100%/);
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: Sim }).simulator;
    monsters.hit(monsters.monsters.find((q) => q.kind === 'mother')!, 1000, { x: 0, z: 0 }, false, 'pistol');
  });
  await advanceTime(page, 200);
  await expect(page.locator('#objective')).toHaveText(/Finish the Tide Mother · 50%/);
  await page.evaluate(() => {
    const { monsters } = (window as unknown as { simulator: Sim }).simulator;
    monsters.hit(monsters.monsters.find((q) => q.kind === 'mother')!, 9999, { x: 0, z: 0 }, false, 'pistol');
  });
  await advanceTime(page, 300);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('homecoming');
  await expect(page.locator('#objective')).toHaveText(/Tell Mayor Rosa the good news/);

  // Homecoming: everyone at Lytton Square, and Rosa's thanks ends the act.
  await talkTo(page, 'mayor');
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.story.progress.step)).toBe('over');
  await expect(page.locator('#objective')).toHaveText(/^Explore · /);
});

// The finale's long objective ran under the directions' sign on an iPad (specs/22-story.md, specs/30-touch-controls.md).
for (const [width, height] of [
  [1180, 820],
  [820, 1180],
])
  test.describe(`on an iPad at ${width} × ${height}`, () => {
    test.use({ hasTouch: true });
    test('the directions, the monster warning and the objective keep clear of each other', async ({ page, browserName }) => {
      test.setTimeout(120_000);
      await startPlaying(page, browserName, '?quality=low&traffic=off&input=touch');
      await page.setViewportSize({ width, height });
      await skipDrawing(page);
      await advanceTime(page, 200);
      await page.evaluate(() => {
        const { story } = (window as unknown as { simulator: Sim }).simulator;
        story.progress = { ...story.progress, step: 'mother', rallied: true };
      });
      await advanceTime(page, 200);
      await page.evaluate(() => {
        const { game, story } = (window as unknown as { simulator: Sim }).simulator;
        const e = game.entry(story.map.bay.pickle)!;
        Object.assign(game.walker, game.entryPoint(e.id, -1));
        game.interact();
        const r = story.map.mother.spots[0];
        e.physics.place(game.world, r.x + 60, r.z, Math.PI / 2);
        e.physics.body.wake();
      });
      await advanceTime(page, 800);
      await expect(page.locator('#objective')).toHaveText(/Shoot the Tide Mother's glowing barnacles/);
      const boxes = await Promise.all(['.mission', '#direction', '#threat', '.map', '.mode'].map(async (q) => ({ q, box: (await page.locator(q).boundingBox())! })));
      for (const a of boxes)
        for (const b of boxes)
          if (a.q < b.q) {
            const apart = a.box.x + a.box.width <= b.box.x || b.box.x + b.box.width <= a.box.x || a.box.y + a.box.height <= b.box.y || b.box.y + b.box.height <= a.box.y;
            expect(apart, `${a.q} and ${b.q}`).toBe(true);
          }
    });
  });
