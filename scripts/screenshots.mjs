// Retakes the README and player's guide screenshots in docs/screenshots/.
//
//   npm run screenshots              every shot
//   npm run screenshots -- fly dive  just these shots
//   SHOTS_URL=http://127.0.0.1:4173/ npm run screenshots -- fly   against a build already served
//     (add SHOTS_DIST=<its folder> for the multiplayer shots, which start a LAN server of their own)
//   SHOTS_HEADLESS=1 npm run screenshots   with no windows popping up (the GPU still draws on macOS)
//
// Builds the game into a temporary folder, serves it with `vite preview` on a free port, and
// stages each scene in a headed Chromium through the page's `window.simulator` debug hook:
// it moves the player, sets the time of day and weather, boards vehicles, adds monsters,
// and for a few cinematic views holds the camera in place with the HUD hidden. Headed, so
// the real GPU draws (Metal on macOS). Each shot is a fresh page, saved as a 1280×720 JPEG.
// Run `npx playwright install chromium` first if Playwright's browsers aren't installed.
import { chromium } from '@playwright/test';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'docs', 'screenshots');
const vite = join(root, 'node_modules', '.bin', 'vite');
const only = process.argv.slice(2);

// The page lays out at 1600×900, like a laptop window, and is saved at 1280×720.
const viewport = { width: 1600, height: 900 };
const scale = 0.8;

const wait = (page, ms) => page.waitForTimeout(ms);
const sim = (page, fn, arg) => page.evaluate(fn, arg);

async function snap(page, name) {
  await page.screenshot({ path: join(out, `${name}.jpg`), type: 'jpeg', quality: 91 });
  console.log(`  saved docs/screenshots/${name}.jpg`);
}

/** Taps a key long enough for a simulation step to see it. */
async function tap(page, key) {
  await page.keyboard.down(key);
  await wait(page, 250);
  await page.keyboard.up(key);
}

async function play(page) {
  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await page.locator('#hud').waitFor({ state: 'visible' });
}

/** Picks Superhero and a hero in the menu's You tab, then plays as him. */
async function playAs(page, hero) {
  await page.getByRole('tab', { name: 'You' }).click();
  await page.locator('#play-as [data-mode="hero"]').click();
  await page.getByRole('button', { name: hero }).click();
  await play(page);
}

/** Gets into a vehicle at Bolinas Mesa Air Base, fast-traveling there first. */
async function boardAtBase(page, id) {
  await travel(page, 'Bolinas Mesa Air Base');
  await sim(
    page,
    (id) => {
      const { game } = window.simulator;
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
    },
    id,
  );
  await wait(page, 600);
}

/** Fast travel from the pause menu. */
async function travel(page, place) {
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Locations' }).click();
  await page.getByRole('button', { name: place, exact: true }).click();
  await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
  await wait(page, 800);
}

/** Picks a season with the start menu's Season toggle beside Play. */
async function season(page, name) {
  await page.getByRole('radiogroup', { name: 'Season' }).getByText(new RegExp(name, 'i')).click();
  await wait(page, 500);
}

/** Holds the time of day (in hours) and sets the weather. */
async function setSky(page, hour, weather = 'clear') {
  await sim(
    page,
    ([hour, weather]) => {
      const { clock, weather: w } = window.simulator;
      clock.setting = 'noon';
      clock.time = hour;
      w.setting = weather;
    },
    [hour, weather],
  );
}

async function hideHud(page) {
  await page.addStyleTag({ content: 'body * { visibility: hidden !important } canvas#game { visibility: visible !important }' });
}

/**
 * Holds the camera at `eye`, looking at `at`, every frame. It moves the camera on `update`,
 * after the game's own camera, because the camera-relative projection reads the camera in
 * the game's `prerender` handler, which runs before any added later.
 */
async function freeCam(page, eye, at) {
  await sim(
    page,
    ([eye, at]) => {
      const { app } = window.simulator;
      const cam = app.root.findByName('Camera');
      window.shotCam = { eye, at };
      if (window.shotHooked) return;
      window.shotHooked = true;
      app.on('update', () => {
        const c = window.shotCam;
        cam.setPosition(c.eye[0], c.eye[1], c.eye[2]);
        cam.lookAt(c.at[0], c.at[1], c.at[2]);
      });
    },
    [eye, at],
  );
}

/** Gets into a vehicle by its id: stand at its door and press E. */
async function board(page, id) {
  await sim(
    page,
    (id) => {
      const { game } = window.simulator;
      const b = game.entry(id).physics.body.position;
      game.travel({ x: b.x + 4, z: b.z + 4, yaw: 0 });
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
    },
    id,
  );
  await wait(page, 300);
}

/** The top of Mt. Tamalpais: the highest point of the terrain. */
const summit = (page) =>
  sim(page, () => {
    const t = window.simulator.world.terrain;
    let best = { x: 0, z: 0, h: -Infinity };
    for (let x = t.minX; x < t.maxX; x += 30)
      for (let z = t.minZ; z < t.maxZ; z += 30) {
        const h = t.heightAt(x, z);
        if (h > best.h) best = { x, z, h };
      }
    return best;
  });

/** Lifts a parked airplane `up` meters into the air, pointed at the summit, at `speed` m/s. */
async function launch(page, id, up, speed) {
  const top = await summit(page);
  await sim(
    page,
    ([id, up, speed, top]) => {
      const { game, world } = window.simulator;
      const p = game.entry(id).physics;
      const q = p.body.position;
      p.place(world, q.x, q.z, Math.atan2(-(top.x - q.x), -(top.z - q.z)));
      p.body.position = p.body.position.add(p.body.up.scale(up));
      p.body.velocity = p.body.forward.scale(speed);
      p.airborne = true;
      p.engine = 0.8;
      p.controls = { ...p.controls, throttle: 0.8 };
      game.center();
    },
    [id, up, speed, top],
  );
}

/**
 * Moves the camera every frame to where `follow` (the source of a function run in the page,
 * returning `{ eye, at }`) says, for a shot of something on the move.
 */
async function followCam(page, follow) {
  await page.evaluate(`window.shotFollow = ${follow}`);
  await sim(page, () => {
    const { app } = window.simulator;
    const cam = app.root.findByName('Camera');
    app.on('update', () => {
      const v = window.shotFollow();
      if (!v) return;
      cam.setPosition(v.eye[0], v.eye[1], v.eye[2]);
      cam.lookAt(v.at[0], v.at[1], v.at[2]);
    });
  });
}

/**
 * A cinematic chase camera on `subject` (a vehicle's id, 'walker', 'horse' for the one you ride, or 'dino:rex' and the like), set in its own frame:
 * `yaw` swings round from straight behind (positive to its right), `rise` lifts the eye
 * (radians above level), `range` is how far back, and the camera looks `ahead` meters in
 * front of it and `lift` meters up, so it can look down past it at the town or a target.
 */
async function orbitCam(page, subject, { yaw = 0, rise = 0.3, range = 12, ahead = 10, lift = 0 } = {}) {
  await page.evaluate(`window.shotOrbit = ${JSON.stringify({ subject, yaw, rise, range, ahead, lift })}`);
  await followCam(
    page,
    `() => {
      const o = window.shotOrbit, { game } = window.simulator;
      let x, y, z, heading;
      if (o.subject === 'walker') {
        const w = game.walker;
        ({ x, y, z } = w);
        y += 1.2;
        heading = w.yaw;
      } else if (o.subject === 'horse') {
        const r = game.horses.riding;
        ({ x, z } = r);
        y = (r.y ?? window.simulator.world.ground(x, z, 1e4).y) + 1.4;
        heading = r.yaw;
      } else if (o.subject.startsWith('dino:')) {
        const d = game.dinos.dinos.find((d) => d.species === o.subject.slice(5));
        ({ x, y, z } = d);
        heading = d.yaw;
      } else {
        const b = game.entry(o.subject)?.physics.body;
        if (!b) return null;
        ({ x, y, z } = b.position);
        const f = b.forward;
        heading = Math.atan2(-f.x, -f.z);
      }
      // Smooth the heading a little, so a wobbling vehicle doesn't shake the view.
      const h = (window.shotHeading ??= heading);
      window.shotHeading = h + Math.atan2(Math.sin(heading - h), Math.cos(heading - h)) * 0.08;
      const back = window.shotHeading + Math.PI + o.yaw;
      const flat = o.range * Math.cos(o.rise);
      const ex = x - Math.sin(back) * flat,
        ez = z - Math.cos(back) * flat;
      // Never inside a hillside.
      const ey = Math.max(y + o.range * Math.sin(o.rise), window.simulator.world.ground(ex, ez, 1e4).y + 1.5);
      return {
        eye: [ex, ey, ez],
        at: [x - Math.sin(window.shotHeading) * o.ahead, y + o.lift, z - Math.cos(window.shotHeading) * o.ahead],
      };
    }`,
  );
}

/** Hides the story's yellow objective beacon, which would stand in the middle of a view. */
async function hideBeacon(page) {
  await sim(page, () => {
    const { app } = window.simulator;
    app.on('update', () => {
      const beacon = app.root.findByName('Objective beacon');
      if (beacon) beacon.enabled = false;
    });
  });
}

/**
 * Adds `window.stage` for the scenes composed by hand: its camera (`hold` still, or `orbit` something
 * on the move, both with a field of view), `gy` for the ground's height, `pose` to hold a vehicle
 * in place in the air, `along` to drive one along a road, and `each`, functions run every frame.
 */
async function stage(page, keepHud = false) {
  if (!keepHud) await hideHud(page);
  await sim(page, () => {
    const { app, game, world } = window.simulator;
    const cam = app.root.findByName('Camera');
    const stage = (window.stage = { each: [], view: null });
    const gy = (stage.gy = (x, z) => world.ground(x, z, 1e4).y);
    app.on('update', (dt) => {
      for (const f of stage.each) f(dt);
      const beacon = app.root.findByName('Objective beacon');
      if (beacon) beacon.enabled = false;
      const v = stage.view?.();
      if (!v) return;
      cam.setPosition(...v.eye);
      cam.lookAt(...v.at);
      if (v.fov) cam.camera.fov = v.fov;
    });
    stage.hold = (eye, at, fov) => (stage.view = () => ({ eye, at, fov }));
    // As orbitCam, around a vehicle's id or a function returning { x, y, z, yaw }.
    stage.orbit = (subject, { yaw = 0, rise = 0.3, range = 12, ahead = 10, side = 0, lift = 0, low = 1, fov }) =>
      (stage.view = () => {
        let at;
        if (typeof subject === 'function') at = subject();
        else {
          const b = game.entry(subject)?.physics.body;
          if (!b) return null;
          at = { x: b.position.x, y: b.position.y, z: b.position.z, yaw: Math.atan2(-b.forward.x, -b.forward.z) };
        }
        const back = at.yaw + Math.PI + yaw;
        const flat = range * Math.cos(rise);
        const ex = at.x - Math.sin(back) * flat,
          ez = at.z - Math.cos(back) * flat;
        return {
          eye: [ex, Math.max(at.y + range * Math.sin(rise), gy(ex, ez) + low), ez],
          at: [at.x - Math.sin(at.yaw) * ahead + Math.cos(at.yaw) * side, at.y + lift, at.z - Math.cos(at.yaw) * ahead - Math.sin(at.yaw) * side],
          fov,
        };
      });
    stage.pose = (entry, { x, y, z, yaw, pitch = 0, roll = 0, speed = 0 }) => {
      const b = entry.physics.body;
      const Vec = b.position.constructor;
      b.position = new Vec(x, y, z);
      b.orientation = b.orientation.constructor.fromYawPitchRoll(yaw, pitch, roll);
      b.velocity = b.forward.scale(speed);
      b.angular = new Vec(0, 0, 0);
      b.wake();
    };
    // Drives the vehicle you're in along the road nearest (x, z), from `at` meters past there.
    // `on(back, side)` is a place on the road behind it, for whatever follows.
    stage.along = (x, z, { speed = 20, at = 0 } = {}) => {
      let road, k;
      let near = Infinity;
      for (const e of world.edges)
        e.points.forEach((q, i) => {
          const d = Math.hypot(q.x - x, q.z - z);
          if (d < near) [near, road, k] = [d, e.points, i];
        });
      const len = [0];
      for (let i = 1; i < road.length; i++) len.push(len[i - 1] + Math.hypot(road[i].x - road[i - 1].x, road[i].z - road[i - 1].z));
      const point = (s) => {
        let i = 1;
        while (i < road.length - 1 && len[i] < s) i++;
        const t = (s - len[i - 1]) / (len[i] - len[i - 1] || 1);
        return { x: road[i - 1].x + (road[i].x - road[i - 1].x) * t, z: road[i - 1].z + (road[i].z - road[i - 1].z) * t };
      };
      const car = (stage.car = { s: len[k] + at });
      car.on = (back, side) => {
        const s = car.s - back;
        const a = point(s - 2),
          b = point(s + 3),
          m = point(s);
        const yaw = Math.atan2(a.x - b.x, a.z - b.z);
        return { x: m.x + Math.cos(yaw) * side, z: m.z - Math.sin(yaw) * side, yaw };
      };
      stage.each.push((dt) => {
        if (!game.current?.physics) return;
        car.s += speed * Math.min(dt, 0.05);
        const p = car.on(0, 1.8);
        game.placeVehicle(p.x, p.z, p.yaw);
        const b = game.current.physics.body;
        b.velocity = b.forward.scale(speed);
        b.wake();
      });
    };
  });
}

/**
 * Stops the world and looks at `who` ('walker', 'current' for what you're in, or a vehicle's id)
 * from `from` degrees round it (0 looks it in the face, 90 at its left side, 180 from behind),
 * `up` degrees above it and `range` meters off.
 */
async function freeze(page, who, { from, up, ...view }) {
  const degrees = Math.PI / 180;
  await sim(
    page,
    ([who, view]) => {
      const { app, game } = window.simulator;
      app.timeScale = 0;
      window.stage.each = [];
      const w = game.walker;
      const subject = who === 'walker' ? () => ({ x: w.x, y: w.y + 1.2, z: w.z, yaw: w.yaw }) : who === 'current' ? game.current.id : who;
      window.stage.orbit(subject, { ahead: 0, low: 0.35, ...view });
    },
    [who, { yaw: (from + 180) * degrees, rise: up * degrees, ...view }],
  );
  await wait(page, 900);
}

/**
 * Puts you in a `model` car sliding along a rally stage, from `at` meters down it: its nose held
 * `slip` degrees inside the way it's going (or, with `auto`, inside whichever way the road bends),
 * from `speed` up to `to` m/s. The springs, tires, smoke, flames and points are all the game's.
 */
