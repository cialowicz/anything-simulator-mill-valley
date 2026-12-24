import { isPet, type Pet } from '../gameplay/pets.ts';
import { isPlayDino, validMove, type DinoFrame } from '../gameplay/play-dino.ts';
// Where the other players are: the pose each device sends 15 times a second, the server's
// check of it, blending between updates for smooth drawing, the server's clock, and each
// player's color. Shared by the browser and the server: no runtime imports and only
// erasable TypeScript, so Node runs it as is.
import type { LobbyView } from './lobby.ts';
import { emotes, type Emote } from '../gameplay/emotes.ts';

export const presenceRules = {
  /** Updates a device sends, and the server passes on, per second. */
  rate: 15,
  /** Seconds behind the newest update that others are drawn. */
  delay: 0.15,
  /** Meters between two updates beyond which a player jumps instead of sliding. */
  jump: 50,
  /** Seconds without an update before a player disappears. */
  stale: 3,
  /** The same for the driver of the vehicle you ride in: a hitch on their side mustn't throw you out. */
  driverStale: 15,
  /** Seconds of updates kept for blending. */
  keep: 2,
  /** Name tags show within this many meters. */
  tagRange: 150,
  /** The map's extent from its center, with margin, in meters. */
  extent: 50_000,
  teamColors: { red: '#e5584f', blue: '#4f8fe5' },
};

/** Twelve distinct colors, given out in seating order. */
export const playerColors = [
  '#f2c230',
  '#4fc3e5',
  '#e56fb5',
  '#7ed957',
  '#f28c38',
  '#a58cf2',
  '#f2f2f2',
  '#38d9b0',
  '#e5584f',
  '#4f8fe5',
  '#c9a26b',
  '#b0e04f',
];

const weapons = ['bat', 'pistol', 'shotgun', 'rifle', 'rpg'] as const;
/** Hero powers drawn in hand (specs/37-superheroes.md). */
const powers = ['claws', 'web', 'blaster', 'missiles', 'beam', 'wingblade', 'grapple', 'smash', 'pound', 'throw'] as const;
export type NetWeapon = (typeof weapons)[number] | (typeof powers)[number];
export type Quaternion = [number, number, number, number];

