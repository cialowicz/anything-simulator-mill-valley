import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createRequire } from 'node:module';
import { attachLobby, serverRules } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/server/lobby-server.ts';
import { LobbyClient } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/net/client.ts';
import { terrainLayout, unpackTerrain } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/map-pack.ts';
import { parseParty } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/net/party.ts';

const ROOT = '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley';
const require = createRequire(ROOT + '/package.json');
const { WebSocketServer, WebSocket: WsClient } = require('ws');
const { createServer: createVite } = await import(ROOT + '/node_modules/vite/dist/node/index.js');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function waitUntil(fn, ms = 4000, label = 'condition') {
  const end = Date.now() + ms;
  while (!fn()) {
    if (Date.now() > end) throw new Error(`Timed out waiting for ${label}`);
    await sleep(10);
  }
}

// ============================================================================
// Fault-Injecting Local WebSocket Proxy
// ============================================================================
class FaultProxy {
  constructor(upstreamUrl) {
    this.upstreamUrl = upstreamUrl;
    this.oneWayMs = 0;
    this.jitterMs = 0; // +/- jitter on each direction (e.g. 20ms => +/-40ms RTT)
    this.stallUntil = 0;
    this.dropS2C = 0;
    this.dropC2S = 0;
    this.stats = new Map(); // slot -> { c2sBytes, c2sMsgs, s2cBytes, s2cMsgs, byTypeC2S, byTypeS2C }
    this.links = new Map(); // slot -> { clientWs, serverWs, c2sQueue, s2cQueue }
    this.http = createServer();
    this.wss = new WebSocketServer({ noServer: true });
    this.http.on('upgrade', (req, socket, head) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      const slot = url.searchParams.get('slot') ?? `anon-${Math.random().toString(36).slice(2, 7)}`;
      this.wss.handleUpgrade(req, socket, head, (clientWs) => this.handleClient(slot, clientWs));
    });
  }

  async listen() {
    await new Promise((r) => this.http.listen(0, '127.0.0.1', r));
    this.port = this.http.address().port;
    return this.port;
  }

  urlFor(slot) {
    return `ws://127.0.0.1:${this.port}/ws?slot=${encodeURIComponent(slot)}`;
  }

  resetStats() {
    for (const s of this.stats.values()) {
      s.c2sBytes = 0;
      s.c2sMsgs = 0;
      s.s2cBytes = 0;
      s.s2cMsgs = 0;
      s.byTypeC2S = {};
      s.byTypeS2C = {};
    }
  }

  ensureStat(slot) {
    let s = this.stats.get(slot);
    if (!s) {
      s = { c2sBytes: 0, c2sMsgs: 0, s2cBytes: 0, s2cMsgs: 0, byTypeC2S: {}, byTypeS2C: {} };
      this.stats.set(slot, s);
    }
    return s;
  }

  setNetwork({ rttMs = 0, rttJitterMs = 0 } = {}) {
    this.oneWayMs = rttMs / 2;
    this.jitterMs = rttJitterMs / 2;
  }

  triggerStall(ms) {
    this.stallUntil = Date.now() + ms;
  }

  abruptDrop(slot) {
    const link = this.links.get(slot);
    if (!link) return;
    link.clientWs.terminate();
    link.serverWs.terminate();
  }

  injectToClient(slot, rawString) {
    const link = this.links.get(slot);
    if (link && link.clientWs.readyState === 1) link.clientWs.send(rawString);
  }

  handleClient(slot, clientWs) {
    const stat = this.ensureStat(slot);
    const serverWs = new WsClient(this.upstreamUrl);
    const link = { clientWs, serverWs, c2sRelease: 0, s2cRelease: 0, pendingC2S: [] };
    this.links.set(slot, link);

    const record = (dir, data) => {
      const len = Buffer.byteLength(data);
      let t = '?';
      try {
        t = JSON.parse(data.toString()).t ?? '?';
      } catch {}
      if (dir === 'c2s') {
        stat.c2sBytes += len;
        stat.c2sMsgs++;
        stat.byTypeC2S[t] = (stat.byTypeC2S[t] ?? 0) + len;
      } else {
        stat.s2cBytes += len;
        stat.s2cMsgs++;
        stat.byTypeS2C[t] = (stat.byTypeS2C[t] ?? 0) + len;
      }
    };

    const scheduleForward = (dir, targetWs, data, isBinary) => {
      if (dir === 'c2s' && this.dropC2S > 0) {
        this.dropC2S--;
        return;
      }
      if (dir === 's2c' && this.dropS2C > 0) {
        this.dropS2C--;
        return;
      }
      const now = Date.now();
      const j = this.jitterMs > 0 ? (Math.random() * 2 - 1) * this.jitterMs : 0;
      const delay = Math.max(0, this.oneWayMs + j);
      let due = Math.max(now + delay, this.stallUntil);
      const key = dir === 'c2s' ? 'c2sRelease' : 's2cRelease';
      // Preserve TCP ordering
      due = Math.max(due, link[key]);
      link[key] = due;
      const wait = Math.max(0, Math.round(due - now));
      const deliver = () => {
        if (targetWs.readyState === 1) targetWs.send(isBinary ? data : data.toString());
      };
      if (wait === 0) deliver();
      else setTimeout(deliver, wait);
    };

    serverWs.on('open', () => {
      for (const [data, isBinary] of link.pendingC2S.splice(0)) {
        scheduleForward('c2s', serverWs, data, isBinary);
      }
    });

    clientWs.on('message', (data, isBinary) => {
      record('c2s', data);
      if (serverWs.readyState === 0) link.pendingC2S.push([data, isBinary]);
      else scheduleForward('c2s', serverWs, data, isBinary);
    });

    serverWs.on('message', (data, isBinary) => {
      record('s2c', data);
      scheduleForward('s2c', clientWs, data, isBinary);
    });

    clientWs.on('close', () => serverWs.close());
    serverWs.on('close', () => clientWs.close());
    clientWs.on('error', () => {});
    serverWs.on('error', () => {});
  }

  close() {
    for (const l of this.links.values()) {
      l.clientWs.terminate();
      l.serverWs.terminate();
    }
    this.wss.close();
    this.http.close();
  }
}

