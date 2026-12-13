// The lobby over WebSockets at /ws: seats each connection, applies its messages to the lobby,
// and shares the lobby and its chat with everyone. Node runs this file as is (type stripping),
// so it uses only erasable TypeScript and .ts import paths.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { Lobby, type ArenaBases, type PartyWorld, type Result, type StandingVehicle } from '../src/net/lobby.ts';
import { parseParty, type PartyProgress } from '../src/net/party.ts';
import { presenceRules, type NetPose } from '../src/net/presence.ts';
import { parseClientMessage, plowBatch, type ClientMessage, type PlowStroke, type ServerMessage } from '../src/net/protocol.ts';
import { clockRules, type Season } from '../src/net/town-clock.ts';
import { nightRules } from '../src/gameplay/park-night.ts';
import { outboxRules, type NetCast, type NetFx, type NetHit, type NetRocket } from '../src/net/outbox.ts';
import type { RidePose } from '../src/net/presence.ts';
import { townNetRules, type NetTakenCar, type TownEffect, type TownEvent, type TownSnapshot } from '../src/net/town-net.ts';
import type { SharedState } from '../src/net/shared-state.ts';

/** The shared town (src/net/town-host.ts), which `npm run lan` loads through Vite. */
export interface TownHostLike {
  hour: number;
  /** The town clock's season (specs/48-seasons.md), for when night falls. */
  season?: Season;
  /** Named values the town owns (specs/31-multiplayer.md#shared-state). */
  state?: SharedState;
  pose(id: string, pose: NetPose, time: number): void;
  leave(id: string): void;
  /** The vehicles players have left standing (Lobby.standing). */
  standing?(list: StandingVehicle[]): void;
  step(dt: number, now: number): void;
  snapshot(id: string): TownSnapshot | null;
  effects(id: string): TownEffect[];
  event(id: string, e: TownEvent): { took?: NetTakenCar | null; note?: string } | void;
  /** Whether `vid` names one of the town's own vehicles (the fleet's, or a parked car), for damage players tell of. */
  townVehicle?(vid: string): boolean;
  /** The lobby's host, and whether a match is on, for the island story. */
  hostId?: string | null;
  matching?: boolean;
  /** The Dipsea (specs/60-dipsea.md#together): whether one's on, and what players did in it for everyone to hear. */
  dipsea?: { race: object | null; news: { id: string; did: string }[] };
  /** Co-op: the story's monsters for the party's progress. */
  storyStep?(dt: number, progress: PartyProgress): { events: { news: string; advance?: PartyProgress['step']; won?: number }[]; world: PartyWorld };
  takeGoo?(id: number): boolean;
  storyReset?(): void;
}

export const serverRules = {
  /** Bytes; a bigger message closes the connection. */
  maxMessage: 4096,
  /** Plowed strokes: taken within this of the plower (m), and this many kept for later joiners. */
  plowReach: 60,
  plowKept: 20000,
  /**
   * Messages a connection may send per second; the rest are dropped unread. A flood guard
   * against a runaway page: the game sends at most 15 poses (carrying its hits) and 15 batches
   * of town events a second, leaving plenty of room for chat, the lobby, a knockout or the
   * story. A "taken in" (exactly `{"t":"want"}`) never counts, and is never dropped.
   */
  perSecond: 120,
  /**
   * Compression on the wire, for a page that asks for it (every browser does): only messages
   * past 1 KB (snapshots, the lobby), at zlib's fastest level, cheap for a home server.
   */
  deflate: { threshold: 1024, zlibDeflateOptions: { level: 1 } },
  pingMs: 10_000,
  expireMs: 5_000,
  /**
   * Bytes waiting to go to one connection past which others' poses aren't relayed to it: a page
   * frozen with its socket open would otherwise pile them up in the server's memory.
   */
  backlog: 256 * 1024,
  /**
   * Connections open at once, seated or not (twelve seats, with room for reloads and the lobby
   * page); past it a new one is turned away. One that hasn't said hello in `helloMs` is closed.
   */
  connections: 32,
  helloMs: 5000,
  /** The lobby goes to everyone at most this often (ms), and only when it changed. */
  shareMs: 1000 / 15,
};

/** A "taken in", as every device sends it (client.ts). */
const wantMessage = JSON.stringify({ t: 'want' } satisfies ClientMessage);