export interface FootPose {
  dino?: DinoFrame;
  pet?: Pet;
  k: 'foot';
  /** What they're up to, for their name tag. */
  st?: PlayerStatus;
  x: number;
  y: number;
  z: number;
  yaw: number;
  /** Walking speeds along the heading and to the right, and vertical speed. */
  fw: number;
  sd: number;
  vy: number;
  air: boolean;
  swim: boolean;
  dive: boolean;
  /** 0 on the ground, 1 in free fall, 2 under the parachute; `open` is how full it is. */
  fall: 0 | 1 | 2;
  eject?: 1;
  open: number;
  w: NetWeapon | null;
  pitch: number;
  /** Tumbling or knocked out: the body's orientation, its center at (x, y, z). */
  tq: Quaternion | null;
  /** A rag doll's 16 points relative to its pelvis at (x, y, z), x, y, z each (see specs/34-ragdolls.md). */
  rd?: number[];
  /** Swinging on a web: where the line is anchored (specs/37-superheroes.md). */
  sw?: [number, number, number];
  /** Stuck in a web in a match. */
  wb?: 1;
  /** Flying in Steelsuit's armor: 1 hovering or cruising, 2 boosting. */
  fl?: 1 | 2;
  /** Eyeblast's beam, firing: where it ends. */
  bm?: [number, number, number];
  /** Brooding Benevolent Billionaire gliding on his cape, and where his grappling line is hooked. */
  gl?: 1;
  /** Under an open canopy: its bank and your swing under it (rad), the toggles pulled together (−1 risers … 1 brakes) and the turn (−1…1) (specs/54-steerable-canopy.md). */
  cw?: [number, number, number, number];
  /** Wearing the jet pack: its thrust (share of full), lean forward and right (rad), and 1 when up on it (specs/43-flight-challenges.md#the-jet-pack). */
  jp?: [number, number, number, 0 | 1];
  gp?: [number, number, number];
  /** Mr. Hangreen's pounds so far (each new one shows its dust), and a car he holds or has just thrown: model, position, rotation. */
  pd?: number;
  hc?: { m: string; p: [number, number, number]; q: Quaternion };
  /** Helping a friend up in co-op: 0–1 through bending down and pulling them up. */
  hp?: number;
  /**
   * Winter's gear on (specs/48-seasons.md#skiing): 1 skis, 2 skates, 3 snowshoes; and on skis or
   * skates, the turn (−1…1), braking (1), pushing off (0–1), and climbing (0 none, 1 scooting,
   * 2 herringbone, 3 sidestepping).
   */
  gr?: [1 | 2 | 3, number, 0 | 1, number, 0 | 1 | 2 | 3];
  /** When they were last hurt, as a number that changes each time (0–999): others hear a grunt. */
  hn?: number;
  /** Getting up, 0–1: `tq` is how the body lay, (x, y, z) its pelvis; `hu` when a friend pulls you up. */
  gu?: number;
  hu?: 1;
  /** Reloading: progress 0–1. */
  rl?: number;
  /** Aiming down the sights. */
  ad?: 1;
  /** Riding a horse with the pistol out: the aim turned from its heading, and pitched, rad. */
  ga?: [number, number];
  /** Binoculars up to the eyes. */
  bn?: 1;
  /** An emote playing: wave, point, cheer or hands up. */
  em?: Emote;
  /** Riding Hero Headquarters' elevator: from stop, to stop, and seconds into the ride (specs/53-hero-headquarters.md#elevator). */
  lf?: [number, number, number];
  /** Riding a Canopy Line zip line: the line, how far along it, m, and the twist on the strap, rad (specs/55-muir-woods.md#riding). */
  zl?: [number, number, number];
  /**
   * On horseback: the horse's place in the herd's roster, its speed, whether it's bucking (1),
   * and its gait phase (0–1) (specs/44-horses.md#on-the-home-network); `yaw` is the horse's.
   */
  hr?: [number, number] | [number, number, 0 | 1, number];
  /** Held by something in the shared town: what it is and its number (specs/31-multiplayer.md#held-players). */
  gb?: [string, number];
  /** Creeping quietly; hidden in a shelter (1 a hut, 2 up a tower) (specs/45-mesozoic-mountain.md). */
  qt?: 1;
  /** Walking up something steep in the Dipsea, hands on knees (specs/60-dipsea.md#together). */
  wl?: 1;
  sh?: 1 | 2;
  /** Bitten by a predator and drawn with blood: 1, or 2 when bitten in half. */
  bt?: 1 | 2;
}

/** Numbers in a rag doll's points. */
export const dollLength = 48;

export interface RidePose {
  k: 'ride';
  st?: PlayerStatus;
  /** The vehicle model, like 'maluch' or 'roadBike'; unknown models aren't drawn. */
  model: string;
  /** One of the town's own vehicles, shared by everyone: its id (see `Lobby.claim`). */
  vid?: string;
  /** `vid` names a vehicle of the driver's own (their car, or one taken from traffic), kept for others where they leave it. */
  ow?: 1;
  /** The driver's throttle, 0–1, for its engine's sound on others' devices. */
  th?: number;
  ab?: number;
  paint: number | null;
  /** Its wheels, stripes, plate and finish, as a code (src/gameplay/car-look.ts); left out for a car as it came. */
  lk?: string;
  /** Where the vehicle's model is drawn, and its rotation, bike lean included. */
  x: number;
  y: number;
  z: number;
  q: Quaternion;
  yaw: number;
  speed: number;
  steer: number;
  siren: boolean;
  ramp: number;
  /** Retractable gear: 1 down, 0 up (down when missing). */
  gr?: number;
  /** Flaps: 0 up, 1 full (up when missing; specs/05-flight.md#flaps). */
  fl?: number;
  /** A turret's yaw from the hull and its gun's pitch, radians. */
  tu?: [number, number];
  /** Riding a bike with the pistol out: the aim turned from its heading, and pitched, rad. */
  ga?: [number, number];
  /** A sailboat's boom, radians out to the right, and 1 while its sails luff (specs/40-watercraft.md). */
  sl?: [number, 0 | 1];
  /** Mountain bike airborne trick pose offsets: roll, pitch, whip/spin in radians (specs/52-autumn.md). */
  tr?: [number, number, number];
  /** Fifth-wheel yaw relative to the tractor, trailer pitch and roll. */
  trailer?: [number, number, number];
  /** Damage (specs/14-car-damage.md): its condition 0–100 when under 100, on fire, burnt out, and how many dents it has. */
  cd?: number;
  fi?: 1;
  bt?: 1;
  dn?: number;
  /** As the driver's screen has them: brake pedal, rotor spool (0–1), engine (0–1), navigation lights powered. */
  bk?: 0 | 1;
  ro?: number;
  en?: number;
  nv?: 0 | 1;
}

