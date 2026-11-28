import { expect, test, type Page } from '@playwright/test';
import { advanceTime, openYou, standBehind, startPlaying, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });

type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  hero: () => import('../../src/gameplay/character').Hero;
};
const heroOf = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.hero());
const playingAs = (page: Page) => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.hero);

test('play as Wolfclaw: pick him in the menu, keep him after a reload, slash someone, and go back to Human', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName);
  await page.keyboard.press('Escape');
  await expect(page.locator('#menu')).toBeVisible();
  // Human is the default, on the You tab; Superhero shows the heroes.
  await openYou(page);
  await expect(page.locator('#play-as [data-mode="human"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#hero-list')).toBeHidden();
  await page.locator('#play-as [data-mode="hero"]').click();
  await expect(page.locator('#hero-list')).toBeVisible();
  await expect(page.locator('#hero-list button')).toHaveCount(6);
  await page.getByRole('button', { name: /Wolfclaw/ }).click();
  await expect(page.getByRole('button', { name: /Wolfclaw/ })).toHaveAttribute('aria-pressed', 'true');
  expect(await playingAs(page)).toBe('wolfclaw');
  expect((await heroOf(page)).look.suit).toBe('wolfclaw');

  // Still Wolfclaw after a reload.
  await page.reload();
  await waitForPlay(page);
  expect(await playingAs(page)).toBe('wolfclaw');
  await openYou(page);
  await expect(page.getByRole('button', { name: /Wolfclaw/ })).toHaveAttribute('aria-pressed', 'true');

  // Claws out on 1, and a slash knocks over someone beside you.
  await startPlaying(page, browserName);
  await expect(page.locator('#keys')).toContainText('1 claws');
  await page.keyboard.press('Digit2');
  await page.keyboard.press('Digit1');
  await advanceTime(page, 100);
  await expect(page.locator('#ammo')).toHaveText('Claws');
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 1.2, z: p.z + Math.cos(yaw) * 1.2, y: p.y, yaw });
    return p.id;
  });
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((p) => p.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);

  // Back to Human: your own character, and the guns again.
  await page.keyboard.press('Escape');
  await openYou(page);
  await page.locator('#play-as [data-mode="human"]').click();
  await expect(page.locator('#hero-list')).toBeHidden();
  expect(await playingAs(page)).toBeNull();
  expect((await heroOf(page)).look.suit).toBeUndefined();
});

