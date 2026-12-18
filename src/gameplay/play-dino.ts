// Playable land dinosaurs (spec 76). Also imported by the Node protocol parser.
import type { Furniture } from './furniture';
import type { PhysicsWorld } from '../physics/world';
import type { DinoCall } from './dinosaurs';

export const playDinos = {
  rex: { name: 'T. rex', special: 'Hop', hint: 'Hop and land with a boom', roar: 40, stomp: 6, height: 0.65, snout: 5, call: 'roar' },
  raptor: { name: 'Raptor', special: 'Leap', hint: 'Leap over cars and fences', roar: 20, stomp: 2, height: 3, snout: 1.8, call: 'growl' },
  trike: { name: 'Triceratops', special: 'Charge', hint: 'Charge through stop signs', roar: 25, stomp: 5, height: 0, snout: 3.8, call: 'stamp' },
  stego: { name: 'Stegosaurus', special: 'Tail swing', hint: 'Sweep the street behind you', roar: 20, stomp: 5, height: 0, snout: 3.5, call: 'grunt' },
  brachio: { name: 'Brachiosaurus', special: 'Rear up', hint: 'Rear up for a giant stomp', roar: 35, stomp: 8, height: 0, snout: 10, call: 'bellow' },
  parasaur: {
    name: 'Parasaurolophus',
    special: 'Running jump',
    hint: 'Honk and take a running jump',
    roar: 30,
    stomp: 4,
    height: 1.25,
    snout: 3.6,
    call: 'honk',
  },
  compy: { name: 'Compy', special: 'Jump', hint: 'Chirp and spring onto tables', roar: 6, stomp: 1, height: 1.6, snout: 0.6, call: 'chirp' },
} as const satisfies Record<
  string,
  { name: string; special: string; hint: string; roar: number; stomp: number; height: number; snout: number; call: DinoCall['what'] }
>;
export type PlayDino = keyof typeof playDinos;
export const isPlayDino = (v: unknown): v is PlayDino => typeof v === 'string' && Object.hasOwn(playDinos, v);
export type DinoMove = 'roar' | 'chomp' | 'stomp' | 'charge' | 'swing' | 'rear';
export function validMove(species: PlayDino, move: unknown): move is DinoMove {
  return (
    move === 'roar' ||
    move === 'chomp' ||
    move === 'stomp' ||
    (move === 'charge' && species === 'trike') ||
    (move === 'swing' && species === 'stego') ||
    (move === 'rear' && species === 'brachio')
  );
}
type Point = { x: number; y: number; z: number };
export type DinoAt = Point & { yaw: number; species: PlayDino };
export type DinoAction = DinoAt & { move: DinoMove };
export type DinoEffect = DinoAction & { food?: 'sandwich' | 'leaves'; id: number };
export type DinoFrame = { species: PlayDino; move?: DinoMove; since: number; distance: number; speed: number };
type Pedestrian = Point & { startledByDino?: boolean; panic: number; down: number; held: number; threat?: { x: number; z: number }; bench?: { phase: string } | null };
type Bushes = { brush(x: number, z: number, r: number): number };
export const snout = (a: DinoAt) => ({
  x: a.x - Math.sin(a.yaw) * playDinos[a.species].snout,
  z: a.z - Math.cos(a.yaw) * playDinos[a.species].snout,
});

export function impactRadius(a: DinoAction) {
  const d = playDinos[a.species];
  switch (a.move) {
    case 'roar':
      return d.roar;
    case 'stomp':
      return d.stomp;
    case 'swing':
      return 7;
    case 'charge':
      return 3;
    case 'rear':
      return 12;
    case 'chomp':
      return 0;
  }
}
function affected(a: DinoAction, p: Point) {
  const x = p.x - a.x,
    z = p.z - a.z,
    distance = Math.hypot(x, z);
  return distance <= impactRadius(a) && (a.move !== 'swing' || x * Math.sin(a.yaw) + z * Math.cos(a.yaw) >= distance * 0.5 - 1e-8);
}

export function flatten(a: DinoAction, furniture?: Furniture) {
  if (!furniture || a.move === 'roar' || a.move === 'chomp' || (a.move === 'stomp' && playDinos[a.species].stomp < 5)) return;
  for (const pole of furniture.around(a.x, a.z, impactRadius(a) + 1)) {
    if (pole.state !== 'up' || (pole.kind !== 'streetlight' && pole.kind !== 'stopSign') || !affected(a, pole)) continue;
    const x = pole.x - a.x,
      z = pole.z - a.z,
      d = Math.hypot(x, z);
    furniture.knock(pole, d ? x / d : 0, d ? z / d : -1, 20);
  }
}

/** One owner, either the solo simulation or the LAN town. */
export class DinoTown {
  food: (Point & { id: number; life: number })[] = [];
  effects: DinoEffect[] = [];
  private serial = 0;