/** Riding as a passenger in the vehicle player `of` drives, in seat `seat` (1 is the front passenger). */
export interface SeatPose {
  k: 'seat';
  st?: PlayerStatus;
  of: string;
  seat: number;
  /** Manning the vehicle's gun from the gunner's seat: its yaw from the hull and pitch, radians (specs/49-the-tide-things.md#dees-boat). */
  tu?: [number, number];
  /** Where the seat is, for the map and the name tag. */
  x: number;
  y: number;
  z: number;
  yaw: number;
}

export type NetPose = FootPose | RidePose | SeatPose;

/** What a player is up to, shown as an icon before their name tag: the one that matters most. */
export const playerStatuses = ['jail', 'down', 'wanted', 'activity', 'typing'] as const;
export type PlayerStatus = (typeof playerStatuses)[number];
export const statusIcons: Record<PlayerStatus, string> = { jail: '🔒', down: '💫', wanted: '🚨', activity: '🏁', typing: '💬' };

/** The status to show for a player: in jail, knocked out, wanted, in an activity, or typing. */
export function playerStatus(s: { jailed: boolean; down: boolean; wanted: boolean; activity: boolean; typing: boolean }): PlayerStatus | undefined {
  return s.jailed ? 'jail' : s.down ? 'down' : s.wanted ? 'wanted' : s.activity ? 'activity' : s.typing ? 'typing' : undefined;
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const within = (v: unknown, lo: number, hi: number): v is number => finite(v) && v >= lo && v <= hi;
const bool = (v: unknown): v is boolean => typeof v === 'boolean';
// A number past its range is cut to it rather than refusing the whole pose, which would make
// its player vanish from everyone else's screen.
const cut = (v: number, max: number) => Math.max(-max, Math.min(max, v));
/** A heading within half a turn either way (a walker's winds up with every turn of the mouse). */
const heading = (a: number) => (Math.abs(a) <= Math.PI ? a : Math.atan2(Math.sin(a), Math.cos(a)));

function quaternion(v: unknown): Quaternion | null {
  if (!Array.isArray(v) || v.length !== 4 || !v.every((n) => within(n, -10, 10))) return null;
  const length = Math.hypot(v[0], v[1], v[2], v[3]);
  if (length < 0.5 || length > 2.5) return null;
  return [v[0] / length, v[1] / length, v[2] / length, v[3] / length];
}

/** A car Mr. Hangreen holds or has thrown, if `v` looks like one. */
function heldCar(v: unknown, extent: number): { hc?: { m: string; p: [number, number, number]; q: Quaternion } } {
  if (typeof v !== 'object' || v === null) return {};
  const o = v as Record<string, unknown>;
  const q = quaternion(o.q);
  if (typeof o.m !== 'string' || !/^[A-Za-z0-9]{1,32}$/.test(o.m) || !q) return {};
  if (!Array.isArray(o.p) || o.p.length !== 3 || !within(o.p[0], -extent, extent) || !within(o.p[1], -1000, 20_000) || !within(o.p[2], -extent, extent)) return {};
  return { hc: { m: o.m, p: [o.p[0], o.p[1], o.p[2]], q } };
}

/** A rider's aim (specs/18-weapons.md#while-riding), or nothing if `v` doesn't look like one. */
function gunAim(v: unknown): { ga?: [number, number] } {
  const ok = (n: unknown, most: number): n is number => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) <= most;
  return Array.isArray(v) && v.length === 2 && ok(v[0], 3) && ok(v[1], 1.5) ? { ga: [v[0], v[1]] } : {};
}

/**
 * Whether a pose is due after a frame of `dt` s, `timer` s since the last: `presenceRules.rate` a
 * second on average, the rest of a frame carried over (reset to 0, it fell to 10 a second at 30
 * frames a second), but never more than one at once after a hitch.
 */
