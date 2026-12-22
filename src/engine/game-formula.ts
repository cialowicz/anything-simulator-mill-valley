import type { AppBase } from 'playcanvas';
import { gearChoice, racingGear } from '../gameplay/formula-gear';
import type { PersonLook } from '../world/models/types';
import { chooseGear } from './gear-picker';
import { formulaRaceId as id } from '../gameplay/vehicles';
import type { Simulation } from '../gameplay/simulation';
import { FormulaRace, garage, gridOffer, gridSpot, order, paints, recovery, storedPaint, type Grid, type Pace } from '../gameplay/formula';
import { applyImpacts } from '../gameplay/formula-contact';
import { floorLoad } from '../gameplay/formula-effects';
import { PracticeGhost } from '../gameplay/formula-ghost';
import type { SettingsStorage } from '../settings';
import type { LobbyClient } from '../net/client';
import type { Lagunitas } from '../world/lagunitas';
import { FormulaEffects } from './formula-effects';
import { FormulaActor, FormulaMeshes, preview, setFormulaLight } from './formula-actors';

const key = 'lagunitas-paint';
const clock = (t: number) => (t > 0 ? Math.floor(t / 60) + ':' + (t % 60).toFixed(2).padStart(5, '0') : '–:––.––');
const hex = (n: number) => '#' + n.toString(16).padStart(6, '0');

