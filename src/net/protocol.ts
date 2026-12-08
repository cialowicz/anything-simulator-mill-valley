// Messages between the game and the server's lobby, and the check every incoming one passes.
// Only erasable TypeScript and .ts imports, so Node runs it as is on the server.
import { arenaNames, modeNames, teams, type ArenaId, type ChatLine, type GameMode, type LobbyView, type Team } from './lobby.ts';
import { parseLook, parsePose, type NetPose } from './presence.ts';
import { seasons, timeSettings, weatherSettings, type LocalSky, type SkyState } from './town-clock.ts';
import { isStateName, isStateValue, type StateValue } from './shared-state.ts';
import { parseParty, parseSanta, type PartyProgress, type PartySanta } from './party.ts';
import { parseCast, parseEscorts, parseFx, parseRockets, outboxRules, type PoseExtras } from './outbox.ts';
import { parseTownEvent, type NetTakenCar, type TownEffect, type TownEvent, type TownSnapshot } from './town-net.ts';

export type ClientMessage =
  | { t: 'hello'; token: string; name: string }
  | { t: 'name'; name: string }
  | { t: 'mode'; mode: GameMode }
  | { t: 'arena'; arena: ArenaId }
  | { t: 'team'; team: Team }
  | { t: 'shuffle' }
  | { t: 'ready'; ready: boolean }
  | { t: 'start' }
  | { t: 'end' }
  | { t: 'leave' }
  | { t: 'chat'; text: string }
  /** Where I am, 15 times a second, with what I fired and set off since, my rockets in flight and the police chasing me. */
  | ({ t: 'pose'; p: NetPose } & PoseExtras)
  /** My character's look, on joining and when it changes. */
  | { t: 'look'; look: Record<string, string | number | boolean> }
  /** I just went to player `to`. */
  | { t: 'went'; to: string }
  /** The host's Time of day and Weather; on first joining an empty lobby, also my clock. */
  | ({ t: 'sky' } & LocalSky)
  /** In autumn, I went trick-or-treating (in `where`) or to the haunted house: dusk, for everyone (specs/52-autumn.md#playing-together). */
  | { t: 'dusk'; why: 'trick' | 'haunted'; where?: string }
  /** What I did to the shared town, in one batch with each pose. */
  | { t: 'town'; list: TownEvent[] }
  /** I've taken in the last town snapshot: send the next. */
  | { t: 'want' }
  /**
   * I hit something of player `to`'s, which their device runs: `on` them in a match (with weapon
   * `w`), or their chasing cruiser `vid` in the shared town (`n` points of wear); shoving it by
   * `push` (m/s). The server checks it and passes it on to them.
   */
  | { t: 'hit'; to: string; on: 'player'; n: number; push: [number, number]; w: string }
  | { t: 'hit'; to: string; on: 'cruiser'; vid: string; n: number; push: [number, number] }
  /** A hit on a car of `to`'s own that they left standing (`vid` as their device names it). */
  | { t: 'hit'; to: string; on: 'vehicle'; vid: string; n: number; push: [number, number] }
  /** In the shared town, one of the town's vehicles (`vid`), standing idle, was damaged here to condition `cd`, maybe burning or burnt out. */
  | { t: 'wreck'; vid: string; cd: number; fi?: 1; bt?: 1; ow?: 1; at?: [number, number, number, number, number, number, number] }
  /** In a match, I was knocked out, by player `by` if anyone. */
  | { t: 'down'; by: string | null }
  /** In co-op, my story's progress changed. */
  | { t: 'story'; p: PartyProgress }
  /** In co-op, my Santa rescue moved on: a step, or a reindeer home. */
  | { t: 'santa'; s: PartySanta }
  /** In co-op, I'm helping player `to` up (src/gameplay/help-up.ts). */
  | { t: 'help'; to: string }
  /** In co-op, I picked up slime sample `id`. */
  | { t: 'goo'; id: number }
  /** In co-op, the host starts the party's story over. */
  | { t: 'restart' }
  /** Change shared value `name`, if its rule lets me. */
  | { t: 'ask'; name: string; value: StateValue }
  /** Snowplow strokes along the streets (specs/48-seasons.md#snow-on-the-roads): from x, z to x, z, at the game hour; sent about once a second while plowing. */
  | { t: 'plow'; list: PlowStroke[] };