async function slide(page, options) {
  await sim(
    page,
    (o) => {
      const { game, world, activities } = window.simulator;
      const { points } = activities.map.trials.find((t) => t.id === o.stage);
      const along = (s) => {
        let left = s;
        for (let i = 1; i < points.length; i++) {
          const a = points[i - 1],
            b = points[i];
          const d = Math.hypot(b.x - a.x, b.z - a.z);
          if (d >= left) return { x: a.x + ((b.x - a.x) * left) / d, z: a.z + ((b.z - a.z) * left) / d };
          left -= d;
        }
        return points.at(-1);
      };
      const run = (window.slide = { s: o.at, t: 0, speed: o.speed, slip: o.slip ?? 0, going: true });
      if (o.model) {
        const a = along(o.at),
          b = along(o.at + 6);
        const spot = { x: a.x, y: world.ground(a.x, a.z, 1e4).y, z: a.z, yaw: Math.atan2(a.x - b.x, a.z - b.z) };
        game.travel(spot);
        if (!game.takeOut(o.model, [spot])) throw new Error('No room for the ' + o.model);
      }
      const { car } = game;
      const step = car.step.bind(car);
      car.step = (dt, w) => {
        if (!run.going) return step(dt, w);
        run.t += dt;
        run.speed = Math.min(o.to ?? o.speed, run.speed + 2.6 * dt);
        run.s += run.speed * dt;
        const p = along(run.s),
          q = along(run.s + 5),
          far = along(run.s + 14);
        const b = car.body;
        const dx = q.x - p.x,
          dz = q.z - p.z,
          l = Math.hypot(dx, dz) || 1;
        if (o.auto) {
          const bend = Math.atan2(dx * (far.z - q.z) - dz * (far.x - q.x), dx * (far.x - q.x) + dz * (far.z - q.z));
          const want = Math.abs(bend) > 0.12 ? -Math.sign(bend) * o.auto : 0;
          run.slip += Math.max(-90 * dt, Math.min(90 * dt, want - run.slip));
        }
        // Along the road, easing back onto its middle.
        b.velocity.x = (dx / l) * run.speed + (p.x - b.position.x) * 2;
        b.velocity.z = (dz / l) * run.speed + (p.z - b.position.z) * 2;
        const f = b.forward;
        const turn = Math.atan2(-dx, -dz) + ((run.slip * Math.PI) / 180) * Math.min(1, run.t / 0.6) - Math.atan2(-f.x, -f.z);
        b.angular.y = Math.atan2(Math.sin(turn), Math.cos(turn)) * 8;
        car.controls = { ...car.controls, throttle: 1, brake: 0, handbrake: false, steer: Math.sign(run.slip) * 0.9 };
        return step(dt, w);
      };
    },
    options,
  );
}

/** Roars as a T. rex in Lytton Square beside the green car, with a sandwich dropped in front. */
async function roarDowntown(page) {
  await page.getByRole('tab', { name: 'You' }).click();
  await page.locator('#play-as [data-mode=dino]').click();
  await page.locator('[data-dino=rex]').click();
  await play(page);
  await setSky(page, 16);
  await stage(page, true);
  await page.waitForFunction(() => window.simulator.traffic.people.some((p) => !p.cycle && !p.bench && !p.down));
  await sim(page, () => {
    const { game, traffic } = window.simulator;
    const w = game.walker;
    const b = game.entry('mine').physics.body;
    const { x, z } = b.position;
    const { x: fx, z: fz } = b.forward;
    w.yaw = Math.atan2(-fx, -fz);
    window.stage.hold([x + fx * 10.5 - fz * 3.4, w.y + 0.8, z + fz * 10.5 + fx * 3.4],
      [w.x + fx, w.y + 3.2, w.z + fz], 52);
    // Hold a pedestrian in the foreground until the first roar.
    window.stage.each.push(() => {
      if (game.dinoTown.food.some((f) => Math.hypot(f.x - w.x, f.z - w.z) < 9)) return;
      const p = traffic.people.find((p) => !p.cycle && !p.bench && !p.down);
      if (p) Object.assign(p, { x: w.x + fx * 6, z: w.z + fz * 6, y: w.y, panic: 0, startledByDino: true });
    });
  });
  await wait(page, 1500);
  // After the first roar, let the pedestrians scatter. Catch the second roar over the dropped food.
  // One roar doesn't always shake a sandwich loose.
  for (let i = 0; ; i++) {
    await tap(page, 'r');
    const dropped = await page.waitForFunction(() => {
      const { walker, dinoTown } = window.simulator.game;
      return dinoTown.food.some((f) => Math.hypot(f.x - walker.x, f.z - walker.z) < 9);
    }, null, { timeout: 5000 }).catch(() => null);
    if (dropped) break;
    if (i > 4) throw new Error('Nobody dropped a sandwich');
  }
  await wait(page, 1800);
  await tap(page, 'r');
  await wait(page, 250);
}

/** Walks up to someone in `activities.map` (Lou, Chief Ruiz…), talks, and says `yes`. */
async function agree(page, who, yes) {
  const at = await sim(page, (who) => window.simulator.activities.map[who], who);
  await sim(page, (at) => window.simulator.game.travel({ x: at.x + 1.5, z: at.z, yaw: Math.PI / 2 }), at);
  await wait(page, 1500);
  await page.keyboard.press('e');
  await page.locator('#dialogue').waitFor({ state: 'visible' });
  for (let i = 0; i < 6 && (await page.locator('#dialogue').isVisible()); i++) {
    const answer = page.locator('#dialogue-choices button', { hasText: yes });
    await ((await answer.count()) ? answer : page.locator('#dialogue-choices button').first()).click();
    await wait(page, 300);
  }
  await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
  await wait(page, 500);
}

/** Gets into a vehicle by its id from where you stand: its door, then E. */
async function getIn(page, id) {
  await sim(page, (id) => Object.assign(window.simulator.game.walker, window.simulator.game.entryPoint(id, -1)), id);
  await wait(page, 300);
  await page.keyboard.press('e');
  await wait(page, 600);
}

/** The game's own LAN server (`npm run lan`), started for the multiplayer shots. */
let lan;
async function lanServer(dist) {
  if (lan) return lan.base;
  const port = await freePort(),
    setupPort = await freePort();
  const proc = spawn('node', ['scripts/lan.mjs'], {
    cwd: root,
    // LAN_OUT_DIR is taken from the repo root; a party save of the shots' own.
    env: { ...process.env, LAN_PORT: String(port), LAN_SETUP_PORT: String(setupPort), LAN_OUT_DIR: relative(root, dist), LAN_PARTY_FILE: join(dist, 'party.json') },
    stdio: 'pipe',
  });
  let log = '';
  proc.stdout.on('data', (d) => (log += d));
  proc.stderr.on('data', (d) => (log += d));
  for (let i = 0; !log.includes('Ctrl+C to stop'); i++) {
    if (proc.exitCode !== null || i > 150) throw new Error('The LAN server did not start:\n' + log);
    await new Promise((r) => setTimeout(r, 200));
  }
  lan = { proc, base: `https://localhost:${port}/`, kill: () => proc.kill() };
  return lan.base;
}

/** A player joining the lobby from a page of their own, as from an iPad. */
async function joinAs(ctx, name, options) {
  const base = await lanServer(ctx.dist);
  const page = await open(ctx.browser, base, { ...options, context: { ignoreHTTPSErrors: true, ...options?.context } });
  await page.getByRole('button', { name: 'Join game' }).click();
  const lobby = page.locator('#lobby');
  await lobby.waitFor({ state: 'visible' });
  const field = lobby.getByRole('textbox', { name: 'Your name' });
  await field.fill(name);
  await field.press('Enter');
  await lobby.getByRole('list', { name: 'Players' }).getByText(name).waitFor({ timeout: 90_000 });
  return page;
}

/** Shots that open their own pages. */
const ownPages = new Set(['preview', 'rallymovie', 'ipad', 'lobby', 'friends', 'seasons', 'team']);

async function formulaSession(page, mode) {
  await page.getByRole('tab', { name: 'Activities' }).click();
  await page.getByRole('searchbox', { name: 'Search activities' }).fill('Formula racing');
  await page.getByRole('button', { name: 'Garage: Formula racing', exact: true }).click();
  const garage = page.locator('#formula-garage');
  await garage.getByRole('button', { name: /Scarlet/ }).click();
  await garage.getByRole('button', { name: mode }).click();
  await page.locator('#formula-timing').waitFor({ state: 'visible' });
}

