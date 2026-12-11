// The game's side of the lobby connection: says hello with this tab's token, keeps the latest
// lobby and chat, and reconnects after a drop (an iPad going to sleep) until told to stop.
// Only erasable TypeScript and .ts imports, so Node can run it too.
import type { ChatLine, LobbyView } from './lobby.ts';
import { PoseTrack, ServerClock, presenceRules, type NetPose, type RidePose } from './presence.ts';
import { TownOutbox, fitPose, outboxRules, type NetCast, type NetFx, type NetHit, type NetRocket } from './outbox.ts';
import type { ClientMessage, PlowStroke, ServerMessage } from './protocol.ts';
import { seasons, skyNow, type LocalSky, type Season, type SkyState } from './town-clock.ts';
import { TownFeed, type NetTakenCar, type TownEffect, type TownEvent } from './town-net.ts';
import { staleBuild } from './build.ts';
import type { StateValue } from './shared-state.ts';

export type LobbyStatus = 'connecting' | 'open' | 'closed' | 'refused';

interface Options {
  /** First wait before reconnecting, doubling up to `maxRetryMs`. */
  retryMs?: number;
  maxRetryMs?: number;
  /** This device's clock and settings, sent as host to bring them into the lobby. */
  sky?: () => LocalSky;
  /** The build of the game this page runs (see build.ts). */
  build?: string | null;
}

const chatKept = 50;
/** Others' effects kept waiting to be played. */
const fxKept = 200;
/** Seconds a chase car missing from its owner's updates is kept. */
const escortKept = 2;

export class LobbyClient {
  id: string | null = null;
  view: LobbyView | null = null;
  readonly chat: ChatLine[] = [];
  status: LobbyStatus = 'closed';
  /** The last thing the server refused, until the next change. */
  error: string | null = null;
  /** Called after anything above changes. */
  onChange?: () => void;
  /** Called with each new chat line. */
  onChat?: (line: ChatLine) => void;
  /** Other players' recent poses, by id. */
  readonly tracks = new Map<string, PoseTrack>();
  /** The server's time, from the stamps on its poses and clock updates. */
  readonly clock = new ServerClock();
  /** The newest server time stamp this device has taken in. */
  private heard = -Infinity;
  /** Whose vehicle this player rides in, from the pose it last sent. */
  private riding: string | null = null;
  /** The town clock as the server last sent it. */
  sky: SkyState | null = null;
  /** This page runs an older (or newer) build than the server serves: it should reload. */
  stale = false;
  /** The shared town's snapshots, when the server runs one. */
  town = new TownFeed();
  /** The shared town's named values, as the server last sent them (specs/31-multiplayer.md#shared-state). */
  state: Record<string, StateValue> = {};
  /** What the town did to you. */
  onEffects?: (list: TownEffect[]) => void;
  /** The NPC car you asked to take, or null if it was gone. */
  onTook?: (id: number, car: NetTakenCar | null) => void;
  /**
   * Streets others plowed (specs/48-seasons.md#snow-on-the-roads): all so far, and as they come.
   * Each welcome starts it over (the server sends every stroke again), and counts `plowedRound` on,
   * so a reader going through it by index starts again too.
   */
  readonly plowed: PlowStroke[] = [];
  plowedRound = 0;
  onPlowed?: (list: PlowStroke[]) => void;
  /** Effects others set off (shots, blasts, horns), stamped with their pose's server time, oldest first; the game plays and removes them. */
  readonly fx: { id: string; time: number; fx: NetFx }[] = [];
  /** Others' rockets in flight, by player: the server time of the pose they came with. */
  readonly rockets = new Map<string, { time: number; list: NetRocket[] }>();
  /** The police cars chasing others, by `player vehicle-id`. */
  readonly escorts = new Map<string, { owner: string; track: PoseTrack }>();
  /** Each other player's park cast with them, as their latest pose had it (src/gameplay/park-cast.ts). */
  readonly casts = new Map<string, { time: number; cast: NetCast }>();
  /** What you did to the town, sent in a batch with each pose. */
  private readonly outbox = new TownOutbox();
  /** Local seconds, for the server clock. */
  private readonly local = () => performance.now() / 1000;
  private socket: WebSocket | null = null;
  private stopped = true;
  private wait: number;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private readonly url: string;
  private readonly token: string;
  private readonly name: () => string;
  private readonly retryMs: number;
  private readonly maxRetryMs: number;
  private readonly localSky?: () => LocalSky;
  /** Welcomed once already: later welcomes are reconnections. */
  private welcomed = false;
  private readonly build: string | null;