export function poseDue(timer: number, dt: number): { send: boolean; timer: number } {
  const every = 1 / presenceRules.rate;
  const t = timer + dt;
  if (t < every - 1e-9) return { send: false, timer: t };
  return { send: true, timer: Math.min(t - every, every * 0.5) };
}

/** The pose in `v` with only its known fields, or null if it isn't one. */
export function parsePose(v: unknown): NetPose | null {
  const p = parseKind(v);
  const st = p && (v as Record<string, unknown>).st;
  return p && (playerStatuses as readonly unknown[]).includes(st) ? { ...p, st: st as PlayerStatus } : p;
}

function parseKind(v: unknown): NetPose | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const e = presenceRules.extent;
  if (!within(o.x, -e, e) || !within(o.z, -e, e) || !within(o.y, -1000, 20_000) || !finite(o.yaw)) return null;
  const yaw = heading(o.yaw);
  if (o.k === 'foot') {
    const d = o.dino as Record<string, unknown> | undefined;
    const dino =
      d && isPlayDino(d.species) && within(d.speed, 0, 100) && within(d.since, 0, 2) && within(d.distance, 0, 100) && (d.move === undefined || validMove(d.species, d.move))
        ? { species: d.species, speed: d.speed, since: d.since, distance: d.distance, move: d.move }
        : undefined;
    const tq = o.tq === null ? null : quaternion(o.tq);
    if (o.tq !== null && !tq) return null;
    if (!finite(o.fw) || !finite(o.sd) || !finite(o.vy)) return null;
    if (!bool(o.air) || !bool(o.swim) || !bool(o.dive)) return null;
    if (o.fall !== 0 && o.fall !== 1 && o.fall !== 2) return null;
    if (o.eject !== undefined && (o.eject !== 1 || !o.fall)) return null;
    if (!within(o.open, 0, 1) || !within(o.pitch, -4, 4)) return null;
    if (o.w !== null && !(weapons as readonly string[]).includes(o.w as string) && !(powers as readonly string[]).includes(o.w as string)) return null;
    // A doll that doesn't look like one is left out, not the whole pose.
    const rd = Array.isArray(o.rd) && o.rd.length === dollLength && o.rd.every((n) => within(n, -4, 4)) ? (o.rd as number[]).slice() : undefined;
    // A swing line's anchor that doesn't look like one is left out too.
    const sw =
      Array.isArray(o.sw) && o.sw.length === 3 && within(o.sw[0], -e, e) && within(o.sw[1], -1000, 20_000) && within(o.sw[2], -e, e)
        ? ([o.sw[0], o.sw[1], o.sw[2]] as [number, number, number])
        : undefined;
    return {
      k: 'foot',
      ...(dino ? { dino } : isPet(o.pet) ? { pet: o.pet } : {}),
      x: o.x,
      y: o.y,
      z: o.z,
      yaw,
      fw: cut(o.fw, 100),
      sd: cut(o.sd, 100),
      vy: cut(o.vy, 500),
      air: o.air,
      swim: o.swim,
      dive: o.dive,
      fall: o.fall,
      open: o.open,
      ...(o.eject === 1 ? { eject: 1 as const } : {}),
      w: o.w as NetWeapon | null,
      pitch: o.pitch,
      tq,
      ...(rd && tq ? { rd } : {}),
      ...(sw ? { sw } : {}),
      ...(o.wb === 1 ? { wb: 1 as const } : {}),
      ...(o.fl === 1 || o.fl === 2 ? { fl: o.fl } : {}),
      ...(o.gl === 1 ? { gl: 1 as const } : {}),
      ...(o.fall === 2 && Array.isArray(o.cw) && o.cw.length === 4 && within(o.cw[0], -1.5, 1.5) && within(o.cw[1], -1, 1) && within(o.cw[2], -1, 1) && within(o.cw[3], -1, 1)
        ? { cw: [o.cw[0], o.cw[1], o.cw[2], o.cw[3]] as [number, number, number, number] }
        : {}),
      ...(Array.isArray(o.jp) && o.jp.length === 4 && within(o.jp[0], 0, 1) && within(o.jp[1], -1, 1) && within(o.jp[2], -1, 1) && (o.jp[3] === 0 || o.jp[3] === 1)
        ? { jp: [o.jp[0], o.jp[1], o.jp[2], o.jp[3]] as [number, number, number, 0 | 1] }
        : {}),
      ...(Number.isInteger(o.pd) && within(o.pd, 0, 1e9) ? { pd: o.pd as number } : {}),
      ...heldCar(o.hc, e),
      ...(within(o.hp, 0, 1) ? { hp: o.hp as number } : {}),
      ...(Array.isArray(o.gr) && o.gr.length === 5 && [1, 2, 3].includes(o.gr[0]) && within(o.gr[1], -1, 1) && (o.gr[2] === 0 || o.gr[2] === 1) && within(o.gr[3], 0, 1) && [0, 1, 2, 3].includes(o.gr[4])
        ? { gr: [o.gr[0], o.gr[1], o.gr[2], o.gr[3], o.gr[4]] as FootPose['gr'] }
        : {}),
      ...(Number.isInteger(o.hn) && within(o.hn, 0, 999) ? { hn: o.hn as number } : {}),
      ...(tq && within(o.gu, 0, 1) ? { gu: o.gu as number, ...(o.hu === 1 ? { hu: 1 as const } : {}) } : {}),
      ...(Array.isArray(o.gp) && o.gp.length === 3 && within(o.gp[0], -e, e) && within(o.gp[1], -1000, 20_000) && within(o.gp[2], -e, e)
        ? { gp: [o.gp[0], o.gp[1], o.gp[2]] as [number, number, number] }
        : {}),
      ...(within(o.rl, 0, 1) ? { rl: o.rl as number } : {}),
      ...(o.ad === 1 ? { ad: 1 as const } : {}),
      ...gunAim(o.ga),
      ...(o.qt === 1 ? { qt: 1 as const } : {}),
      ...(o.wl === 1 ? { wl: 1 as const } : {}),
      ...(o.sh === 1 || o.sh === 2 ? { sh: o.sh } : {}),
      ...(o.bt === 1 || o.bt === 2 ? { bt: o.bt } : {}),
      ...(o.bn === 1 ? { bn: 1 as const } : {}),
      ...(Array.isArray(o.zl) && o.zl.length === 3 && Number.isInteger(o.zl[0]) && within(o.zl[0], 0, 15) && within(o.zl[1], 0, 1000) && within(o.zl[2], -1.1, 1.1)
        ? { zl: [o.zl[0] as number, o.zl[1] as number, o.zl[2] as number] as [number, number, number] }
        : {}),
      ...(Array.isArray(o.lf) && o.lf.length === 3 && Number.isInteger(o.lf[0]) && within(o.lf[0], 0, 7) && Number.isInteger(o.lf[1]) && within(o.lf[1], 0, 7) && o.lf[0] !== o.lf[1] && within(o.lf[2], 0, 60)
        ? { lf: [o.lf[0] as number, o.lf[1] as number, o.lf[2] as number] as [number, number, number] }
        : {}),
      ...(Array.isArray(o.hr) && (o.hr.length === 2 || o.hr.length === 4) && Number.isInteger(o.hr[0]) && within(o.hr[0], 0, 31) && within(o.hr[1], -10, 30)
        ? {
            hr:
              o.hr.length === 4 && (o.hr[2] === 0 || o.hr[2] === 1) && within(o.hr[3], 0, 1)
                ? ([o.hr[0] as number, o.hr[1] as number, o.hr[2], o.hr[3] as number] as [number, number, 0 | 1, number])
                : ([o.hr[0] as number, o.hr[1] as number] as [number, number]),
          }
        : {}),
      ...(Array.isArray(o.gb) && o.gb.length === 2 && typeof o.gb[0] === 'string' && /^[a-z]{1,16}$/.test(o.gb[0]) && Number.isInteger(o.gb[1]) && within(o.gb[1], 0, 1e9)
        ? { gb: [o.gb[0], o.gb[1] as number] as [string, number] }
        : {}),
      ...((emotes as readonly unknown[]).includes(o.em) ? { em: o.em as Emote } : {}),
      ...(Array.isArray(o.bm) && o.bm.length === 3 && within(o.bm[0], -e, e) && within(o.bm[1], -1000, 20_000) && within(o.bm[2], -e, e)
        ? { bm: [o.bm[0], o.bm[1], o.bm[2]] as [number, number, number] }
        : {}),
    };
  }
  if (o.k === 'ride') {
    const q = quaternion(o.q);
    if (!q || typeof o.model !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(o.model)) return null;
    if (o.paint !== null && !(Number.isInteger(o.paint) && within(o.paint, 0, 0xffffff))) return null;
    if (!finite(o.speed) || !finite(o.steer) || !within(o.ramp, 0, 1) || !bool(o.siren)) return null;
    if (o.vid !== undefined && (typeof o.vid !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(o.vid))) return null;
    if (o.th !== undefined && !within(o.th, -10, 10)) return null;
    if (o.gr !== undefined && !within(o.gr, 0, 1)) return null;
    if (o.ab !== undefined && (o.model !== 'f16' || !within(o.ab, 0, 1))) return null;
    if (o.fl !== undefined && !within(o.fl, 0, 1)) return null;
    if (o.tu !== undefined && !(Array.isArray(o.tu) && o.tu.length === 2 && within(o.tu[0], -7, 7) && within(o.tu[1], -2, 2))) return null;
    if (o.trailer !== undefined && !(o.model === 'transporter' && Array.isArray(o.trailer) && o.trailer.length === 3 &&
        within(o.trailer[0], -1.28, 1.28) && within(o.trailer[1], -0.65, 0.65) && within(o.trailer[2], -0.45, 0.45))) return null;
    if (o.sl !== undefined && !(Array.isArray(o.sl) && o.sl.length === 2 && within(o.sl[0], -2, 2) && (o.sl[1] === 0 || o.sl[1] === 1))) return null;
    return {
      k: 'ride',
      model: o.model,
      ...(o.vid !== undefined ? { vid: o.vid as string } : {}),
      ...(o.ow === 1 ? { ow: 1 as const } : {}),
      ...(o.th !== undefined ? { th: Math.max(0, Math.min(1, o.th as number)) } : {}),
      paint: o.paint as number | null,
      ...(typeof o.lk === 'string' && /^\d{5}(-[A-Z0-9 ]{1,7})?$/.test(o.lk) ? { lk: o.lk } : {}),
      x: o.x,
      y: o.y,
      z: o.z,
      q,
      yaw,
      speed: cut(o.speed, 500),
      steer: cut(o.steer, 2),
      siren: o.siren,
      ramp: o.ramp,
      ...(o.gr !== undefined ? { gr: o.gr as number } : {}),
      ...(o.ab !== undefined ? { ab: o.ab as number } : {}),
      ...(o.fl !== undefined ? { fl: o.fl as number } : {}),
      ...(o.tu !== undefined ? { tu: [o.tu[0], o.tu[1]] as [number, number] } : {}),
      ...gunAim(o.ga),
      ...(o.trailer ? { trailer: o.trailer as [number, number, number] } : {}),
      ...(o.sl !== undefined ? { sl: [o.sl[0], o.sl[1]] as [number, 0 | 1] } : {}),
      ...(Array.isArray(o.tr) && o.tr.length === 3 && within(o.tr[0], -7, 7) && within(o.tr[1], -7, 7) && within(o.tr[2], -7, 7)
        ? { tr: [o.tr[0], o.tr[1], o.tr[2]] as [number, number, number] }
        : {}),
      ...(within(o.cd, 0, 100) ? { cd: o.cd as number } : {}),
      ...(o.fi === 1 ? { fi: 1 as const } : {}),
      ...(o.bt === 1 ? { bt: 1 as const } : {}),
      ...(Number.isInteger(o.dn) && within(o.dn, 0, 10_000) ? { dn: o.dn as number } : {}),
      ...(o.bk === 0 || o.bk === 1 ? { bk: o.bk } : {}),
      ...(typeof o.ro === 'number' && within(o.ro, 0, 1) ? { ro: o.ro } : {}),
      ...(typeof o.en === 'number' && within(o.en, 0, 1) ? { en: o.en } : {}),
      ...(o.nv === 0 || o.nv === 1 ? { nv: o.nv } : {}),
    };
  }
  if (o.k === 'seat') {
    if (typeof o.of !== 'string' || !/^[A-Za-z0-9-]{1,16}$/.test(o.of)) return null;
    if (!Number.isInteger(o.seat) || !within(o.seat, 1, 15)) return null;
    if (o.tu !== undefined && !(Array.isArray(o.tu) && o.tu.length === 2 && within(o.tu[0], -7, 7) && within(o.tu[1], -2, 2))) return null;
    return { k: 'seat', of: o.of, seat: o.seat as number, ...(o.tu !== undefined ? { tu: [o.tu[0], o.tu[1]] as [number, number] } : {}), x: o.x, y: o.y, z: o.z, yaw };
  }
  return null;
}

