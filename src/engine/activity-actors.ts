// Draws the activities in the world: Maya and Chef Gio with a blue "?" when they have
// something for you, Biscuit (sitting where he's hiding, or trotting after you), the time
// trial gates (start gates when you're free, the next checkpoint while racing), and a camera
// on a tripod at every photo spot.
import { type AppBase, Entity, type Mesh, Quat, Vec3 } from 'playcanvas';
import { giverIds, type Activities, type ActivityHost, type GiverId } from '../gameplay/activities';
import { passersBy } from '../gameplay/regulars';
import type { PhysicsWorld } from '../physics/world';
import { MeshData } from '../world/lowpoly';
import { personModel, propModel, type PersonLook } from '../world/models';
import { keepSnowOff } from '../world/models/glass';
import { PersonActor } from './actors';
import { AnimalActor } from './animals';
import { glowMaterial, meshEntity, toMesh } from './meshes';

export const giverLooks: Record<GiverId, PersonLook> = {
  maya: { skin: 0x8d5a3b, hair: 0x1f1410, shirt: 0xf08a2a, pants: 0x3a5a8a, shoes: 0xe8e8e8, height: 1.32, build: 0.3, hairStyle: 'ponytail' },
  gio: { skin: 0xd9a77e, hair: 0x2a2018, shirt: 0xf6f4ee, pants: 0x2b2b2b, shoes: 0x1b1b1b, height: 1.74, build: 0.75, hairStyle: 'cap', cap: 0xf6f4ee, beard: 'mustache' },
  // Lou in a cab-yellow jacket and flat cap; Dana in a paramedic's navy.
  lou: { skin: 0xc68a62, hair: 0xb9b4ac, shirt: 0xf3efe4, pants: 0x3a3a40, shoes: 0x2a2018, height: 1.7, build: 0.8, hairStyle: 'cap', cap: 0x2b2b2b, beard: 'stubble', top: 'jacket', jacket: 0xf2c230, senior: true },
  dana: { skin: 0x6b4630, hair: 0x1b1210, shirt: 0x1f3a5f, pants: 0x1f2a3a, shoes: 0x111111, height: 1.68, build: 0.5, hairStyle: 'ponytail', top: 'long' },
  // Captain Vanessa in a brown leather flight jacket and sunglasses.
  mara: { skin: 0xe8c2a0, hair: 0xc9a36a, shirt: 0xf4f1ea, pants: 0x2c3e55, shoes: 0x3a2618, height: 1.7, build: 0.45, hairStyle: 'long', top: 'jacket', jacket: 0x6b4426, glasses: 'sunglasses' },
  // Sergeant Ogden in police navy with the gold badge, a peaked cap and a mustache.
  ortiz: { skin: 0xb07a55, hair: 0x3a2a20, shirt: 0x1f2c45, pants: 0x1f2c45, shoes: 0x111111, height: 1.8, build: 0.8, hairStyle: 'cap', cap: 0x1a2438, beard: 'mustache', uniform: 'police', top: 'long' },
  // Chief Ruiz in a white chief's helmet and a turnout coat.
  ruiz: { skin: 0xc48a66, hair: 0x2a2018, shirt: 0xf1eee6, pants: 0x2a2a2a, shoes: 0x111111, height: 1.76, build: 0.75, hairStyle: 'cap', cap: 0xf4f4f0, beard: 'stubble', top: 'jacket', jacket: 0x2f2a20 },
  // Captain Hollis in wildland yellow and green under a red helmet.
  hollis: { skin: 0xd2a07c, hair: 0x7a5a3a, shirt: 0xe8c43a, pants: 0x4a5638, shoes: 0x2a2018, height: 1.78, build: 0.7, hairStyle: 'cap', cap: 0xb8261e, beard: 'stubble', top: 'long' },
  // Air Boss Vega in a yellow fire coat with silver bands, a radio and a red helmet, sunglasses on.
  vega: { skin: 0xb07a52, hair: 0x2a1a12, shirt: 0xeec22e, pants: 0xd8ac26, shoes: 0x1e1a14, height: 1.7, build: 0.55, hairStyle: 'ponytail', cap: 0xc3261e, top: 'long', uniform: 'fire', glasses: 'sunglasses' },
  // Jo the loadmaster in olive coveralls and a cap, with an orange vest, a headset and a tie-down strap at the hip.
  jo: { skin: 0x8a5a3c, hair: 0x221812, shirt: 0x5c6440, pants: 0x5c6440, shoes: 0x1e1a14, height: 1.78, build: 0.7, hairStyle: 'cap', cap: 0x3d4430, top: 'long', uniform: 'cargo' },
  // Wren the flight instructor in a sky-blue windbreaker and sunglasses.
  wren: { skin: 0xd7a27a, hair: 0x6a3b22, shirt: 0xf4f1ea, pants: 0x3b4048, shoes: 0x5a3a24, height: 1.66, build: 0.45, hairStyle: 'ponytail', top: 'jacket', jacket: 0x3f8fd0, glasses: 'sunglasses' },
  // Kestrel the gyro instructor in an orange flight jacket to match the gyrocopter, a cap and a beard.
  kestrel: { skin: 0x9a6644, hair: 0x2a2018, shirt: 0x2a2d31, pants: 0x4a4f55, shoes: 0x1e1a14, height: 1.8, build: 0.6, hairStyle: 'cap', cap: 0x2a2d31, beard: 'stubble', top: 'jacket', jacket: 0xe8742a, glasses: 'sunglasses' },
  // Grandma Dot with gray curls, glasses, a lavender cardigan and a skirt.
  dot: { skin: 0xe6bc9c, hair: 0xdcdad6, shirt: 0xf6ecdf, pants: 0x7d6a86, shoes: 0x6a4a3a, height: 1.56, build: 0.65, hairStyle: 'curly', glasses: 'round', top: 'jacket', jacket: 0xb49ad0, bottom: 'skirt', senior: true },
  // Swift the jet pack instructor in a silver-and-red flight suit.
  swift: { skin: 0x5e3b27, hair: 0x15100c, shirt: 0xc8ccd0, pants: 0xc8ccd0, shoes: 0x2a2a2a, height: 1.7, build: 0.45, hairStyle: 'short', top: 'jacket', jacket: 0xc8342a },
  // Ranger Ash in a ranger's gray-green shirt and olive trousers, under a wide-brimmed tan hat, with no agency's badge.
  ash: { skin: 0xb98360, hair: 0x5a3a24, shirt: 0x9a9c7c, pants: 0x4b5238, shoes: 0x3a2618, height: 1.72, build: 0.55, hairStyle: 'sunhat', cap: 0xb59a6a, top: 'long' },
};