// ============================================================================
// Helper Pose Builders
// ============================================================================
const footPose = (x, y, z, yaw = 0, extra = {}) => ({
  k: 'foot',
  x,
  y,
  z,
  yaw,
  fw: 0,
  sd: 0,
  vy: 0,
  air: false,
  swim: false,
  dive: false,
  fall: 0,
  open: 0,
  w: null,
  pitch: 0,
  tq: null,
  ...extra,
});

const ridePose = (x, y, z, yaw = 0, speed = 0, extra = {}) => ({
  k: 'ride',
  model: 'maluch',
  paint: 0xcc3322,
  x,
  y,
  z,
  q: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)],
  yaw,
  speed,
  steer: 0,
  siren: false,
  ramp: 0,
  ...extra,
});

// ============================================================================
// Load real TownHost + Mill Valley map via Vite SSR (same as scripts/lan.mjs)
// ============================================================================
console.log('Loading real Mill Valley map & TownHost via Vite SSR...');
const tLoad0 = Date.now();
const loader = await createVite({
  root: ROOT,
  configFile: ROOT + '/vite.config.ts',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
});
const { TownHost, arenaBases, mapFrom } = await loader.ssrLoadModule('/src/net/town-host.ts');
await loader.close();
const mapBase = ROOT + '/dist/data/mill-valley';
const json = JSON.parse(readFileSync(mapBase + '.json', 'utf8'));
const binary = unpackTerrain(gunzipSync(readFileSync(mapBase + '.pack.bin')), terrainLayout(json));
const world = mapFrom(json, binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength));
const town = new TownHost(world);
const arenas = arenaBases(world);
console.log(`Loaded TownHost in ${Date.now() - tLoad0}ms. Arenas:`, Object.keys(arenas));

// Start real lobby server
const httpServer = createServer();
const hub = attachLobby(httpServer, { town, arenas, build: 'audit-build-1' });
await new Promise((r) => httpServer.listen(0, '127.0.0.1', r));
const serverPort = httpServer.address().port;
const upstreamUrl = `ws://127.0.0.1:${serverPort}/ws`;

// Start fault proxy
const proxy = new FaultProxy(upstreamUrl);
await proxy.listen();
console.log(`Lobby server at ${upstreamUrl}, FaultProxy on port ${proxy.port}`);

const spawn = { x: world.spawn?.x ?? 0, y: world.terrain.heightAt(world.spawn?.x ?? 0, world.spawn?.z ?? 0), z: world.spawn?.z ?? 0 };
console.log(`World spawn:`, spawn);

const clients = [];
function makeClient(slot, name, token = `tok-${slot}-12345678`) {
  const c = new LobbyClient(proxy.urlFor(slot), token, () => name, { retryMs: 120, maxRetryMs: 500, build: 'audit-build-1' });
  c.connect();
  clients.push(c);
  return c;
}