/**
 * A held player's pose moved to where this device draws their holder, so they stay with it
 * whatever the delay; where the pose says if the holder isn't seen here.
 */
export function heldPose(p: NetPose, grips: (on: string, id: number) => { x: number; y: number; z: number; yaw: number } | null): NetPose {
  const at = p.k === 'foot' && p.gb ? grips(p.gb[0], p.gb[1]) : null;
  return at ? { ...p, x: at.x, y: at.y, z: at.z, yaw: at.yaw } : p;
}

/**
 * A character's look as sent: a flat object of at most 32 strings (32 characters at most),
 * numbers and booleans. The game cleans it further (sanitizeHero) before drawing it.
 */
export function parseLook(v: unknown): Record<string, string | number | boolean> | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const entries = Object.entries(v);
  if (entries.length > 32) return null;
  const look: Record<string, string | number | boolean> = {};
  for (const [key, value] of entries) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') continue;
    if (key.length > 32) return null;
    if (typeof value === 'string' ? value.length > 32 : !(finite(value) || bool(value))) return null;
    look[key] = value as string | number | boolean;
  }
  return look;
}

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/** From angle a toward b by t, the short way around. */
function lerpAngle(a: number, b: number, t: number) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * t;
}

/** Normalized blend of two rotations along the shortest arc. */
function nlerp(a: Quaternion, b: Quaternion, t: number): Quaternion {
  const sign = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = a.map((v, i) => lerp(v, b[i] * sign, t)) as Quaternion;
  const length = Math.hypot(...q) || 1;
  return q.map((v) => v / length) as Quaternion;
}