/** A supply crate, its bottom at the origin. */
function crateModel() {
  const m = new MeshData();
  m.box(0, 0.4, 0, 0.9, 0.8, 0.9, { bottom: 0x6e5532, top: 0x8f7146 });
  for (const y of [0.15, 0.65]) m.box(0, y, 0, 0.94, 0.08, 0.94, 0x3a3a3a);
  return m;
}

/** Its parachute: lines up from the crate's top corners to a domed canopy, red and white. */
function canopyModel() {
  const m = new MeshData();
  for (const [x, z] of [[-0.42, -0.42], [0.42, -0.42], [0.42, 0.42], [-0.42, 0.42]]) m.cylinder([x, 0.8, z], [x * 4, 5.2, z * 4], 0.015, 0.015, 3, 0xdddddd);
  m.blob(0, 5.6, 0, 2.6, 0.9, 2.6, { bottom: 0xd8432e, top: 0xf2f2f2 }, 8);
  return m;
}

/** The hurt hiker (specs/42-jobs.md). */
const hikerLook: PersonLook = { skin: 0xa8714a, hair: 0x2a1a10, shirt: 0xd9532f, pants: 0x5a5a40, shoes: 0x5a3a1a, height: 1.72, build: 0.5, hairStyle: 'beanie', cap: 0x2d6b4f, bag: 'backpack' };