export type ServerMessage =
  /** Seated: who you are, the lobby, the chat so far, and the build of the game the server serves. */
  | { t: 'welcome'; id: string; view: LobbyView; chat: ChatLine[]; build?: string | null }
  | { t: 'view'; view: LobbyView }
  | { t: 'chat'; line: ChatLine }
  /** New poses, each stamped with the server time it arrived, with what came with them. */
  | { t: 'poses'; time: number; list: ({ id: string; time: number; p: NetPose } & PoseExtras)[] }
  /** The town clock, on joining, on every change and every 10 s. */
  | { t: 'sky'; sky: SkyState }
  /** The shared town near you, stamped with the server time. */
  | { t: 'town'; time: number; s: TownSnapshot }
  /** What the town did to you. */
  | { t: 'you'; list: TownEffect[] }
  /** Every shared value, on joining and after each change. */
  | { t: 'state'; values: Record<string, StateValue> }
  /** The NPC car you asked to take (`id`), or null if someone else got it. */
  | { t: 'took'; id: number; car: NetTakenCar | null }
  /** Streets others have plowed: on joining, every stroke so far; then each as it comes. */
  | { t: 'plowed'; list: PlowStroke[] }
  | { t: 'error'; reason: string }
  /** Not seated (the game is full); the server closes the connection. */
  | { t: 'refused'; reason: string };

/** Longest text field accepted; names and chat are cut shorter by the lobby itself. */
const maxText = 1000;

const text = (v: unknown, max = maxText) => typeof v === 'string' && v.length <= max;

/** The message in `raw`, with only its known fields, or null if it isn't one. */
/** A snowplow's stroke: from (x, z) to (x, z), at a game hour. */
export type PlowStroke = [number, number, number, number, number];
/** At most this many strokes in a message. */
export const plowBatch = 40;

const isStroke = (v: unknown): v is PlowStroke => Array.isArray(v) && v.length === 5 && v.every((n) => typeof n === 'number' && Number.isFinite(n) && Math.abs(n) < 1e6);

