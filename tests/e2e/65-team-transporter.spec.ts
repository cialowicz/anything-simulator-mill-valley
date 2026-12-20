import { expect, test, type Page } from '@playwright/test';
import { advanceTime, drawNow, driveFor, look, skipDrawing, startPlaying, visitTransporter, waitForPlay } from './controls';

test.describe.configure({ timeout: 160_000 });
const start = '?quality=low&traffic=off&at=richardson-bay-airfield';
type Sim = {
  game: import('../../src/gameplay/simulation').Simulation;
  vehicles: Map<string, { rig: import('../../src/engine/actors').VehicleRig }>;
  cameraRig: import('../../src/engine/camera').CameraRig;
};
const rig = (page: Page) => page.evaluate(() => {
  const { game, vehicles, cameraRig } = (window as unknown as { simulator: Sim }).simulator;
  const truck = vehicles.get('transporter')!.rig;
  const pin = truck.trailer!.root.getPosition();
  const hitch = game.car?.trailer?.hitch;
  const camera = cameraRig.camera.getPosition();
  const cab = truck.root.getPosition();
  const field = (game.world as import('../../src/world/map').MillValley).airfield;
  const [front, , , back] = field.apron;
  const dx = back.x - front.x, dz = back.z - front.z;
  const beyondApron = ((cab.x - back.x) * dx + (cab.z - back.z) * dz) / Math.hypot(dx, dz);
  return {
    mode: game.mode, first: game.firstPerson, beyondApron, condition: game.current?.condition,
    wheels: truck.wheels.length + truck.trailer!.wheels.length,
    angle: game.car?.trailer?.angle ?? 0, speed: game.car?.speed ?? 0,
    gap: hitch ? Math.hypot(pin.x - hitch.x, pin.y - hitch.y, pin.z - hitch.z) : null,
    side: Math.abs(truck.root.right.dot(camera.clone().sub(cab))),
  };
});

test('drive the complete rig, look down the trailer, turn, recover, reverse and leave it parked', async ({ page, browserName }) => {
  await startPlaying(page, browserName, start);
  await skipDrawing(page);
  await visitTransporter(page);
  await advanceTime(page, 250);
  await page.keyboard.press('e');
  await advanceTime(page, 350);
  expect(await rig(page)).toMatchObject({ mode: 'transporter', wheels: 18 });
  expect((await rig(page)).beyondApron).toBeCloseTo(8, 0);
  if ((await rig(page)).first) await page.keyboard.press('v');
  await advanceTime(page, 300);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('chase.png') });
  await page.keyboard.press('v');
  await advanceTime(page, 150);
  expect((await rig(page)).first).toBe(true);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('cab.png') });
  await look(page, -1220, 50);
  await advanceTime(page, 150);
  expect((await rig(page)).side).toBeGreaterThan(1.5);
  await look(page, 1220, -50);
  await page.keyboard.press('v');
  await driveFor(page, ['w'], 2600);
  // Airfield Road is to the left of the pull-through bay. The tower is on the right.
  await driveFor(page, ['w', 'a'], 1600);
  const turn = await rig(page);
  expect(turn.condition).toBe(100);
  expect(turn.speed).toBeGreaterThan(2);
  expect(Math.abs(turn.angle)).toBeGreaterThan(0.08);
  expect(turn.gap).toBeLessThan(0.1);
  await drawNow(page);
  await page.screenshot({ path: test.info().outputPath('turn.png') });
  await page.keyboard.press('Delete');
  await advanceTime(page, 250);
  expect(Math.abs((await rig(page)).angle)).toBeLessThan(0.02);
  expect((await rig(page)).beyondApron).toBeCloseTo(8, 0);
  await driveFor(page, ['s'], 1400);
  expect((await rig(page)).speed).toBeLessThan(-0.4);
  await driveFor(page, ['Space'], 1800);
  // Reproduce the player's runway pull with the actual keyboard throttle and
  // rolling brake, starting far enough from the threshold for the whole rig.
  const placed = await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    const world = game.world as import('../../src/world/map').MillValley;
    const [a, b] = world.airfield.centerline;
    const yaw = Math.atan2(a.x - b.x, a.z - b.z);
    return game.placeVehicle(a.x - 60 * Math.sin(yaw), a.z - 60 * Math.cos(yaw), yaw);
  });
  expect(placed).toBe(true);
  await driveFor(page, ['w'], 20_000);
  expect((await rig(page)).speed * 2.23694).toBeGreaterThan(70);
  await page.keyboard.press('Delete');
  await advanceTime(page, 250);
  await page.keyboard.press('e');
  await advanceTime(page, 150);
  expect((await rig(page)).mode).toBe('foot');
});

test.describe('on a touch screen', () => {
  test.use({ hasTouch: true });
  test('board, change view and exit with the touch controls', async ({ page }) => {
    await page.goto('/' + start + '&input=touch');
    await waitForPlay(page);
    await page.getByRole('button', { name: 'Play' }).tap();
    await expect(page.locator('#hud')).toBeVisible();
    await skipDrawing(page);
    await visitTransporter(page, true);
    const use = page.getByRole('button', { name: 'Use', exact: true });
    await use.tap();
    await expect.poll(async () => (await rig(page)).mode).toBe('transporter');
    const before = await rig(page);
    await page.getByRole('button', { name: 'View', exact: true }).tap();
    await expect.poll(async () => (await rig(page)).first).toBe(!before.first);
    await use.tap();
    await expect.poll(async () => (await rig(page)).mode).toBe('foot');
  });
});

test('pick a personal 18-wheeler under Specialty and keep it downtown after reload', async ({ page, browserName }) => {
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await page.keyboard.press('Escape');
  const picker = page.locator('#your-car');
  await expect(picker.locator('optgroup[label="Specialty"] option[value="transporter"]')).toHaveText('18-wheeler');
  await picker.selectOption('transporter');
  await startPlaying(page, browserName, '?quality=low&traffic=off');
  await expect(picker).toHaveValue('transporter');
  await skipDrawing(page);
  await advanceTime(page, 250);
  await page.keyboard.press('e');
  await advanceTime(page, 300);
  expect(await page.evaluate(() => {
    const { game } = (window as unknown as { simulator: Sim }).simulator;
    return [game.mode, !!game.car?.trailer, game.entry('transporter')?.model];
  })).toEqual(['mine', true, 'transporter']);
});