/** Ranger Ash's lost hiker, in a yellow rain jacket (specs/55-muir-woods.md#lost-hiker). */
const lostLook: PersonLook = { skin: 0xd9a77e, hair: 0x7a4a26, shirt: 0x3a5a7a, pants: 0x3b4048, shoes: 0x5a3a1a, height: 1.68, build: 0.45, hairStyle: 'ponytail', top: 'jacket', jacket: 0xe8c22a, bag: 'backpack' };

/** A spawning coho, 0.7 m long, nose to −z: red flanks, a dark green head and back, a hooked jaw. */
function cohoModel() {
  const m = new MeshData();
  m.blob(0, 0, 0.02, 0.12, 0.16, 0.3, { bottom: 0xc8383a, top: 0x8a2a2a }, 6);
  m.blob(0, 0.01, -0.26, 0.09, 0.12, 0.11, { bottom: 0x6a7a3a, top: 0x2e4a2a }, 6);
  m.box(0, 0.11, 0.0, 0.03, 0.07, 0.14, 0x2e4a2a);
  m.box(0, 0, 0.36, 0.02, 0.14, 0.09, 0x5a2a24);
  // In the water: no snow on their backs.
  keepSnowOff(m, 0, m.colors.length / 4);
  return m;
}

/** A phone's screen, lit. */
function phoneModel() {
  const m = new MeshData();
  m.box(0, 0, 0, 0.08, 0.14, 0.02, 0xffffff);
  return m;
}

/** A chunky question mark, 0.7 m tall, standing on y = 0. */
function questionModel() {
  const m = new MeshData();
  const c = 0x4fb3ff;
  m.box(0, 0.08, 0, 0.13, 0.13, 0.13, c);
  m.box(0, 0.3, 0, 0.12, 0.18, 0.12, c);
  m.box(0.12, 0.46, 0, 0.12, 0.12, 0.12, c);
  m.box(0.16, 0.6, 0, 0.12, 0.2, 0.12, c);
  m.box(0.02, 0.72, 0, 0.3, 0.12, 0.12, c);
  m.box(-0.14, 0.62, 0, 0.12, 0.12, 0.12, c);
  return m;
}

/** A camera on a tripod, 1.5 m tall. */
function cameraModel(done: boolean) {
  const m = new MeshData();
  const leg = 0x3a3a3a;
  for (let k = 0; k < 3; k++) {
    const a = (k * Math.PI * 2) / 3;
    m.cylinder([Math.cos(a) * 0.35, 0, Math.sin(a) * 0.35], [0, 1.25, 0], 0.025, 0.02, 4, leg);
  }
  m.box(0, 1.37, 0, 0.36, 0.24, 0.2, done ? 0x8a8f94 : 0x2a2d31);
  m.cylinder([0, 1.37, -0.1], [0, 1.37, -0.25], 0.08, 0.07, 8, done ? 0x9aa0a6 : 0x15171a);
  m.box(0.1, 1.53, 0, 0.1, 0.06, 0.08, done ? 0xb0b0b0 : 0xffd23a);
  return m;
}