/** Whether others' poses may go to a connection: it isn't too far behind taking them in. */
export const relayable = (socket: { bufferedAmount: number }) => socket.bufferedAmount <= serverRules.backlog;

interface Options {
  /** Seconds, for the lobby's timers and chat; wall-clock by default. */
  now?: () => number;
  pingMs?: number;
  expireMs?: number;
  /** The most connections open at once, and how long one may wait before saying hello (ms). */
  connections?: number;
  helloMs?: number;
  /** How often new poses go out; 15 times a second by default. */
  poseMs?: number;
  /** How often the town clock goes out to everyone; every 10 s by default. */
  skyMs?: number;
  /** The shared town, stepped 30 times a second; without it, each device runs its own. */
  town?: TownHostLike;
  /** How often the town steps, and its snapshots go out. */
  townStepMs?: number;
  townSendMs?: number;
  /** Where the flags fly in each arena, for capture the flag. */
  arenas?: ArenaBases;
  /** How often the match clock runs. */
  matchMs?: number;
  /** Where co-op's party save is kept; none keeps it only in memory. */
  partyFile?: string;
  /** The build of the game being served (see src/net/build.ts), so out-of-date pages know. */
  build?: string | null;
}

/** The party save in `file`, or nothing if it's missing or broken. */
function readParty(file: string | undefined): PartyProgress | undefined {
  if (!file) return undefined;
  try {
    return parseParty(JSON.parse(readFileSync(file, 'utf8'))) ?? undefined;
  } catch {
    return undefined;
  }
}

interface Connection {
  socket: WebSocket;
  id: string | null;
  alive: boolean;
  /** Message budget for the current second. */
  window: number;
  count: number;
  /** Ready for the next town snapshot: a device takes in one before it gets another, so a slow one never falls behind. */
  want: boolean;
}

/** The Origin header's host must match the Host header; tools without an Origin are let in. */
function sameOrigin(req: IncomingMessage) {
  const origin = req.headers.origin;
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.host;
  } catch {
    return false;
  }
}