/** Each shot: a fresh page with the menu loaded, and the file it saves. */
const shots = {
  async downtown(page) {
    await play(page);
    await setSky(page, 16.5);
    await wait(page, 3000);
    await snap(page, 'downtown');
  },
  async firstcar(page) {
    await play(page);
    await setSky(page, 20.05);
    await stage(page);
    await sim(page, () => {
      const { game, world } = window.simulator;
      // Use the pickup's headlights just behind the camera to light the green paint at dusk.
      const pickup = { id: 'pickup-fill', model: 'pickup', x: 20.43, z: 1.05, yaw: 1.74 };
      game.parkExtra(pickup);
      if (!game.startDrive(pickup.id, pickup)) throw new Error('Could not switch on the pickup headlights');
      game.car.place(world, pickup.x, pickup.z, pickup.yaw);
      const maluch = game.entry('mine').physics;
      maluch.place(world, 9, 3, 2.29 - Math.PI);
      maluch.body.wake();
      // Low across Throckmorton, with the redwoods and the lit shop windows in view.
      window.stage.view = () => {
        const { y } = maluch.body.position;
        return { eye: [14.58, y + 0.68, 2.56], at: [9.03, y + 0.73, 3.41], fov: 39 };
      };
    });
    await wait(page, 3000);
    await snap(page, 'first-car');
  },
  async roar(page) {
    await roarDowntown(page);
    await snap(page, 'downtown-roar');
  },
  // The picture a shared link shows (specs/00-project-scaffold.md#playing-on-the-web).
  async preview(_, ctx) {
    // The page's whole width comes out 1200 wide.
    const page = await open(ctx.browser, ctx.url, { context: { deviceScaleFactor: 0.75 } });
    await roarDowntown(page);
    await hideHud(page);
    const clip = { x: 0, y: 0, width: 1600, height: 840 };
    await page.screenshot({ path: join(root, 'public', 'link-preview.jpg'), type: 'jpeg', quality: 88, clip });
    console.log('  saved public/link-preview.jpg');
  },
  async grid(page) {
    await formulaSession(page, /AI race/);
    await setSky(page, 17.8);
    await stage(page, true);
    await sim(page, () => {
      window.stage.orbit('formula-88', { yaw: 0.16, rise: 0.2, range: 6.35, ahead: 5, lift: 0.35, fov: 35 });
    });
    await page.waitForFunction(() => document.querySelector('#formula-lights').textContent === '🔴'.repeat(5));
    await snap(page, 'lagunitas-grid');
  },
  async ghost(page) {
    await formulaSession(page, /Practice/);
    await setSky(page, 16);
    await stage(page);
    await sim(page, () => {
      // Feed a clean lap to the practice recorder as in the Formula browser test.
      // On lap two run just to its right as the ghost passes the player.
      const { game, world, formula } = window.simulator;
      const lap = world.lagunitas.lap;
      const car = game.car;
      const start = game.time + 2;
      const speed = lap.length / 105;
      const sample = (s, offset = 0) => {
        const p = lap.at(643 + s, offset);
        car.place(world, p.x, p.z, p.yaw, p.y + car.cgHeight);
        game.time = start + s / speed;
        formula.step();
      };
      for (let s = -5; s < lap.length + 5; s += 5) sample(s);
      const turn = 945;
      for (let s = lap.length + 5; s < lap.length + turn; s += 5) sample(s, 3);
      if (!formula.grid().drivers[0].best) throw new Error('No clean lap recorded');
      const p = lap.at(643 + turn, 3);
      car.place(world, p.x, p.z, p.yaw);
      game.center();
      window.stage.each.push(() => {
        game.time = start + (lap.length + turn + 4) / speed;
      });
      window.stage.orbit('formula-88', { yaw: -0.18, rise: 0.23, range: 8, ahead: 3, lift: 0.25, fov: 35 });
    });
    await wait(page, 2600);
    await snap(page, 'practice-ghost');
  },
  async streetformula(page) {
    await page.locator('#your-car').selectOption('formula');
    await play(page);
    await setSky(page, 16);
    await board(page, 'mine');
    await stage(page);
    await sim(page, () => {
      const { game } = window.simulator;
      const b = game.car.body;
      const { x, z } = b.position;
      const { x: fx, z: fz } = b.forward;
      game.parkExtra({
        id: 'school-run', model: 'schoolBus', x: x - fx * 3 + fz * 4, z: z - fz * 3 - fx * 4, yaw: b.yaw,
      });
      window.stage.orbit('mine', { yaw: Math.PI - 0.5, rise: 0.12, range: 7.2, ahead: -0.6, lift: 0.8, fov: 44 });
    });
    await wait(page, 2800);
    await snap(page, 'formula-downtown');
  },
  async pack(page) {
    await formulaSession(page, /AI race/);
    await setSky(page, 16.6);
    await stage(page);
    // Our red car in among the rivals as they come down the straight toward turn one.
    await sim(page, () => {
      const { formula, game, world } = window.simulator;
      const { lap } = world.lagunitas;
      window.stage.each.push(() => {
        const g = formula.grid();
        if (!g || g.start === null || game.time < g.start + 2) return;
        const rivals = g.drivers.filter((d) => d.ai).map((d) => lap.project(d.x, d.z).s).sort((a, b) => b - a);
        const p = lap.at(rivals[3] - 9, 2.5);
        game.car.place(world, p.x, p.z, p.yaw);
        game.car.body.velocity = game.car.body.forward.scale(45);
      });
    });
    await page.waitForFunction(
      () => {
        const { formula, game } = window.simulator;
        const g = formula.grid();
        return g && g.start !== null && game.time > g.start + 9.5;
      },
      null,
      { timeout: 40_000, polling: 16 },
    );
    // Through a long lens, so the cars stack up.
    await freeze(page, 'current', { from: 3, up: 6, range: 45, side: -2.6, lift: 0.9, fov: 12 });
    await snap(page, 'formula-pack');
  },
  async busghost(page) {
    await play(page);
    await setSky(page, 16.4);
    await stage(page);
    // A school bus on its second lap, chasing the ghost of its first.
    await sim(page, () => {
      const { game, laps, world } = window.simulator;
      const { lap, pitLane } = world.lagunitas;
      game.travel(pitLane[0]);
      if (!game.takeOut('schoolBus', pitLane)) throw new Error('No room for the school bus');
      const { car } = game;
      const start = game.time + 2;
      const speed = lap.length / 190;
      const sample = (s, offset = 0) => {
        const p = lap.at(643 + s, offset);
        car.place(world, p.x, p.z, p.yaw, p.y + car.cgHeight);
        car.body.velocity = car.body.forward.scale(speed);
        game.time = start + s / speed;
        laps.step();
      };
      const turn = 930;
      for (let s = -6; s < lap.length + 6; s += 3) sample(s);
      for (let s = lap.length + 6; s < lap.length + turn; s += 3) sample(s, 3.4);
      if (!laps.laps.ghostAt(game.time)) throw new Error('No ghost');
      const p = lap.at(643 + turn, 3.4);
      window.stage.each.push(() => {
        car.place(world, p.x, p.z, p.yaw);
        game.time = start + (lap.length + turn + 9) / speed;
      });
    });
    await wait(page, 2500);
    await freeze(page, 'current', { from: 163, up: 16, range: 19, ahead: 3, lift: -0.4, fov: 40 });
    await snap(page, 'school-bus-ghost');
  },
  async rally(page) {
    await play(page);
    await setSky(page, 18.4);
    await stage(page);
    // The GRP-B flicked through a bend on Ridgecrest, caught as the exhaust bangs on the upshift.
    await slide(page, { stage: 'laureldell', model: 'grpb', at: 1095, speed: 13, to: 20, slip: -30 });
    await page.waitForFunction(
      () => {
        const { app } = window.simulator;
        const flames = app.root.findByName('Exhaust flames');
        if (!flames?.enabled || flames.render.meshInstances[0].mesh.primitive[0].count < 200 || window.slide.t < 0.8) return false;
        app.timeScale = 0;
        return true;
      },
      null,
      { polling: 16 },
    );
    await freeze(page, 'current', { from: -140, up: 8, range: 6.6, ahead: 1, lift: 0.45, fov: 45 });
    await snap(page, 'rally-flick');
  },
  // The moving picture at the top of the README: every frame drawn in full, however long it takes.
  async rallymovie(_, ctx) {
    const page = await open(ctx.browser, ctx.url, { clock: true, query: '&traffic=off', context: { viewport: { width: 1600, height: 760 }, deviceScaleFactor: 0.55 } });
    await play(page);
    await setSky(page, 18.4);
    await stage(page);
    // Its own clock from here on: it moves only when a frame is due. Out of a left into a right.
    await page.clock.pauseAt(await page.evaluate(() => Date.now() + 100));
    await slide(page, { stage: 'laureldell', model: 'grpb', at: 1036, speed: 14, to: 19, auto: 32 });
    const frames = mkdtempSync(join(tmpdir(), 'anything-simulator-frames-'));
    // The camera follows the road rather than the nose, so the tail is seen to swing.
    await sim(page, () => {
      const { game } = window.simulator;
      let yaw = null;
      window.stage.orbit(
        () => {
          const { position: p, velocity: v } = game.car.body;
          const way = Math.atan2(-v.x, -v.z);
          yaw = yaw === null ? way : yaw + Math.atan2(Math.sin(way - yaw), Math.cos(way - yaw)) * 0.12;
          return { x: p.x, y: p.y, z: p.z, yaw };
        },
        { yaw: 0.35, rise: 0.17, range: 7.4, ahead: 2, lift: 0.5, low: 0.6, fov: 50 },
      );
    });
    const step = 1000 / 18;
    for (let i = 0; i < 12; i++) await page.clock.runFor(step);
    for (let i = 0; i < 84; i++) {
      await page.clock.runFor(step);
      await page.screenshot({ path: join(frames, `${String(i).padStart(3, '0')}.png`) });
    }
    const encode = `import glob, sys
from PIL import Image
f = [Image.open(p).convert('RGB') for p in sorted(glob.glob(sys.argv[1] + '/*.png'))]
f[0].save(sys.argv[2], save_all=True, append_images=f[1:], duration=56, loop=0, quality=62, method=4)`;
    const made = spawnSync('python3', ['-c', encode, frames, join(out, 'rally-flick.webp')], { stdio: 'inherit' });
    rmSync(frames, { recursive: true, force: true });
    if (made.status !== 0) throw new Error('Could not make the movie: it takes Python 3 with Pillow');
    console.log('  saved docs/screenshots/rally-flick.webp');
  },
  async rallycars(page) {
    await play(page);
    await setSky(page, 18.4);
    await stage(page);
    await sim(page, () => {
      const { game } = window.simulator;
      const { x, z } = game.entry('trial-laureldell-car').physics.body.position;
      game.travel({ x: x + 3, z: z + 8, yaw: 0 });
    });
    await wait(page, 4000);
    await freeze(page, 'trial-laureldell-car', { from: 38, up: 6, range: 7.4, side: 1.1, lift: 0.25, fov: 42 });
    await snap(page, 'rally-cars');
  },
  async pacenotes(page) {
    await play(page);
    await setSky(page, 17.6);
    await stage(page, true);
    // From the start of a stage, sliding through its first bends as the co-driver calls the next.
    await sim(page, () => {
      const { activities, game } = window.simulator;
      const [a] = activities.map.trials.find((t) => t.id === 'rockspring').points;
      game.travel({ x: a.x + 3, z: a.z, yaw: 0 });
    });
    await wait(page, 1500);
    await slide(page, { stage: 'rockspring', model: 'wrc', at: 3, speed: 0.01 });
    await wait(page, 900);
    await page.keyboard.press('e');
    await wait(page, 4600);
    await sim(page, () => (window.slide.going = false));
    await slide(page, { stage: 'rockspring', at: 4, speed: 13, to: 17, auto: 28 });
    await page.waitForFunction(() => window.slide.s > 112, null, { polling: 16 });
    await freeze(page, 'current', { from: 150, up: 12, range: 7, lift: 0.9, fov: 55 });
    await snap(page, 'pace-notes');
  },
  async pets(page) {
    await play(page);
    await setSky(page, 10.5);
    await stage(page);
    // At Depot Pets' door with a new dog.
    const shop = await sim(page, () => {
      const { game } = window.simulator;
      const a = { x: 57.7, z: 38.4 },
        b = { x: 40.9, z: 44.1 };
      const yaw = Math.atan2(b.z - a.z, a.x - b.x);
      const x = (a.x + b.x) / 2,
        z = (a.z + b.z) / 2;
      game.travel({ x: x + 4.2 * Math.sin(yaw), z: z + 4.2 * Math.cos(yaw), yaw });
      game.pet = 'dog';
      return { x, z, yaw: yaw + Math.PI };
    });
    await wait(page, 4000);
    await sim(page, (shop) => {
      const { app, game } = window.simulator;
      app.timeScale = 0;
      const at = { ...shop, y: game.walker.y + 1.45 };
      window.stage.orbit(() => at, { yaw: Math.PI + 0.5, rise: 0.05, range: 9.6, ahead: 0, lift: 0.35, low: 0.35, fov: 50 });
    }, shop);
    await wait(page, 900);
    await snap(page, 'depot-pets');
  },
  async drive(page) {
    await play(page);
    await setSky(page, 17.6);
    await board(page, 'mine');
    await hideBeacon(page);
    // Low off the front corner, the Maluch coming down Miller Avenue toward you.
    await orbitCam(page, 'mine', { yaw: Math.PI - 0.6, rise: 0.08, range: 8, ahead: -3, lift: 0.4 });
    await page.keyboard.down('w');
    await wait(page, 4500);
    await snap(page, 'drive');
    await page.keyboard.up('w');
  },
  async jumpers(page) {
    await play(page);
    await setSky(page, 16.8);
    await stage(page);
    await sim(page, () => {
      const { activities, game } = window.simulator;
      if (!activities.startFireRun('smokejumpers', game)) throw new Error('Smokejumpers unavailable');
    });
    await page.waitForFunction(() => window.simulator.activities.fireRun?.phase === 'run');
    await wait(page, 3500);
    await sim(page, () => {
      const { activities, game } = window.simulator;
      const run = activities.fireRun;
      if (!run.toBack(game)) throw new Error('Could not hand off the airplane');
      // Look out through the open ramp as the last pair walks up to the edge.
      window.stage.view = () => {
        const a = game.holdPoint(0, 4.25);
        const b = game.holdPoint(0, 10);
        if (a && b) return { eye: [a.x, a.y + 1.6, a.z], at: [b.x, b.y + 0.7, b.z], fov: 56 };
      };
    });
    await page.waitForFunction(() => window.simulator.activities.fireRun.crew[3].state === 'falling', null, { timeout: 90000 });
    await snap(page, 'open-ramp');
    await page.waitForFunction(() => window.simulator.activities.fireRun.crew[7].state === 'canopy');
    await sim(page, () => {
      const { activities } = window.simulator;
      window.stage.view = () => {
        const crew = activities.fireRun.crew;
        const lead = crew[0];
        const m = crew[7];
        const span = Math.hypot(m.x - lead.x, m.z - lead.z);
        const x = (m.x - lead.x) / span;
        const z = (m.z - lead.z) / span;
        return {
          eye: [m.x + 17 * x + 9 * z, m.y + 10, m.z + 17 * z - 9 * x],
          at: [m.x - 8 * x + z, m.y + 1.5, m.z - 8 * z - x],
          fov: 39,
        };
      };
    });
    await wait(page, 3000);
    await snap(page, 'smokejumpers');
  },
  async radio(page) {
    await season(page, 'Autumn');
    await play(page);
    await setSky(page, 18.09, 'foggy');
    await stage(page);
    const start = await sim(page, () => {
      const { game, weather } = window.simulator;
      // Stage Vega's pass in free roam. The mission normally clears the fog.
      weather.fogTop = () => 90;
      const plane = game.entry('cargo');
      Object.assign(plane.physics, { gearDown: false, gear: 0, airborne: true });
      const start = game.time;
      const vx = 78 * Math.sin(2.12);
      const vz = 78 * Math.cos(2.12);
      const yaw = Math.atan2(-vx, -vz);
      // Track the tanker from off the nose. Leave the valley under the drop and the summit above the wing.
      window.stage.each.push(() => {
        const t = game.time - start - 3.2;
        const x = 710 + vx * t;
        const z = 150 + vz * t;
        game.flyTanker({ x, y: 310, z, yaw, vx, vz }, true);
        const body = plane.physics.body;
        body.orientation = body.orientation.constructor.fromYawPitchRoll(yaw, 0, -0.22);
        window.stage.hold([x + 53.13, 314, z + 20.65], [x - 2.9, 309, z + 7.46], 35);
      });
      return start;
    });
    await page.waitForFunction((start) => window.simulator.game.time >= start + 3.2, start);
    // From off her right wing: Mt. Tam above the fog, and the line of retardant falling behind.
    await freeze(page, 'cargo', { from: -68, up: 4, range: 50, ahead: -4, lift: -3, fov: 40 });
    await snap(page, 'vegas-drop');
  },
  async sugar(page) {
    await play(page);
    await setSky(page, 16.6);
    await stage(page);
    // Turning north around Belvedere Point in the afternoon sun, seen from the south: the point's
    // wooded hill and Tiburon behind the boat, the sugar lit white.
    await sim(page, () => {
      const { activities, game } = window.simulator;
      const i = activities.map.courses.findIndex((c) => c.id === 'sugarRun');
      if (!activities.startChallenge(i, game)) throw new Error('Sugar Run unavailable');
      const { run } = activities.running;
      const g = run.course.rings[3];
      run.next = 3;
      const yaw = Math.atan2(-g.dx, -g.dz);
      game.boat.place(game.world, g.x - 125 * g.dx, g.z - 125 * g.dz, yaw);
      const b = game.boat.body;
      b.velocity = b.forward.scale(31);
      window.stage.view = () => {
        const q = game.boat.body.position;
        return { eye: [q.x, q.y + 4.5, q.z + 22], at: [q.x, q.y + 1.6, q.z], fov: 40 };
      };
    });
    await page.keyboard.down('w');
    await wait(page, 2600);
    await page.keyboard.down('a');
    await page.waitForFunction(() => window.simulator.activities.running.run.sugar < 0.985, null, { timeout: 20_000 });
    await wait(page, 900);
    await freeze(page, 'current', { from: -122, up: 9, range: 11, lift: -0.3, fov: 46 });
    await snap(page, 'sugar-run');
  },
  async rain(page) {
    await play(page);
    await setSky(page, 16.5, 'stormy');
    // Get in, let the ground soak up the rain, then drive off through it.
    await board(page, 'mine');
    await wait(page, 7000);
    await page.keyboard.down('w');
    await wait(page, 4500);
    await snap(page, 'rain');
    await page.keyboard.up('w');
  },
  async binoculars(page) {
    await play(page);
    await setSky(page, 16.2);
    await travel(page, 'Richardson Bay Airfield');
    // From the airfield's shore, across the water toward Mt. Tam through the binoculars.
    const top = await summit(page);
    await sim(
      page,
      (top) => {
        const { game, world } = window.simulator;
        const w = game.walker;
        // Walk out toward the mountain, past the parked airplanes, to the last dry ground.
        const d = Math.hypot(top.x - w.x, top.z - w.z);
        const ux = (top.x - w.x) / d,
          uz = (top.z - w.z) / d;
        let r = 0;
        for (let k = 10; k <= 200; k += 5) if (world.ground(w.x + ux * k, w.z + uz * k, 1e4).y > world.waterLevel + 0.5) r = k;
        game.travel({ x: w.x + ux * r, z: w.z + uz * r, yaw: Math.atan2(-ux, -uz) });
        const far = Math.hypot(top.x - w.x, top.z - w.z);
        game.toggleBinoculars();
        game.binoculars = 6;
        game.lookPitch = Math.atan2(top.h * 0.6 - w.y, far);
      },
      top,
    );
    await wait(page, 3000);
    await snap(page, 'binoculars');
  },
  async fly(page) {
    await play(page);
    await setSky(page, 17.3);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'plane');
    await launch(page, 'plane', 260, 55);
    await hideHud(page);
    // Off the right wingtip and a little above, Mt. Tam ahead across the bay.
    await orbitCam(page, 'plane', { yaw: 1.0, rise: 0.25, range: 16, ahead: 14, lift: -4 });
    await wait(page, 3500);
    await snap(page, 'cessna-over-the-bay');
  },
  async hercules(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'cargo');
    await launch(page, 'cargo', 450, 60);
    await sim(page, () => Object.assign(window.simulator.game.entry('cargo'), { rampDown: true, ramp: 1 }));
    // The lifted plane holds still until something wakes it, and E (which can't get out up
    // here) does. Then the chase camera settles behind the open ramp.
    await wait(page, 5000);
    await tap(page, 'e');
    await wait(page, 2400);
    await snap(page, 'c-130-ramp-open');
  },
  async parachute(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'cargo');
    await launch(page, 'cargo', 450, 60);
    await sim(page, () => Object.assign(window.simulator.game.entry('cargo'), { rampDown: true, ramp: 1 }));
    await wait(page, 2000);
    // Jump out the back, then open the parachute.
    await sim(page, () => {
      const { game } = window.simulator;
      game.entry('cargo').physics.airborne = true;
      game.interact();
    });
    await wait(page, 2000);
    await tap(page, ' ');
    await wait(page, 3000);
    await snap(page, 'parachute');
  },
  async zombies(page) {
    await play(page);
    await setSky(page, 19.7);
    await travel(page, 'Old Railroad Grade');
    await sim(page, () => {
      const { game, monsters } = window.simulator;
      const w = game.walker;
      // Down the grade, past the redwood beside the arrival spot.
      w.yaw += 0.45;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      monsters.addGroup('zombie', w.x + fx * 10, w.z + fz * 10, 5);
      monsters.addGroup('brute', w.x + fx * 16 + fz * 4, w.z + fz * 16 - fx * 4, 1);
      monsters.addGroup('slime', w.x + fx * 8 - fz * 4, w.z + fz * 8 + fx * 4, 1);
      monsters.addGroup('runner', w.x + fx * 13 - fz * 7, w.z + fz * 13 + fx * 7, 2);
      game.lookPitch = 0;
    });
    await page.keyboard.press('3');
    await page.mouse.down({ button: 'right' });
    await wait(page, 900);
    await snap(page, 'zombies-at-dusk');
    await page.mouse.up({ button: 'right' });
  },
  async dive(page) {
    await play(page);
    await setSky(page, 13);
    // Over the sunken sailboat, which lies on the deepest floor east of downtown.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const t = world.terrain;
      let best = { x: 0, z: 0, depth: -Infinity };
      for (let x = Math.max(t.minX, 0); x <= t.maxX; x += 25)
        for (let z = t.minZ; z <= t.maxZ; z += 25) {
          const depth = world.waterLevel - world.ground(x, z, world.waterLevel).y;
          if (depth > best.depth) best = { x, z, depth };
        }
      Object.assign(game.walker, { x: best.x + 5, z: best.z + 5, y: -1.25, yaw: Math.atan2(5, 5) });
    });
    await wait(page, 300);
    await page.keyboard.down('c');
    await wait(page, 8000);
    await page.keyboard.up('c');
    // Schools spawn out of sight, so bring the nearest one round in front of the diver.
    await sim(page, () => {
      const { game, sealife } = window.simulator;
      const w = game.walker;
      game.lookPitch = -0.35;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      const s = [...sealife.schools].sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
      if (!s) return;
      const x = w.x + fx * 5 + fz * 3,
        z = w.z + fz * 5 - fx * 3;
      Object.assign(s, { x, y: w.y + 1.5, z, target: { x, z } });
      for (const f of s.members) Object.assign(f, { x: x + f.offset.x, y: s.y + f.offset.y, z: z + f.offset.z });
    });
    await wait(page, 500);
    await snap(page, 'diving');
  },
  async police(page) {
    await play(page);
    await setSky(page, 20.1);
    await sim(page, () => {
      const { game } = window.simulator;
      const [a, b] = game.police.officers;
      const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
      game.travel({ x: mid.x - Math.sin(a.yaw) * 4, z: mid.z - Math.cos(a.yaw) * 4, yaw: a.yaw + Math.PI });
    });
    await wait(page, 600);
    await board(page, 'police-0');
    await tap(page, 'l');
    await wait(page, 1500);
    await hideHud(page);
    // Sergeant Ogden's blue ? would stand in the middle of the view.
    await sim(page, () => {
      const { app } = window.simulator;
      app.on('update', () => {
        for (const e of app.root.find((e) => e.name === 'Activity')) e.enabled = false;
      });
    });
    // Off the cruiser's other front corner from the officers.
    const view = await sim(page, () => {
      const { position: p, forward: f } = window.simulator.game.entry('police-0').physics.body;
      const a = Math.atan2(f.x, f.z) + 0.75;
      return { eye: [p.x + Math.sin(a) * 7.5, p.y + 2.2, p.z + Math.cos(a) * 7.5], at: [p.x, p.y + 0.6, p.z] };
    });
    await freeCam(page, view.eye, view.at);
    // The light bar takes turns, red then blue.
    await wait(page, 860);
    await snap(page, 'police-cruiser');
  },
  async mayor(page) {
    await play(page);
    await setSky(page, 11);
    await sim(page, () => {
      const { game, story } = window.simulator;
      const m = story.map.characters.mayor;
      Object.assign(game.walker, { x: m.x + 1.3, z: m.z + 0.4 });
    });
    await wait(page, 600);
    await page.keyboard.press('e');
    await wait(page, 600);
    await snap(page, 'mayor-rosa');
  },
  async map(page) {
    await play(page);
    await page.keyboard.press('Tab');
    await wait(page, 1200);
    await snap(page, 'big-map');
  },
  async garage(page) {
    await play(page);
    await setSky(page, 15);
    // The Trail pickup, parked on the first garage's pad.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const g = game.garages[0];
      game.travel({ x: g.x + 8, z: g.z, yaw: 0 });
      const e = game.entry('pickup');
      e.physics.place(world, g.x, g.z, g.yaw);
      e.physics.body.wake();
      Object.assign(game.walker, game.entryPoint('pickup', -1));
      game.interact();
    });
    await page.locator('#garage').waitFor({ state: 'visible', timeout: 10000 });
    await page.getByLabel('Rocket pod').check();
    await page.getByLabel('Ram plate').check();
    await wait(page, 800);
    await snap(page, 'garage');
  },
  async aerial(page) {
    await play(page);
    await setSky(page, 14.5);
    await hideHud(page);
    // High over the bay side of downtown, looking up the valley to Mt. Tam.
    const top = await summit(page);
    const start = await sim(page, () => window.simulator.world.places.start);
    const dx = start.x - top.x,
      dz = start.z - top.z,
      l = Math.hypot(dx, dz);
    await freeCam(page, [start.x + (dx / l) * 900, 420, start.z + (dz / l) * 900], [top.x, top.h * 0.6, top.z]);
    await wait(page, 5000);
    await snap(page, 'mill-valley-from-above');
  },
  async night(page) {
    await play(page);
    await setSky(page, 22.5);
    await hideHud(page);
    // High over the houses north of downtown, looking south over the town's lights to the
    // Milky Way, its core low in the south late at night, with the moon off to the east.
    const view = await sim(page, () => {
      const { world, game, app } = window.simulator;
      const s = world.places.start;
      const ex = s.x - 120,
        ez = s.z - 300;
      game.travel({ x: ex, z: ez, yaw: 0 });
      // The story's yellow objective beacon would stand in the middle of the view.
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const y = world.ground(ex, ez, 900).y + 70;
      return { eye: [ex, y, ez], at: [s.x + 60, y + 50, s.z + 800] };
    });
    await wait(page, 4000);
    await freeCam(page, view.eye, view.at);
    await wait(page, 3000);
    await snap(page, 'night-over-mill-valley');
  },
  async stinson(page) {
    await play(page);
    await setSky(page, 18.2);
    await hideHud(page);
    // Find Stinson Beach's shoreline toward the open sea, and stand the player there so the
    // ocean and the detailed ground are drawn around the camera.
    const view = await sim(page, () => {
      const { world, game } = window.simulator;
      const town = world.places.towns.find((t) => /Stinson/.test(t.name)) ?? world.places.towns[0];
      const depthAt = (x, z) => world.waterLevel - world.ground(x, z, world.waterLevel).y;
      let sea = { a: 0, depth: -Infinity };
      for (let a = 0; a < Math.PI * 2; a += Math.PI / 36) {
        const depth = depthAt(town.x + Math.sin(a) * 600, town.z + Math.cos(a) * 600);
        if (depth > sea.depth) sea = { a, depth };
      }
      const sx = Math.sin(sea.a),
        sz = Math.cos(sea.a);
      let r = 0;
      while (r < 1500 && world.ground(town.x + sx * r, town.z + sz * r, 50).y >= world.waterLevel) r += 5;
      const shore = { x: town.x + sx * r, z: town.z + sz * r };
      // Along the beach to one side, looking out past the breakers.
      const ex = shore.x - sx * 60 + sz * 90,
        ez = shore.z - sz * 60 - sx * 90;
      game.travel({ x: ex, z: ez, yaw: 0 });
      return { eye: [ex, world.ground(ex, ez, 200).y + 14, ez], at: [shore.x + sx * 120 - sz * 60, 0, shore.z + sz * 120 + sx * 60] };
    });
    await wait(page, 4000);
    await freeCam(page, view.eye, view.at);
    await wait(page, 3000);
    await snap(page, 'stinson-beach-surf');
  },
  async eyeblast(page) {
    await playAs(page, /Eyeblast/);
    await setSky(page, 18.3);
    await wait(page, 1500);
    // Someone on the sidewalk 5 m ahead, in line with the over-the-shoulder crosshair.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const w = game.walker;
      const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
      p.pace = 0.0001;
      const yaw = p.yaw;
      Object.assign(w, { x: p.x + Math.sin(yaw) * 5 - Math.cos(yaw) * 0.6, z: p.z + Math.cos(yaw) * 5 + Math.sin(yaw) * 0.6, y: p.y, yaw });
      game.lookPitch = -0.1;
    });
    await wait(page, 400);
    await page.mouse.down();
    await wait(page, 300);
    await hideHud(page);
    // From the side, so the beam crosses the picture: off his right shoulder, a little ahead.
    const view = await sim(page, () => {
      const { game, app } = window.simulator;
      const w = game.walker;
      // The story's yellow objective beacon would stand in the middle of the view.
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      return { eye: [w.x + fx * 2.5 - fz * 4.5, w.y + 2.1, w.z + fz * 2.5 + fx * 4.5], at: [w.x + fx * 3, w.y + 1.3, w.z + fz * 3] };
    });
    await freeCam(page, view.eye, view.at);
    await wait(page, 300);
    await snap(page, 'eyeblast-eye-beam');
    await page.mouse.up();
  },
  async webshot(page) {
    await playAs(page, /Webshot/);
    await setSky(page, 16.5);
    await wait(page, 1500);
    // Out on Miller Avenue ahead of the Maluch, facing down the street: look up and hold to
    // swing, then look ahead down the street mid-swing.
    await sim(page, () => {
      const { game } = window.simulator;
      const { position: p, forward: f } = game.entry('mine').physics.body;
      Object.assign(game.walker, { x: p.x + f.x * 10, z: p.z + f.z * 10, yaw: Math.atan2(-f.x, -f.z) });
      game.lookPitch = 0.5;
    });
    await wait(page, 300);
    await page.mouse.down();
    await wait(page, 1300);
    await sim(page, () => {
      window.simulator.game.lookPitch = 0.05;
    });
    await wait(page, 300);
    await snap(page, 'webshot-swinging');
    await page.mouse.up();
  },
  async steelsuit(page) {
    await playAs(page, /Steelsuit/);
    await setSky(page, 17.4);
    await wait(page, 1500);
    // Jump, Space again to fly, climb over the rooftops, then cruise along looking down on town.
    await tap(page, ' ');
    await wait(page, 150);
    await page.keyboard.down(' ');
    await wait(page, 2600);
    await page.keyboard.up(' ');
    await sim(page, () => {
      window.simulator.game.lookPitch = -0.25;
    });
    await page.keyboard.down('w');
    await wait(page, 1800);
    await snap(page, 'steelsuit-flying');
    await page.keyboard.up('w');
  },
  async hangreen(page) {
    await playAs(page, /Mr. Hangreen/);
    await setSky(page, 16);
    await wait(page, 1500);
    // Step up to the Maluch's side and lift it over his head.
    await sim(page, () => {
      const { game } = window.simulator;
      const b = game.entry('mine').physics.body;
      const p = b.position,
        f = b.forward;
      // Beside the car's middle, facing it.
      const sx = f.z,
        sz = -f.x;
      Object.assign(game.walker, { x: p.x + sx * 2.4, z: p.z + sz * 2.4, yaw: Math.atan2(sx, sz) });
      game.lookPitch = 0;
    });
    await wait(page, 300);
    await page.keyboard.press('3');
    await wait(page, 300);
    await page.mouse.down();
    await wait(page, 120);
    await page.mouse.up();
    await wait(page, 900);
    await stage(page);
    // Low in front of him, his face under the car, with downtown behind.
    await freeze(page, 'walker', { from: 48, up: 0, range: 6, lift: 1.05, fov: 50 });
    await snap(page, 'hangreen-lifting-a-car');
  },
  async tank(page) {
    await play(page);
    await setSky(page, 17.2);
    await boardAtBase(page, 'base-tank-0');
    // Swing the turret round to the middle Humvee down the row, then fire.
    await sim(page, () => {
      const { game } = window.simulator;
      const t = game.entry('base-tank-0').physics.body;
      const h = game.entry('base-humvee-1').physics.body.position;
      const f = t.forward;
      game.lookYaw = Math.atan2(-(h.x - t.position.x), -(h.z - t.position.z)) - Math.atan2(-f.x, -f.z);
      game.lookPitch = -0.08;
    });
    await wait(page, 4500);
    await page.mouse.down();
    await wait(page, 60);
    await page.mouse.up();
    await wait(page, 350);
    await snap(page, 'tank-firing');
  },
  async f16(page) {
    await play(page);
    await setSky(page, 17.6);
    await boardAtBase(page, 'base-f16-0');
    await launch(page, 'base-f16-0', 170, 110);
    // Gear up, and let it fly.
    await sim(page, () => {
      const p = window.simulator.game.entry('base-f16-0').physics;
      Object.assign(p, { gearDown: false, gear: 0 });
      p.body.wake();
    });
    await hideHud(page);
    // Above and behind its right wing, the mesa and the Pacific below.
    await orbitCam(page, 'base-f16-0', { yaw: 0.6, rise: 0.35, range: 24, ahead: 80, lift: -30 });
    await wait(page, 1600);
    await snap(page, 'f-16-over-bolinas');
  },
  async creator(page) {
    await page.getByRole('tab', { name: 'You' }).click();
    await page.getByRole('button', { name: 'Character' }).click();
    await wait(page, 1500);
    await snap(page, 'character-creator');
  },
  async menu(page) {
    await wait(page, 1500);
    await snap(page, 'start-menu');
  },
  async heroes(page) {
    await page.getByRole('tab', { name: 'You' }).click();
    await page.locator('#play-as [data-mode="hero"]').click();
    await page.addStyleTag({ content: '::-webkit-scrollbar { display: none }' });
    await wait(page, 1200);
    await snap(page, 'hero-picker');
  },
  async fire(page) {
    await play(page);
    await setSky(page, 18.4);
    await agree(page, 'ruiz', "Let's roll!");
    await getIn(page, 'fire-engine');
    await tap(page, 'l');
    await hideBeacon(page);
    // Parked short of the fire, facing it, from the side with the fewest redwood trunks in the
    // way of the water and of the camera (behind the truck and off to one side).
    const shot = await sim(page, () => {
      const { game, activities, forest } = window.simulator;
      const fire = activities.objective(game).target;
      const trunks = forest.trunks(fire.x, fire.z, 50);
      const near = (a, b) =>
        trunks.filter((t) => {
          const dx = b.x - a.x,
            dz = b.z - a.z;
          const k = Math.max(0, Math.min(1, ((t.x - a.x) * dx + (t.z - a.z) * dz) / (dx * dx + dz * dz)));
          return Math.hypot(a.x + dx * k - t.x, a.z + dz * k - t.z) < t.radius + 2;
        }).length;
      let best = null;
      for (let i = 0; i < 16; i++) {
        const yaw = (i / 16) * Math.PI * 2;
        const dx = Math.sin(yaw),
          dz = Math.cos(yaw);
        const truck = { x: fire.x + dx * 26, z: fire.z + dz * 26 };
        const eye = { x: fire.x + dx * 38 + dz * 8, z: fire.z + dz * 38 - dx * 8 };
        const score = near(truck, fire) * 3 + near(eye, truck) + near(eye, fire);
        if (!best || score < best.score) best = { score, yaw, truck, eye };
      }
      game.car.place(game.world, best.truck.x, best.truck.z, best.yaw);
      game.lookYaw = 0;
      game.lookPitch = 0.08;
      return { fire, ...best };
    });
    await wait(page, 2500);
    await page.mouse.down();
    await wait(page, 3000);
    await hideHud(page);
    // Behind the truck and off to one side, the stream arcing over to the flames.
    const view = await sim(
      page,
      (s) => {
        const { world } = window.simulator;
        const g = (p) => world.ground(p.x, p.z, 200).y;
        const mx = (s.truck.x + s.fire.x) / 2,
          mz = (s.truck.z + s.fire.z) / 2;
        return { eye: [s.eye.x, g(s.eye) + 5.5, s.eye.z], at: [mx, g({ x: mx, z: mz }) + 1.5, mz] };
      },
      shot,
    );
    await freeCam(page, view.eye, view.at);
    await wait(page, 800);
    await snap(page, 'fire-engine-at-a-brush-fire');
    await page.mouse.up();
  },
  async taxi(page) {
    await play(page);
    await setSky(page, 10.5);
    await agree(page, 'lou', "Let's roll!");
    // Into the sedan, pulled up at the fare's curb, and off toward the drop-off.
    await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      const car = game.vehicles
        .filter((v) => v.spec.kind === 'car' && !v.spec.bike && v.spec.seats > 1 && !v.spec.armed)
        .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0];
      Object.assign(w, game.entryPoint(car.id, -1));
    });
    await wait(page, 300);
    await page.keyboard.press('e');
    await wait(page, 600);
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const fare = activities.objective(game).target;
      game.car.place(game.world, fare.x, fare.z, 0);
    });
    await wait(page, 1500);
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const to = activities.objective(game).target;
      const at = game.car.body.position;
      game.car.place(game.world, at.x, at.z, Math.atan2(-(to.x - at.x), -(to.z - at.z)));
    });
    await wait(page, 1500);
    await snap(page, 'taxi-fare');
  },
  async bus(page) {
    await play(page);
    await setSky(page, 8.2);
    // Beside the school bus, wherever it is in traffic, then follow it from the curb ahead.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const bus = traffic.cars.find((c) => c.style === 'schoolBus');
      game.travel({ x: bus.x + 20, z: bus.z + 20, yaw: 0 });
      window.shotBus = bus;
    });
    await wait(page, 2500);
    await hideHud(page);
    await hideBeacon(page);
    await followCam(
      page,
      `() => {
        const b = window.shotBus, { world } = window.simulator;
        const fx = -Math.sin(b.yaw), fz = -Math.cos(b.yaw);
        const ex = b.x + fx * 13 + fz * 6, ez = b.z + fz * 13 - fx * 6;
        return { eye: [ex, Math.max(world.ground(ex, ez, 200).y, b.y) + 2.2, ez], at: [b.x + fx * 2, b.y + 1.6, b.z + fz * 2] };
      }`,
    );
    await wait(page, 1200);
    await snap(page, 'school-bus');
  },
  async ac130(page) {
    await play(page);
    await setSky(page, 17.8);
    await travel(page, 'Bolinas Mesa Air Base');
    const base = await sim(page, () => ({ x: window.simulator.game.walker.x, z: window.simulator.game.walker.z }));
    await getIn(page, 'base-spooky');
    // 900 m up at 90 m/s, 1.3 km off the base with it to the left.
    await sim(
      page,
      (base) => {
        const { game, world } = window.simulator;
        const b = game.plane.body;
        const f = b.forward;
        const r = 1320;
        const x = base.x - f.z * r,
          z = base.z + f.x * r;
        b.position = new b.position.constructor(x, world.ground(base.x, base.z, 500).y + 900, z);
        b.velocity = f.scale(90);
        b.wake();
      },
      base,
    );
    // From the chase camera as it flies on.
    await wait(page, 2500);
    await snap(page, 'ac-130-spooky');
  },
  async speedboat(page) {
    await play(page);
    await setSky(page, 16.8);
    await travel(page, 'Richardson Bay Marina');
    const id = await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      return game.vehicles
        .filter((v) => v.spec.name === 'Speedboat')
        .sort((a, b) => Math.hypot(a.physics.body.position.x - w.x, a.physics.body.position.z - w.z) - Math.hypot(b.physics.body.position.x - w.x, b.physics.body.position.z - w.z))[0].id;
    });
    await getIn(page, id);
    await page.keyboard.down('w');
    await wait(page, 7000);
    await snap(page, 'speedboat');
    await page.keyboard.up('w');
  },
  async apache(page) {
    await play(page);
    await setSky(page, 17.5);
    await boardAtBase(page, 'base-apache-0');
    await launch(page, 'base-apache-0', 90, 35);
    await hideHud(page);
    // High off its left side, looking down past it at the air base's runway and hangars.
    await orbitCam(page, 'base-apache-0', { yaw: -0.85, rise: 0.5, range: 26, ahead: 40, lift: -35 });
    await wait(page, 2000);
    await snap(page, 'apache-over-the-mesa');
  },
  async fjord(page) {
    await play(page);
    await setSky(page, 19.32);
    await travel(page, 'Manzanita Seaplane Base');
    await getIn(page, 'beaver');
    await stage(page);
    await sim(page, () => {
      const { game } = window.simulator;
      const plane = game.entry('beaver');
      // Look across the floats and up Lagunitas Fjord from just beyond the old dam site.
      window.stage.each.push(() => {
        window.stage.pose(plane, { x: -7310, y: 385, z: -3990, yaw: -1.7, pitch: 0.01, roll: 0.05, speed: 57 });
        Object.assign(plane.physics, { airborne: true, engine: 0.91 });
        plane.physics.controls = { ...plane.physics.controls, throttle: 0.91 };
      });
      window.stage.hold([-7323.37, 397, -3973.8], [-7310.77, 388.1, -3990.64], 40);
    });
    await wait(page, 8200);
    await snap(page, 'lagunitas-floatplane');
  },
  async seaplane(page) {
    await play(page);
    await setSky(page, 9.5);
    await travel(page, 'Manzanita Seaplane Base');
    await getIn(page, 'beaver');
    // Full throttle across the water, up on the floats.
    await page.keyboard.down('w');
    await wait(page, 2000);
    await page.keyboard.up('w');
    await wait(page, 10000);
    await hideHud(page);
    await wait(page, 300);
    await snap(page, 'seaplane-taking-off');
  },
  async wolfclaw(page) {
    await playAs(page, /Wolfclaw/);
    await setSky(page, 17);
    await wait(page, 1500);
    // Someone 1.6 m ahead on the sidewalk, held still.
    await sim(page, () => {
      const { game, traffic } = window.simulator;
      const w = game.walker;
      const p = [...traffic.people].filter((q) => !q.cycle && !q.dog).sort((a, b) => Math.hypot(a.x - w.x, a.z - w.z) - Math.hypot(b.x - w.x, b.z - w.z))[0];
      p.pace = 0.0001;
      const yaw = p.yaw;
      Object.assign(w, { x: p.x + Math.sin(yaw) * 1.6, z: p.z + Math.cos(yaw) * 1.6, y: p.y, yaw });
      game.lookPitch = 0;
    });
    await page.keyboard.press('1');
    await wait(page, 600);
    await hideHud(page);
    const view = await sim(page, () => {
      const { game, app } = window.simulator;
      app.on('update', () => {
        const beacon = app.root.findByName('Objective beacon');
        if (beacon) beacon.enabled = false;
      });
      const w = game.walker;
      const fx = -Math.sin(w.yaw),
        fz = -Math.cos(w.yaw);
      return { eye: [w.x + fx * 1.2 - fz * 3.6, w.y + 1.5, w.z + fz * 1.2 + fx * 3.6], at: [w.x + fx * 0.9, w.y + 1.1, w.z + fz * 0.9] };
    });
    await freeCam(page, view.eye, view.at);
    await page.mouse.down();
    await wait(page, 130);
    await snap(page, 'wolfclaw-claws');
    await page.mouse.up();
  },
  async billionaire(page) {
    await playAs(page, /Brooding Benevolent Billionaire/);
    await setSky(page, 19.2);
    await wait(page, 1500);
    // 60 m up over downtown, cape open, gliding down Miller Avenue.
    await sim(page, () => {
      const { game } = window.simulator;
      const w = game.walker;
      const { forward: f } = game.entry('mine').physics.body;
      const yaw = Math.atan2(-f.x, -f.z);
      Object.assign(w, { y: w.y + 60, yaw, vy: 0, airborne: true, glide: { vx: -Math.sin(yaw) * 12, vz: -Math.cos(yaw) * 12, time: 0 } });
      game.lookPitch = -0.3;
    });
    await wait(page, 1500);
    await snap(page, 'billionaire-gliding');
  },
  async trial(page) {
    await play(page);
    await setSky(page, 15);
    // The Maluch stopped in the Miller Avenue Sprint's start arch: the countdown begins.
    await board(page, 'mine');
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const s = activities.map.trials[0].start;
      game.car.place(game.world, s.x - s.dx * 6, s.z - s.dz * 6, Math.atan2(-s.dx, -s.dz));
    });
    await wait(page, 2200);
    await snap(page, 'time-trial');
  },
  async journal(page) {
    await play(page);
    await setSky(page, 13);
    // A few evenings' play: partway through the story, some medals, errands and photos.
    await sim(page, () => {
      const { story, activities } = window.simulator;
      const { map } = activities;
      Object.assign(story.progress, {
        step: 'defend',
        sightings: [0, 1, 2],
        items: { goo: 0, firstAid: 2 },
        acorns: [0, 2, 3, 5, 8, 11, 14],
        found: story.map.discoveries.slice(0, 23).map((d) => d.id),
      });
      const p = activities.progress;
      p.trials[map.trials[0].id] = { best: 38.4, medal: 'gold' };
      p.trials[map.trials[1].id] = { best: 96.1, medal: 'silver' };
      p.trials[map.trials[3].id] = { best: 141.7, medal: 'bronze' };
      p.rescues = 3;
      Object.assign(p.pizzas, { delivered: 9, stars: 22, bestShift: 5 });
      Object.assign(p.taxi, { runs: 6, stars: 14, bestShift: 5 });
      Object.assign(p.fires, { runs: 2, stars: 5, bestShift: 2 });
      Object.assign(p.tours, { runs: 1, stars: 3, bestShift: 1 });
      p.missions.getaway = 2;
      p.photos.push(...map.photos.slice(0, 7).map((s) => s.id));
    });
    await wait(page, 800);
    await page.keyboard.press('j');
    await wait(page, 800);
    await snap(page, 'journal');
  },
  async activities(page) {
    await page.getByRole('tab', { name: 'Activities' }).click();
    await page.addStyleTag({ content: '::-webkit-scrollbar { display: none }' });
    await page.getByRole('tab', { name: 'Activities' }).scrollIntoViewIfNeeded();
    await page.locator('#menu').evaluate((m) => {
      const tabs = m.querySelector('[role="tablist"]');
      for (let e = tabs; e; e = e.parentElement) if (e.scrollHeight > e.clientHeight + 4) e.scrollTop += tabs.getBoundingClientRect().top - 40;
    });
    await wait(page, 1200);
    await snap(page, 'activities-tab');
  },
  async 'winter-town'(page) {
    await season(page, 'winter');
    await play(page);
    await setSky(page, 17.15, 'clear');
    await hideHud(page);
    // Over the Depot plaza's lit fir, toward Lytton Square's redwoods.
    await sim(page, () => {
      const { world } = window.simulator;
      const g = (x, z) => world.ground(x, z, 1e4).y;
      window.shotAt = { eye: [13 + 16, g(13, 64) + 14, 64 + 24], at: [13 - 6, g(13, 64) + 3, 64 - 10] };
    });
    await freeCam(page, ...(await sim(page, () => [window.shotAt.eye, window.shotAt.at])));
    await wait(page, 5000);
    await snap(page, 'winter-downtown');
  },
  async skiing(page) {
    await season(page, 'winter');
    await play(page);
    await setSky(page, 15.4, 'clear');
    await hideBeacon(page);
    // Take the skis from the rack nearest the top of Cascade Run: skis go home to their rack
    // once you're far from it.
    await sim(page, () => {
      const { game, world, skiRuns } = window.simulator;
      const l = skiRuns().find((r) => r.id === 'cascade').points[0];
      const rack = game.gearRacks.filter((r) => r.kind === 'skis').sort((a, b) => Math.hypot(a.x - l.x, a.z - l.z) - Math.hypot(b.x - l.x, b.z - l.z))[0];
      Object.assign(game.walker, { x: rack.x + 1, z: rack.z, y: world.ground(rack.x + 1, rack.z, 1e4).y, vy: 0 });
    });
    await wait(page, 1500);
    // A busy machine can miss a key: press until the skis are on.
    for (let i = 0; i < 10 && !(await sim(page, () => window.simulator.game.gear?.kind === 'skis')); i++) {
      await page.keyboard.press('e');
      await wait(page, 800);
    }
    // Near the top of Birch's Cascade Run, already gliding, the gates and the valley down
    // to the bay ahead. (Mayor's Drop ends in a street, which looked odd.)
    await sim(page, () => {
      const { game, world, skiRuns } = window.simulator;
      const run = skiRuns().find((r) => r.id === 'cascade');
      const k = Math.floor(run.points.length * 0.12);
      const a = run.points[k],
        b = run.points[k + 3];
      const yaw = Math.atan2(-(b.x - a.x), -(b.z - a.z));
      Object.assign(game.walker, { x: a.x, z: a.z, y: world.ground(a.x, a.z, 1e4).y, vy: 0, yaw });
      const d = Math.hypot(b.x - a.x, b.z - a.z);
      game.walker.slide = { vx: ((b.x - a.x) / d) * 12, vz: ((b.z - a.z) / d) * 12 };
    });
    await hideHud(page);
    await stage(page);
    await wait(page, 200);
    // Low off the tips of the skis as he starts a carve, the slope dropping away to the bay.
    await page.keyboard.down('d');
    await wait(page, 700);
    await freeze(page, 'walker', { from: 45, up: 4, range: 4.6, lift: 0.1, fov: 52 });
    await snap(page, 'skiing');
    await page.keyboard.up('d');
  },
  async skating(page) {
    await season(page, 'winter');
    await play(page);
    await setSky(page, 14.2, 'clear');
    await page.keyboard.press('Escape');
    await page.getByRole('tab', { name: 'Activities' }).click();
    await page.getByRole('button', { name: 'Go: Ice skating · Bayfront Park' }).click();
    await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
    await wait(page, 2500);
    await page.keyboard.press('e');
    await wait(page, 500);
    // Out on the frozen bay, 120 m from the rack, skating along the shore.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const r = game.gearRacks[0];
      const yaw = r.yaw + Math.PI;
      const x = r.x - Math.sin(yaw) * 120,
        z = r.z - Math.cos(yaw) * 120;
      Object.assign(game.walker, { x, z, y: world.ground(x, z, 1e4).y, vy: 0, yaw: yaw + Math.PI / 2 });
    });
    await hideHud(page);
    // Off to the shore side and a little above, across the ice to the snowy hills beyond
    // (the shore itself is bare: snow fades out over the last 40 m to the water).
    await orbitCam(page, 'walker', { yaw: 1.25, rise: 0.2, range: 7, ahead: 2, lift: 0.8 });
    await page.keyboard.down('w');
    await wait(page, 5500);
    await page.keyboard.down('a');
    await wait(page, 600);
    await snap(page, 'skating');
    await page.keyboard.up('a');
    await page.keyboard.up('w');
  },
  async plow(page) {
    await season(page, 'winter');
    await play(page);
    await setSky(page, 18.2, 'clear');
    await sim(page, () => {
      const { world, game, santa } = window.simulator;
      const h = santa.places.hal;
      Object.assign(game.walker, { x: h.x + 1, z: h.z, y: world.ground(h.x + 1, h.z, 1e4).y, vy: 0 });
    });
    await wait(page, 1500);
    // Hal's Morning Run, in its snowstorm after dark.
    await sim(page, () => {
      const a = window.simulator.game.extraAction?.();
      if (a?.label === 'Talk to Hal') a.run();
    });
    await page.getByRole('button', { name: 'Resume' }).click().catch(() => {});
    await wait(page, 9000);
    await sim(page, () => {
      const { game } = window.simulator;
      Object.assign(game.walker, game.entryPoint('plow', -1));
    });
    await wait(page, 300);
    await page.keyboard.press('e');
    await wait(page, 600);
    await setSky(page, 17.3); // The job brings its own snowstorm.
    await stage(page);
    // Up Miller Avenue in the right-hand lane, from beside the Depot plaza's lit fir.
    await sim(page, () => {
      const { game, traffic, world } = window.simulator;
      const fir = { x: 13, z: 64 };
      let near = { d: Infinity };
      for (const { points } of traffic.carEdges)
        for (let k = 1; k < points.length; k++) {
          const a = points[k - 1],
            b = points[k];
          const l = Math.hypot(b.x - a.x, b.z - a.z) || 1e-6;
          const dx = (b.x - a.x) / l,
            dz = (b.z - a.z) / l;
          const u = Math.max(0, Math.min(l, (fir.x - a.x) * dx + (fir.z - a.z) * dz));
          const x = a.x + dx * u,
            z = a.z + dz * u;
          const d = Math.hypot(fir.x - x, fir.z - z);
          // Uphill, north-west, whichever way the street was mapped.
          const way = dz > 0 ? -1 : 1;
          if (d < near.d) near = { d, x, z, dx: dx * way, dz: dz * way };
        }
      const { x, z, dx, dz } = near;
      game.entry('plow').physics.place(world, x - dx * 6 - dz * 2, z - dz * 6 + dx * 2, Math.atan2(-dx, -dz));
    });
    await page.keyboard.down('w');
    // Once she's cleared a stretch: the blade up close, with the fir and the bare road behind.
    await page.waitForFunction(() => {
      const { x, z } = window.simulator.game.entry('plow').physics.body.position;
      return Math.hypot(x - 13, z - 64) > 21.5;
    }, null, { timeout: 20_000, polling: 30 });
    await freeze(page, 'plow', { from: 26, up: 7, range: 10.5, ahead: 0.5, side: 0.6, lift: 1.1, fov: 50 });
    await snap(page, 'snowplow');
    await page.keyboard.up('w');
  },
  async sleigh(page) {
    await season(page, 'winter');
    await play(page);
    await setSky(page, 16.95, 'clear');
    await travel(page, 'Richardson Bay Airfield');
    await board(page, 'airfield-sleigh');
    // Over the east side of town, heading for Mt. Tam across the lit streets.
    await sim(page, () => {
      const { game, world } = window.simulator;
      game.entry('airfield-sleigh').physics.place(world, 900, 500, 0);
    });
    await launch(page, 'airfield-sleigh', 170, 24);
    await stage(page);
    await page.keyboard.down('Space');
    await wait(page, 3500);
    // From ahead of the team, the bay shining behind them, presents spraying out over the town.
    await freeze(page, 'airfield-sleigh', { from: -38, up: 1, range: 17, ahead: 6, lift: -1.2, fov: 45 });
    await snap(page, 'santas-sleigh');
    await page.keyboard.up('Space');
  },
  async trex(page) {
    await play(page);
    await setSky(page, 18.3);
    await travel(page, 'Mesozoic Mountain Landing');
    // You, 35 m in front of the T. rex; it comes for you.
    await sim(page, () => {
      const { game } = window.simulator;
      const rex = game.dinos.dinos.find((d) => d.species === 'rex');
      game.travel({ x: rex.x - Math.sin(rex.yaw) * 35, z: rex.z - Math.cos(rex.yaw) * 35, yaw: rex.yaw + Math.PI });
    });
    await hideHud(page);
    // Low in front of it, looking up at the jaws.
    await orbitCam(page, 'dino:rex', { yaw: Math.PI - 0.45, rise: -0.02, range: 13, ahead: 0, lift: 4.5 });
    await wait(page, 3000);
    await snap(page, 't-rex');
  },
  async brachio(page) {
    await play(page);
    await setSky(page, 10.5);
    await travel(page, 'Mesozoic Mountain Landing');
    // Standing at a brachiosaurus's feet in Brachiosaur Valley.
    await sim(page, () => {
      const { game } = window.simulator;
      const b = game.dinos.dinos.find((d) => d.species === 'brachio');
      game.travel({ x: b.x - Math.sin(b.yaw) * 9 + Math.cos(b.yaw) * 4, z: b.z - Math.cos(b.yaw) * 9 - Math.sin(b.yaw) * 4, yaw: b.yaw + Math.PI });
    });
    await hideHud(page);
    // Low from in front and to one side, looking up its neck.
    await orbitCam(page, 'dino:brachio', { yaw: Math.PI - 0.7, rise: 0.02, range: 24, ahead: 0, lift: 7 });
    await wait(page, 3500);
    await snap(page, 'brachiosaurus');
  },
  async glider(page) {
    await play(page);
    await setSky(page, 17.2);
    await stage(page);
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const i = activities.map.courses.findIndex((c) => c.id === 'lookoutGlide');
      if (!activities.startChallenge(i, game)) throw new Error('Lookout Glide unavailable');
    });
    await wait(page, 1500);
    // Flying straight at the second ring, 120 m short of it.
    await sim(page, () => {
      const { game, activities } = window.simulator;
      const r = activities.map.courses.find((c) => c.id === 'lookoutGlide').rings[1];
      const p = game.plane;
      const V = p.body.position.constructor;
      p.body.position = new V(r.x - r.dx * 120, r.y + 4, r.z - r.dz * 120);
      p.body.orientation = p.body.orientation.constructor.fromYawPitchRoll(Math.atan2(-r.dx, -r.dz));
      p.body.velocity = new V(r.dx * 14, -0.8, r.dz * 14);
      p.airborne = true;
      // Above, behind and to the right, looking down on the wing at 18°, so the horizon sits in
      // the top quarter of the picture over the ridges, the ring and the bay.
      window.stage.view = () => {
        const b = game.plane.body,
          q = b.position,
          f = b.forward;
        const h = Math.atan2(-f.x, -f.z) + Math.PI + 0.6;
        const ex = q.x - Math.sin(h) * 11 * Math.cos(0.6),
          ez = q.z - Math.cos(h) * 11 * Math.cos(0.6),
          ey = q.y + 11 * Math.sin(0.6);
        const dx = q.x - ex,
          dz = q.z - ez,
          d = Math.hypot(dx, dz);
        return { eye: [ex, ey, ez], at: [ex + (dx / d) * 100, ey - 100 * Math.tan(0.32), ez + (dz / d) * 100], fov: 60 };
      };
    });
    await wait(page, 3000);
    // Beside the pilot, the ring ahead and the bay beyond.
    await freeze(page, 'current', { from: 152, up: -3, range: 6.6, side: 0.6, lift: 0.1, fov: 66 });
    await snap(page, 'hang-glider');
  },
  async horses(page) {
    await play(page);
    await setSky(page, 19.3);
    await travel(page, 'Horse Hill Stables');
    // Clover, led up onto the open hill by the wild herd, facing on up it.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const h = game.horses.horse('clover');
      const c = game.horses.horse('comet');
      const x = c.x + 25,
        z = c.z + 25;
      const yaw = Math.atan2(-(c.x - x), -(c.z - z));
      Object.assign(h, { x, z, y: world.ground(x, z, 1e4).y, yaw, state: 'graze', speed: 0, wariness: 0, left: { x, z }, drift: { x, z, time: 1e9 } });
      game.travel({ x: x - Math.sin(yaw + Math.PI / 2) * 1.6, z: z - Math.cos(yaw + Math.PI / 2) * 1.6, yaw });
    });
    await wait(page, 1500);
    await page.keyboard.press('e');
    await wait(page, 500);
    await hideHud(page);
    // Alongside at a gallop, low, into the evening sun.
    await orbitCam(page, 'horse', { yaw: 1.35, rise: 0.12, range: 8, ahead: 3, lift: 0 });
    await page.keyboard.down('Shift');
    await page.keyboard.down('w');
    await wait(page, 3000);
    await snap(page, 'riding-a-horse');
    await page.keyboard.up('w');
    await page.keyboard.up('Shift');
  },
  async wreck(page) {
    await play(page);
    await setSky(page, 19.4);
    await sim(page, () => {
      const { game, story } = window.simulator;
      story.progress.step = 'nest';
      const id = game.layout.yours;
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
      const k = story.map.characters.ranger;
      game.entry(id).physics.place(game.world, k.x + 8, k.z + 8, 0);
    });
    await wait(page, 1500);
    // 11 m below the Wreck, facing it, with Kai aboard; the chase camera raised to look over the car.
    await sim(page, () => {
      const { game, story } = window.simulator;
      const w = story.map.climb[0];
      game.entry(game.layout.yours).physics.place(game.world, w.x - w.dx * 11, w.z - w.dz * 11, Math.atan2(-w.dx, -w.dz));
      game.lookPitch = -0.45;
      game.lookYaw = 0.25;
    });
    await wait(page, 3500);
    await snap(page, 'the-wreck');
  },
  async grade(page) {
    await play(page);
    // Just dark enough for headlights, with some light left in the sky.
    await setSky(page, 19.85);
    await sim(page, () => {
      const { game, story } = window.simulator;
      story.progress.step = 'nest';
      const id = game.layout.yours;
      Object.assign(game.walker, game.entryPoint(id, -1));
      game.interact();
      const k = story.map.characters.ranger;
      game.entry(id).physics.place(game.world, k.x + 8, k.z + 8, 0);
    });
    // Kai hops in.
    await wait(page, 1500);
    await stage(page);
    // 20 m down the road from the Wreck, facing up it.
    await sim(page, () => {
      const { game, story, world } = window.simulator;
      const w = story.map.climb[0];
      let road, k;
      let near = Infinity;
      for (const e of world.edges)
        e.points.forEach((q, i) => {
          const d = Math.hypot(q.x - w.x, q.z - w.z);
          if (d < near) [near, road, k] = [d, e.points, i];
        });
      const up = (q) => (q ? (q.x - w.x) * w.dx + (q.z - w.z) * w.dz : Infinity);
      const step = up(road[k + 1]) < up(road[k - 1]) ? 1 : -1;
      let a = road[k],
        b = road[(k += step)],
        left = 20;
      const gap = () => Math.hypot(b.x - a.x, b.z - a.z);
      while (gap() < left && road[k + step]) {
        left -= gap();
        [a, b] = [b, road[(k += step)]];
      }
      const t = left / gap();
      game.entry(game.layout.yours).physics.place(world, a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, Math.atan2(b.x - a.x, b.z - a.z));
      window.stage.orbit(game.layout.yours, { yaw: -0.45, rise: 0.22, range: 9, ahead: 7, lift: 0.4, fov: 32 });
    });
    // Stop the world with the zombies in the headlights, before they reach the car.
    await page.waitForFunction(
      () => {
        const { app, game, monsters } = window.simulator;
        const b = game.current.physics.body.position;
        const gaps = monsters.monsters.filter((m) => m.kind === 'zombie').map((m) => Math.hypot(m.x - b.x, m.z - b.z));
        if (gaps.filter((d) => d < 9).length < 3) return false;
        app.timeScale = 0;
        return true;
      },
      null,
      { timeout: 20_000, polling: 30 },
    );
    // The puffs from Kai's shots glare in the headlights.
    await sim(page, () => {
      for (const puff of window.simulator.app.root.find((n) => n.name === 'Effect')) puff.enabled = false;
    });
    // From behind the zombies, looking back into the headlights.
    await freeze(page, 'current', { from: 4, up: 4, range: 15, lift: 0.5, fov: 35 });
    await snap(page, 'old-railroad-grade');
  },
  async gate(page) {
    await play(page);
    await setSky(page, 22, 'stormy');
    await travel(page, 'Mesozoic Mountain Landing');
    // A tour car pulled up short of the park gate on a stormy night, its headlights on it.
    await board(page, 'park-tour-0');
    await sim(page, () => {
      const { game, world } = window.simulator;
      const g = world.mesozoic.gate;
      const fx = -Math.sin(g.yaw),
        fz = -Math.cos(g.yaw);
      // Whichever way along the road leads up from the cove.
      const up = world.ground(g.x + fx * 30, g.z + fz * 30, 1e4).y > world.ground(g.x - fx * 30, g.z - fz * 30, 1e4).y ? 1 : -1;
      game.entry('park-tour-0').physics.place(world, g.x - fx * up * 13, g.z - fz * up * 13, g.yaw + (up > 0 ? 0 : Math.PI));
    });
    await wait(page, 8000);
    await hideHud(page);
    // Low, behind it and off to one side, past the car to the gate.
    await orbitCam(page, 'park-tour-0', { yaw: 0.5, rise: 0.12, range: 9, ahead: 10, lift: 2.2 });
    await wait(page, 2500);
    await snap(page, 'park-gate-at-night');
  },
  async chase(page) {
    await play(page);
    await setSky(page, 23, 'stormy');
    await travel(page, 'Mesozoic Mountain Landing');
    await board(page, 'park-tour-0');
    // Driven down the Perimeter Road toward the landing from past the fallen tree, at 14 m/s,
    // along the road's own line: the T. rex comes out after you.
    await sim(page, () => {
      const { app, game, world } = window.simulator;
      const tree = { x: 10554.6, z: 4063.9 },
        landing = { x: 9983, z: 4308 };
      let road = null,
        near = Infinity;
      for (const e of world.edges)
        for (const q of e.points) {
          const d = Math.hypot(q.x - tree.x, q.z - tree.z);
          if (d < near) [near, road] = [d, e];
        }
      // Its points in order toward the landing.
      let pts = road.points.map((q) => ({ x: q.x, z: q.z }));
      const end = (q) => Math.hypot(q.x - landing.x, q.z - landing.z);
      if (end(pts[0]) < end(pts[pts.length - 1])) pts.reverse();
      // Where along it the tree is, and on from 40 m past it.
      const at = [0];
      for (let i = 1; i < pts.length; i++) at.push(at[i - 1] + Math.hypot(pts[i].x - pts[i - 1].x, pts[i].z - pts[i - 1].z));
      let k = 0;
      pts.forEach((q, i) => {
        if (Math.hypot(q.x - tree.x, q.z - tree.z) < Math.hypot(pts[k].x - tree.x, pts[k].z - tree.z)) k = i;
      });
      const rex = game.dinos.dinos.find((d) => d.species === 'rex');
      Object.assign(rex, { state: 'graze', timer: 1, stamina: 900, calm: 30 });
      const point = (s) => {
        let i = 1;
        while (i < pts.length - 1 && at[i] < s) i++;
        const t = Math.min(1, Math.max(0, (s - at[i - 1]) / (at[i] - at[i - 1] || 1)));
        const a = pts[i - 1],
          b = pts[i];
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, yaw: Math.atan2(-(b.x - a.x), -(b.z - a.z)) };
      };
      window.shotDrive = { s: at[k] + 40, last: performance.now() };
      app.on('update', (dt) => {
        const d = window.shotDrive;
        const speed = d.brake ? 3 : 14;
        d.s += speed * Math.min(dt, 0.05);
        const p = point(d.s);
        game.placeVehicle(p.x, p.z, p.yaw);
        const body = game.current.physics.body;
        body.velocity = body.forward.scale(speed);
        body.wake();
      });
    });
    // Blackout's escape, once away from the landing (where the T. rex turns back): the power
    // back on, the storm at its height.
    await wait(page, 500);
    await sim(page, () => {
      const { park } = window.simulator;
      for (const [k, v] of [['park:storm', true], ['park:power', true], ['bo:breakers', 3], ['bo:sight', 3], ['bo:chase', 0], ['bo:stage', 'escape']]) park.state.set(k, v);
      park.storm.strength = 1;
    });
    // Until it's close behind.
    for (let i = 0; i < 80; i++) {
      const gap = await sim(page, () => {
        const { game } = window.simulator;
        const rex = game.dinos.dinos.find((d) => d.chase);
        const b = game.current.physics.body.position;
        return rex ? Math.hypot(rex.x - b.x, rex.z - b.z) : null;
      });
      if (gap !== null && gap < 22) break;
      await wait(page, 250);
    }
    await stage(page);
    // Brake on the bend and look back past the car as the T. rex catches up.
    await sim(page, () => {
      const { app, park } = window.simulator;
      window.shotDrive.brake = true;
      window.stage.orbit('park-tour-0', { yaw: Math.PI - 0.51, rise: 0.08, range: 12, ahead: -4.5, lift: 2.3, fov: 30 });
      app.on('update', () => {
        park.storm.struck = park.storm.time - 0.02;
        // A low glow keeps the night dark around the headlights and the lamp.
        park.storm.glow = 0.12;
        // The story's route arrows on the road would show as an orange shard by the car.
        const arrows = app.root.findByName('Story route arrows');
        if (arrows) arrows.enabled = false;
      });
    });
    await page.waitForFunction(() => {
      const { game } = window.simulator;
      const rex = game.dinos.dinos.find((d) => d.chase);
      const b = game.current.physics.body.position;
      return rex && Math.hypot(rex.x - b.x, rex.z - b.z) < 10;
    }, null, { timeout: 12000 });
    await snap(page, 'blackout-chase');
  },
  async nest(page) {
    await play(page);
    await setSky(page, 19.2);
    await sim(page, () => {
      const { game, story } = window.simulator;
      story.progress.step = 'nest';
      story.progress.climb = [0, 1, 2, 3];
      const n = story.map.nest;
      // From whichever side has the fewest trunks between you and it.
      const { forest } = window.simulator;
      let best = null;
      for (let a = 0; a < 360; a += 15) {
        const t = (a * Math.PI) / 180;
        const x = n.x + Math.cos(t) * 24,
          z = n.z + Math.sin(t) * 24;
        let trees = 0;
        for (const tr of forest.within(Math.min(x, n.x) - 3, Math.min(z, n.z) - 3, Math.max(x, n.x) + 3, Math.max(z, n.z) + 3)) {
          const k = Math.max(0, Math.min(1, ((tr.x - x) * (n.x - x) + (tr.z - z) * (n.z - z)) / 576));
          if (Math.hypot(tr.x - (x + (n.x - x) * k), tr.z - (z + (n.z - z) * k)) < 3) trees++;
        }
        if (!best || trees < best.trees) best = { x, z, trees };
      }
      game.travel({ x: best.x, z: best.z, yaw: Math.atan2(-(n.x - best.x), -(n.z - best.z)) });
      game.lookPitch = 0.05;
    });
    await page.keyboard.press('3');
    await page.mouse.down({ button: 'right' });
    await wait(page, 3500);
    // Over your shoulder, straight at the nest and its glowing pods.
    await sim(page, () => {
      const { game, monsters } = window.simulator;
      const n = monsters.monsters.find((m) => m.kind === 'nest');
      const w = game.walker;
      const d = Math.hypot(n.x - w.x, n.z - w.z);
      const ux = (n.x - w.x) / d,
        uz = (n.z - w.z) / d;
      w.yaw = Math.atan2(-ux, -uz);
      window.shotAt = { eye: [w.x - ux * 2 + uz * 1.5, w.y + 9, w.z - uz * 2 - ux * 1.5], at: [n.x, (n.y ?? w.y) + 1.5, n.z] };
    });
    await freeCam(page, ...(await sim(page, () => [window.shotAt.eye, window.shotAt.at])));
    await wait(page, 1500);
    await snap(page, 'the-nest');
    await page.mouse.up({ button: 'right' });
  },
  async 'tide-mother'(page) {
    await play(page);
    // The finale, briefed: the night comes down over the bay (specs/49-the-tide-things.md#the-tide-mother).
    await sim(page, () => {
      const { story } = window.simulator;
      story.progress.step = 'mother';
      story.progress.rallied = true;
    });
    await wait(page, 500);
    await board(page, 'marina-0-seaPickle');
    await sim(page, () => {
      const { game, story } = window.simulator;
      const s = story.map.mother.spots[0];
      const e = game.entry('marina-0-seaPickle');
      e.physics.place(game.world, s.x + 26, s.z + 11, Math.atan2(26, 11));
      e.physics.body.wake();
      game.center();
    });
    await stage(page);
    await wait(page, 14000);
    // Low over the water off the Sea Pickle's stern as she opens fire, with Sausalito's lights behind.
    await page.mouse.down();
    // Stop on a frame with a tracer in the air.
    await sim(page, async () => {
      const { app } = window.simulator;
      for (const end = performance.now() + 8000; performance.now() < end; ) {
        await new Promise((r) => app.once('frameend', r));
        if (app.root.find((n) => n.name === 'Effect' && n.enabled && n.getLocalScale().z > 5).length) break;
      }
      app.timeScale = 0;
    });
    await freeze(page, 'current', { from: -150, up: 6, range: 14, ahead: 3, lift: 3, fov: 48 });
    await page.mouse.up();
    await snap(page, 'the-tide-mother');
  },
  async ipad(_, ctx) {
    // An iPad Air in landscape: touch controls laid out for thumbs.
    const page = await open(ctx.browser, ctx.url, { context: { viewport: { width: 1180, height: 820 }, deviceScaleFactor: 1, hasTouch: true }, query: '&input=touch' });
    await page.getByRole('button', { name: 'Play' }).tap();
    await page.locator('#hud').waitFor({ state: 'visible' });
    await page.getByRole('button', { name: 'Got it' }).tap();
    await setSky(page, 16);
    await wait(page, 2500);
    await snap(page, 'ipad-touch-controls');
  },
  async lobby(_, ctx) {
    const dad = await joinAs(ctx, 'Dad');
    const sam = await joinAs(ctx, 'Sam');
    await dad.getByRole('combobox', { name: 'Game type' }).selectOption('ctf');
    await sam.getByRole('textbox', { name: 'Message' }).fill('ready when you are');
    await sam.getByRole('textbox', { name: 'Message' }).press('Enter');
    await sam.getByRole('button', { name: 'Ready' }).click();
    await dad.bringToFront();
    await wait(dad, 1000);
    await snap(dad, 'lobby');
  },
  async friends(_, ctx) {
    // Mom plays as Webshot; Ben goes to her from the lobby and lands just behind her.
    const mom = await joinAs(ctx, 'Mom');
    const ben = await joinAs(ctx, 'Ben');
    await mom.bringToFront();
    await mom.getByRole('button', { name: 'Back' }).click();
    await playAs(mom, /Webshot/);
    await setSky(mom, 17);
    await wait(mom, 2000);
    await ben.bringToFront();
    await ben.getByRole('button', { name: 'Go to Mom' }).click();
    await ben.locator('#hud').waitFor({ state: 'visible' });
    await wait(ben, 3000);
    await snap(ben, 'playing-together');
  },
  async airattack(page) {
    await play(page);
    await setSky(page, 17.6);
    await board(page, 'cargo');
    await stage(page);
    await sim(page, () => {
      const { activities, game, weather } = window.simulator;
      const { stage } = window;
      // Vega's fire, on the open ridge below Mt. Tam: well alight along its near edge, held at
      // full heat, its smoke leaning off it in a breeze, with a line of retardant down already.
      const fire = { x: -2479.5, z: -1554.9 };
      weather.felt = () => ({ x: -14, z: 1 });
      activities.map.airAttacks.splice(0, 99, fire);
      activities.startWildfire(game, true);
      const w = activities.wildfire;
      for (let i = -6; i < 7; i++)
        for (let j = 3; j < 5; j++) {
          if (w.cellMap.has(`${i},${j}`) || (i + j) % 3) continue;
          const c = w.cellAt(i, j);
          if (w.ground.burnable(c.x, c.z)) w.light(c);
        }
      for (let k = -9; k < 10; k++) w.coat(fire.x + k * 9, fire.z + 42 + Math.abs(k) * 1.5, 6);
      // The C-130 banking in from the bay, held 900 m out.
      const plane = game.entry('cargo');
      const yaw = Math.atan2(-(fire.x + 1900), -(fire.z + 700));
      stage.each.push(() => {
        stage.pose(plane, { x: fire.x + Math.sin(yaw) * 900, y: stage.gy(fire.x, fire.z) + 170, z: fire.z + Math.cos(yaw) * 900, yaw, pitch: -0.06, roll: 0.45 });
        Object.assign(plane.physics, { airborne: true, engine: 0.8 });
        plane.physics.controls = { ...plane.physics.controls, throttle: 0.8 };
        for (const c of w.burning) c.heat = 100;
      });
      stage.orbit('cargo', { yaw: -0.42, rise: 0.15, range: 92, ahead: 90, lift: 3, fov: 27 });
    });
    await wait(page, 8000);
    // When the lowest puff of the smoke column has climbed clear of the flames.
    await page.waitForFunction(
      () => {
        const puffs = window.simulator.app.root.find((n) => n.name === 'Plume').map((n) => n.getPosition().y);
        return Math.min(...puffs) > window.stage.gy(-2479, -1530) + 62;
      },
      null,
      { timeout: 30_000, polling: 100 },
    );
    await snap(page, 'air-attack');
  },
  async ridge(page) {
    await play(page);
    await setSky(page, 19.4);
    await board(page, 'sport');
    await stage(page);
    // Ridgecrest Boulevard in the last sun, from above and behind the car, the coast below.
    await sim(page, () => {
      const { stage } = window;
      stage.along(-6928, -965, { at: 163 });
    });
    await wait(page, 4000);
    await freeze(page, 'current', { from: 168, up: 20, range: 12, ahead: 4, side: -2.5, lift: 0.6, fov: 50 });
    await snap(page, 'ridge-drive');
  },
  async viaduct(page) {
    await play(page);
    await setSky(page, 17.4);
    await board(page, 'sport');
    await stage(page);
    await sim(page, () => {
      const { game } = window.simulator;
      const { stage } = window;
      stage.along(-4124, -4949, { speed: 8 });
      stage.view = () => {
        const b = game.current.physics.body.position;
        return { eye: [b.x + 150, b.y + 40, b.z + 90], at: [b.x, b.y - 20, b.z], fov: 55 };
      };
    });
    await wait(page, 4000);
    await snap(page, 'phoenix-ridge-viaduct');
  },
  async tower(page) {
    await season(page, 'Autumn');
    await playAs(page, /Steelsuit/);
    await setSky(page, 17.7, 'foggy');
    await sim(page, () => window.simulator.game.travel({ x: -6190, z: -7400, yaw: 0 }));
    await wait(page, 1500);
    // Jump, then hold jump: he's flying.
    await tap(page, ' ');
    await page.keyboard.down(' ');
    await wait(page, 1200);
    await page.keyboard.up(' ');
    await stage(page);
    await sim(page, () => {
      const { game } = window.simulator;
      const { stage } = window;
      // Look southeast from the height of the runway. Leave Mt. Tam clear between the tower and Steelsuit.
      stage.each.push(() => Object.assign(game.walker, { x: -6673.32, y: 682.23, z: -7996, yaw: 1.17 - Math.PI }));
      stage.hold([-6674.54, 685, -8001.43], [-6280, 545, -7328], 53);
    });
    await page.keyboard.down('w');
    await wait(page, 4500);
    await snap(page, 'viewtower');
    await page.keyboard.up('w');
  },
  async takeoff(page) {
    await playAs(page, /Steelsuit/);
    await setSky(page, 17.4);
    await board(page, 'hq-f16-0');
    await stage(page);
    // The Vindicators' F-16 leaving the tower's rooftop runway, which points 145°.
    await sim(page, () => {
      const { game } = window.simulator;
      const { stage } = window;
      const jet = game.entry('hq-f16-0');
      const heading = (145 * Math.PI) / 180;
      const x = -6115 + Math.sin(heading) * 110,
        z = -7458 - Math.cos(heading) * 110;
      stage.each.push(() => {
        stage.pose(jet, { x, y: 682, z, yaw: -heading, pitch: 0.22, roll: 0.15, speed: 90 });
        Object.assign(jet.physics, { airborne: true, engine: 1, gearDown: false, gear: 0 });
        jet.physics.controls = { ...jet.physics.controls, throttle: 1 };
      });
      stage.orbit('hq-f16-0', { yaw: Math.PI + 0.45, rise: -0.12, range: 24, ahead: -30, lift: 2, fov: 65 });
    });
    await wait(page, 3000);
    await snap(page, 'viewtower-takeoff');
  },
  async rescue(page) {
    await playAs(page, /Mr. Hangreen/);
    await setSky(page, 13);
    // Bus on the Brink, as Nova starts it: behind the bumper, E to grab it, and back up.
    await sim(page, () => {
      const { game, rescues } = window.simulator;
      rescues.start('bus', game);
      const { edge, out } = rescues.sites().bus;
      game.placeWalker({ x: edge.x - out.x * 30, z: edge.z - out.z * 30, y: edge.y + 1, yaw: 0 });
    });
    await wait(page, 5000);
    await sim(page, () => {
      const { game, rescues } = window.simulator;
      const { out } = rescues.sites().bus;
      const b = rescues.scene.bumper();
      game.placeWalker({ x: b.x - out.x * 1.3, z: b.z - out.z * 1.3, y: b.y + 0.5, yaw: Math.atan2(-out.x, -out.z) });
    });
    await wait(page, 500);
    await stage(page);
    await tap(page, 'e');
    await page.keyboard.down('s');
    await sim(page, () => {
      const { rescues } = window.simulator;
      const { stage } = window;
      const { out } = rescues.sites().bus;
      const b = rescues.scene.bumper();
      const x = b.x - out.x * 6 - out.z * 5,
        z = b.z - out.z * 6 + out.x * 5;
      stage.hold([x, Math.max(b.y + 2.6, stage.gy(x, z) + 1), z], [b.x + out.x * 4, b.y + 1.6, b.z + out.z * 4], 58);
    });
    await wait(page, 300);
    await snap(page, 'bus-on-the-brink');
    await page.keyboard.up('s');
  },
  async wanted(page) {
    await play(page);
    await setSky(page, 17.9);
    await board(page, 'sport');
    await stage(page);
    // Five stars along Bolinas Lagoon: Humvees on the bumper, Apaches overhead.
    await sim(page, () => {
      const { game } = window.simulator;
      const { stage } = window;
      stage.along(-11432, -2075, { speed: 17 });
      game.wanted.startChase(game);
      game.wanted.takedowns = 12;
    });
    await wait(page, 3000);
    await sim(page, () => {
      const { game } = window.simulator;
      const { stage } = window;
      const { car } = stage;
      const behind = [
        [11, 1.6],
        [21, -1.8],
        [32, 1.6],
      ];
      const above = [
        [24, -9, 10],
        [44, 1, 17],
      ];
      stage.each.push(() => {
        const me = game.current?.physics?.body.position;
        if (!me) return;
        // Shot up until it smokes, but never past that.
        game.current.condition = Math.max(26, game.current.condition);
        game.wanted.pursuers
          .filter((e) => e.model === 'humvee')
          .slice(0, 3)
          .forEach((e, i) => {
            const q = car.on(...behind[i]);
            const front = stage.gy(q.x - Math.sin(q.yaw) * 1.6, q.z - Math.cos(q.yaw) * 1.6),
              rear = stage.gy(q.x + Math.sin(q.yaw) * 1.6, q.z + Math.cos(q.yaw) * 1.6);
            stage.pose(e, { ...q, y: (front + rear) / 2 + 1, pitch: Math.atan2(front - rear, 3.2), speed: 17 });
          });
        game.wanted.strike?.air
          .filter((e) => e.model === 'apache')
          .forEach((e, i) => stage.pose(e, { ...car.on(above[i][0], above[i][1]), y: me.y + above[i][2], pitch: -0.16, roll: i ? -0.1 : 0.14, speed: 17 }));
      });
      stage.orbit('sport', { yaw: Math.PI - 0.5, rise: 0.14, range: 10.5, ahead: -16, lift: 4, fov: 62 });
    });
    // Until they have hit the car.
    for (let i = 0; i < 20; i++) {
      if (await sim(page, () => (window.simulator.game.current?.condition ?? 0) <= 30)) break;
      await wait(page, 150);
    }
    await wait(page, 350);
    await snap(page, 'five-star-chase');
  },
  async muirwoods(page) {
    await play(page);
    await setSky(page, 9, 'foggy');
    await stage(page);
    // You in front of the hollow redwood, in the morning mist.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const { stage } = window;
      const h = world.muirWoods.hollow;
      const fx = -Math.sin(h.yaw),
        fz = -Math.cos(h.yaw);
      game.travel({ x: h.x + fx * 7, z: h.z + fz * 7, yaw: h.yaw + Math.PI });
      stage.hold([h.x + fx * 17 + 3, stage.gy(h.x + fx * 17, h.z + fz * 17) + 1.5, h.z + fz * 17], [h.x, h.y + 7.4, h.z], 78);
    });
    await wait(page, 5000);
    await snap(page, 'muir-woods');
  },
  async zipline(page) {
    await play(page);
    await setSky(page, 12.5);
    await stage(page);
    // A third of the way down the first line, seen from 10 m on down the cable and 5 m below it:
    // the rider against the sky, high over the forest floor. The course runs between the giants,
    // so a view from the side is all trunks and branches.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const w = game.walker;
      const line = (world.canopy ?? game.canopy).lines[0];
      const len = Math.hypot(line.end.x - line.start.x, line.end.z - line.start.z);
      const ux = (line.end.x - line.start.x) / len,
        uz = (line.end.z - line.start.z) / len;
      game.travel({ x: line.start.x, z: line.start.z, yaw: 0 });
      w.zip = { line: 0, ride: { d: len * 0.35, v: 12, twist: 0, swing: 0.1, swingRate: 0, stalled: false, pulling: false, tuck: 0, hit: null } };
      window.stage.each.push(() => {
        if (w.zip) Object.assign(w.zip.ride, { d: len * 0.35, v: 12 });
      });
      window.stage.view = () => ({
        eye: [w.x + ux * 10 + uz * 2.5, w.y - 4, w.z + uz * 10 - ux * 2.5],
        at: [w.x, w.y + 0.4, w.z],
        fov: 55,
      });
    });
    await wait(page, 5000);
    await freeze(page, 'walker', { from: 32, up: -6, range: 4.3, lift: 0.1, fov: 62 });
    await snap(page, 'canopy-line');
  },
  async dipsea(page) {
    await play(page);
    await setSky(page, 8.6);
    await stage(page);
    await sim(page, () => {
      const { dipsea, game } = window.simulator;
      game.placeWalker(dipsea.day.beside());
      dipsea.day.start('nora', game);
      const c = dipsea.day.race.course.main;
      const { stage } = window;
      const eye = c.at(57, 0),
        way = c.way(57),
        gate = c.at(22, 0);
      const x = eye.x + way.dz * 2.5,
        z = eye.z - way.dx * 2.5;
      stage.hold([x, stage.gy(x, z) + 1.7, z], [gate.x, stage.gy(gate.x, gate.z) + 4.2, gate.z], 62);
    });
    // The gun, and your wave coming out from under the arch.
    await page.waitForFunction(() => window.simulator.dipsea.day.phase === 'run', null, { timeout: 60_000, polling: 50 });
    await wait(page, 1900);
    // From in the pack, over the runners' heads to the banner.
    await freeze(page, 'walker', { from: 180, up: 14, range: 6, lift: 1, fov: 60 });
    await snap(page, 'dipsea-start');
  },
  async haunted(page) {
    await season(page, 'autumn');
    await play(page);
    await setSky(page, 18.7);
    await stage(page);
    await sim(page, () => {
      const { stage } = window;
      window.simulator.game.travel({ x: -2556, z: -380, yaw: 0 });
      stage.hold([-2550, stage.gy(-2550, -388) + 2.2, -388], [-2530, stage.gy(-2530, -402) + 6, -402], 62);
    });
    await wait(page, 5000);
    await snap(page, 'haunted-inn');
  },
  async trickortreat(page) {
    await season(page, 'autumn');
    await play(page);
    await setSky(page, 18.33);
    await sim(page, () => window.simulator.game.travel({ x: 883, z: 680, yaw: 0 }));
    await page.waitForFunction(() => window.simulator.traffic.people.filter((q) => q.crowd && !/post|parent|officer/.test(q.crowd.role)).length > 7, null, { timeout: 60_000 });
    await stage(page);
    // Seven of the street's trick-or-treaters at the door with the black cat on the lawn.
    await sim(page, () => {
      const { autumn, game, traffic } = window.simulator;
      const { stage } = window;
      const { door, yard } = autumn.halloweenHouses().find((h) => Math.hypot(h.door.x - 883, h.door.z - 656) < 3);
      const l = Math.hypot(yard.x - door.x, yard.z - door.z);
      const ux = (yard.x - door.x) / l,
        uz = (yard.z - door.z) / l;
      const on = (out, side) => ({ x: door.x + ux * out - uz * side, z: door.z + uz * out + ux * side });
      game.travel({ ...on(24, 0), yaw: 0 });
      const spots = [
        [2.6, 0.1, 0],
        [3.6, -0.8, 0.2],
        [4.4, 0.7, -0.2],
        [5.4, -0.3, 0],
        [6.2, -2, 0.5],
        [7, 1.1, 0],
        [7.6, -1.1, -0.2],
      ];
      const kids = traffic.people.filter((q) => q.crowd && !/post|parent|officer/.test(q.crowd.role)).slice(0, spots.length);
      stage.each.push(() => {
        for (const q of traffic.people) if (!kids.includes(q) && Math.hypot(q.x - door.x, q.z - door.z) < 16) q.x += 60;
        kids.forEach((kid, i) => {
          const [out, side, turn] = spots[i];
          const p = on(out, side);
          Object.assign(kid, { ...p, y: stage.gy(p.x, p.z), yaw: Math.atan2(ux, uz) + turn, pace: 0.6 });
        });
      });
      const eye = on(11, 2);
      stage.hold([eye.x, stage.gy(eye.x, eye.z) + 1.5, eye.z], [door.x + uz * 1.2, door.y + 1.7, door.z - ux * 1.2], 55);
    });
    await wait(page, 4000);
    await snap(page, 'trick-or-treat');
  },
  async backflip(page) {
    await season(page, 'autumn');
    await play(page);
    await setSky(page, 16.6);
    await board(page, 'mountainBike');
    await stage(page);
    // Off the kicker at the Mayor's Lookout, upside down 9 m over the hill, with autumn
    // Mill Valley and Mt. Tam behind. Any lower, he looks about to land on his head.
    await sim(page, () => {
      const { game, world } = window.simulator;
      const { stage } = window;
      const { x: lx, z: lz, yaw } = world.launches[2];
      const at = { x: lx - Math.sin(yaw) * 30, z: lz - Math.cos(yaw) * 30, yaw };
      at.y = stage.gy(at.x, at.z) + 9;
      game.placeVehicle(at.x, at.z, yaw);
      const bike = game.entry('mountainBike');
      const progress = 0.47;
      stage.each.push(() => {
        stage.pose(bike, at);
        Object.assign(bike.physics.tricks, { active: 'backflip', progress, pitch: progress * Math.PI * 2, whip: 0, roll: 0 });
      });
      stage.orbit(() => at, { yaw: -1.05, rise: 0, range: 4.3, ahead: -0.5, lift: -0.6, fov: 64 });
    });
    await wait(page, 5000);
    await snap(page, 'mountain-bike-backflip');
  },
  async seasons(_, ctx) {
    // One view over downtown's redwoods to Mt. Tam, in each season.
    for (const name of ['summer', 'autumn', 'winter']) {
      const page = await open(ctx.browser, ctx.url);
      await season(page, name);
      await play(page);
      await setSky(page, 13.5);
      await stage(page);
      await sim(page, () => {
        const { stage } = window;
        const y = stage.gy(0, 0);
        stage.hold([40, y + 30, 60], [-900, y + 130, -900], 42);
      });
      await wait(page, 5000);
      await snap(page, `season-${name}`);
      await page.context().close();
    }
  },
  async team(_, ctx) {
    // Six players, six heroes, one T. rex. The camera is Mr. Hangreen's; the rest draw small.
    const small = { quality: 'low', context: { viewport: { width: 480, height: 270 }, deviceScaleFactor: 0.5 } };
    const team = [
      { name: 'Dad', hero: /Hangreen/, side: 0, back: 0, up: 0 },
      { name: 'Ivy', hero: /Eyeblast/, side: -4.6, back: 0, up: 0 },
      { name: 'Sam', hero: /Webshot/, side: -2.3, back: 1, up: 0 },
      { name: 'Leo', hero: /Wolfclaw/, side: 2.3, back: 1, up: 0 },
      { name: 'Zoe', hero: /Billionaire/, side: 5, back: 0.5, up: 0 },
      { name: 'Max', hero: /Steelsuit/, side: 3.6, back: 0, up: 3 },
    ];
    for (const p of team) {
      p.page = await joinAs(ctx, p.name, p.side ? small : {});
      // The big page's first, so everyone else is clicking in a menu with no lobby over it.
      await p.page.getByRole('button', { name: 'Back' }).click();
      await playAs(p.page, p.hero);
      await stage(p.page);
      await sim(p.page, () => {
        const { game, settings, world } = window.simulator;
        settings.gore = false;
        const den = world.mesozoic.paddocks.find((q) => /Rex/.test(q.name));
        game.travel({ x: den.x, z: den.z + den.radius + 25, yaw: 0 });
      });
    }
    const dad = team[0].page;
    await sim(dad, () => {
      const { clock, game } = window.simulator;
      // Late sun, whatever the shared clock says.
      Object.defineProperty(clock, 'hour', { configurable: true, get: () => 18.2 });
      window.rex = () => game.dinos.dinos.find((d) => d.species === 'rex');
    });
    await dad.waitForFunction(() => window.rex(), null, { timeout: 60_000 });
    for (const p of team.slice(1, 5)) await p.page.keyboard.down('w');
    let shot = false;
    for (let go = 0; go < 12 && !shot; go++) {
      // 26 m from the T. rex, on whichever side is levelest across and has the fewest trees in view.
      const spot = await sim(dad, () => {
        const { forest, world } = window.simulator;
        const { gy } = window.stage;
        const d = window.rex();
        const den = world.mesozoic.paddocks.find((q) => /Rex/.test(q.name));
        let best = null;
        for (let a = 0; a < Math.PI * 2; a += Math.PI / 12) {
          const x = d.x + Math.sin(a) * 26,
            z = d.z + Math.cos(a) * 26;
          if (Math.hypot(x - den.x, z - den.z) > den.radius - 14) continue;
          const across = gy(x + Math.cos(a) * 5, z - Math.sin(a) * 5) - gy(x - Math.cos(a) * 5, z + Math.sin(a) * 5);
          let trees = forest.trunks(x, z, 9).length * 2 + Math.abs(gy(x, z) - gy(d.x, d.z)) / 10 + Math.abs(across) * 1.5;
          for (let k = 0; k <= 38; k += 3) trees += forest.trunks(d.x + Math.sin(a) * k, d.z + Math.cos(a) * k, 7).length;
          if (!best || trees < best.trees) best = { x, z, trees, yaw: Math.atan2(x - d.x, z - d.z) };
        }
        return best;
      });
      if (!spot) {
        await wait(dad, 2500);
        continue;
      }
      await Promise.all(
        team.map((p) =>
          sim(
            p.page,
            ({ x, z, yaw, side, back, up }) => {
              const { game } = window.simulator;
              const { stage } = window;
              const w = game.walker;
              const px = x + Math.sin(yaw) * back + Math.cos(yaw) * side,
                pz = z + Math.cos(yaw) * back - Math.sin(yaw) * side;
              w.y = stage.gy(px, pz) + up;
              stage.each = [
                () => {
                  const d = game.dinos?.dinos.find((d) => d.species === 'rex');
                  if (d) w.yaw = Math.atan2(w.x - d.x, w.z - d.z);
                  Object.assign(w, { x: px, z: pz, vy: 0 });
                  if (up) w.y = stage.gy(px, pz) + up;
                },
              ];
            },
            { ...spot, side: p.side, back: p.back, up: p.up },
          ),
        ),
      );
      await sim(
        dad,
        (c) => {
          const { stage } = window;
          stage.view = () => {
            const d = window.rex();
            const l = Math.hypot(d.x - c.x, d.z - c.z) || 1;
            const dx = (d.x - c.x) / l,
              dz = (d.z - c.z) / l;
            const x = c.x - dx * 9 - dz * 1.5,
              z = c.z - dz * 9 + dx * 1.5;
            const k = Math.min(l, 14) / 2;
            return { eye: [x, stage.gy(x, z) + 2.1, z], at: [c.x + dx * k, (stage.gy(c.x, c.z) + stage.gy(d.x, d.z)) / 2 + 2.8, c.z + dz * k], fov: 55 };
          };
          window.gap = () => Math.hypot(window.rex().x - c.x, window.rex().z - c.z);
          window.spot = c;
        },
        spot,
      );
      // Once everyone has caught up, it charges: the picture is the moment it's on them, before
      // it bites. The world stops on that frame, so the camera can move for the picture.
      await wait(dad, 1800);
      shot = await sim(dad, async () => {
        const { app } = window.simulator;
        for (const end = performance.now() + 7000; performance.now() < end; ) {
          await new Promise((r) => app.once('frameend', r));
          const { state } = window.rex();
          if (state === 'hold') return false;
          if (state === 'hunt' && window.gap() < 11.5) {
            // Stop the world on this frame, before it bites.
            app.timeScale = 0;
            return true;
          }
        }
        return false;
      });
    }
    // Low behind the heroes and off to one side, looking up past them at it.
    const behind = (deg) =>
      sim(
        dad,
        (deg) => {
          const { stage } = window;
          const c = window.spot,
            d = window.rex();
          const l = Math.hypot(d.x - c.x, d.z - c.z) || 1;
          const dx = (d.x - c.x) / l,
            dz = (d.z - c.z) / l;
          const a = (deg * Math.PI) / 180;
          const mx = c.x + dx * l * 0.3,
            mz = c.z + dz * l * 0.3;
          const ex = mx - (dx * Math.cos(a) - dz * Math.sin(a)) * 11.5,
            ez = mz - (dz * Math.cos(a) + dx * Math.sin(a)) * 11.5;
          const view = { eye: [ex, stage.gy(ex, ez) + 1.5, ez], at: [mx, (stage.gy(mx, mz) + stage.gy(d.x, d.z)) / 2 + 2.9, mz], fov: 58 };
          stage.view = () => view;
        },
        deg,
      );
    await behind(-24);
    await wait(dad, 500);
    await snap(dad, 'heroes-vs-the-t-rex');
  },
};