/** The pose a share `t` of the way from a to b. */
export function blendPose(a: NetPose, b: NetPose, t: number): NetPose {
  if (t <= 0) return a;
  if (t >= 1) return b;
  // A different kind or vehicle, or a teleport: hold until the next pose is due.
  if (a.k !== b.k || Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > presenceRules.jump) return a;
  const step = t < 0.5 ? a : b;
  if (a.k === 'foot' && b.k === 'foot') {
    return {
      ...(step as FootPose),
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      yaw: lerpAngle(a.yaw, b.yaw, t),
      fw: lerp(a.fw, b.fw, t),
      sd: lerp(a.sd, b.sd, t),
      vy: lerp(a.vy, b.vy, t),
      open: lerp(a.open, b.open, t),
      pitch: lerp(a.pitch, b.pitch, t),
      tq: a.tq && b.tq ? nlerp(a.tq, b.tq, t) : (step as FootPose).tq,
      ...(a.rd && b.rd ? { rd: a.rd.map((v, i) => lerp(v, b.rd![i], t)) } : (step as FootPose).rd ? { rd: (step as FootPose).rd } : {}),
      ...(a.rl !== undefined && b.rl !== undefined && b.rl >= a.rl ? { rl: lerp(a.rl, b.rl, t) } : {}),
      ...(a.cw && b.cw ? { cw: a.cw.map((v, i) => lerp(v, b.cw![i], t)) as [number, number, number, number] } : {}),
    };
  }
  if (a.k === 'ride' && b.k === 'ride') {
    if (a.model !== b.model) return a;
    return {
      ...(step as RidePose),
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      q: nlerp(a.q, b.q, t),
      yaw: lerpAngle(a.yaw, b.yaw, t),
      speed: lerp(a.speed, b.speed, t),
      steer: lerp(a.steer, b.steer, t),
      ramp: lerp(a.ramp, b.ramp, t),
      ...(a.gr !== undefined || b.gr !== undefined ? { gr: lerp(a.gr ?? 1, b.gr ?? 1, t) } : {}),
      ...(a.ab !== undefined || b.ab !== undefined ? { ab: lerp(a.ab ?? 0, b.ab ?? 0, t) } : {}),
      ...(a.fl !== undefined || b.fl !== undefined ? { fl: lerp(a.fl ?? 0, b.fl ?? 0, t) } : {}),
      ...(a.tu && b.tu ? { tu: [lerpAngle(a.tu[0], b.tu[0], t), lerp(a.tu[1], b.tu[1], t)] as [number, number] } : {}),
      ...(a.trailer && b.trailer ? { trailer: a.trailer.map((v, i) => lerp(v, b.trailer![i], t)) as [number, number, number] } : {}),
      ...(a.sl && b.sl ? { sl: [lerp(a.sl[0], b.sl[0], t), b.sl[1]] as [number, 0 | 1] } : {}),
    };
  }
  if (a.k === 'seat' && b.k === 'seat') {
    if (a.of !== b.of || a.seat !== b.seat) return a;
    return {
      ...(t < 0.5 ? a : b),
      x: lerp(a.x, b.x, t),
      y: lerp(a.y, b.y, t),
      z: lerp(a.z, b.z, t),
      yaw: lerpAngle(a.yaw, b.yaw, t),
      ...(a.tu && b.tu ? { tu: [lerpAngle(a.tu[0], b.tu[0], t), lerp(a.tu[1], b.tu[1], t)] as [number, number] } : {}),
    };
  }
  return a;
}