export class ActivityRenderer {
  private ruth?: PersonActor;
  private people = new Map<GiverId, { actor: PersonActor; mark: Entity }>();
  /** A crate falling from the C-130. */
  private crate: Entity | null = null;
  private canopy: Entity | null = null;
  /** Fares and pizza regulars, waving at the curb or where you left them, by who they are; and a hiker lying hurt. */
  private readonly folk = new Map<string, { actor: PersonActor; look: PersonLook }>();
  private hurt?: PersonActor;
  private dog: AnimalActor;
  /** Ash's lost hiker, and the phone they wave about while lost. */
  private lost: PersonActor | null = null;
  private phone: Entity | null = null;
  /** Coho on their redds, as many as are near. */
  private coho: Entity[] = [];
  private gates = new Map<string, Entity>();
  private cameras = new Map<string, Entity>();
  private meshes = new Map<string, Mesh>();
  private time = 0;

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly activities: Activities,
  ) {
    this.dog = new AnimalActor(app, 'golden');
    this.dog.visible = false;
  }

  private mesh(key: string, build: () => MeshData) {
    let m = this.meshes.get(key);
    if (!m) {
      m = toMesh(this.app.graphicsDevice, build());
      m.incRefCount();
      this.meshes.set(key, m);
    }
    return m;
  }

  /** Ranger Ash's jobs: coho on the redds still to count, and the lost hiker. */
  private drawWoodsJobs(dt: number, camera: { x: number; z: number }, near: (q: { x: number; z: number }, range: number) => boolean) {
    const a = this.activities;
    const r = a.running;
    let n = 0;
    if (r?.kind === 'salmon')
      for (const [i, d] of r.redds.entries()) {
        if (d.state === 'scared' || !near(d, 70)) continue;
        for (let k = 0; k < d.fish; k++) {
          let e = this.coho[n];
          if (!e) {
            e = this.coho[n] = meshEntity(this.app.graphicsDevice, 'Coho', this.mesh('coho', cohoModel), { castShadows: false });
            this.app.root.addChild(e);
          }
          n++;
          e.enabled = true;
          // Holding nose into the current over the gravel, backs just breaking the surface: the
          // female (the first, a touch smaller) over the nest, a male to each side a little behind.
          const t = this.time * 2.2 + i * 1.7 + k * 2.3;
          const fx = -Math.sin(d.yaw),
            fz = -Math.cos(d.yaw);
          const across = k === 0 ? 0 : k === 1 ? 0.38 : -0.38,
            along = (k === 0 ? 0 : -0.35) + Math.sin(t * 0.4) * 0.1;
          e.setPosition(d.x + fx * along - fz * across, d.y - 0.03, d.z + fz * along + fx * across);
          e.setEulerAngles(0, (d.yaw * 180) / Math.PI + Math.sin(t * 3) * 7, Math.sin(t) * 4);
          const size = k === 0 ? 0.9 : 1;
          e.setLocalScale(size, size, size);
        }
      }
    for (let k = n; k < this.coho.length; k++) this.coho[k].enabled = false;
    // The lost hiker: waving their phone's light while lost, hobbling after you once found, hidden in a car.
    const h = a.hiker;
    const show = h !== null && !h.riding && near(h, 250);
    if (!show) {
      if (this.lost) this.lost.visible = false;
      if (this.phone) this.phone.enabled = false;
      return;
    }
    if (!this.lost) {
      this.lost = new PersonActor(this.app, 'lost-hiker', personModel(lostLook));
      this.phone = meshEntity(this.app.graphicsDevice, 'Hiker phone', this.mesh('phone', phoneModel), { castShadows: false, material: glowMaterial() });
      this.app.root.addChild(this.phone);
    }
    const y = this.ground(h!.x, h!.z);
    this.lost.visible = true;
    const yaw = h!.found ? h!.yaw : Math.atan2(-(camera.x - h!.x), -(camera.z - h!.z));
    const waving = !h!.found && near(h!, 40);
    this.lost.apply(this.lost.animator.update(dt, { forward: h!.speed, side: 0, airborne: false, vy: 0, swimming: false, height: lostLook.height, yaw, ...(waving ? { gesture: 'wave' as const } : {}) }));
    this.lost.stand(h!.x, y, h!.z, yaw);
    // The phone's light blinks while they're lost, held up beside them.
    const blink = !h!.found && Math.sin(this.time * 6) > -0.2;
    this.phone!.enabled = blink;
    if (blink) {
      const sx = Math.cos(yaw) * 0.35,
        sz = -Math.sin(yaw) * 0.35;
      this.phone!.setPosition(h!.x + sx, y + (waving ? 1.95 : 1.25), h!.z + sz);
      this.phone!.setEulerAngles(0, (yaw * 180) / Math.PI, 0);
    }
  }

  private ground(x: number, z: number) {
    return this.world.ground(x, z, 1e4).y;
  }

  update(dt: number, camera: { x: number; z: number }, host: ActivityHost) {
    this.time += dt;
    const a = this.activities;
    const near = (q: { x: number; z: number }, range: number) => Math.hypot(q.x - camera.x, q.z - camera.z) < range;
    // Maya and Chef Gio.
    for (const id of giverIds) {
      const spot = a.map[id];
      let p = this.people.get(id);
      if (!near(spot, 300)) {
        if (p) p.actor.visible = false;
        continue;
      }
      if (!p) {
        const actor = new PersonActor(this.app, `activity-${id}`, personModel(giverLooks[id]));
        const mark = meshEntity(this.app.graphicsDevice, 'Activity', this.mesh('question', questionModel), { castShadows: false, material: glowMaterial() });
        actor.root.addChild(mark);
        this.people.set(id, (p = { actor, mark }));
      }
      p.actor.visible = true;
      // Grandma waves you in while you're bringing her sugar (specs/47-speedboat-challenges.md).
      const sugar = id === 'dot' && a.running?.kind === 'challenge' && Boolean(a.map.courses[a.running.course].parts.sugar);
      p.actor.apply(p.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: giverLooks[id].height, ...(sugar ? { gesture: 'wave' as const } : {}) }));
      p.actor.stand(spot.x, this.ground(spot.x, spot.z), spot.z, spot.yaw);
      p.mark.enabled = a.hasNews(id);
      p.mark.setLocalEulerAngles(0, this.time * 120, 0);
      p.mark.setLocalPosition(0, giverLooks[id].height + 0.45 + Math.sin(this.time * 3) * 0.08, 0);
    }
    const ruth = a.map.ruth;
    if (ruth && near(ruth, 300) && ((a.running?.kind === 'challenge' && a.running.run.course.id === 'slalom') || a.result?.course.id === 'slalom')) {
      if (!this.ruth) {
        this.ruth = new PersonActor(this.app, 'ruth', personModel({ ...giverLooks.dot, jacket: 0x2465ac, hairStyle: 'cap', cap: 0xf6d577 }));
        this.ruth.root.name = 'Ruth';
      }
      this.ruth.visible = true;
      this.ruth.apply(this.ruth.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: giverLooks.dot.height, gesture: 'wave' }));
      this.ruth.stand(ruth.x, this.ground(ruth.x, ruth.z), ruth.z, ruth.yaw);
    } else if (this.ruth) this.ruth.visible = false;
    // A crate floating down under its parachute.
    const c = a.crate;
    if (c && !this.crate) {
      this.crate = meshEntity(this.app.graphicsDevice, 'Supply crate', this.mesh('crate', crateModel));
      this.canopy = meshEntity(this.app.graphicsDevice, 'Crate parachute', this.mesh('canopy', canopyModel), { castShadows: false });
      this.crate.addChild(this.canopy);
      this.app.root.addChild(this.crate);
    }
    if (this.crate) {
      this.crate.enabled = !!c;
      if (c) {
        this.crate.setPosition(c.x, c.y, c.z);
        // The canopy only once it has opened.
        const open = c.t >= 2 && !c.low;
        this.canopy!.enabled = open;
        this.crate.setEulerAngles(open ? 0 : c.t * 90, 0, open ? Math.sin(this.time * 1.5) * 4 : 0);
      }
    }
    // Fares and regulars: waiting for you, or waving you off (specs/42-jobs.md#regulars).
    const shown = new Set<string>();
    for (const f of [a.seenOff, a.waiting]) {
      if (!f || !near(f, 250)) continue;
      const look = f.passer % passersBy.length;
      const key = f.who?.id ?? `passer-${look}`;
      let p = this.folk.get(key);
      if (!p) {
        const worn = f.who?.look ?? passersBy[look];
        this.folk.set(key, (p = { actor: new PersonActor(this.app, `job-${key}`, personModel(worn)), look: worn }));
      }
      shown.add(key);
      p.actor.visible = true;
      p.actor.apply(p.actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: p.look.height, gesture: 'wave' }));
      p.actor.stand(f.x, this.ground(f.x, f.z), f.z, Math.atan2(-(camera.x - f.x), -(camera.z - f.z)));
    }
    for (const [key, p] of this.folk) if (!shown.has(key)) p.actor.visible = false;
    // The hiker, lying hurt on the ground till you pick them up.
    const r = a.running;
    const hiker = r?.kind === 'fare' && r.job === 'ambulance' && r.phase === 'pickup' && near(r.pick, 250) ? r.pick : null;
    if (hiker) {
      const actor = (this.hurt ??= new PersonActor(this.app, 'job-ambulance', personModel(hikerLook)));
      actor.visible = true;
      actor.apply(actor.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: hikerLook.height, tumble: { mode: 'flop', energy: 0, seed: 3 } }));
      actor.tumble(new Vec3(hiker.x, this.ground(hiker.x, hiker.z) + 0.15, hiker.z), new Quat().setFromEulerAngles(-90, 30, 0));
    } else if (this.hurt) this.hurt.visible = false;
    // Biscuit: sitting and wagging while lost, trotting after you once found, hidden in a car.
    const dog = a.dog;
    const showDog = dog !== null && !dog.riding && near(dog, 250);
    this.dog.visible = showDog;
    if (showDog) this.dog.update(dt, dog!.x, this.ground(dog!.x, dog!.z), dog!.z, dog!.yaw, { speed: dog!.speed, wag: true, sit: dog!.speed < 0.1 });
    this.drawWoodsJobs(dt, camera, near);
    // Gates: the next checkpoint while racing, the start gates when you're free to race.
    const wanted = new Map<string, { x: number; z: number; dx: number; dz: number; color: number }>();
    for (const g of a.shownGates(host))
      if (!g.open || near(g, 700)) wanted.set(g.key, { ...g, color: g.open ? 0x2d9b5f : g.finish ? 0xf4f1ea : 0xffc23a });
    for (const [key, e] of this.gates)
      if (!wanted.has(key)) {
        e.destroy();
        this.gates.delete(key);
      }
    for (const [key, g] of wanted) {
      if (this.gates.has(key)) continue;
      const e = meshEntity(this.app.graphicsDevice, 'Trial gate', this.mesh(`gate${g.color}`, () => propModel('raceGate', 0, g.color)), { castShadows: false });
      e.setPosition(g.x, this.ground(g.x, g.z), g.z);
      e.setEulerAngles(0, (Math.atan2(-g.dx, -g.dz) * 180) / Math.PI, 0);
      this.app.root.addChild(e);
      this.gates.set(key, e);
    }
    // Photo spots.
    for (const spot of a.map.photos) {
      const done = a.progress.photos.includes(spot.id);
      const key = spot.id + (done ? ':done' : '');
      const old = this.cameras.get(spot.id);
      if (!near(spot, 300)) {
        if (old) {
          old.destroy();
          this.cameras.delete(spot.id);
        }
        continue;
      }
      if (old && old.name === key) continue;
      old?.destroy();
      const e = meshEntity(this.app.graphicsDevice, key, this.mesh(done ? 'camera-done' : 'camera', () => cameraModel(done)));
      e.name = key;
      e.setPosition(spot.x, this.ground(spot.x, spot.z), spot.z);
      const tx = spot.subject.x - spot.x,
        tz = spot.subject.z - spot.z;
      e.setEulerAngles(0, (Math.atan2(-tx, -tz) * 180) / Math.PI, 0);
      this.app.root.addChild(e);
      this.cameras.set(spot.id, e);
    }
  }
}
