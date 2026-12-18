import { expect, test, type Page } from '@playwright/test';
import { samples } from '../../src/audio/samples';
import { advanceTime, captureMouse, driveFor, openYou, skipDrawing, startPlaying, waitForPlay } from './controls';

test.use({ deviceScaleFactor: 0.5 });
test.setTimeout(180_000);
type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  traffic: import('../../src/gameplay/traffic').Traffic;
  app: import('playcanvas').AppBase;
  audio: { state: { samples: number; recent: string[] } };
};
type GameWindow = Window & { simulator: Sim };
async function pick(page: Page, id: string) {
  await openYou(page);
  await page.locator('#play-as [data-mode=dino]').click();
  await expect(page.locator('#dino-list button')).toHaveCount(7);
  await expect(page.locator('#hero-list')).toBeHidden();
  await page.locator('[data-dino=' + id + ']').click();
  await expect(page.locator('[data-dino=' + id + ']')).toHaveAttribute('aria-pressed', 'true');
}

test('roar downtown, eat a sandwich, stomp, leap and return to Human', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low', () => pick(page, 'rex'));
  await skipDrawing(page);
  await advanceTime(page, 250);
  await expect(page.locator('#mode')).toHaveText('T. rex');
  await expect(page.locator('#objective')).toContainText('sandwiches');
  expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.app.root.find((e) => e.name === 'Player dinosaur' && e.enabled).length)).toBe(1);
  // Keep one pedestrian in reach until the bite, irrespective of their sidewalk route.
  const person = await page.evaluate(() => {
    const { game, traffic } = (window as unknown as GameWindow).simulator;
    const w = game.walker;
    const p = traffic.people.find((p) => !p.cycle && !p.bench && !p.down)!;
    Object.assign(p, { x: w.x, y: w.y, z: w.z - 5, panic: 0 });
    const step = traffic.step.bind(traffic);
    traffic.step = (dt, town) => {
      step(dt, town);
      if (!p.down) Object.assign(p, { x: w.x, y: w.y, z: w.z - 5 });
    };
    w.yaw = 0;
    return p.id;
  });
  const pedestrian = () => page.evaluate((id) => {
    const p = (window as unknown as GameWindow).simulator.traffic.people.find(p => p.id === id)!;
    return { panic: p.panic, down: p.down };
  }, person);
  await advanceTime(page, 160);
  expect((await pedestrian()).panic).toBeGreaterThan(0);
  await page.keyboard.press('r');
  await advanceTime(page, 1700);
  const food = () => page.evaluate(() => (window as unknown as GameWindow).simulator.game.dinoTown.food.length);
  const before = await food();
  expect(before).toBeGreaterThan(0);
  await page.mouse.down();
  await advanceTime(page, 500);
  await page.mouse.up();
  expect(await food()).toBe(before - 1);
  expect((await pedestrian()).down).toBeGreaterThan(0);
  await advanceTime(page, 600);
  await page.mouse.down({ button: 'right' });
  await advanceTime(page, 450);
  await page.mouse.up({ button: 'right' });
  expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.game.dinoControls.move)).toBe('stomp');
  await page.keyboard.press('Escape');
  await pick(page, 'raptor');
  await captureMouse(page, 'Resume');
  const gait = () => page.evaluate(() => {
    const { walker, dinoControls } = (window as unknown as GameWindow).simulator.game;
    return { x: walker.x, z: walker.z, phase: dinoControls.distance };
  });
  const start = await gait();
  await driveFor(page, ['Shift', 'w'], 320);
  const end = await gait();
  const metres = Math.hypot(end.x - start.x, end.z - start.z);
  expect(metres).toBeGreaterThan(2);
  // A raptor's gait clock counts 1.3225 m per cycle, even at a sprint.
  const strides = (end.phase - start.phase) / 1.3225;
  expect(metres / strides).toBeCloseTo(5.45, 1);
  await page.keyboard.press('Space');
  await advanceTime(page, 520);
  expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.game.walker.airborne)).toBe(true);
  await advanceTime(page, 1000);
  await page.keyboard.press('Escape');
  await openYou(page);
  await page.locator('[data-mode=human]').click();
  await captureMouse(page, 'Resume');
  await advanceTime(page, 150);
  await expect(page.locator('#mode')).toHaveText('On foot');
  expect(await page.evaluate(() => (window as unknown as GameWindow).simulator.app.root.findByName('Player dinosaur'))).toBeNull();
});

test('T. rex roars and raptors growl in free roam and in both wild herds', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off', () => pick(page, 'rex'));
  await skipDrawing(page);
  const sound = () => page.evaluate(() => (window as unknown as GameWindow).simulator.audio.state);
  await expect.poll(async () => (await sound()).samples, { timeout: 30_000 }).toBeGreaterThanOrEqual(Object.keys(samples).length);
  const heard = async (expected: string[]) => {
    await advanceTime(page, 320);
    const calls = (await sound()).recent.filter(name => name.startsWith('dino'));
    expect(calls.slice(-2)).toEqual(expected);
  };
  const roar = ['dinoScreech', 'dinoRoar'];
  const growl = ['dinoGrowl', 'dinoSnarl'];
  await page.keyboard.press('r');
  await heard(roar);
  await page.keyboard.press('Escape');
  await pick(page, 'raptor');
  await captureMouse(page, 'Resume');
  await page.keyboard.press('r');
  await heard(growl);

  // Bring each herd's calls within earshot without moving the player between islands.
  for (const island of ['dinos', 'baldHill'] as const) {
    for (const species of ['rex', 'raptor'] as const) {
      await page.evaluate(({ island, species }) => {
        const { game } = (window as unknown as GameWindow).simulator;
        const { x, z } = game.walker;
        game[island]!.calls.push({ id: -1, species, x, z, what: species === 'rex' ? 'roar' : 'growl' });
      }, { island, species });
      await heard(species === 'rex' ? roar : growl);
    }
  }
});

test('touch picker saves the species and exposes its own move', async ({ page }) => {
  await page.goto('/?quality=low&input=touch');
  await waitForPlay(page);
  await skipDrawing(page);
  await pick(page, 'stego');
  await page.reload();
  await waitForPlay(page);
  await skipDrawing(page);
  await openYou(page);
  await expect(page.locator('[data-dino=stego]')).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  for (const label of ['Chomp', 'Stomp', 'Roar', 'Tail swing']) await expect(page.locator('#touch').getByText(label, { exact: true })).toBeVisible();
  await page.locator('#touch').getByText('Tail swing', { exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as GameWindow).simulator.game.dinoControls.move)).toBe('swing');
});

test('both ends of the size range have a usable chase camera',async({page,browserName},info)=>{
  await startPlaying(page,browserName,'?quality=low',()=>pick(page,'compy'));
  for(const id of ['compy','brachio']) {
    if(id==='brachio') {
      await page.keyboard.press('Escape');
      await pick(page,id);
      await captureMouse(page,'Resume');
    }
    await advanceTime(page,320);
    const frame=await page.evaluate(()=>{
      const {game,app}=(window as unknown as GameWindow).simulator;
      const cam=app.root.findByName('Camera') as import('playcanvas').Entity;
      const at=cam.getPosition();
      const w=game.walker;
      return {id:game.dino, range:Math.hypot(at.x-w.x,at.z-w.z),height:at.y-w.y};
    });
    expect(frame.id).toBe(id);
    expect(frame.range).toBeGreaterThan(id==='compy'?1:6);
    expect(frame.height).toBeGreaterThan(id==='compy'?0.6:4);
    await page.screenshot({path:info.outputPath(id+'.png')});
  }
});