/** One player's recent poses, by server time, for drawing a little in the past. */
export class PoseTrack {
  private readonly times: number[] = [];
  private readonly poses: NetPose[] = [];

  push(time: number, pose: NetPose) {
    const last = this.times.length ? this.times[this.times.length - 1] : -Infinity;
    if (time <= last) return;
    this.times.push(time);
    this.poses.push(pose);
    while (this.times.length > 2 && this.times[0] < time - presenceRules.keep) {
      this.times.shift();
      this.poses.shift();
    }
  }

  get size() {
    return this.times.length;
  }

  /** Server time of the newest pose, or -Infinity before any. */
  get latest() {
    return this.times.length ? this.times[this.times.length - 1] : -Infinity;
  }

  sample(time: number): NetPose | null {
    const n = this.times.length;
    if (!n) return null;
    if (time <= this.times[0]) return this.poses[0];
    if (time >= this.times[n - 1]) return this.poses[n - 1];
    let i = n - 2;
    while (this.times[i] > time) i--;
    const t = (time - this.times[i]) / (this.times[i + 1] - this.times[i]);
    return blendPose(this.poses[i], this.poses[i + 1], t);
  }
}

/**
 * The server's time, estimated from the stamps on its updates. A stamp that arrives sooner
 * than expected moves the estimate at once; a late one only nudges it, so delays don't make
 * others stutter. A jump of over a second (a restarted server) starts over.
 */
