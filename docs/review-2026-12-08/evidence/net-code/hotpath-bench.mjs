import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { terrainLayout, unpackTerrain } from '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley/src/world/map-pack.ts';

const ROOT = '/Users/mcialowicz/Documents/Programming/anything-simulator-mill-valley';
const { createServer: createVite } = await import(ROOT + '/node_modules/vite/dist/node/index.js');

const loader = await createVite({
  root: ROOT,
  configFile: ROOT + '/vite.config.ts',
  server: { middlewareMode: true, hmr: false, watch: null },
  appType: 'custom',
  logLevel: 'error',
});

const { TownHost, mapFrom } = await loader.ssrLoadModule('/src/net/town-host.ts');
const { Simulation } = await loader.ssrLoadModule('/src/gameplay/simulation.ts');
const { millValleyLayout } = await loader.ssrLoadModule('/src/gameplay/fleet.ts');
const { Forest } = await loader.ssrLoadModule('/src/world/trees.ts');
const { ParkObstacles, layOutParks } = await loader.ssrLoadModule('/src/world/parks.ts');
const { townSystems } = await loader.ssrLoadModule('/src/gameplay/town-setup.ts');
const { parkedCars } = await loader.ssrLoadModule('/src/gameplay/parked.ts');
await loader.close();

const mapBase = ROOT + '/dist/data/mill-valley';
const json = JSON.parse(readFileSync(mapBase + '.json', 'utf8'));
const binary = unpackTerrain(gunzipSync(readFileSync(mapBase + '.pack.bin')), terrainLayout(json));
const world = mapFrom(json, binary.buffer.slice(binary.byteOffset, binary.byteOffset + binary.byteLength));

const forest = new Forest(world);
const parks = layOutParks(world);
const parkSolid = new ParkObstacles(parks, (x, z) => world.terrain.heightAt(x, z));
world.obstacles = (x, z, r) => [...forest.trunks(x, z, r), ...parkSolid.near(x, z, r)];

const layout = millValleyLayout(world, forest);
const sim = new Simulation(world, layout);
sim.parked = parkedCars(world, { plants: forest, keepClear: [] });
const town = townSystems(world, {
  cars: 80, // High/Ultra density
  people: 80,
  benches: parks.pieces.filter((p) => p.kind === 'bench').map(({ x, z, yaw }) => ({ x, z, yaw })),
  night: () => false,
  crowd: () => false,
});
sim.npcs = town.traffic;
sim.wildlife = town.wildlife;
sim.monsters = town.monsters;
sim.police = town.police;
sim.dinos = town.dinos ?? undefined;
sim.baldHill = town.baldHill ?? undefined;
town.traffic.spawnAll(sim.active, 25, 700);
town.wildlife.spawnAll(sim.active);
town.monsters.spawnAll(sim.active);

// Unpause and enter a vehicle or walk!
sim.resume();
// Warm up 60 frames
const emptyKeys = new Set();
const driveKeys = new Set(['KeyW']);
for (let i = 0; i < 60; i++) sim.step(1 / 60, emptyKeys);

// Measure 300 frames of Simulation.step (including Traffic.step, vehicle physics, parked car waking)
const simTimes = [];
const trafficTimes = [];
const origTrafficStep = town.traffic.step.bind(town.traffic);
town.traffic.step = (dt, t) => {
  const s0 = performance.now();
  origTrafficStep(dt, t);
  trafficTimes.push(performance.now() - s0);
};

// Track raw heap allocation (young gen churn) using v8 heap stats if available
const v8 = await import('node:v8');
const h0 = v8.getHeapStatistics();
const mem0 = process.memoryUsage().heapUsed;
let allocBytesAccum = 0;
let prevHeap = mem0;

for (let i = 0; i < 300; i++) {
  const t0 = performance.now();
  sim.step(1 / 60, i % 2 ? driveKeys : emptyKeys);
  simTimes.push(performance.now() - t0);
  const cur = process.memoryUsage().heapUsed;
  if (cur > prevHeap) allocBytesAccum += cur - prevHeap;
  prevHeap = cur;
}

const stats = (arr) => {
  const s = [...arr].sort((a, b) => a - b);
  const mean = s.reduce((a, b) => a + b, 0) / s.length;
  return {
    mean: mean.toFixed(3),
    p95: s[Math.floor(s.length * 0.95)].toFixed(3),
    max: s[s.length - 1].toFixed(3),
  };
};

console.log(`=== SINGLE-PLAYER HOT-PATH BENCH (300 frames @ 60Hz, vehicles=${sim.vehicles.length}, npcCars=${town.traffic.cars.length}, people=${town.traffic.people.length}) ===`);
console.log('Simulation.step (ms/frame):', stats(simTimes));
console.log('  of which Traffic.step (ms/frame):', stats(trafficTimes));
console.log(`Observed positive heapUsed churn over 300 frames (5s): ${(allocBytesAccum / 1024 / 1024).toFixed(2)} MB (~${(allocBytesAccum / 300 / 1024).toFixed(1)} KB/frame, ~${(allocBytesAccum / 5 / 1024 / 1024).toFixed(2)} MB/s)`);

// Also benchmark TownHost.step + 12-player TownHost.snapshot serialization on the server!
const host = new TownHost(world);
for (let i = 0; i < 12; i++) {
  host.pose(`p${i + 1}`, { k: 'foot', x: (i % 4) * 15, y: 20, z: Math.floor(i / 4) * 15, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null }, 100);
}
for (let i = 0; i < 30; i++) host.step(1 / 30, 100 + i / 30);

const hostStepTimes = [];
const snapPackTimes = [];
const snapJsonTimes = [];
let snapTotalBytes = 0;

for (let i = 0; i < 90; i++) {
  const now = 101 + i / 30;
  for (let p = 0; p < 12; p++) {
    host.pose(`p${p + 1}`, { k: 'foot', x: (p % 4) * 15, y: 20, z: Math.floor(p / 4) * 15, yaw: 0, fw: 0, sd: 0, vy: 0, air: false, swim: false, dive: false, fall: 0, open: 0, w: null, pitch: 0, tq: null }, now);
  }
  const s0 = performance.now();
  host.step(1 / 30, now);
  hostStepTimes.push(performance.now() - s0);
  if (i % 3 === 0) {
    // 10 Hz snapshot for 12 players
    const p0 = performance.now();
    const snaps = [];
    for (let p = 0; p < 12; p++) snaps.push(host.snapshot(`p${p + 1}`));
    snapPackTimes.push(performance.now() - p0);
    const j0 = performance.now();
    for (const s of snaps) snapTotalBytes += JSON.stringify({ t: 'town', time: now, s }).length;
    snapJsonTimes.push(performance.now() - j0);
  }
}

console.log(`\n=== SERVER TOWNHOST BENCH (12 downtown players, cars=${host.systems.traffic.cars.length}, people=${host.systems.traffic.people.length}) ===`);
console.log('TownHost.step @ 30Hz (ms/step):', stats(hostStepTimes));
console.log('12x TownHost.snapshot() pack @ 10Hz (ms/tick):', stats(snapPackTimes));
console.log('12x JSON.stringify(snapshot) @ 10Hz (ms/tick):', stats(snapJsonTimes));
console.log(`12-player snapshot bandwidth @ 10Hz: ${(snapTotalBytes / 3 / 1024 / 1024).toFixed(2)} MB/s (${(snapTotalBytes / 3 / 12 / 1024).toFixed(1)} KB/s/player)`);