  constructor(url: string, token: string, name: () => string, options: Options = {}) {
    this.url = url;
    this.token = token;
    this.name = name;
    this.retryMs = options.retryMs ?? 1000;
    this.maxRetryMs = options.maxRetryMs ?? 5000;
    this.wait = this.retryMs;
    this.localSky = options.sky;
    this.build = options.build ?? null;
  }

  /** The shared town clock now, run on from its last update by the server's time; null before one. */
  skyNow(): SkyState | null {
    return this.sky && skyNow(this.sky, this.clock.now(this.local()));
  }

  /** As host, sets everyone's time of day, weather and season. */
  sendSky(sky: LocalSky) {
    this.send({ t: 'sky', time: sky.time, weather: sky.weather, season: sky.season });
  }

  /** In autumn, I went trick-or-treating (in `where`) or to the haunted house: the server brings dusk on for everyone. */
  sendDusk(why: 'trick' | 'haunted', where?: string) {
    this.send(where ? { t: 'dusk', why, where } : { t: 'dusk', why });
  }

  /** Is this player the host? */
  get host() {
    return this.id !== null && this.view?.host === this.id;
  }

  connect() {
    this.stopped = false;
    this.open();
  }

  send(m: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(m));
  }

  /**
   * A hit on another player in a match: it goes out inside the next pose, summed with the others
   * on that player with that weapon (a fast gun sent each round past the server's limit).
   */
  pvp(to: string, n: number, push: [number, number], w: string) {
    this.hit({ to, on: 'player', w }, n, push);
  }

  /** A hit on another player's chasing cruiser `vid` in the shared town: the same, summed for that cruiser. */
  cop(to: string, vid: string, n: number, push: [number, number]) {
    this.hit({ to, on: 'cruiser', vid }, n, push);
  }

  /** A hit on a car of player `to`'s own that they left standing, `vid` as their device names it: summed likewise. */
  car(to: string, vid: string, n: number, push: [number, number]) {
    this.hit({ to, on: 'vehicle', vid }, n, push);
  }

  /** Hits on what other players' devices run, waiting for the next pose, summed by target. */
  private hits = new Map<string, NetHit>();

  private hit(target: { to: string; on: 'player'; w: string } | { to: string; on: 'cruiser' | 'vehicle'; vid: string }, n: number, push: [number, number]) {
    const key = `${target.to}|${target.on}|${target.on === 'player' ? target.w : target.vid}`;
    const h = this.hits.get(key);
    if (h) {
      h.n += n;
      h.push[0] += push[0];
      h.push[1] += push[1];
    } else this.hits.set(key, { ...target, n, push: [push[0], push[1]] });
  }

  /** Something you did to the shared town: it goes out with the next pose. */
  townEvent(e: TownEvent) {
    this.outbox.push(e);
  }

  /**
   * Where you are, with what you fired and set off since the last pose, your rockets in flight,
   * the police chasing you and what you hit of others' (cut to fit); then the batch of town
   * events waiting. Hits that don't fit wait for the next pose.
   */
  sendPose(p: NetPose, extras: { fx?: NetFx[]; rockets?: Parameters<typeof fitPose>[2]; escorts?: RidePose[]; cast?: NetCast | null } = {}) {
    this.riding = p.k === 'seat' ? p.of : null;
    const cut = (v: number, max: number) => Math.max(-max, Math.min(max, v));
    const waiting = [...this.hits].slice(0, outboxRules.hits);
    const hits = waiting.map(([, h]): NetHit => {
      const push: [number, number] = [cut(h.push[0], 50), cut(h.push[1], 50)];
      return h.on === 'player' ? { to: h.to, on: 'player', n: Math.min(200, h.n), push, w: h.w } : { to: h.to, on: h.on, vid: h.vid, n: Math.min(1000, h.n), push };
    });
    const m = fitPose(p, extras.fx ?? [], extras.rockets ?? [], extras.escorts ?? [], extras.cast ?? undefined, hits);
    this.send({ t: 'pose', ...m });
    for (const [key] of waiting.slice(0, m.ht?.length ?? 0)) this.hits.delete(key);
    const list = this.outbox.flush(this.local());
    if (list.length) this.send({ t: 'town', list });
    // Snapshots come one at a time, each after the last was taken in: with none for a second
    // (a "taken in" gone missing), ask again rather than wait for good.
    const local = this.local();
    if (this.status === 'open' && this.town.newest > -Infinity && this.serverNow() - this.town.newest > 1 && local - this.askedAgain > 1) {
      this.askedAgain = local;
      this.send({ t: 'want' });
    }
  }
  /** When this device last asked again for snapshots, by its own clock. */
  private askedAgain = -Infinity;

  /** The server's time now, by this device's estimate. */
  serverNow() {
    return this.clock.now(this.local());
  }

  /** Does the server run a shared town, sending it lately? */
  get sharedTown() {
    // Against the newest news from the server, as `present` is: a page that stalled hasn't
    // heard it yet, and mustn't count the town gone.
    const now = Math.min(this.serverNow(), this.heard);
    return this.status === 'open' && now - this.town.newest < 2;
  }

  /** Server time to draw others at: a little behind the newest updates, for smooth blending. */
  drawTime() {
    return this.clock.now(this.local()) - presenceRules.delay;
  }

  /**
   * Others who are here: seated, not away, and heard from within 3 seconds of the newest news
   * from the server. Against that rather than the clock, so a page that stalled (its messages
   * still waiting) doesn't count everyone gone for a frame. The driver you ride with gets
   * longer, so a hitch on their device doesn't drop you out of their car.
   */
  present() {
    const now = Math.min(this.clock.now(this.local()), this.heard);
    return (this.view?.players ?? []).filter((p) => {
      const track = this.tracks.get(p.id);
      const stale = p.id === this.riding ? presenceRules.driverStale : presenceRules.stale;
      return p.id !== this.id && !p.away && track && now - track.latest < stale;
    });
  }

  /** Gives up the seat and disconnects. */
  leave() {
    this.send({ t: 'leave' });
    this.close();
    this.id = null;
    this.view = null;
    // Joining again later is a first welcome.
    this.welcomed = false;
    this.chat.length = 0;
    this.tracks.clear();
    this.heard = -Infinity;
    this.sky = null;
    this.riding = null;
    this.town = new TownFeed();
    this.state = {};
    this.outbox.clear();
    this.hits.clear();
    this.fx.length = 0;
    this.rockets.clear();
    this.escorts.clear();
    this.changed();
  }

  /**
   * Lost the connection for a moment and trying again: the seat is held, and the game goes on
   * as last heard (a match isn't ended and started over by a blip).
   */
  get reconnecting() {
    return !this.stopped && this.view !== null && (this.status === 'closed' || this.status === 'connecting');
  }

  /** Disconnects without giving up the seat, and stops reconnecting. */
  close() {
    this.stopped = true;
    clearTimeout(this.timer);
    this.socket?.close();
    this.socket = null;
    if (this.status !== 'refused') this.status = 'closed';
  }

  private open() {
    this.status = 'connecting';
    this.changed();
    const socket = new WebSocket(this.url);
    this.socket = socket;
    socket.addEventListener('open', () => {
      this.wait = this.retryMs;
      socket.send(JSON.stringify({ t: 'hello', token: this.token, name: this.name() } satisfies ClientMessage));
    });
    socket.addEventListener('message', (e) => {
      if (typeof e.data !== 'string') return;
      let m: ServerMessage;
      try {
        m = JSON.parse(e.data);
      } catch {
        return;
      }
      // One it can't make sense of (from a newer or broken server) is passed over, not left to
      // stop the page taking in the rest.
      try {
        this.receive(m);
      } catch (error) {
        console.warn('Lobby: passed over a message', m?.t, error);
      }
    });
    socket.addEventListener('close', () => {
      if (this.socket !== socket) return;
      this.socket = null;
      if (this.status !== 'refused') this.status = 'closed';
      this.changed();
      if (this.stopped || this.status === 'refused') return;
      this.timer = setTimeout(() => !this.stopped && this.open(), this.wait);
      this.wait = Math.min(this.wait * 2, this.maxRetryMs);
    });
    // A failed connection also closes, which schedules the retry.
    socket.addEventListener('error', () => {});
  }

  private receive(m: ServerMessage) {
    switch (m.t) {
      case 'welcome':
        this.id = m.id;
        // The server sends every plowed stroke after it, again on a reconnect.
        this.plowed.length = 0;
        this.plowedRound++;
        this.view = m.view;
        this.stale = staleBuild(this.build, m.build);
        this.chat.splice(0, this.chat.length, ...m.chat);
        this.status = 'open';
        this.error = null;
        // The host brings their clock and settings (the server takes the hour only from the first in),
        // when they first come in: a host who took over doesn't reset everyone's sky on reconnecting.
        if (this.host && this.localSky && !this.welcomed) this.send({ t: 'sky', ...this.localSky() });
        this.welcomed = true;
        break;
      case 'sky': {
        this.clock.observe(m.sky.at, this.local());
        this.heard = Math.max(this.heard, m.sky.at);
        // A season this device doesn't know (from a newer host) reads as summer (specs/52-autumn.md).
        const season: Season = seasons.includes(m.sky.season) ? m.sky.season : 'summer';
        const sky: SkyState = season === m.sky.season ? m.sky : { ...m.sky, season };
        const changed = this.sky?.time !== sky.time || this.sky?.weather !== sky.weather || this.sky?.season !== sky.season;
        this.sky = sky;
        // Updates come every 10 s; only a change of setting needs redrawing.
        if (!changed) return;
        break;
      }
      case 'view':
        this.view = m.view;
        for (const id of this.tracks.keys()) if (!m.view.players.some((p) => p.id === id)) this.tracks.delete(id);
        break;
      case 'chat':
        this.chat.push(m.line);
        if (this.chat.length > chatKept) this.chat.splice(0, this.chat.length - chatKept);
        this.onChat?.(m.line);
        break;
      case 'poses':
        this.clock.observe(m.time, this.local());
        this.heard = Math.max(this.heard, m.time);
        for (const { id, time, p, fx, rk, es, cs } of m.list) {
          if (id === this.id) continue;
          if (cs) this.casts.set(id, { time, cast: cs });
          else this.casts.delete(id);
          let track = this.tracks.get(id);
          if (!track) this.tracks.set(id, (track = new PoseTrack()));
          track.push(time, p);
          for (const f of fx ?? []) this.fx.push({ id, time, fx: f });
          if (rk) this.rockets.set(id, { time, list: rk });
          for (const pose of es ?? []) {
            const key = `${id} ${pose.vid}`;
            let e = this.escorts.get(key);
            if (!e) this.escorts.set(key, (e = { owner: id, track: new PoseTrack() }));
            e.track.push(time, pose);
          }
        }
        if (this.fx.length > fxKept) this.fx.splice(0, this.fx.length - fxKept);
        for (const [key, e] of this.escorts) if (e.track.latest < m.time - escortKept) this.escorts.delete(key);
        // Poses come 15 times a second: no change callback, the renderer reads them each frame.
        return;
      case 'town':
        this.clock.observe(m.time, this.local());
        this.heard = Math.max(this.heard, m.time);
        this.town.add(m.time, m.s);
        // Taken in: ready for the next (the server waits, so a slow device never falls behind).
        this.send({ t: 'want' });
        // Ten times a second: read each frame, no change callback.
        return;
      case 'you':
        this.onEffects?.(m.list);
        return;
      case 'state':
        this.state = m.values;
        break;
      case 'took':
        this.onTook?.(m.id, m.car);
        return;
      case 'plowed':
        this.plowed.push(...m.list);
        this.onPlowed?.(m.list);
        return;
      case 'error':
        this.error = m.reason;
        break;
      case 'refused':
        this.error = m.reason;
        this.status = 'refused';
        this.stopped = true;
        break;
      default:
        return;
    }
    this.changed();
  }

  private changed() {
    this.onChange?.();
  }
}
