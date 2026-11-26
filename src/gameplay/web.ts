// Webshot's webs (specs/37-superheroes.md, phase 2): how long a web ties each thing up,
// and swinging on a line to an anchor high in the sky ahead.
import { V3 } from '../physics/math';

const degree = Math.PI / 180;

export const webRules = {
  /** A web shot's reach, m, and seconds between shots. */
  range: 30,
  rate: 0.4,
  /** Aimed more than this far above the horizon, the click swings instead of shooting. */
  swingPitch: 12 * degree,
  /** Seconds tied up. */
  hold: { person: 8, animal: 8, monster: 6, brute: 3, car: 6, player: 1.5 },
  /**
   * The swing line's anchor: this far ahead, m (half that looking straight up), this high
   * above the ground there, m, and never less than `elevation` above the horizon from you,
   * so it's always off the top of the screen.
   */
  ahead: 18,
  height: 28,
  elevation: 45 * degree,
  /** Least height above the ground at the bottom of the swing, m. */
  clearance: 1,
  /** The line reels in this fast (m/s) for this long (s) after it catches, to yank you up. */
  reel: { speed: 10, time: 0.35 },
  /**
   * Pumping along the swing, m/s²: on his own, and more with W (S brakes). Only below
   * `pumpHeight` above the ground and `under` below the anchor, so he never loops over it.
   */
  pump: 4,
  pumpW: 5,
  pumpHeight: 22,
  under: 8,
  /** A/D lean sideways, m/s². */
  lean: 3,
  /** A new line's kick: forward and up from the ground, forward in the air, m/s. */
  kick: { ahead: 7, up: 3, air: 3 },
  /** Top speed, m/s, and the lift when you let go, m/s. */
  top: 35,
  lift: 2,
  /** Air drag on the swing and in flight, per second. */
  drag: 0.04,
  /** Steering in flight after letting go, m/s². */
  airControl: 2,
};

/** Swinging on a web: where the line is anchored, how long it is, how long it's held, and your velocity. */
export interface Swing {
  anchor: V3;
  /** The line's length now, and the shortest it reels in to. */
  length: number;
  target: number;
  /** Seconds since it caught. */
  time: number;
  velocity: V3;
}

/**
 * The anchor for a new line from `from` (your feet), facing `yaw` and looking `pitch` up: ahead
 * and high, steeper the higher you look, and short enough that the bottom of the swing (right
 * under the anchor) clears the ground there.
 */
export function anchorFor(from: V3, yaw: number, pitch: number, ground: (x: number, z: number) => number) {
  // Looking higher puts it nearer overhead.
  const ahead = webRules.ahead * (1 - 0.5 * Math.min(1, Math.max(0, (pitch - 0.5) / 0.5)));
  const x = from.x - Math.sin(yaw) * ahead,
    z = from.z - Math.cos(yaw) * ahead;
  const below = ground(x, z);
  const anchor = new V3(x, Math.max(below + webRules.height, from.y + ahead * Math.tan(webRules.elevation)), z);
  const length = Math.min(anchor.sub(from).length(), anchor.y - below - webRules.clearance);
  return { anchor, length };
}

/** Speed limited to the top speed. */
export function capSpeed(v: V3) {
  const s = v.length();
  return s > webRules.top ? v.scale(webRules.top / s) : v;
}