test('play as Webshot: web someone into a cocoon, swing up off the street and land, then call the Webcar and drive it', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await openYou(page);
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.getByRole('button', { name: /Webshot/ }).click();
  });
  expect(await playingAs(page)).toBe('webshot');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Web');
  await expect(page.locator('#keys')).toContainText('Look up and hold to swing');
  // Someone 5 m ahead, in line with the over-the-shoulder crosshair.
  const personId = await standBehind(page, 5, 0.6);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.lookPitch = -0.1;
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 300);
  const tied = await page.evaluate((id) => {
    const p = (window as unknown as { simulator: Sim }).simulator.traffic.people.find((q) => q.id === id)!;
    return { webbed: p.webbed, down: p.down };
  }, personId);
  expect(tied.webbed).toBeGreaterThan(6);
  expect(tied.down).toBe(0);
  const cocoons = await page.evaluate(() => (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator.app.root.find((e) => e.name === 'Cocoon' && e.enabled).length);
  expect(cocoons).toBeGreaterThan(0);

  // Look up and hold: up off the street and forward on a line, then let go and land.
  const start = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    game.lookPitch = 0.5;
    return { x: game.walker.x, y: game.walker.y, z: game.walker.z };
  });
  await page.mouse.down();
  let peak = 0;
  for (let i = 0; i < 6; i++) {
    await advanceTime(page, 200);
    peak = Math.max(peak, await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y));
    expect(await page.evaluate(() => !!(window as unknown as { simulator: Sim }).simulator.game.walker.swing)).toBe(true);
  }
  const line = await page.evaluate(() => (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator.app.root.find((e) => e.name === 'Web line' && e.enabled).length);
  expect(line).toBeGreaterThan(0);
  await page.mouse.up();
  await advanceTime(page, 6000);
  const end = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return { x: game.walker.x, z: game.walker.z, air: game.walker.airborne, fling: game.walker.fling, health: game.health };
  });
  expect(peak).toBeGreaterThan(start.y + 2);
  expect(Math.hypot(end.x - start.x, end.z - start.z)).toBeGreaterThan(10);
  expect(end.air).toBe(false);
  expect(end.fling).toBeNull();

  // Back on the street, F calls the Webcar beside him; E gets in, and he sits in the middle
  // of it in plain view.
  await page.evaluate((at) => Object.assign((window as unknown as { simulator: Sim }).simulator.game.walker, at), start);
  await advanceTime(page, 200);
  await page.keyboard.press('KeyF');
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Here comes the Webcar');
  await advanceTime(page, 2300);
  await expect(page.locator('#prompt')).toContainText('Enter Webcar');
  await page.keyboard.press('KeyE');
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('webcar');
  await advanceTime(page, 500);
  const seated = await page.evaluate(() => {
    const { walker, vehicles } = (window as unknown as { simulator: { walker: import('../../src/engine/actors').WalkerActor; vehicles: Map<string, import('../../src/engine/actors').PlayerVehicleActor> } }).simulator;
    const car = vehicles.get('webcar')!.entity.getPosition();
    const body = walker.person.root;
    return { shown: body.enabled, off: Math.hypot(body.getPosition().x - car.x, body.getPosition().z - car.z) };
  });
  expect(seated.shown).toBe(true);
  expect(seated.off).toBeLessThan(1);
});

test('play as Steelsuit: take off from a jump, climb, land, and knock someone over with a blaster', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await openYou(page);
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.getByRole('button', { name: /Steelsuit/ }).click();
  });
  expect(await playingAs(page)).toBe('steelsuit');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Blasters');
  await expect(page.locator('#keys')).toContainText('Jump, then Space again to fly');
  const walker = () =>
    page.evaluate(() => {
      const w = (window as unknown as { simulator: Sim }).simulator.game.walker;
      return { y: w.y, flying: !!w.flight, air: w.airborne };
    });
  // Jump, then Space again in the air: flying.
  await page.keyboard.press('Space');
  await advanceTime(page, 150);
  await page.keyboard.press('Space');
  await advanceTime(page, 100);
  const up = await walker();
  expect(up.flying).toBe(true);
  await expect(page.locator('#speed')).toContainText('Flying');
  await page.keyboard.down('Space');
  await advanceTime(page, 1500);
  await page.keyboard.up('Space');
  const high = await walker();
  expect(high.y).toBeGreaterThan(up.y + 8);
  // Down with C until he lands.
  await page.keyboard.down('KeyC');
  await advanceTime(page, 4000);
  await page.keyboard.up('KeyC');
  const down = await walker();
  expect(down.flying).toBe(false);
  expect(down.air).toBe(false);

  // A blaster bolt at someone ahead, in line with the over-the-shoulder crosshair.
  const personId = await standBehind(page, 6, 0.6);
  await page.evaluate(() => {
    (window as unknown as { simulator: Sim }).simulator.game.lookPitch = -0.1;
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 200);
  const hit = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((q) => q.id === id)!.down, personId);
  expect(hit).toBeGreaterThan(0);
});

test('play as Eyeblast: hold the eye beam on someone ahead, and they fall over', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await openYou(page);
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.getByRole('button', { name: /Eyeblast/ }).click();
  });
  expect(await playingAs(page)).toBe('eyeblast');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Eye beam');
  // Someone 6 m ahead, in line with the over-the-shoulder crosshair.
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 6 - Math.cos(yaw) * 0.6, z: p.z + Math.cos(yaw) * 6 + Math.sin(yaw) * 0.6, y: p.y, yaw });
    game.lookPitch = -0.1;
    return p.id;
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 300);
  const firing = await page.evaluate(() => ({
    beam: !!(window as unknown as { simulator: Sim }).simulator.game.beam,
    drawn: (window as unknown as { simulator: { app: import('playcanvas').AppBase } }).simulator.app.root.find((e) => e.name === 'Eye beam' && e.enabled).length,
  }));
  await page.mouse.up();
  await advanceTime(page, 100);
  expect(firing.beam).toBe(true);
  expect(firing.drawn).toBeGreaterThan(0);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((q) => q.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);
  expect(await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.beam)).toBeNull();
});