export function installFormula(
  app: AppBase,
  game: Simulation,
  course: Lagunitas | null,
  storage: SettingsStorage | undefined,
  client: () => LobbyClient | null,
  pauseFor: (show: () => void) => void,
  driver: {
    look(): PersonLook;
    creating(): boolean;
    setGear(choice: ReturnType<typeof gearChoice>, paint: number): void;
    liveDialog(dialog: HTMLDialogElement): void;
  },
) {
  const dialog = document.createElement('dialog');
  dialog.id = 'formula-garage';
  dialog.setAttribute('aria-label', 'Formula racing');
  document.body.append(dialog);
  const hud = document.getElementById('hud')!;
  const panel = document.createElement('div');
  panel.id = 'formula-timing';
  panel.hidden = true;
  panel.innerHTML =
    '<canvas width="208" height="170" aria-label="Circuit"></canvas><div><strong></strong><small></small><label></label><progress max="1"></progress><button>Racing gear · G</button></div>';
  const lights = document.createElement('div');
  lights.id = 'formula-lights';
  lights.hidden = true;
  hud.append(panel, lights);
  const prompt = document.getElementById('prompt')!;
  const play = () => document.getElementById('play')!.click();
  const meshes = new FormulaMeshes();
  const actors = new Map<string, FormulaActor>();
  let replay: FormulaActor | undefined;
  let effects: FormulaEffects | undefined;
  let compression = -1;
  let lastImpact = 0;
  let local: FormulaRace | undefined,
    online = false,
    ready = false,
    reset = 0,
    fill = true,
    lastSlot = -1;
  let pace: Pace = 'Club',
    paint = 0,
    confirmed = 0,
    view = 0,
    lastGrid: Grid | undefined,
    waitingSince = 0;
  try {
    confirmed = storedPaint(storage?.getItem(key) ?? null);
  } catch {
    /* Private browsing. */
  }
  const grid = () => (online ? client()?.town.formula : local?.state);
  const self = () => (online ? client()?.id : 'you');
  const me = () => grid()?.drivers.find((d) => d.id === self());
  const now = () => (online ? (client()?.serverNow() ?? 0) : game.time);
  function editGear() {
    const carPaint = game.mode === id ? me()?.paint ?? confirmed : game.current?.model === 'formula' ? 0 : confirmed;
    return chooseGear(driver.look(), carPaint, choice => driver.setGear(choice, confirmed), online && !game.paused);
  }
  document.getElementById('racing-gear')!.onclick = editGear;
  function liveGear() {
    if (game.mode !== id || game.paused) return;
    if (online) driver.liveDialog(editGear());
    else pauseFor(() => editGear().addEventListener('close', play, { once: true }));
  }
  panel.querySelector('button')!.onclick = liveGear;

  const destroy = () => {
    for (const actor of actors.values()) actor.destroy();
    actors.clear();
    replay?.destroy();
    replay = undefined;
    effects?.destroy();
    effects = undefined;
    compression = -1;
  };
  function leave() {
    if (online) client()?.townEvent({ k: 'formula', do: 'quit' });
    const e = game.entry(id);
    if (e && game.current === e && course) game.place(course.arrival);
    if (e) game.dropVehicle(e);
    local = lastGrid = undefined;
    online = ready = false;
    lastSlot = -1;
    panel.hidden = lights.hidden = true;
    hud.classList.remove('racing');
    destroy();
  }
  function begin(kind: 'practice' | 'sprint' | 'lan') {
    if (!course) return;
    const lan = kind === 'lan';
    // A snapshot can go stale between drawing an enabled button and
    // its click. The open connection still queues the join with our pose.
    if (lan && client()?.status !== 'open') return;
    const p = kind === 'practice' ? garage(course.lap) : gridSpot(course.lap, lan ? 0 : 3);
    const entry = game.parkExtra({ id, model: 'formula', ...p });
    if (!entry || !game.enterVehicle(id)) {
      if (entry) game.dropVehicle(entry);
      return;
    }
    confirmed = paint;
    const look = driver.look();
    if ((look.wearHelmet || look.wearSuit) && look.racePaint !== paint) driver.setGear(gearChoice(look), paint);
    try {
      storage?.setItem(key, String(paint));
    } catch {
      /* Still usable for this visit. */
    }
    lastImpact = 0;
    online = lan;
    reset = 0;
    if (lan) {
      waitingSince = now();
      client()?.townEvent({ k: 'formula', do: 'join', paint });
    } else {
      local = kind === 'practice'
        ? new FormulaRace(course.lap, 'Practice', new PracticeGhost(storage))
        : new FormulaRace(course.lap, pace);
      // Start in the pack, with room to attack and defend on the climb.
      if (kind === 'sprint') for (let i = 1; i <= 3; i++) local.join('Rival ' + i, (paint + i) % paints.length, true);
      local.join('you', paint);
      local.state.host = 'you';
      local.start('you', now(), kind !== 'practice');
    }
    dialog.close();
    play();
  }

  function updateGarage() {
    const lan = dialog.querySelector<HTMLButtonElement>('[data-drive="lan"]');
    if (!lan) return;
    const connection = client();
    const g = connection?.town.formula;
    const offer = gridOffer(!!connection?.sharedTown, g);
    const hint = lan.querySelector('small')!;
    const label = connection ? offer.label : 'Join a LAN town first';
    if (hint.textContent !== label) hint.textContent = label;
    lan.disabled = !offer.enabled;
    dialog.querySelector('input')!.disabled = lan.disabled || g?.start === null;
  }

  function open() {
    if (!course || game.entry(id)) return;
    paint = confirmed;
    dialog.innerHTML = `
      <header><div><small>LAGUNITAS RIDGE &nbsp; / &nbsp; GARAGE 01</small><h2>Formula racing</h2></div><button data-gear>Racing gear</button><button data-close>Cancel</button></header>
      <div class="f88-layout">
        <div class="f88-studio">
          <canvas width="960" height="424" aria-label="Formula 88 car preview"></canvas>
          <div class="f88-angles">${['Three-quarter', 'Side', 'Rear'].map((title) => '<button>' + title + '</button>').join('')}</div>
        </div>
        <div class="f88-paints">${paints.map((p) => '<button><b style="background:linear-gradient(120deg,' + hex(p.body) + ' 62%,' + hex(p.trim) + ' 63%)"></b>' + p.name + '<span>' + p.number + '</span></button>').join('')}</div>
      </div>
      <footer>
        <button data-drive="practice">Practice<small>Unlimited laps</small></button>
        <div><button data-drive="sprint">AI race<small>3 laps · 7 rivals</small></button>
        <select aria-label="AI pace"><option>Rookie</option><option>Club</option><option>Pro</option></select></div>
        <div><button data-drive="lan">LAN race<small></small></button>
        <label><input type="checkbox"> Fill grid with AI</label></div>
      </footer>`;
    const redraw = () => {
      preview(dialog.querySelector('canvas')!, paint, view, racingGear(driver.look(), paint));
      for (const [selector, n] of [
        ['.f88-paints', paint],
        ['.f88-angles', view],
      ] as const)
        dialog.querySelectorAll<HTMLButtonElement>(selector + ' button').forEach((b, i) => {
          b.setAttribute('aria-pressed', String(i === n));
          b.onclick = () => {
            if (selector === '.f88-paints') paint = i;
            else view = i;
            redraw();
          };
        });
    };
    dialog.querySelector<HTMLButtonElement>('[data-gear]')!.onclick = () => {
      chooseGear(driver.look(), paint, choice => {
        driver.setGear(choice, confirmed);
        redraw();
      });
    };
    redraw();
    const select = dialog.querySelector('select')!;
    select.value = pace;
    select.onchange = () => (pace = select.value as Pace);
    const box = dialog.querySelector('input')!;
    box.checked = fill;
    box.onchange = () => (fill = box.checked);
    updateGarage();
    for (const kind of ['practice', 'sprint', 'lan'] as const)
      dialog.querySelector<HTMLButtonElement>('[data-drive="' + kind + '"]')!.onclick = () => begin(kind);
    dialog.querySelector<HTMLButtonElement>('[data-close]')!.onclick = () => dialog.close();
    dialog.showModal();
  }

  function results(g: Grid) {
    const kind = online ? 'lan' : 'sprint';
    pauseFor(() => {
      dialog.innerHTML =
        '<header><div><small>LAGUNITAS RIDGE / THREE LAPS</small><h2>Race results</h2></div></header><table><thead><tr><th>Pos</th><th>Driver</th><th>Time</th><th>Best lap</th></tr></thead><tbody></tbody></table><footer><button>Race again</button><button>Return to paddock</button></footer>';
      const buttons = dialog.querySelectorAll('button');
      buttons[0].onclick = () => {
        leave();
        begin(kind);
      };
      buttons[1].onclick = () => {
        leave();
        dialog.close();
        play();
      };
      dialog.showModal();
      standings(g);
    });
  }
  function standings(g: Grid) {
    const body = dialog.querySelector('tbody');
    if (!body) return;
    const rows = order(g)
      .map(
        (d, i) =>
          '<tr><td>' +
          (i + 1) +
          '</td><td>#' +
          d.number +
          ' ' +
          (d.id === self() ? 'You' : d.ai ? 'AI' : 'LAN') +
          '</td><td>' +
          (d.out ? 'Retired' : d.finish ? clock(d.finish) : 'Lap ' + Math.max(1, d.lap)) +
          '</td><td>' +
          clock(d.best) +
          '</td></tr>',
      )
      .join('');
    if (body.innerHTML !== rows) body.innerHTML = rows;
  }
  dialog.oncancel = () => {
    if (game.entry(id)) leave();
  };

  function place(p: ReturnType<typeof garage>) {
    const car = game.car!;
    car.place(game.world, p.x, p.z, p.yaw, p.y + 1.5);
    car.body.wake();
    game.center();
  }
  function resetCar() {
    const d = me();
    if (!course || !d || d.finish || d.out) return;
    if (online) client()?.townEvent({ k: 'formula', do: 'reset' });
    else local?.recover(d, now());
    place(recovery(course.lap, d, grid()?.pace === 'Practice'));
    reset = d.reset;
  }
  function nearby() {
    if (!course || game.mode !== 'foot') return false;
    const p = garage(course.lap);
    return Math.hypot(game.active.x - p.x, game.active.z - p.z) < 7;
  }
  function intercept(code: string) {
    if (game.paused) return false;
    if (game.mode !== id) {
      if (code === 'KeyE' && nearby() && game.travelBlocked() === null) {
        pauseFor(open);
        return true;
      }
      return false;
    }
    if (code === 'KeyG') {
      liveGear();
      return true;
    }
    if (code === 'Delete' || code === 'Backspace') {
      resetCar();
      return true;
    }
    if (code === 'KeyE') {
      const g = grid();
      if (g?.start === null && g.host === self()) client()?.townEvent({ k: 'formula', do: 'start', fill });
      else if (g?.pace === 'Practice') {
        if (!game.confirmExit()) return true;
        leave();
        pauseFor(open);
      } else game.message('Press X twice to retire');
      return true;
    }
    return code === 'KeyR';
  }
  function step() {
    if (game.mode !== id || !course) return;
    const g = grid(),
      d = me(),
      time = now(),
      car = game.car!;
    if (!g || !d || d.out) {
      if (online && !ready && time - waitingSince < 4) {
        place(gridSpot(course.lap, 0));
        return;
      }
      leave();
      game.message('Grid closed');
      return;
    }
    ready = true;
    lastGrid = g;
    if (g.start === null || time < g.start) {
      car.heat = 0;
      place(gridSpot(course.lap, d.slot));
      lastSlot = d.slot;
      return;
    }
    if (online && (lastSlot !== d.slot || reset !== d.reset)) {
      place(recovery(course.lap, d, false));
      lastSlot = d.slot;
      reset = d.reset;
    }
    if (local) {
      const b = car.body;
      local.move(d, { x: b.position.x, y: b.position.y, z: b.position.z, yaw: b.yaw }, time, b.velocity);
      local.step(time);
    }
    compression = floorLoad(car.wheels, compression);
    if (!d.finish) lastImpact = applyImpacts(car, d.impacts, lastImpact, time);
    if (d.finish && !dialog.open) {
      // Finish the remaining AI laps while the offline game is stopped.
      if (local) for (let s = 1; s <= 600 && g.drivers.some((r) => r.ai && !r.finish); s++) local.step(time + s);
      results(g);
    }
  }

  const map = panel.querySelector('canvas')!.getContext('2d')!;
  let outline: Path2D | undefined;
  let originX = 0,
    originZ = 0,
    scale = 1;
  function timing(g: Grid) {
    const d = me(),
      car = game.car;
    if (!d || !course || !car) return;
    const t = now(),
      practice = g.pace === 'Practice';
    panel.hidden = false;
    const heading = practice
      ? d.lap
        ? 'Lap ' + d.lap
        : 'Out lap'
      : 'P' + (order(g).indexOf(d) + 1) + ' / ' + g.drivers.length + ' · Lap ' + Math.max(1, d.lap) + '/3';
    panel.querySelector('strong')!.textContent = heading + '   ' + clock(d.lap ? t - d.since : 0);
    panel.querySelector('small')!.textContent = 'Last ' + clock(d.last) + '   Best ' + clock(d.best);
    const h = car.heat;
    panel.querySelector('label')!.textContent = 'Tires · ' + (h < 0.25 ? 'Cold' : h < 1 ? 'Warming' : 'Ready') + (d.clean ? '' : practice ? ' · Invalid lap' : ' · No best time this lap');
    panel.querySelector('progress')!.value = h;
    const until = (g.start ?? t) - t;
    lights.hidden = g.start !== null && (practice || until <= -1) && !d.missed;
    lights.textContent =
      g.start === null
        ? g.drivers.length +
          ' ready · ' +
          (g.host === d.id ? (g.drivers.length > 1 ? 'Use to start · E' : 'Waiting for a driver') : 'Waiting for host')
        : until > 0
          ? '🔴'.repeat(Math.min(5, 6 - Math.ceil(until)))
          : d.missed
            ? 'Missed gate · Delete to recover'
            : 'GO';
    const u = (x: number) => 10 + (x - originX) * scale,
      v = (z: number) => 10 + (z - originZ) * scale;
    if (!outline) {
      const pts = course.lap.points;
      const xs = pts.map((p) => p.x),
        zs = pts.map((p) => p.z);
      originX = Math.min(...xs);
      originZ = Math.min(...zs);
      scale = Math.min(188 / (Math.max(...xs) - originX), 150 / (Math.max(...zs) - originZ));
      outline = new Path2D();
      for (const p of pts) outline.lineTo(u(p.x), v(p.z));
    }
    map.clearRect(0, 0, 208, 170);
    map.strokeStyle = '#d0d7c7';
    map.lineWidth = 5;
    map.stroke(outline);
    if (d.missed) {
      const p = course.lap.at(643 + (((d.gate + 1) % 64) * course.lap.length) / 64);
      map.strokeStyle = '#ffb42e';
      map.beginPath();
      map.arc(u(p.x), v(p.z), 10, 0, 2 * Math.PI);
      map.stroke();
    }
    for (const r of [...g.drivers, d])
      if (!r.out) {
        map.beginPath();
        map.arc(u(r.x), v(r.z), r === d ? 9 : 6, 0, 2 * Math.PI);
        map.fillStyle = r === d ? '#c6f674' : '#fa5439';
        map.fill();
      }
  }
  let sinceTiming = 0;
  /** Draws the race. Returns the size, 0-1, of a bang out of your own car's exhaust. */
  function frame(dt: number, rainLight = false) {
    let bang = 0;
    if (!course) return bang;
    if (game.entry(id) && game.mode !== id) leave();
    const active = game.mode === id;
    if (dialog.open && !active) updateGarage();
    hud.classList.toggle('racing', active);
    const live = grid();
    // A new lobby may replace the snapshot while a finisher is reading the results.
    const g = online && dialog.open && lastGrid && live?.start !== lastGrid.start ? lastGrid : (live ?? (online ? lastGrid : client()?.town.formula));
    if (!g) {
      if (actors.size) destroy();
      return bang;
    }
    if (dialog.open && active) {
      standings(g);
      const again = dialog.querySelector('button');
      if (online && again) again.disabled = g.drivers.some((r) => !r.ai && !r.finish && !r.out);
    }
    if (active && !game.paused) {
      sinceTiming += dt;
      if (panel.hidden || sinceTiming >= 0.05) {
        timing(g);
        sinceTiming = 0;
      }
    }
    const player = me();
    if (active && player?.lap && local?.ghost && game.car) {
      const pose = local.ghost.at(now() - player.since);
      if (pose) {
        replay ??= new FormulaActor(app, 'practice-ghost', player, meshes);
        replay.drawGhost(pose, course.lap, game.car);
      } else if (replay) replay.root.enabled = false;
    }
    if (active && !game.paused && g.start !== null && now() >= g.start) effects ??= new FormulaEffects(app);
    const seen = new Set<string>(),
      eye = game.active;
    for (const d of g.drivers) {
      const own = active && d.id === self();
      const dist = Math.hypot(d.x - eye.x, d.z - eye.z);
      if (d.out || (!own && (dist > 600 || d.finish))) continue;
      const actorKey = d.paint + '-' + d.number;
      seen.add(actorKey);
      let a = actors.get(actorKey);
      if (!a) {
        a = new FormulaActor(app, actorKey, d, meshes);
        actors.set(actorKey, a);
      }
      a.root.enabled = !own || !driver.creating();
      const fade = !own && active && !!(d.protected || player?.protected) && dist < 6;
      const car = own ? (game.car ?? null) : null;
      const look = own ? driver.look() : d.ai || local ? undefined : client()?.view?.players.find(p => p.id === d.id)?.look;
      a.dress(racingGear(look ?? {}, d.paint), own && game.firstPerson);
      a.draw(d, course.lap, dt, car, fade, !local);
      setFormulaLight(app, a.root, rainLight && !fade);
      if (!game.paused) {
        const bark = a.effects(own || dist <= 120 ? effects : undefined, d, dt, car, compression);
        if (own) bang = bark;
      }
    }
    if (!game.paused) effects?.draw(dt);
    compression = -1;
    for (const [k, a] of actors)
      if (!seen.has(k)) {
        a.destroy();
        actors.delete(k);
      }
    return bang;
  }
  function hint() {
    if (game.mode === id) {
      if (game.notice) return;
      prompt.textContent = Math.abs(game.car?.speed ?? 0) > 3 ? '' : grid()?.pace === 'Practice' ? 'E · Return to garage' : 'X twice · Retire';
      if (grid()?.start === null) prompt.textContent = 'Use · E to start when ready';
    } else if (nearby()) {
      prompt.hidden = false;
      prompt.textContent = 'Use · Formula racing';
    }
  }
  return { open, intercept, step, frame, hint, grid, leave, running: () => (game.mode === id ? { name: 'Formula racing', end: leave } : null) };
}