export class ServerClock {
  private offset: number | null = null;

  observe(serverTime: number, localTime: number) {
    const sample = serverTime - localTime;
    if (this.offset === null || Math.abs(sample - this.offset) > 1 || sample > this.offset) this.offset = sample;
    else this.offset += (sample - this.offset) * 0.02;
  }

  now(localTime: number) {
    return localTime + (this.offset ?? 0);
  }
}

/** A player's color: their team's in capture the flag, otherwise by seating order. */
export function playerColor(view: LobbyView, id: string): string {
  const index = view.players.findIndex((p) => p.id === id);
  const team = view.players[index]?.team;
  if (view.mode === 'ctf' && team) return presenceRules.teamColors[team];
  return playerColors[Math.max(0, index) % playerColors.length];
}

/**
 * Whether `them` is on your side, so the minimap tags them when they're off it: everyone in
 * co-op and before a game starts, your own team in capture the flag, no one in deathmatch.
 */
export function allyOf(view: LobbyView, me: string | null, them: string): boolean {
  if (!view.playing || view.mode === 'coop') return true;
  if (view.mode !== 'ctf' || !me) return false;
  const team = (id: string) => view.players.find((p) => p.id === id)?.team ?? null;
  const mine = team(me);
  return mine !== null && mine === team(them);
}

/** Fleet claims arrive before the interpolated driver steps out. The old pose
 * must stop drawing and colliding once that same vehicle is back in town. */
export function releasedRide(pose: RidePose, driver: string, fleet: LobbyView['vehicles']) {
  return !pose.ow && !!pose.vid && fleet.some(v => v.id === pose.vid && v.by !== driver);
}