export function attachLobby(server: Server, options: Options = {}) {
  const now = options.now ?? (() => Date.now() / 1000);
  const lobby = new Lobby(options.arenas, readParty(options.partyFile));
  /**
   * Writes the party save: into a temporary file first, then over the save, so a crash halfway
   * leaves the old save whole rather than a broken one the next start would throw away.
   */
  const writeParty = () => {
    const file = options.partyFile;
    if (!file) return;
    try {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file + '.tmp', JSON.stringify(lobby.partySave()));
      renameSync(file + '.tmp', file);
    } catch {
      // A read-only disk: the party carries on in memory.
    }
  };
  /** Writes the party save a moment after it changes (and at once on closing). */
  let saveTimer: ReturnType<typeof setTimeout> | undefined;
  const saveParty = () => {
    if (!options.partyFile || saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = undefined;
      writeParty();
    }, 1000);
  };
  /** Runs `job`, logging what it throws: one bad message or step mustn't stop the server for everyone. */
  const guarded = (what: string, job: () => void) => {
    try {
      job();
    } catch (error) {
      console.error(`Lobby server: ${what} failed`, error);
    }
  };
  const town = options.town;
  const wss = new WebSocketServer({ noServer: true, maxPayload: serverRules.maxMessage, perMessageDeflate: serverRules.deflate });
  const connections = new Set<Connection>();
  /** Every street plowed so far, stroke by stroke (specs/48-seasons.md#snow-on-the-roads). */
  const plowed: PlowStroke[] = [];
  let sentLines = 0;
  /**
   * Each player's newest pose, when it arrived, and whether it has gone out yet; the effects
   * that came with it and any before it not yet passed on, and its rockets and chase cars.
   */
  const poses = new Map<string, { p: NetPose; time: number; sent: boolean; fx: NetFx[]; rk?: NetRocket[]; es?: RidePose[]; cs?: NetCast }>();

  const send = (c: Connection, m: ServerMessage) => {
    if (c.socket.readyState === c.socket.OPEN) c.socket.send(JSON.stringify(m));
  };
  /** The lobby as last sent, the time it went, and a send waiting for its turn. */
  let sharedView = '';
  let sharedAt = -Infinity;
  let shareTimer: ReturnType<typeof setTimeout> | undefined;
  /** Sends the lobby, if it changed, and any new chat lines to everyone seated. */
  const shareNow = () => {
    shareTimer = undefined;
    sharedAt = Date.now();
    const view = JSON.stringify({ t: 'view', view: lobby.view() } satisfies ServerMessage);
    const fresh = lobby.chat.slice(Math.max(0, lobby.chat.length - (lobby.total - sentLines)));
    sentLines = lobby.total;
    const changed = view !== sharedView;
    sharedView = view;
    if (!changed && !fresh.length) return;
    for (const c of connections) {
      if (c.id === null || c.socket.readyState !== c.socket.OPEN) continue;
      if (changed) c.socket.send(view);
      for (const line of fresh) send(c, { t: 'chat', line });
    }
  };
  /**
   * Sends the lobby to everyone: straight away, unless it went within the last `shareMs`; then
   * once that's up, with whatever changed meanwhile (toggling ready 50 times a second sent it each time).
   */
  const share = () => {
    if (shareTimer) return;
    const wait = sharedAt + serverRules.shareMs - Date.now();
    if (wait <= 0) shareNow();
    else shareTimer = setTimeout(() => guarded('sharing the lobby', shareNow), wait);
  };

  /** Sends every shared value to one player or everyone seated. */
  const shareState = (only?: Connection) => {
    if (!town?.state) return;
    const m: ServerMessage = { t: 'state', values: town.state.values() };
    for (const c of only ? [only] : connections) if (c.id !== null) send(c, m);
  };

  /** Sends the town clock, stamped with the server's time, to one player or everyone seated. */
  const shareSky = (only?: Connection) => {
    const m: ServerMessage = { t: 'sky', sky: lobby.sky(now()) };
    for (const c of only ? [only] : connections) if (c.id !== null) send(c, m);
  };

  /**
   * A hit by player `id` (at `a`) on something player `h.to`'s device runs, checked from where
   * the server has them, and passed on to that player alone.
   */
  const hit = (id: string, a: NetPose, h: NetHit) => {
    if (h.to === id) return;
    const to = (effect: Extract<ServerMessage, { t: 'you' }>['list'][number]) => {
      for (const other of connections) if (other.id === h.to) send(other, { t: 'you', list: [effect] });
    };
    if (h.on === 'player') {
      // On them, in a match: only as the match rules allow.
      const b = poses.get(h.to)?.p;
      if (b && lobby.hitOk(id, h.to, h.n, h.w, a, b, now())) to({ k: 'shot', by: id, n: h.n, push: h.push, w: h.w });
      return;
    }
    // On a car of theirs they left standing: only one the server has left, within sight of the shooter.
    if (h.on === 'vehicle') {
      const at = lobby.leftBy(h.to, h.vid)?.at;
      if (at && Math.hypot(a.x - at[0], a.z - at[2]) <= townNetRules.sight) to({ k: 'wear', by: id, vid: h.vid, n: h.n, push: h.push });
      return;
    }
    // On their chasing cruiser: only one in their latest update, within sight of the shooter.
    const cruiser = poses.get(h.to)?.es?.find((e) => e.vid === h.vid);
    if (cruiser && Math.hypot(a.x - cruiser.x, a.z - cruiser.z) <= townNetRules.sight) to({ k: 'cop', by: id, vid: h.vid, n: h.n, push: h.push });
  };

  const handle = (c: Connection, m: ClientMessage) => {
    if (m.t === 'hello') {
      if (c.id !== null) return;
      const joined = lobby.join(m.token, m.name, now());
      if (!joined.ok) {
        send(c, { t: 'refused', reason: joined.reason });
        c.socket.close(1000, 'full');
        return;
      }
      // The same seat on a new connection: the old one goes.
      for (const other of connections) if (other !== c && other.id === joined.id) {
        other.id = null;
        other.socket.terminate();
      }
      // Everyone else hears of the newcomer first; the newcomer's welcome carries the chat so far.
      share();
      c.id = joined.id;
      send(c, { t: 'welcome', id: c.id, view: lobby.view(), chat: lobby.chat, build: options.build ?? null });
      shareSky(c);
      shareState(c);
      for (let i = 0; i < plowed.length; i += plowBatch) send(c, { t: 'plowed', list: plowed.slice(i, i + plowBatch) });
      return;
    }
    const id = c.id;
    if (id === null) return;
    if (m.t === 'pose') {
      // Poses go out on their own timer, without the lobby.
      const before = poses.get(id);
      const fx = [...(before && !before.sent ? before.fx : []), ...(m.fx ?? [])].slice(-outboxRules.held);
      poses.set(id, { p: m.p, time: now(), sent: false, fx, ...(m.rk ? { rk: m.rk } : {}), ...(m.es ? { es: m.es } : {}), ...(m.cs ? { cs: m.cs } : {}) });
      town?.pose(id, m.p, now());
      // Getting into or out of one of the town's vehicles changes who has it; in capture the
      // flag, being near a flag takes, returns or captures it.
      const claimed = lobby.claim(id, m.p, now());
      if (lobby.matchPose(id, m.p, now()) || claimed) share();
      // What it hit since its last pose, from where it is now.
      for (const h of m.ht ?? []) hit(id, m.p, h);
      return;
    }
    if (m.t === 'wreck') {
      // A town vehicle damaged while it stood idle: the server keeps the worst anyone saw. One of
      // the sender's own: as their device has it, and where it stands.
      const dm = { cd: m.cd, ...(m.fi ? { fi: m.fi } : {}), ...(m.bt ? { bt: m.bt } : {}) };
      // Only the town's own vehicles: made-up ones filled the lobby's list and pushed out real ones.
      if (!m.ow && town?.townVehicle && !town.townVehicle(m.vid)) return;
      if (m.ow ? lobby.recordOwn(id, m.vid, dm, m.at) : lobby.record(m.vid, dm, now())) share();
      return;
    }
    if (m.t === 'help') {
      // In co-op, a friend's help goes to the one lying down, from where the server had them both.
      const a = poses.get(id)?.p,
        b = poses.get(m.to)?.p;
      if (!a || !b || !lobby.helpOk(id, m.to, a, b)) return;
      for (const other of connections) if (other.id === m.to) send(other, { t: 'you', list: [{ k: 'help', by: id, at: [a.x, a.z] }] });
      return;
    }
    if (m.t === 'down') {
      if (lobby.down(id, m.by, now())) share();
      return;
    }
    if (m.t === 'story') {
      if (lobby.story(id, m.p)) {
        share();
        saveParty();
      }
      return;
    }
    if (m.t === 'santa') {
      if (lobby.santa(id, m.s)) {
        share();
        saveParty();
      }
      return;
    }
    if (m.t === 'goo') {
      if (lobby.partyProgress() && town?.takeGoo?.(m.id)) {
        lobby.addGoo();
        share();
        saveParty();
      }
      return;
    }
    if (m.t === 'want') {
      c.want = true;
      return;
    }
    if (m.t === 'plow') {
      // Strokes near where the server has the plower, kept for later joiners and passed on to the rest.
      const p = poses.get(id)?.p;
      if (!p) return;
      const near = m.list.filter((k) => Math.hypot(k[0] - p.x, k[1] - p.z) < serverRules.plowReach);
      if (!near.length) return;
      plowed.push(...near);
      if (plowed.length > serverRules.plowKept) plowed.splice(0, plowed.length - serverRules.plowKept);
      for (const other of connections) if (other !== c && other.id !== null) send(other, { t: 'plowed', list: near });
      return;
    }
    if (m.t === 'ask') {
      // Only from where the server has the player.
      const p = poses.get(id)?.p;
      if (p && town?.state?.ask(m.name, m.value, { id, x: p.x, z: p.z, host: lobby.view().host === id })) {
        town.state.takeChanged();
        shareState();
      }
      return;
    }
    if (m.t === 'town') {
      for (const e of m.list) {
        const reply = town?.event(id, e);
        if (reply && e.k === 'take') send(c, { t: 'took', id: e.id, car: reply.took ?? null });
        // What someone did that everyone should hear of.
        if (reply?.note && lobby.tell(id, reply.note)) share();
      }
      return;
    }
    let result: Result;
    switch (m.t) {
      case 'name':
        result = lobby.rename(id, m.name);
        break;
      case 'mode':
        result = lobby.setMode(id, m.mode);
        break;
      case 'arena':
        result = lobby.setArena(id, m.arena);
        break;
      case 'team':
        result = lobby.setTeam(id, m.team);
        break;
      case 'shuffle':
        result = lobby.shuffle(id);
        break;
      case 'ready':
        result = lobby.setReady(id, m.ready);
        break;
      case 'start':
        result = lobby.start(id, now());
        break;
      case 'end':
        result = lobby.end(id);
        break;
      case 'chat':
        result = lobby.say(id, m.text, now());
        break;
      case 'look':
        result = lobby.setLook(id, m.look);
        break;
      case 'went':
        result = lobby.went(id, m.to, now());
        break;
      case 'sky':
        result = lobby.setSky(id, m, now());
        if (result.ok) shareSky();
        break;
      case 'dusk':
        // Halloween's evening for everyone (specs/52-autumn.md#playing-together); nothing to refuse.
        if (lobby.dusk(id, m.why, m.where, now())) shareSky();
        result = { ok: true };
        break;
      case 'restart':
        result = lobby.restartStory(id);
        if (result.ok) {
          town?.storyReset?.();
          saveParty();
        }
        break;
      case 'leave':
        c.id = null;
        poses.delete(id);
        town?.leave(id);
        lobby.leave(id, now());
        c.socket.close(1000, 'left');
        result = { ok: true };
        break;
    }
    if (!result.ok) send(c, { t: 'error', reason: result.reason });
    share();
  };

  wss.on('connection', (socket: WebSocket) => {
    const c: Connection = { socket, id: null, alive: true, window: Date.now(), count: 0, want: true };
    connections.add(c);
    // Seated within a few seconds, or let go.
    const hello = setTimeout(() => {
      if (c.id === null) c.socket.close(1008, 'no hello');
    }, options.helloMs ?? serverRules.helloMs);
    socket.on('pong', () => (c.alive = true));
    socket.on('message', (data: Buffer, binary: boolean) => {
      // Anything it sends shows it's there. A browser reads a ping only as fast as its page takes
      // in what came before it, so a page busy drawing can miss two pings while still sending.
      c.alive = true;
      if (binary) return;
      const raw = data.toString();
      // A "taken in" is never counted or dropped, or the device would wait for a snapshot that
      // never comes and fall out of the shared town. Ten a second come from every device.
      if (raw === wantMessage) {
        c.want = true;
        return;
      }
      const t = Date.now();
      if (t - c.window >= 1000) {
        c.window = t;
        c.count = 0;
      }
      // Past the limit, the rest of the second is dropped before it's even read.
      if (++c.count > serverRules.perSecond) return;
      const m = parseClientMessage(raw);
      if (m) guarded(`a ${m.t} message`, () => handle(c, m));
    });
    socket.on('close', () => {
      clearTimeout(hello);
      connections.delete(c);
      if (c.id !== null) {
        poses.delete(c.id);
        town?.leave(c.id);
        lobby.disconnect(c.id, now());
        share();
      }
    });
    // An oversized message raises an error and closes the socket; nothing else to do.
    socket.on('error', () => {});
  });

  const upgrade = (req: IncomingMessage, socket: Duplex, head: Buffer) => {
    if (new URL(req.url ?? '/', 'http://x').pathname !== '/ws') return;
    if (!sameOrigin(req)) {
      socket.end('HTTP/1.1 403 Forbidden\r\n\r\n');
      return;
    }
    if (connections.size >= (options.connections ?? serverRules.connections)) {
      socket.end('HTTP/1.1 503 Service Unavailable\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
  };
  server.on('upgrade', upgrade);

  const ping = setInterval(() => {
    for (const c of connections) {
      if (!c.alive) {
        c.socket.terminate();
        continue;
      }
      c.alive = false;
      c.socket.ping();
    }
  }, options.pingMs ?? serverRules.pingMs);
  const relay = setInterval(() => {
    const time = now();
    const fresh: Extract<ServerMessage, { t: 'poses' }>['list'] = [];
    for (const [id, entry] of poses) {
      if (time - entry.time > presenceRules.stale) poses.delete(id);
      else if (!entry.sent) {
        entry.sent = true;
        fresh.push({ id, time: entry.time, p: entry.p, ...(entry.fx.length ? { fx: entry.fx } : {}), ...(entry.rk ? { rk: entry.rk } : {}), ...(entry.es ? { es: entry.es } : {}), ...(entry.cs ? { cs: entry.cs } : {}) });
        entry.fx = [];
      }
    }
    if (!fresh.length) return;
    for (const c of connections) {
      if (c.id === null) continue;
      const list = fresh.filter((f) => f.id !== c.id);
      if (list.length && relayable(c.socket)) send(c, { t: 'poses', time, list });
    }
  }, options.poseMs ?? 1000 / presenceRules.rate);
  const skies = setInterval(() => shareSky(), options.skyMs ?? clockRules.shareEvery * 1000);
  // Town vehicles left alone long enough go home for everyone.
  const homes = setInterval(() => guarded('sending vehicles home', () => lobby.expireVehicles(now()) && share()), 5000);
  // The shared town: stepped steadily, and what's near each player sent to them with what it did to them.
  let stepped = now();
  /** The island story's stage, to bring on its dawn. */
  let island: unknown = null;
  /** When the town last heard which vehicles players have left standing. */
  let standingAt = -Infinity;
  const townStep = town
    ? setInterval(() => guarded('the town step', () => {
        const t = now();
        const dt = Math.min(0.1, Math.max(0, t - stepped));
        stepped = t;
        const sky = lobby.sky(t);
        town.hour = sky.hour;
        town.season = sky.season;
        const view = lobby.view();
        town.hostId = view.host;
        town.matching = view.playing && view.mode !== 'coop';
        // Cars left in the road, for its traffic to steer round: a second late is soon enough.
        if (t - standingAt >= 1) {
          standingAt = t;
          town.standing?.(lobby.standing());
        }
        town.step(dt, t);
        // The Dipsea keeps its morning, for everyone, and tells them who's in it and who's home.
        if (town.dipsea) {
          if (lobby.dayPace(town.dipsea.race ? clockRules.racePace : 1, t)) shareSky();
          const news = town.dipsea.news.splice(0);
          for (const { id, did } of news) lobby.tell(id, did);
          if (news.length) share();
        }
        // The island story finished: morning comes, for everyone (specs/45-mesozoic-mountain.md#night-and-dawn).
        // The clock goes out first, so devices have the morning when they see the story is over.
        const stage = town.state?.get('bo:stage');
        if (stage === 'done' && island !== null && island !== 'done' && lobby.morning(nightRules.dawnHour, t)) shareSky();
        island = stage ?? null;
        if (town.state?.takeChanged()) shareState();
        // Co-op: the story's monsters, for the party.
        const progress = lobby.partyProgress();
        const story = progress && town.storyStep?.(dt, progress);
        if (story && lobby.storyWorld(story.events, story.world)) {
          share();
          if (story.events.some((e) => e.advance)) saveParty();
        }
      }), options.townStepMs ?? 1000 / 30)
    : null;
  const townSend = town
    ? setInterval(() => guarded('sending the town', () => {
        const time = now();
        for (const c of connections) {
          if (c.id === null) continue;
          const effects = town.effects(c.id);
          if (effects.length) send(c, { t: 'you', list: effects });
          if (!c.want) continue;
          const s = town.snapshot(c.id);
          if (!s) continue;
          c.want = false;
          send(c, { t: 'town', time, s });
        }
      }), options.townSendMs ?? 1000 / townNetRules.rate)
    : null;
  // The match clock: dropped flags going home, the result, and back to the lobby.
  const matchClock = setInterval(() => {
    if (lobby.tickMatch(now())) share();
  }, options.matchMs ?? 500);
  const expire = setInterval(() => {
    if (lobby.expire(now())) share();
  }, options.expireMs ?? serverRules.expireMs);

  return {
    lobby,
    /** Cuts a player's connection, as a sleeping iPad would (for tests). */
    drop(id: string) {
      for (const c of connections) if (c.id === id) c.socket.terminate();
    },
    close() {
      if (shareTimer) clearTimeout(shareTimer);
      clearInterval(ping);
      clearInterval(relay);
      clearInterval(expire);
      clearInterval(skies);
      clearInterval(homes);
      clearInterval(matchClock);
      if (saveTimer) {
        clearTimeout(saveTimer);
        saveTimer = undefined;
        writeParty();
      }
      if (townStep) clearInterval(townStep);
      if (townSend) clearInterval(townSend);
      server.off('upgrade', upgrade);
      for (const c of connections) c.socket.terminate();
      wss.close();
    },
  };
}
