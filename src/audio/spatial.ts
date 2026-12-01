// Sound in space, as plain math: where a sound is relative to the listener, its Doppler shift,
// how much the surroundings echo, and the echoes' impulse responses, made in code.

export interface Vec {
  x: number;
  y: number;
  z: number;
}

export const speedOfSound = 343;

/** Where a sound is made, and, when what makes it moves, its velocity (m/s), for its Doppler shift. */
export interface Heard extends Vec {
  v?: Vec;
}

/**
 * A world position in the listener's frame for a PannerNode with the default listener:
 * +x right, +y up, -z ahead. `forward` is the way the listener faces.
 */
export function toListener(eye: Vec, forward: Vec, source: Vec): Vec {
  const fl = Math.hypot(forward.x, forward.y, forward.z) || 1;
  const f = { x: forward.x / fl, y: forward.y / fl, z: forward.z / fl };
  // Right is forward × world up; straight up or down, fall back to north's right.
  let rx = -f.z,
    rz = f.x;
  const rl = Math.hypot(rx, rz);
  if (rl < 1e-6) [rx, rz] = [1, 0];
  else [rx, rz] = [rx / rl, rz / rl];
  // Up is right × forward.
  const u = { x: -rz * f.y, y: rz * f.x - rx * f.z, z: rx * f.y };
  const d = { x: source.x - eye.x, y: source.y - eye.y, z: source.z - eye.z };
  return { x: d.x * rx + d.z * rz, y: d.x * u.x + d.y * u.y + d.z * u.z, z: -(d.x * f.x + d.y * f.y + d.z * f.z) };
}

/** The pitch factor for a moving source heard by a moving listener, between half and double. */
export function doppler(listener: Vec, listenerVelocity: Vec, source: Vec, sourceVelocity: Vec) {
  const dx = listener.x - source.x,
    dy = listener.y - source.y,
    dz = listener.z - source.z;
  const d = Math.hypot(dx, dy, dz);
  if (d < 1e-6) return 1;
  // Speeds along the line between them: the source toward the listener, the listener toward the source.
  const toward = (sourceVelocity.x * dx + sourceVelocity.y * dy + sourceVelocity.z * dz) / d;
  const meeting = -(listenerVelocity.x * dx + listenerVelocity.y * dy + listenerVelocity.z * dz) / d;
  if (toward === 0 && meeting === 0) return 1;
  const factor = (speedOfSound + meeting) / Math.max(1e-6, speedOfSound - toward);
  return Math.min(2, Math.max(0.5, factor));
}

/** What the echo survey needs from the world. */
export interface AcousticWorld {
  heightAt(x: number, z: number): number;
  buildingNear(x: number, z: number, margin: number): boolean;
}

export interface Surroundings {
  /** Share of directions with a building within 45 m. */
  buildings: number;
  /** Share of directions where the ground rises more than 12 m above the listener within 100 m. */
  hills: number;
}

const reach = [8, 16, 28, 45, 70, 100];

/** Looks out in eight directions for buildings and hillsides. */
export function survey(world: AcousticWorld, eye: Vec): Surroundings {
  let buildings = 0,
    hills = 0;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const dx = Math.sin(a),
      dz = -Math.cos(a);
    let building = false,
      hill = false;
    for (const r of reach) {
      const x = eye.x + dx * r,
        z = eye.z + dz * r;
      if (!building && r <= 45 && world.buildingNear(x, z, 2)) building = true;
      if (!hill && world.heightAt(x, z) - eye.y > 12) hill = true;
    }
    if (building) buildings++;
    if (hill) hills++;
  }
  return { buildings: buildings / 8, hills: hills / 8 };
}

/** How much of each echo to send, from the surroundings. */
export function echoFor(s: Surroundings, underwater: boolean) {
  if (underwater) return { street: 0, canyon: 0 };
  return { street: 0.04 + 0.32 * s.buildings, canyon: 0.03 + 0.36 * s.hills };
}

/** Length of each echo's impulse response, s. */
export const echoLength = { street: 0.8, canyon: 2.5 };

/**
 * A stereo impulse response: a few early reflections, then a decaying wash of noise that's
 * 60 dB down at the end. The canyon adds slapback off far walls and a darker tail.
 */
export function impulse(kind: 'street' | 'canyon', rate: number, seed = 1): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.round(echoLength[kind] * rate);
  const early = kind === 'street' ? [0.007, 0.013, 0.021, 0.034] : [0.011, 0.029, 0.18, 0.37];
  const slap = kind === 'street' ? [0.5, 0.4, 0.3, 0.25] : [0.3, 0.25, 0.5, 0.3];
  const channels: [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] = [new Float32Array(length), new Float32Array(length)];
  channels.forEach((out, c) => {
    let s = (seed * 7919 + c * 104729) >>> 0 || 1;
    const random = () => {
      s ^= s << 13;
      s ^= s >>> 17;
      s ^= s << 5;
      s >>>= 0;
      return s / 2147483648 - 1;
    };
    let low = 0;
    const dark = kind === 'canyon' ? 0.35 : 0.7;
    for (let i = 0; i < length; i++) {
      const t = i / rate;
      // Fades in over 5 ms, then 60 dB down by the end.
      const envelope = Math.min(1, t / 0.005) * Math.exp((-6.91 * t) / echoLength[kind]) * (1 - i / length);
      low += dark * (random() - low);
      out[i] = low * envelope * 0.5;
    }
    // Early reflections, offset a little between the ears.
    early.forEach((at, k) => {
      const i = Math.round((at + c * 0.0013 * (k + 1)) * rate);
      if (i < length) out[i] += slap[k] * Math.exp((-6.91 * at) / echoLength[kind]) * (c === k % 2 ? 1 : 0.7);
    });
  });
  return channels;
}

/** Velocities of moving things from their positions frame to frame, for Doppler. */
export class Motion {
  private readonly last = new Map<string, { p: Vec; time: number }>();

  /**
   * The velocity of `key`, now at `p` at game time `time` (s). It reads as still on a first
   * sighting, after a gap of more than 0.25 s, when time hasn't moved, or after a jump.
   */
  velocity(key: string, p: Vec, time: number): Vec {
    const before = this.last.get(key);
    // Keys are per car or plane; forget them all now and then.
    if (!before && this.last.size > 64) this.last.clear();
    this.last.set(key, { p: { x: p.x, y: p.y, z: p.z }, time });
    const still = { x: 0, y: 0, z: 0 };
    if (!before) return still;
    const dt = time - before.time;
    if (dt <= 0 || dt > 0.25) return still;
    const dx = p.x - before.p.x,
      dy = p.y - before.p.y,
      dz = p.z - before.p.z;
    // A jump, like fast travel, isn't motion.
    if (Math.hypot(dx, dy, dz) > 50) return still;
    return { x: dx / dt, y: dy / dt, z: dz / dt };
  }
}