export function parseClientMessage(raw: string): ClientMessage | null {
  let m: unknown;
  try {
    m = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null || Array.isArray(m)) return null;
  const o = m as Record<string, unknown>;
  switch (o.t) {
    case 'hello':
      return text(o.token, 64) && (o.token as string).length >= 8 && text(o.name) ? { t: 'hello', token: o.token as string, name: o.name as string } : null;
    case 'name':
      return text(o.name) ? { t: 'name', name: o.name as string } : null;
    case 'mode':
      return typeof o.mode === 'string' && Object.hasOwn(modeNames, o.mode) ? { t: 'mode', mode: o.mode as GameMode } : null;
    case 'arena':
      return typeof o.arena === 'string' && Object.hasOwn(arenaNames, o.arena) ? { t: 'arena', arena: o.arena as ArenaId } : null;
    case 'team':
      return teams.includes(o.team as Team) ? { t: 'team', team: o.team as Team } : null;
    case 'ready':
      return typeof o.ready === 'boolean' ? { t: 'ready', ready: o.ready } : null;
    case 'chat':
      return text(o.text) ? { t: 'chat', text: o.text as string } : null;
    case 'pose': {
      const p = parsePose(o.p);
      if (!p) return null;
      const m: ClientMessage = { t: 'pose', p };
      if (o.fx !== undefined) {
        const fx = parseFx(o.fx);
        if (!fx) return null;
        m.fx = fx;
      }
      if (o.rk !== undefined) {
        const rk = parseRockets(o.rk);
        if (!rk) return null;
        m.rk = rk;
      }
      if (o.es !== undefined) {
        const es = parseEscorts(o.es);
        if (!es) return null;
        m.es = es;
      }
      if (o.cs !== undefined) {
        const cs = parseCast(o.cs);
        if (!cs) return null;
        m.cs = cs;
      }
      return m;
    }
    case 'look': {
      const look = parseLook(o.look);
      return look ? { t: 'look', look } : null;
    }
    case 'town': {
      // A batch; or one event alone, as pages from before batching send it.
      const raw = o.list ?? (o.e !== undefined ? [o.e] : undefined);
      if (!Array.isArray(raw) || raw.length > outboxRules.batch) return null;
      const list = raw.map(parseTownEvent).filter((e): e is TownEvent => e !== null);
      return list.length ? { t: 'town', list } : null;
    }
    case 'dusk': {
      if (o.why !== 'trick' && o.why !== 'haunted') return null;
      if (o.where === undefined) return { t: 'dusk', why: o.why };
      return text(o.where, 24) ? { t: 'dusk', why: o.why, where: o.where as string } : null;
    }
    case 'went':
      return text(o.to, 16) ? { t: 'went', to: o.to as string } : null;
    case 'sky': {
      if (!timeSettings.includes(o.time as never) || !weatherSettings.includes(o.weather as never)) return null;
      if (o.season !== undefined && !seasons.includes(o.season as never)) return null;
      const number = (v: unknown, max: number) => v === undefined || (typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max);
      if (!number(o.hour, 24) || !number(o.hours, 1e7)) return null;
      const m: ClientMessage = { t: 'sky', time: o.time as LocalSky['time'], weather: o.weather as LocalSky['weather'] };
      if (o.season !== undefined) m.season = o.season as LocalSky['season'];
      if (o.hour !== undefined) m.hour = o.hour as number;
      if (o.hours !== undefined) m.hours = o.hours as number;
      return m;
    }
    case 'wreck': {
      if (typeof o.vid !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(o.vid)) return null;
      if (!(typeof o.cd === 'number' && Number.isFinite(o.cd) && o.cd >= 0 && o.cd <= 100)) return null;
      if ((o.fi !== undefined && o.fi !== 1) || (o.bt !== undefined && o.bt !== 1)) return null;
      // A car of your own: where it stands now, as a model position and rotation.
      const at = Array.isArray(o.at) && o.at.length === 7 && o.at.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 1e5) ? (o.at as number[]) : null;
      return {
        t: 'wreck',
        vid: o.vid,
        cd: o.cd,
        ...(o.fi ? { fi: 1 as const } : {}),
        ...(o.bt ? { bt: 1 as const } : {}),
        ...(o.ow === 1 ? { ow: 1 as const, ...(at ? { at: [at[0], at[1], at[2], at[3], at[4], at[5], at[6]] as [number, number, number, number, number, number, number] } : {}) } : {}),
      };
    }
    case 'hit': {
      const push = o.push;
      if (!text(o.to, 16) || (o.on !== 'player' && o.on !== 'cruiser' && o.on !== 'vehicle')) return null;
      if (!(typeof o.n === 'number' && Number.isFinite(o.n) && o.n > 0 && o.n <= 1000)) return null;
      if (!Array.isArray(push) || push.length !== 2 || !push.every((v) => typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= 50)) return null;
      if (o.on === 'player') return text(o.w, 16) ? { t: 'hit', to: o.to as string, on: 'player', n: o.n, push: [push[0], push[1]], w: o.w as string } : null;
      if (typeof o.vid !== 'string' || !/^[A-Za-z0-9-]{1,32}$/.test(o.vid)) return null;
      return { t: 'hit', to: o.to as string, on: o.on, vid: o.vid, n: o.n, push: [push[0], push[1]] };
    }
    case 'ask':
      return isStateName(o.name) && isStateValue(o.value) ? { t: 'ask', name: o.name, value: o.value } : null;
    case 'help':
      return text(o.to, 16) ? { t: 'help', to: o.to as string } : null;
    case 'down':
      return o.by === null || text(o.by, 16) ? { t: 'down', by: (o.by as string | null) ?? null } : null;
    case 'story': {
      const p = parseParty(o.p);
      return p ? { t: 'story', p } : null;
    }
    case 'santa': {
      const s = parseSanta(o.s);
      return s ? { t: 'santa', s } : null;
    }
    case 'plow':
      return Array.isArray(o.list) && o.list.length > 0 && o.list.length <= plowBatch && o.list.every(isStroke) ? { t: 'plow', list: (o.list as PlowStroke[]).map((k) => [...k] as PlowStroke) } : null;
    case 'goo':
      return Number.isInteger(o.id) && (o.id as number) >= 0 && (o.id as number) < 1e9 ? { t: 'goo', id: o.id as number } : null;
    case 'restart':
    case 'want':
    case 'shuffle':
    case 'start':
    case 'end':
    case 'leave':
      return { t: o.t } as ClientMessage;
    default:
      return null;
  }
}
