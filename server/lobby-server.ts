// The lobby over WebSockets at /ws: seats each connection, applies its messages to the lobby,
// and shares the lobby and its chat with everyone. Node runs this file as is (type stripping),
// so it uses only erasable TypeScript and .ts import paths.
import type { IncomingMessage, Server } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, type WebSocket } from 'ws';
import { Lobby, type Result } from '../src/net/lobby.ts';
import { presenceRules, type NetPose } from '../src/net/presence.ts';
import { parseClientMessage, type ClientMessage, type ServerMessage } from '../src/net/protocol.ts';
import { clockRules } from '../src/net/town-clock.ts';

export const serverRules = {
  /** Bytes; a bigger message closes the connection. */
  maxMessage: 4096,
  /** Messages a connection may send per second (15 poses plus room to chat); the rest are dropped. */
  perSecond: 40,
  pingMs: 10_000,
  expireMs: 5_000,
};

interface Options {
  /** Seconds, for the lobby's timers and chat; wall-clock by default. */
  now?: () => number;
  pingMs?: number;
  expireMs?: number;
  /** How often new poses go out; 15 times a second by default. */
  poseMs?: number;
  /** How often the town clock goes out to everyone; every 10 s by default. */
  skyMs?: number;
}

interface Connection {
  socket: WebSocket;
  id: string | null;
  alive: boolean;
  /** Message budget for the current second. */
  window: number;
  count: number;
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
  const lobby = new Lobby();
  const wss = new WebSocketServer({ noServer: true, maxPayload: serverRules.maxMessage });
  const connections = new Set<Connection>();
  let sentLines = 0;
  /** Each player's newest pose, when it arrived, and whether it has gone out yet. */
  const poses = new Map<string, { p: NetPose; time: number; sent: boolean }>();

  const send = (c: Connection, m: ServerMessage) => {
    if (c.socket.readyState === c.socket.OPEN) c.socket.send(JSON.stringify(m));
  };
  /** Sends the lobby and any new chat lines to everyone seated. */
  const share = () => {
    const view = lobby.view();
    const fresh = lobby.chat.slice(Math.max(0, lobby.chat.length - (lobby.total - sentLines)));
    sentLines = lobby.total;
    for (const c of connections) {
      if (c.id === null) continue;
      send(c, { t: 'view', view });
      for (const line of fresh) send(c, { t: 'chat', line });
    }
  };

  /** Sends the town clock, stamped with the server's time, to one player or everyone seated. */
  const shareSky = (only?: Connection) => {
    const m: ServerMessage = { t: 'sky', sky: lobby.sky(now()) };
    for (const c of only ? [only] : connections) if (c.id !== null) send(c, m);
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
      send(c, { t: 'welcome', id: c.id, view: lobby.view(), chat: lobby.chat });
      shareSky(c);
      return;
    }
    const id = c.id;
    if (id === null) return;
    if (m.t === 'pose') {
      // Poses go out on their own timer, without the lobby.
      poses.set(id, { p: m.p, time: now(), sent: false });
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
        result = lobby.start(id);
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
      case 'leave':
        c.id = null;
        poses.delete(id);
        lobby.leave(id, now());
        c.socket.close(1000, 'left');
        result = { ok: true };
        break;
    }
    if (!result.ok) send(c, { t: 'error', reason: result.reason });
    share();
  };

  wss.on('connection', (socket: WebSocket) => {
    const c: Connection = { socket, id: null, alive: true, window: Date.now(), count: 0 };
    connections.add(c);
    socket.on('pong', () => (c.alive = true));
    socket.on('message', (data: Buffer, binary: boolean) => {
      if (binary) return;
      const t = Date.now();
      if (t - c.window >= 1000) {
        c.window = t;
        c.count = 0;
      }
      if (++c.count > serverRules.perSecond) return;
      const m = parseClientMessage(data.toString());
      if (m) handle(c, m);
    });
    socket.on('close', () => {
      connections.delete(c);
      if (c.id !== null) {
        poses.delete(c.id);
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
    const fresh: { id: string; time: number; p: NetPose }[] = [];
    for (const [id, entry] of poses) {
      if (time - entry.time > presenceRules.stale) poses.delete(id);
      else if (!entry.sent) {
        entry.sent = true;
        fresh.push({ id, time: entry.time, p: entry.p });
      }
    }
    if (!fresh.length) return;
    for (const c of connections) {
      if (c.id === null) continue;
      const list = fresh.filter((f) => f.id !== c.id);
      if (list.length) send(c, { t: 'poses', time, list });
    }
  }, options.poseMs ?? 1000 / presenceRules.rate);
  const skies = setInterval(() => shareSky(), options.skyMs ?? clockRules.shareEvery * 1000);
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
      clearInterval(ping);
      clearInterval(relay);
      clearInterval(expire);
      clearInterval(skies);
      server.off('upgrade', upgrade);
      for (const c of connections) c.socket.terminate();
      wss.close();
    },
  };
}