test('play as Brooding Benevolent Billionaire: throw a wingblade at someone ahead, then call the Nightcar and get in', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await openYou(page);
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.getByRole('button', { name: /Brooding Benevolent Billionaire/ }).click();
  });
  expect(await playingAs(page)).toBe('billionaire');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Wingblades');
  // A wingblade at someone 8 m ahead, in line with the over-the-shoulder crosshair.
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    const yaw = p.yaw;
    Object.assign(w, { x: p.x + Math.sin(yaw) * 8 - Math.cos(yaw) * 0.6, z: p.z + Math.cos(yaw) * 8 + Math.sin(yaw) * 0.6, y: p.y, yaw });
    game.lookPitch = -0.1;
    return p.id;
  });
  await advanceTime(page, 200);
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 600);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((q) => q.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);

  // F calls the Nightcar beside him; E gets in.
  await page.keyboard.press('KeyF');
  await advanceTime(page, 300);
  await expect(page.locator('#prompt')).toContainText('Here comes the Nightcar');
  // Once the news has gone, its door is in reach.
  await advanceTime(page, 2300);
  await expect(page.locator('#prompt')).toContainText('Enter Nightcar');
  await page.keyboard.press('KeyE');
  await expect.poll(() => page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.mode)).toBe('nightcar');
});

test('play as Mr. Hangreen: a ground pound knocks over someone beside him, and a held Space leaps him high', async ({ page, browserName }) => {
  test.setTimeout(150_000);
  await startPlaying(page, browserName, '?quality=low', async () => {
    await openYou(page);
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.getByRole('button', { name: /Mr. Hangreen/ }).click();
  });
  expect(await playingAs(page)).toBe('hangreen');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Smash');
  // Someone 3 m away; the pound on 2.
  const personId = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as { simulator: Sim }).simulator;
    const w = game.walker;
    const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
    p.pace = 0.0001;
    // Going nowhere: not off somewhere, nor across the street.
    Object.assign(p, { dest: null, crossing: false, baseSide: p.side });
    // The cars around go elsewhere in town, so nothing drives through or stands in the scene (a long bus would).
    for (const c of (traffic as unknown as { cars: { x: number; z: number; stranded: boolean }[] }).cars) if (Math.hypot(c.x - p.x, c.z - p.z) < 40) c.stranded = true;
    Object.assign(w, { x: p.x + 3, z: p.z, y: p.y });
    return p.id;
  });
  await page.keyboard.press('Digit2');
  await advanceTime(page, 200);
  await expect(page.locator('#ammo')).toHaveText('Ground pound');
  await page.mouse.down();
  await advanceTime(page, 100);
  await page.mouse.up();
  await advanceTime(page, 300);
  const down = await page.evaluate((id) => (window as unknown as { simulator: Sim }).simulator.traffic.people.find((q) => q.id === id)!.down, personId);
  expect(down).toBeGreaterThan(0);

  // Hold Space to crouch, let go to leap.
  const start = await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y);
  await page.keyboard.down('Space');
  await advanceTime(page, 1100);
  await expect(page.locator('#speed')).toContainText('Crouching');
  await page.keyboard.up('Space');
  let peak = start;
  for (let i = 0; i < 12; i++) {
    await advanceTime(page, 200);
    peak = Math.max(peak, await page.evaluate(() => (window as unknown as { simulator: Sim }).simulator.game.walker.y));
  }
  expect(peak).toBeGreaterThan(start + 15);
});
