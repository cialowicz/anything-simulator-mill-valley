// What the game should sound like right now, as plain numbers: the gearbox, each voice's
// pitch and loudness, and how town sounds fade and pan. The Web Audio graph in sound.ts
// follows these targets; keeping them pure makes them testable.
import type { Surface } from '../physics/world';
import type { VehicleSpec } from '../gameplay/vehicles';

export const gearing = { idle: 900, redline: 6000, up: 5200, down: 2200 };
/** Top speed of each gear as a share of the car's top speed (with 5% to spare). */
const ratios = [0.28, 0.45, 0.63, 0.82, 1.05];

export class Gearbox {
  gear = 1;
  constructor(private readonly topSpeed: number) {}

  private rpmIn(gear: number, speed: number) {
    const top = this.topSpeed * ratios[gear - 1];
    return Math.min(gearing.redline, Math.max(gearing.idle, (Math.abs(speed) / top) * gearing.redline));
  }

  /** Shifts as needed and returns the engine RPM at this road speed. */
  update(speed: number) {
    let rpm = this.rpmIn(this.gear, speed);
    while (rpm > gearing.up && this.gear < ratios.length) rpm = this.rpmIn(++this.gear, speed);
    while (rpm < gearing.down && this.gear > 1 && this.rpmIn(this.gear - 1, speed) < gearing.up) rpm = this.rpmIn(--this.gear, speed);
    return rpm;
  }
}

/** Engine cylinders by vehicle; bicycles have no engine (0). */
export function cylindersOf(spec: VehicleSpec) {
  if (spec.kind !== 'car') return 4;
  if (spec.bike === 'bicycle') return 0;
  if (spec.bike) return spec.style === 'scooter' || spec.style === 'dirtBike' ? 1 : 2;
  if (spec.style === 'maluch') return 2;
  return spec.style === 'pickup' || spec.style === 'offroad' || spec.style === 'sport' ? 8 : 4;
}

/** Four-stroke firing rate in Hz: each cylinder fires every other turn. */
export const firingRate = (rpm: number, cylinders: number) => (rpm / 60) * (cylinders / 2);

export interface SoundState {
  paused: boolean;
  volume: number;
  mode: 'foot' | 'car' | 'plane';
  /** Ground or air speed, m/s. */
  speed: number;
  throttle: number;
  rpm: number;
  cylinders: number;
  /** 0–1 how hard the tires slide. */
  skid: number;
  surface: Surface;
  plane: 'cessna' | 'a37';
  /** Falling or tumbling speed on foot, m/s. */
  fall: number;
  /** The nearest NPC car: distance (m), speed (m/s) and pan (-1 left … 1 right). */
  traffic: { distance: number; speed: number; pan: number } | null;
}

export const silentState: SoundState = {
  paused: false,
  volume: 1,
  mode: 'foot',
  speed: 0,
  throttle: 0,
  rpm: gearing.idle,
  cylinders: 4,
  skid: 0,
  surface: 'pavement',
  plane: 'cessna',
  fall: 0,
  traffic: null,
};

export interface Mix {
  engine: { freq: number; gain: number; brightness: number };
  squeal: number;
  crunch: number;
  wind: number;
  prop: { freq: number; gain: number };
  jet: { freq: number; gain: number };
  traffic: { freq: number; gain: number; pan: number };
}

/** Distance fade for sounds around town: full up close, silent at 120 m. */
export const attenuate = (distance: number) => Math.max(0, 1 - distance / 120) ** 2;

/** Stereo position of a source for a listener at `p` facing `yaw` (0 = north). */
export function pan(p: { x: number; z: number }, yaw: number, source: { x: number; z: number }) {
  const dx = source.x - p.x,
    dz = source.z - p.z;
  const d = Math.hypot(dx, dz);
  if (d < 1e-6) return 0;
  // Right of facing (-sin yaw, -cos yaw) is (cos yaw, -sin yaw).
  return Math.max(-1, Math.min(1, (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / d));
}

const paved = (s: Surface) => s === 'pavement';

export function mixFor(s: SoundState): Mix {
  const v = s.paused ? 0 : s.volume;
  const mix: Mix = {
    engine: { freq: 30, gain: 0, brightness: 400 },
    squeal: 0,
    crunch: 0,
    wind: 0,
    prop: { freq: 30, gain: 0 },
    jet: { freq: 2000, gain: 0 },
    traffic: { freq: 40, gain: 0, pan: 0 },
  };
  if (v === 0) return mix;
  const wind = Math.min(0.5, (Math.max(s.speed, s.fall) / 45) ** 2);
  if (s.mode === 'car') {
    if (s.cylinders > 0)
      mix.engine = {
        freq: firingRate(s.rpm, s.cylinders),
        gain: v * (0.16 + 0.2 * Math.max(0, s.throttle)),
        brightness: 500 + 2500 * Math.max(0, s.throttle) + (s.rpm / 6000) * 1200,
      };
    const slide = Math.min(1, s.skid);
    if (paved(s.surface)) mix.squeal = v * 0.35 * slide;
    else mix.crunch = v * 0.4 * Math.min(1, slide + s.speed / 30);
    mix.wind = v * wind;
  } else if (s.mode === 'plane') {
    if (s.plane === 'cessna') {
      const rpm = 700 + 2000 * s.throttle;
      // Two blades pass per turn.
      mix.prop = { freq: (rpm / 60) * 2, gain: v * (0.12 + 0.22 * s.throttle) };
    } else mix.jet = { freq: 2000 + 4000 * s.throttle, gain: v * (0.05 + 0.12 * s.throttle) };
    mix.wind = v * wind;
  } else if (s.fall > 3) mix.wind = v * wind;
  if (s.traffic) {
    const t = s.traffic;
    const near = t.distance < 30 ? attenuate(t.distance) : 0;
    mix.traffic = { freq: 32 + t.speed * 2.2, gain: v * 0.12 * near * Math.min(1, 0.3 + t.speed / 12), pan: t.pan };
  }
  return mix;
}