const unknown = only.filter((name) => !(name in shots));
if (unknown.length) {
  console.error(`Unknown shot: ${unknown.join(', ')}. The shots are: ${Object.keys(shots).join(', ')}.`);
  process.exit(1);
}

/** A free TCP port on this machine. */
function freePort() {
  return new Promise((done, fail) => {
    const server = createServer();
    server.on('error', fail);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => done(port));
    });
  });
}

/** Starts `vite preview` and resolves once it's answering. */
async function preview(dist, port) {
  const server = spawn(vite, ['preview', '--outDir', dist, '--host', '127.0.0.1', '--port', String(port), '--strictPort'], { cwd: root, stdio: 'ignore' });
  const url = `http://127.0.0.1:${port}/`;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error('vite preview stopped');
    try {
      if ((await fetch(url)).ok) return { server, url };
    } catch {
      // Not up yet.
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  server.kill();
  throw new Error('vite preview did not start');
}

/**
 * A fresh page on the game at Ultra graphics (the URL asks for it, so a touch screen keeps it too), with the menu loaded. `context` adds browser
 * context options (a touch screen's size), and `query` more URL options.
 */
async function open(browser, url, { context: options = {}, query = '', quality = 'ultra', clock = false } = {}) {
  const context = await browser.newContext({ viewport, deviceScaleFactor: scale, ...options });
  const page = await context.newPage();
  if (clock) await page.clock.install();
  page.on('pageerror', (e) => console.log(`  page error: ${e.message}`));
  page.on('crash', () => console.log('  the page crashed'));
  // Stand in for pointer lock, so Play works without a real mouse capture.
  await page.addInitScript(() => {
    let captured = null;
    Object.defineProperty(document, 'pointerLockElement', { get: () => captured });
    Element.prototype.requestPointerLock = async function () {
      captured = this;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
    document.exitPointerLock = () => {
      captured = null;
      document.dispatchEvent(new Event('pointerlockchange'));
    };
  });
  await page.goto(`${url}?quality=${quality}${query}`);
  await page.waitForFunction(() => document.querySelector('#play') && !document.querySelector('#play').disabled, null, { timeout: 120_000 });
  return page;
}

const dist = mkdtempSync(join(tmpdir(), 'anything-simulator-shots-'));
let server;
let browser;
let failed = 0;
try {
  // SHOTS_URL reuses a build already being served, to retake a shot again and again quickly.
  let url = process.env.SHOTS_URL;
  if (!url) {
    console.log('Building the game…');
    const build = spawnSync(vite, ['build', '--outDir', dist, '--emptyOutDir', '--logLevel', 'warn'], { cwd: root, stdio: 'inherit' });
    if (build.status !== 0) throw new Error('vite build failed');
    const started = await preview(dist, await freePort());
    server = started.server;
    url = started.url;
  }
  mkdirSync(out, { recursive: true });
  // Several players share the team shot, so a page behind another has to keep running.
  const args = ['--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'];
  if (process.platform === 'darwin') args.push('--use-angle=metal', '--enable-gpu');
  browser = await chromium.launch({ headless: !!process.env.SHOTS_HEADLESS, args });
  const ctx = { browser, url, dist: process.env.SHOTS_DIST ? resolve(process.env.SHOTS_DIST) : dist };
  for (const [name, run] of Object.entries(shots)) {
    if (only.length && !only.includes(name)) continue;
    console.log(name);
    // A shot that opens its own pages (a touch screen, players over the LAN) gets none.
    const page = ownPages.has(name) ? null : await open(browser, url);
    try {
      await run(page, ctx);
    } catch (e) {
      failed++;
      console.log(`  failed: ${e.message}`);
    }
    await page?.context().close();
    for (const context of browser.contexts()) await context.close();
  }
} finally {
  // The servers first: closing a browser that had LAN pages open can hang.
  server?.kill();
  lan?.kill();
  await Promise.race([browser?.close(), new Promise((r) => setTimeout(r, 10_000))]);
  rmSync(dist, { recursive: true, force: true });
}
if (failed) console.error(`${failed} shot(s) failed.`);
// Exit even if a closed page left something holding the event loop open.
process.exit(failed ? 1 : 0);