  step(dt: number) {
    for (const f of this.food) f.life -= dt;
    if (this.food.some((f) => f.life <= 0)) this.food = this.food.filter((f) => f.life > 0);
  }

  bite(a: DinoAt, world?: PhysicsWorld, bushes?: Bushes) {
    const tip = snout(a);
    const clear = (p: { x: number; z: number }) => {
      if (!world) return true;
      const n = Math.ceil(Math.hypot(p.x - a.x, p.z - a.z) / 0.25);
      for (let i = 1; i < n; i++) {
        const x = a.x + ((p.x - a.x) * i) / n,
          z = a.z + ((p.z - a.z) * i) / n;
        const y = world.ground(x, z, a.y + 1).y;
        if (world.solid(x, z, 0.13, y + 0.25, y + 0.8)) return false;
      }
      return true;
    };
    let nearest,
      best = 2;
    for (const f of this.food) {
      const d = Math.hypot(tip.x - f.x, tip.z - f.z);
      if (d > best || Math.abs(f.y - a.y) > 3 || (f.x - a.x) * Math.sin(a.yaw) + (f.z - a.z) * Math.cos(a.yaw) >= 0 || !clear(f)) continue;
      nearest = f;
      best = d;
    }
    if (nearest) return nearest;
    if (['trike', 'stego', 'brachio', 'parasaur'].includes(a.species) && bushes && bushes.brush(tip.x, tip.z, 2) > 0 && clear(tip)) return 'leaves';
    return null;
  }

  act(a: DinoAction, people: readonly Pedestrian[], world?: PhysicsWorld, bushes?: Bushes, furniture?: Furniture) {
    const effect: DinoEffect = { ...a, id: ++this.serial };
    if (a.move === 'chomp') {
      const bite = this.bite(a, world, bushes);
      if (bite === 'leaves') effect.food = bite;
      else if (bite) {
        this.food.splice(this.food.indexOf(bite), 1);
        effect.food = 'sandwich';
      }
    } else {
      const drops: Pedestrian[] = [];
      for (const p of people) {
        if (p.down > 0 || !affected(a, p)) continue;
        if (a.move === 'roar' && (p.panic <= 0 || p.startledByDino)) {
          drops.push(p);
          p.startledByDino = false;
        }
        p.panic = 8;
        p.held = 0;
        p.threat = { x: a.x, z: a.z };
        if (p.bench) p.bench.phase = 'back';
      }
      const dist = (p: Point) => Math.hypot(p.x - a.x, p.z - a.z);
      for (const { x, y, z } of drops.sort((p, q) => dist(p) - dist(q)).slice(0, 3)) {
        this.food.push({ x, y, z, id: ++this.serial, life: 30 });
        if (this.food.length > 24) this.food.shift();
      }
      flatten(a, furniture);
    }
    this.effects.push(effect);
    if (this.effects.length > 64) this.effects.shift();
    return effect;
  }
}

// Seconds to contact, then total animation length.
export const dinoTiming = {
  roar: [0.18, 1.45],
  chomp: [0.38, 0.82],
  stomp: [0.36, 0.75],
  swing: [0.42, 0.9],
  rear: [0.9, 1.3],
  charge: [0, 1],
} as const;

export class DinoControls {
  move?: DinoMove;
  since = 0;
  distance = 0;
  private held = 0;
  private next = 0;
  hopping = false;

  reset() {
    this.cancel();
    this.held = 0;
    this.distance = 0;
  }

  cancel() {
    this.move = undefined;
    this.hopping = false;
    this.since = 0;
  }

  input(dt: number, keys: ReadonlySet<string>, species: PlayDino, grounded: boolean, impact: (move: DinoMove) => void, jump: (height: number) => void) {
    const buttons = (keys.has('KeyR') ? 1 : 0) | (keys.has('Mouse0') ? 2 : 0) | (keys.has('Mouse2') ? 4 : 0) | (keys.has('Space') ? 8 : 0);
    const pressed = buttons & ~this.held;
    this.held = buttons;
    if (!this.move && grounded && pressed) {
      this.since = 0;
      this.move =
        pressed & 1
          ? 'roar'
          : pressed & 2
            ? 'chomp'
            : pressed & 4
              ? 'stomp'
              : species === 'trike'
                ? 'charge'
                : species === 'stego'
                  ? 'swing'
                  : species === 'brachio'
                    ? 'rear'
                    : undefined;
      if (!this.move) {
        jump(playDinos[species].height);
        this.hopping = species === 'rex';
      } else this.next = dinoTiming[this.move][0];
    }
    if (!this.move) return;
    this.since += dt;
    if (this.since >= this.next) {
      impact(this.move);
      this.next = this.move === 'charge' ? this.next + 0.12 : Infinity;
    }
    if (this.since >= dinoTiming[this.move][1] + 1e-8) this.cancel();
  }
}
