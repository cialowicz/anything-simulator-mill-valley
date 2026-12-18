// Shared by the local simulation and the LAN host (spec 76).
import { V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import type { Dinosaurs } from './dinosaurs';
import { impactRadius, isPlayDino, playDinos, snout, type DinoAction, type PlayDino } from './play-dino';
import type { Target } from './simulation';
import type { Town, TownPlayer } from './town';

type Point = { x: number; y: number; z: number };
export type DinoThreat = Point & { species: PlayDino };

export function dinosaurThreats(players: TownPlayer[], ...herds: (Dinosaurs | null | undefined)[]) {
  const threats: DinoThreat[] = [];
  for (const p of players) if (p.dino && !p.helpless) threats.push({ x: p.x, y: p.y, z: p.z, species: p.dino });
  for (const herd of herds) {
    if (!herd) continue;
    for (const d of herd.dinos) {
      if (d.state === 'asleep' || !isPlayDino(d.species)) continue;
      // Skip distant islands before testing individual townspeople.
      if (players.some(p => Math.abs(p.x - d.x) < 700 && Math.abs(p.z - d.z) < 700))
        threats.push({ x: d.x, y: d.y, z: d.z, species: d.species });
    }
  }
  return threats;
}

function clear(world: PhysicsWorld, a: Point, b: Point, spacing: number) {
  const n = Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / spacing);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    const y = a.y + (b.y - a.y) * t;
    if (world.solid(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, spacing / 2, y + 0.45, y + 1.1)) return false;
  }
  return true;
}

export function visibleDino(town: Town, observer: Point) {
  let nearest: DinoThreat | undefined;
  let best = Infinity;
  if (town.dinoThreats) for (const d of town.dinoThreats) {
    const range = Math.max(15, playDinos[d.species].roar);
    const distance = (observer.x - d.x) ** 2 + (observer.z - d.z) ** 2;
    if (distance > range * range || distance >= best || Math.abs(observer.y - d.y) > 8) continue;
    if (!clear(town.world, observer, d, 1)) continue;
    best = distance;
    nearest = d;
  }
  return nearest;
}

type Victims = { targets?(x: number, z: number, range: number): Target[] };
/** The jaw catches just one body. A stomp lands once, even when the button stays down. */
export function dinoStrike(a: DinoAction, systems: (Victims | null | undefined)[], world?: PhysicsWorld) {
  const bite = a.move === 'chomp';
  if (!bite && a.move !== 'stomp' && a.move !== 'rear') return;
  const radius = bite ? playDinos[a.species].snout + 1.5 : impactRadius(a);
  const tip = snout(a);
  const strength = playDinos[a.species].stomp;
  const damage = bite ? 20 + 10 * strength : 12 * radius;
  function hit(t: Target) {
    const d = Math.hypot(t.x - a.x, t.z - a.z);
    const push = Math.min(16, 4 + strength * 1.5);
    const x = d ? (t.x - a.x) / d : -Math.sin(a.yaw);
    const z = d ? (t.z - a.z) / d : -Math.cos(a.yaw);
    t.hit(damage, { x: x * push, z: z * push }, new V3(t.x, Math.min(t.y1, t.y0 + 0.9), t.z), true);
  }
  let nearest: Target | undefined;
  let best = Infinity;
  // A wild dinosaur has several target volumes along the same body.
  const struck = new Set<string>();
  for (const system of systems) for (const t of system?.targets?.(a.x, a.z, radius) ?? []) {
    if (t.kind === 'vehicle' || t.kind === 'car' || t.y0 > a.y + 1.5 || t.y1 < a.y - 0.5) continue;
    const x = t.x - a.x, z = t.z - a.z;
    if (Math.hypot(x, z) > radius) continue;
    if (bite) {
      const ahead = -x * Math.sin(a.yaw) - z * Math.cos(a.yaw);
      if (ahead <= 0 || Math.abs(x * Math.cos(a.yaw) - z * Math.sin(a.yaw)) > 0.65 + t.radius + strength * 0.1) continue;
    }
    if (world && !clear(world, a, { x: t.x, y: t.y0, z: t.z }, 0.25)) continue;
    if (!bite) {
      if (t.ref) {
        const key = t.ref.on + ':' + t.ref.id;
        if (struck.has(key)) continue;
        struck.add(key);
      }
      hit(t);
    }
    else {
      const dist = Math.hypot(t.x - tip.x, t.z - tip.z);
      if (dist < best) {
        best = dist;
        nearest = t;
      }
    }
  }
  if (nearest) hit(nearest);
}