try {
  // Connect 4 real LobbyClients
  const c1 = makeClient('c1', 'HostAlice');
  const c2 = makeClient('c2', 'GuestBob');
  const c3 = makeClient('c3', 'GuestCara');
  const c4 = makeClient('c4', 'GuestDan');
  await waitUntil(() => clients.every((c) => c.status === 'open'), 4000, '4 clients open');
  console.log('4 clients connected:', clients.map((c) => `${c.id}(host=${c.host})`).join(', '));

  // Seed initial poses so TownHost spawns NPCs
  for (let i = 0; i < 4; i++) {
    clients[i].sendPose(footPose(spawn.x + i * 5, spawn.y, spawn.z));
  }
  await waitUntil(() => clients.every((c) => c.sharedTown), 4000, 'sharedTown active');
  console.log(`TownHost spawned: cars=${town.systems.traffic.cars.length}, people=${town.systems.traffic.people.length}`);

  // ==========================================================================
  // TEST 1: QUANTITATIVE BANDWIDTH & MESSAGE RATE TELEMETRY (4 CLIENTS)
  // ==========================================================================
  console.log('\n=== TEST 1: BANDWIDTH & MESSAGE RATE TELEMETRY (4 clients, 3s each) ===');

  async function measureScenario(label, durationMs, tickFn) {
    proxy.setNetwork({ rttMs: 0, rttJitterMs: 0 });
    proxy.resetStats();
    const t0 = Date.now();
    let step = 0;
    const iv = setInterval(() => {
      step++;
      tickFn(step, (Date.now() - t0) / 1000);
    }, 1000 / 15);
    await sleep(durationMs);
    clearInterval(iv);
    await sleep(100);
    const secs = (Date.now() - t0) / 1000;
    const rows = ['c1', 'c2', 'c3', 'c4'].map((s) => proxy.stats.get(s));
    const avgTxBps = rows.reduce((a, r) => a + r.c2sBytes, 0) / rows.length / secs;
    const avgRxBps = rows.reduce((a, r) => a + r.s2cBytes, 0) / rows.length / secs;
    const avgTxMps = rows.reduce((a, r) => a + r.c2sMsgs, 0) / rows.length / secs;
    const avgRxMps = rows.reduce((a, r) => a + r.s2cMsgs, 0) / rows.length / secs;
    const s2cBreakdown = {};
    for (const r of rows) for (const [k, v] of Object.entries(r.byTypeS2C)) s2cBreakdown[k] = (s2cBreakdown[k] ?? 0) + v / rows.length / secs;
    const c2sBreakdown = {};
    for (const r of rows) for (const [k, v] of Object.entries(r.byTypeC2S)) c2sBreakdown[k] = (c2sBreakdown[k] ?? 0) + v / rows.length / secs;
    console.log(
      `[${label}] per-client TX: ${avgTxBps.toFixed(0)} B/s (${avgTxMps.toFixed(1)} msg/s) | RX: ${avgRxBps.toFixed(0)} B/s (${avgRxMps.toFixed(1)} msg/s) | total S2C (4 clients): ${(avgRxBps * 4).toFixed(0)} B/s`,
    );
    console.log(`   RX breakdown (B/s/client):`, Object.fromEntries(Object.entries(s2cBreakdown).map(([k, v]) => [k, Math.round(v)])));
    console.log(`   TX breakdown (B/s/client):`, Object.fromEntries(Object.entries(c2sBreakdown).map(([k, v]) => [k, Math.round(v)])));
  }

  // 1A: Idle (standing in town, shared town active)
  await measureScenario('IDLE_SHARED_TOWN', 3000, () => {
    for (let i = 0; i < 4; i++) clients[i].sendPose(footPose(spawn.x + i * 5, spawn.y, spawn.z));
  });

  // 1B: Driving (4 cars at 30 m/s in downtown)
  await measureScenario('DRIVING_30MPS', 3000, (_step, t) => {
    for (let i = 0; i < 4; i++) {
      clients[i].sendPose(ridePose(spawn.x + i * 12, spawn.y, spawn.z - t * 30, 0, 30, { vid: `car-${i}`, ow: 1, th: 0.85, dn: 2 }));
    }
  });

  // 1C: Combat (firing weapons, blasts, rockets, escorts, town hits)
  // Start a deathmatch first for realistic PvP hits too!
  c1.send({ t: 'mode', mode: 'deathmatch' });
  await sleep(50);
  for (const c of clients) c.send({ t: 'ready', ready: true });
  await sleep(50);
  c1.send({ t: 'start' });
  await waitUntil(() => c1.view?.playing && c1.view?.match, 2000, 'deathmatch started');

  await measureScenario('COMBAT_MATCH', 3000, (step, t) => {
    for (let i = 0; i < 4; i++) {
      const target = clients[(i + 1) % 4].id;
      const fx = [
        { k: 'shot', w: 'rifle', f: [spawn.x + i * 5, spawn.y + 1.5, spawn.z], t: [spawn.x + ((i + 1) % 4) * 5, spawn.y + 1.5, spawn.z], h: 'player' },
        { k: 'shot', w: 'rifle', f: [spawn.x + i * 5, spawn.y + 1.5, spawn.z], t: [spawn.x + 20, spawn.y + 1.5, spawn.z], h: 'world' },
      ];
      if (step % 5 === 0) fx.push({ k: 'blast', at: [spawn.x + i * 10, spawn.y, spawn.z + 5] });
      const rockets = [{ position: { x: spawn.x + t * 20, y: spawn.y + 2, z: spawn.z }, velocity: { x: 40, y: 0, z: 0 } }];
      const escorts = [ridePose(spawn.x + i * 15, spawn.y, spawn.z + 15, 0, 18, { model: 'cruiser', vid: `cop-${i}`, siren: true })];
      clients[i].pvp(target, 10, [2, 0], 'rifle');
      clients[i].townEvent({ k: 'alarm', x: spawn.x + i * 5, z: spawn.z, r: 60 });
      clients[i].sendPose(footPose(spawn.x + i * 5, spawn.y, spawn.z, t, { w: 'rifle', ad: 1 }), { fx, rockets, escorts });
    }
  });

  // End deathmatch
  c1.send({ t: 'end' });
  await waitUntil(() => !c1.view?.playing, 2000, 'match ended');

  // 1D: Full Town Sync (spread across map: downtown, airfield, school, bridge)
  const spots = [
    { x: spawn.x, z: spawn.z },
    { x: arenas.airfield?.red.x ?? 800, z: arenas.airfield?.red.z ?? 500 },
    { x: arenas.school?.red.x ?? -500, z: arenas.school?.red.z ?? 600 },
    { x: spawn.x + 150, z: spawn.z - 150 },
  ];
  // Measure single snapshot JSON size directly from TownHost too
  for (let i = 0; i < 4; i++) clients[i].sendPose(footPose(spots[i].x, world.terrain.heightAt(spots[i].x, spots[i].z), spots[i].z));
  await sleep(300);
  const snapSizes = clients.map((c) => {
    const s = town.snapshot(c.id);
    return s ? { id: c.id, bytes: JSON.stringify({ t: 'town', time: Date.now() / 1000, s }).length, cars: s.cars.length, people: s.people.length, animals: s.animals.length, officers: s.officers.length } : null;
  });
  console.log('Single TownSnapshot sizes:', snapSizes);

  await measureScenario('FULL_TOWN_SPREAD', 3000, (_step, t) => {
    for (let i = 0; i < 4; i++) {
      const sp = spots[i];
      const y = world.terrain.heightAt(sp.x, sp.z);
      clients[i].sendPose(footPose(sp.x + Math.sin(t) * 3, y, sp.z + Math.cos(t) * 3, t));
    }
  });

  // ==========================================================================
  // TEST 2: POSITIONAL DIVERGENCE & SNAP UNDER 0ms, 80ms±40ms, 250ms±40ms, STALL
  // ==========================================================================
  console.log('\n=== TEST 2: POSITIONAL DIVERGENCE & VISUAL SNAP (30 m/s driving) ===');

  async function measureDivergence(label, { rttMs, rttJitterMs, stallAtMs = 0, stallDurMs = 0 }) {
    proxy.setNetwork({ rttMs, rttJitterMs });
    // Let clock settle for 600ms
    const speed = 30; // m/s (108 km/h)
    const z0 = spawn.z;
    const tStart = performance.now();
    let stallFired = false;
    const divs = [];
    const snaps = [];
    let prevSampledZ = null;
    let frozenFrames = 0;
    let maxFrozenFrames = 0;

    const sendIv = setInterval(() => {
      const elapsed = (performance.now() - tStart) / 1000;
      const z = z0 - elapsed * speed;
      c1.sendPose(ridePose(spawn.x, spawn.y, z, 0, speed));
      // Keep c2 alive
      c2.sendPose(footPose(spawn.x + 10, spawn.y, z0));
    }, 1000 / 15);

    await sleep(600); // warm up PoseTrack & ServerClock
    const tMeasure = performance.now();
    const sampleIv = setInterval(() => {
      const nowMs = performance.now();
      if (stallDurMs > 0 && !stallFired && nowMs - tMeasure >= stallAtMs) {
        stallFired = true;
        proxy.triggerStall(stallDurMs);
      }
      const elapsed = (nowMs - tStart) / 1000;
      const trueZ = z0 - elapsed * speed;
      const track = c2.tracks.get(c1.id);
      const sampled = track?.sample(c2.drawTime());
      if (sampled) {
        const div = Math.abs(sampled.z - trueZ);
        divs.push(div);
        if (prevSampledZ !== null) {
          const stepDist = Math.abs(sampled.z - prevSampledZ);
          snaps.push(stepDist);
          if (stepDist < 0.01) {
            frozenFrames++;
            if (frozenFrames > maxFrozenFrames) maxFrozenFrames = frozenFrames;
          } else {
            frozenFrames = 0;
          }
        }
        prevSampledZ = sampled.z;
      }
    }, 1000 / 60);

    await sleep(3000);
    clearInterval(sendIv);
    clearInterval(sampleIv);
    proxy.setNetwork({ rttMs: 0, rttJitterMs: 0 });
    await sleep(200);

    divs.sort((a, b) => a - b);
    snaps.sort((a, b) => a - b);
    const mean = divs.reduce((a, b) => a + b, 0) / (divs.length || 1);
    const p95 = divs[Math.floor(divs.length * 0.95)] ?? 0;
    const max = divs[divs.length - 1] ?? 0;
    const maxSnap = snaps[snaps.length - 1] ?? 0;
    const expectedFrameStep = speed / 60; // 0.5m per 60Hz frame
    console.log(
      `[${label}] samples=${divs.length} | meanDiv=${mean.toFixed(2)}m | p95Div=${p95.toFixed(2)}m | maxDiv=${max.toFixed(2)}m | maxFrameSnap=${maxSnap.toFixed(2)}m (ideal ${expectedFrameStep.toFixed(2)}m) | maxFrozenFrames=${maxFrozenFrames} (${(maxFrozenFrames * 16.67).toFixed(0)}ms)`,
    );
  }

  await measureDivergence('RTT_0ms', { rttMs: 0, rttJitterMs: 0 });
  await measureDivergence('RTT_80ms_JITTER_40ms', { rttMs: 80, rttJitterMs: 40 });
  await measureDivergence('RTT_250ms_JITTER_40ms', { rttMs: 250, rttJitterMs: 40 });
  await measureDivergence('RTT_80ms_STALL_1200ms', { rttMs: 80, rttJitterMs: 20, stallAtMs: 800, stallDurMs: 1200 });

  // ==========================================================================
  // TEST 3: RECONNECTION STATE RECOVERY & MEMORY / PLOWED DUPLICATION
  // ==========================================================================
  console.log('\n=== TEST 3: RECONNECTION STATE RECOVERY & CLEANUP ===');
  proxy.setNetwork({ rttMs: 0, rttJitterMs: 0 });
  // c1 sends 10 batches of 40 plow strokes (400 total) near its pose
  c1.sendPose(footPose(spawn.x, spawn.y, spawn.z));
  await sleep(50);
  for (let b = 0; b < 10; b++) {
    const list = Array.from({ length: 40 }, (_, i) => [spawn.x + (i % 10), spawn.z + b, spawn.x + (i % 10) + 1, spawn.z + b + 1, 14]);
    c1.send({ t: 'plow', list });
  }
  await waitUntil(() => c2.plowed.length >= 400, 3000, 'c2 received 400 plowed strokes');
  const plowedBefore = c2.plowed.length;
  const tracksBefore = [...c2.tracks.keys()];
  const townNewestBefore = c2.town.newest;

  // Abruptly drop c2, and while c2 is offline, c4 leaves permanently!
  proxy.abruptDrop('c2');
  await waitUntil(() => c2.status !== 'open', 2000, 'c2 dropped');
  const c4Id = c4.id;
  c4.leave();
  await waitUntil(() => !c1.view?.players.some((p) => p.id === c4Id), 2000, 'c4 left');

  // Wait for c2 to auto-reconnect
  await waitUntil(() => c2.status === 'open', 4000, 'c2 reconnected');
  await sleep(300);
  c2.sendPose(footPose(spawn.x + 5, spawn.y, spawn.z));
  await sleep(300);

  console.log(`Reconnection results for c2:`);
  console.log(`  plowed.length: before=${plowedBefore}, after reconnect=${c2.plowed.length} (BUG if doubled!)`);
  console.log(`  c4 (${c4Id}) left while c2 offline -> in c2.view.players=${c2.view?.players.some((p) => p.id === c4Id)}, STILL in c2.tracks=${c2.tracks.has(c4Id)} (BUG if true!)`);
  console.log(`  c2.sharedTown recovered=${c2.sharedTown}, town.newest advanced=${c2.town.newest > townNewestBefore}`);

  // ==========================================================================
  // TEST 4: CONCURRENCY & AUTHORITY RACE TESTS
  // ==========================================================================
  console.log('\n=== TEST 4: CONCURRENCY & AUTHORITY RACE TESTS ===');

  // Race 4A: Concurrent town-vehicle claim under 80ms RTT
  proxy.setNetwork({ rttMs: 80, rttJitterMs: 10 });
  const sharedVid = 'apache-1';
  c1.sendPose(ridePose(100, 20, 100, 0, 10, { model: 'apache', vid: sharedVid }));
  await sleep(15); // within 1 RTT!
  c2.sendPose(ridePose(105, 20, 105, 1, 12, { model: 'apache', vid: sharedVid }));
  await sleep(250);
  const vRecord = hub.lobby.view().vehicles.find((v) => v.id === sharedVid);
  const c1SeesC2InSameVid = c1.tracks.get(c2.id)?.sample(c1.serverNow())?.vid === sharedVid;
  console.log(`[RACE_VEHICLE_CLAIM] server owner=${vRecord?.by}, c1 ALSO received c2 driving same vid=${c1SeesC2InSameVid} (DUAL-DRIVER CLONE!)`);
  // Now c1 exits while c2 keeps sending poses for sharedVid -> watch c2 hijack it!
  c1.sendPose(footPose(100, 20, 100));
  await sleep(120);
  c2.sendPose(ridePose(350, 40, 350, 1, 25, { model: 'apache', vid: sharedVid }));
  await sleep(250);
  const vRecordAfter = hub.lobby.view().vehicles.find((v) => v.id === sharedVid);
  console.log(`[RACE_VEHICLE_CLAIM] after c1 exits, server owner silently flipped to=${vRecordAfter?.by}`);
  c2.sendPose(footPose(350, 40, 350));
  await sleep(150);

  // Race 4B: Concurrent NPC carjack 'take' race
  proxy.setNetwork({ rttMs: 0, rttJitterMs: 0 });
  const npcCar = town.systems.traffic.cars[0];
  let c1Took = 'pending', c2Took = 'pending';
  c1.onTook = (_id, car) => { c1Took = car; };
  c2.onTook = (_id, car) => { c2Took = car; };
  // Position both right next to npcCar
  c1.sendPose(footPose(npcCar.x + 1, npcCar.y, npcCar.z));
  c2.sendPose(footPose(npcCar.x - 1, npcCar.y, npcCar.z));
  await sleep(100);
  c1.townEvent({ k: 'take', id: npcCar.id, why: 'carjack' });
  c2.townEvent({ k: 'take', id: npcCar.id, why: 'carjack' });
  c1.sendPose(footPose(npcCar.x + 1, npcCar.y, npcCar.z));
  c2.sendPose(footPose(npcCar.x - 1, npcCar.y, npcCar.z));
  await waitUntil(() => c1Took !== 'pending' && c2Took !== 'pending', 2000, 'both took replies');
  console.log(`[RACE_NPC_CARJACK] carId=${npcCar.id} | c1 took=${Boolean(c1Took)} | c2 took=${Boolean(c2Took)} (and SharedTown.took is empty no-op => loser keeps cloned car!)`);

  // Race 4C: Deathmatch `down` spam & `hit` abuse (200 dmg fists + hitting downed player)
  c1.send({ t: 'mode', mode: 'deathmatch' });
  await sleep(50);
  for (const c of [c1, c2, c3]) c.send({ t: 'ready', ready: true });
  await sleep(50);
  c1.send({ t: 'start' });
  await waitUntil(() => c1.view?.playing && c1.view?.match, 2000, 'dm2 started');
  // Place c1 and c2 next to each other
  c1.sendPose(footPose(spawn.x, spawn.y, spawn.z));
  c2.sendPose(footPose(spawn.x + 1, spawn.y, spawn.z));
  await sleep(100);
  let c2ShotsReceived = 0;
  c2.onEffects = (list) => {
    for (const e of list) if (e.k === 'shot') c2ShotsReceived++;
  };
  // c2 sends 15 `down` messages in 50ms -> check if c1 instantly scores 15 & wins!
  for (let i = 0; i < 15; i++) c2.send({ t: 'down', by: c1.id });
  // Meanwhile c1 sends 10 x 200-dmg fist hits on ALREADY-DOWNED c2!
  for (let i = 0; i < 10; i++) c1.send({ t: 'hit', to: c2.id, on: 'player', n: 200, push: [50, 50], w: 'fists' });
  await sleep(700); // wait for 500ms matchClock tick
  console.log(`[RACE_MATCH_ABUSE] c1 score after 15 rapid 'down' msgs=${hub.lobby.view().match?.score?.[c1.id]} | match over="${hub.lobby.view().match?.over?.text}" | 200-dmg fist hits forwarded to downed c2=${c2ShotsReceived}/10`);
  c1.send({ t: 'end' });
  await waitUntil(() => !c1.view?.playing, 2000, 'dm2 ended');

  // Race 4D: Non-host guest wipes Co-op Story & corrupts run counter beyond parseParty limit
  c1.send({ t: 'mode', mode: 'coop' });
  await sleep(50);
  for (const c of [c1, c2, c3]) c.send({ t: 'ready', ready: true });
  await sleep(50);
  c1.send({ t: 'start' });
  await waitUntil(() => c1.view?.playing && c1.view?.mode === 'coop', 2000, 'coop started');
  // Legitimately advance to 'nest'
  c1.send({ t: 'story', p: { step: 'nest', sightings: [0, 1, 2], items: { goo: 3, firstAid: 0 }, acorns: [1, 2, 3], found: ['depot'] } });
  await waitUntil(() => hub.lobby.partyProgress()?.step === 'nest', 2000, 'story at nest');
  // Non-host guest c2 sends run: 1_000_000 with step: 'meet'
  c2.send({ t: 'story', p: { step: 'meet', run: 1_000_000, sightings: [], items: { goo: 0, firstAid: 0 }, acorns: [], found: [] } });
  await sleep(150);
  const afterGuestWipe = hub.lobby.partyProgress();
  // Now host calls restartStory
  c1.send({ t: 'restart' });
  await sleep(150);
  const afterHostRestart = hub.lobby.partySave();
  const reloadable = parseParty(JSON.parse(JSON.stringify(afterHostRestart))) !== null;
  console.log(`[RACE_COOP_STORY_WIPE] non-host guest wiped step 'nest' -> '${afterGuestWipe?.step}' (acorns=${afterGuestWipe?.acorns.length}, run=${afterGuestWipe?.run}) | after host restart: run=${afterHostRestart.run}, parseParty(save) valid=${reloadable}`);

  // ==========================================================================
  // TEST 5: FUZZING & SECURITY / DoS AUDIT (SERVER + CLIENT PARSERS)
  // ==========================================================================
  console.log('\n=== TEST 5: FUZZING & SECURITY / DoS TESTS ===');

  // 5A: Fuzz lobby-server.ts with malformed/edge frames
  const fuzzWs = new WsClient(upstreamUrl);
  await new Promise((r) => fuzzWs.on('open', r));
  fuzzWs.send(JSON.stringify({ t: 'hello', token: 'fuzz-token-12345', name: 'Fuzzer' }));
  await sleep(80);

  const fuzzPayloads = [
    'not-json{{{',
    'null',
    '[]',
    '12345',
    JSON.stringify({ t: 'pose', p: null }),
    JSON.stringify({ t: 'pose', p: { k: 'foot', x: 1e308, y: 0, z: 0, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null } }),
    JSON.stringify({ t: 'look', look: { __proto__: { polluted: true }, constructor: 'x', ok: 'fine' } }),
    JSON.stringify({ t: 'chat', text: 'A'.repeat(2000) }),
    JSON.stringify({ t: 'hit', to: c1.id, on: 'player', n: -5, push: [0, 0], w: 'pistol' }),
    JSON.stringify({ t: 'hit', to: c1.id, on: 'vehicle', vid: 'car-0', n: 1000, push: [50, 50] }),
    JSON.stringify({ t: 'town', list: [{ k: 'hit', on: 'person', id: 1, dmg: 9999, push: [100, 100], at: [0, 0, 0], melee: false }] }),
    JSON.stringify({ t: 'ask', name: 'bo:stage', value: 'done' }),
    JSON.stringify({ t: 'goo', id: -1 }),
    JSON.stringify({ t: 'wreck', vid: 'car-0', cd: -10 }),
    JSON.stringify({ t: 'dusk', why: 'trick', where: 'X'.repeat(500) }),
    JSON.stringify({ t: 'plow', list: [[0, 0, 1, 1, 14]] }),
    JSON.stringify({ t: 'story', p: { step: 'over', sightings: [0, 1, 2], items: { goo: 999, firstAid: 0 }, acorns: [1], found: ['x'] } }),
  ];
  let fuzzClosed = false;
  fuzzWs.on('close', () => { fuzzClosed = true; });
  for (const p of fuzzPayloads) fuzzWs.send(p);
  fuzzWs.send(Buffer.from([0xde, 0xad, 0xbe, 0xef]), { binary: true });
  await sleep(150);
  const protoPolluted = ({}).polluted === true;
  console.log(`[FUZZ_SERVER] sent ${fuzzPayloads.length} crafted + 1 binary frame | server alive=${hub.lobby.view().players.length > 0} | fuzzWs closed=${fuzzClosed} | protoPolluted=${protoPolluted}`);

  // Oversized frame test (> 4096 B)
  let bigCloseCode = null;
  const bigWs = new WsClient(upstreamUrl);
  await new Promise((r) => bigWs.on('open', r));
  bigWs.on('close', (code) => { bigCloseCode = code; });
  bigWs.send(JSON.stringify({ t: 'chat', text: 'X'.repeat(5000) }));
  await waitUntil(() => bigCloseCode !== null, 2000, 'oversized ws close');
  console.log(`[FUZZ_OVERSIZED] 5024-byte frame closed socket with code=${bigCloseCode} (maxPayload=${serverRules.maxMessage})`);

  // 5B: Unseated Connection Exhaustion Test (no max connections, no hello timeout)
  const unseated = [];
  for (let i = 0; i < 150; i++) {
    const ws = new WsClient(upstreamUrl);
    unseated.push(ws);
  }
  await Promise.all(unseated.map((ws) => new Promise((r) => ws.on('open', r))));
  await sleep(200);
  const openUnseated = unseated.filter((w) => w.readyState === 1).length;
  console.log(`[DOS_UNSEATED] opened 150 unauthenticated/unseated sockets (never sending hello): ${openUnseated}/150 accepted & held open indefinitely!`);
  for (const ws of unseated) ws.terminate();
  await sleep(100);

  // 5C: Vehicle Records Poisoning (fill all 200 vehicleRecords with fake vids)
  for (let i = 0; i < 200; i++) {
    hub.lobby.record(`poison-${i}`, { cd: 0, bt: 1 }, Date.now() / 1000);
  }
  const vehiclesCount = hub.lobby.view().vehicles.length;
  const legitRecorded = hub.lobby.record('real-town-car-99', { cd: 10 }, Date.now() / 1000);
  const viewBytes = JSON.stringify({ t: 'view', view: hub.lobby.view() }).length;
  console.log(`[DOS_VEHICLE_POISON] vehicles.length=${vehiclesCount}, legit town vehicle record() accepted=${legitRecorded}, single LobbyView size=${viewBytes} bytes!`);

  // 5D: share() Broadcast Storm (1 client toggles ready 50x in 1s => 50 * N * 12KB broadcasts!)
  proxy.resetStats();
  for (let i = 0; i < 50; i++) c3.send({ t: 'ready', ready: i % 2 === 0 });
  await sleep(300);
  const c1StormRx = proxy.stats.get('c1').s2cBytes;
  const c1StormMsgs = proxy.stats.get('c1').s2cMsgs;
  console.log(`[DOS_SHARE_STORM] 50 ready toggles by c3 => c1 received ${c1StormRx} bytes (${c1StormMsgs} msgs) in 300ms (amplification ${(c1StormRx / (50 * 28)).toFixed(1)}x per victim!)`);

  // 5E: Rapid JSON flood CPU test (1000 x 3.8KB messages in 100ms — parseClientMessage runs BEFORE rate limit!)
  const floodPayload = JSON.stringify({ t: 'chat', text: 'A'.repeat(3800) });
  const tFlood0 = performance.now();
  for (let i = 0; i < 1000; i++) fuzzWs.send(floodPayload);
  await sleep(250);
  const tFloodMs = performance.now() - tFlood0;
  console.log(`[DOS_PARSE_BEFORE_RATELIMIT] sent 1000 x ${floodPayload.length}B frames in 250ms (${tFloodMs.toFixed(0)}ms); fuzzWs still open=${fuzzWs.readyState === 1}`);
  fuzzWs.terminate();

  // 5F: Fuzz LobbyClient parser with malformed ServerMessage frames!
  const clientCrashes = [];
  const badServerFrames = [
    'null',
    JSON.stringify({ t: 'welcome', id: 'p1', view: {}, chat: null }),
    JSON.stringify({ t: 'poses', time: 1, list: null }),
    JSON.stringify({ t: 'plowed', list: null }),
    JSON.stringify({ t: 'sky', sky: null }),
    JSON.stringify({ t: 'view', view: null }),
  ];
  for (const frame of badServerFrames) {
    try {
      c3['receive'](JSON.parse(frame));
    } catch (err) {
      clientCrashes.push(`${frame.slice(0, 35)}... => ${err.name}: ${err.message}`);
    }
  }
  console.log(`[FUZZ_CLIENT] ${clientCrashes.length}/${badServerFrames.length} malformed ServerMessages threw uncaught exceptions in LobbyClient.receive:`);
  for (const cr of clientCrashes) console.log(`   - ${cr}`);
} finally {
  for (const c of clients) c.close();
  proxy.close();
  hub.close();
  httpServer.close();
}
