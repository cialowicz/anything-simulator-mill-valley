// The ?drivelog recorder (specs/30-touch-controls.md#drive-log): reads how you drive each step
// into the drive log, and adds Save drive log to the pause menu, which saves it as a file.
import type { Activities } from '../gameplay/activities';
import { medalRules } from '../gameplay/activity-map';
import { DriveLog, driveLogFile, type DriveFrame, type TrialRoute, type TrialState } from '../gameplay/drive-log';
import type { Simulation } from '../gameplay/simulation';
import type { CarSpec } from '../gameplay/vehicles';
import { touchRules } from '../controls/touch-layout';
import { Car } from '../physics/car';
import { gravity } from '../physics/rigid-body';

export interface DriveRecorder {
  log: DriveLog;
  step(dt: number, keys: ReadonlySet<string>): void;
  file(): ReturnType<typeof driveLogFile>;
}

export function startDriveLog(
  game: Simulation,
  activities: Activities,
  touch: { finger: { x: number; y: number } | null; reach: number; scheme: 'new' | 'old' },
): DriveRecorder {
  const log = new DriveLog();
  // One state per trial run, read live, so the log sees the run's last gate the step it ends.
  const states = new WeakMap<object, TrialState>();
  const trialOf = (): TrialState | null => {
    const r = activities.running;
    if (r?.kind !== 'trial') return null;
    let s = states.get(r);
    if (!s) {
      const t = activities.map.trials[r.trial];
      s = {
        id: t.id,
        gates: t.gates.length,
        get phase() {
          return r.phase;
        },
        get clock() {
          return r.clock;
        },
        get next() {
          return r.next;
        },
        get times() {
          return r.times;
        },
      };
      states.set(r, s);
    }
    return s;
  };
  const frameOf = (keys: ReadonlySet<string>): DriveFrame | null => {
    const e = game.current;
    if (!e || game.mode !== e.id || !(e.physics instanceof Car)) return null;
    const p = e.physics,
      spec = e.spec as CarSpec;
    const pos = p.body.position;
    const stick = game.stick;
    return {
      vehicle: e.id,
      touch: game.touch,
      finger: stick ? touch.finger : null,
      push: stick,
      keys,
      steer: p.controls.steer,
      gas: p.controls.throttle,
      brake: p.controls.brake,
      wheel: p.steerInput,
      speed: p.speed,
      x: pos.x,
      z: pos.z,
      yaw: p.body.yaw,
      g: Math.abs(p.pathRate * p.speed) / (gravity * spec.cornering),
      trial: trialOf(),
    };
  };
  const routeOf = (id: string): TrialRoute | undefined => {
    const t = activities.map.trials.find((x) => x.id === id);
    return t && { id: t.id, name: t.name, points: t.points.map((p) => ({ x: p.x, z: p.z })), halfWidths: t.gates.map((g) => g.radius - medalRules.gateMargin) };
  };
  const stick = () => ({ reach: touch.reach, band: touch.scheme === 'old' ? touchRules.band : touchRules.dead, scheme: touch.scheme });
  const file = () => driveLogFile(log, routeOf, { width: innerWidth, height: innerHeight, dpr: devicePixelRatio }, stick());

  // Save drive log, beside Play in the pause menu: a tap is a user gesture, so Safari will download.
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'secondary';
  button.id = 'save-drive-log';
  let runs = -1;
  const label = () => {
    if (runs === log.runs.length) return;
    runs = log.runs.length;
    button.textContent = `Save drive log (${runs} run${runs === 1 ? '' : 's'})`;
  };
  label();
  button.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(file())], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `drive-log-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.json`;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  });
  document.querySelector('#menu .menu-buttons')?.append(button);

  return {
    log,
    file,
    step(dt, keys) {
      log.step(dt, frameOf(keys));
      label();
    },
  };
}
