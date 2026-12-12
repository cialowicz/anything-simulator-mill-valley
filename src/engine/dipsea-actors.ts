// The Dipsea on screen (specs/60-dipsea.md): Marshal June at Cardiac Hill, the runners near you
// with their numbers on, the ribbons along the course, the Swoop's sign and the finish.
import { Entity, MeshInstance, type AppBase } from 'playcanvas';
import type { DipseaDay } from '../gameplay/dipsea-day';
import { dipseaRules, type DipseaCourse, type DipseaRace, type Leg, type Racer } from '../gameplay/dipsea';
import type { MillValley } from '../world/map';
import { MeshData } from '../world/lowpoly';
import { bibModel, finishModel, juneLook, racerLook, racerLookKey, ribbonStakeModel, swoopSignModel } from '../world/models/dipsea';
import type { PersonModel } from '../world/models/types';
import { cached, PersonActor } from './actors';
import { lowPolyMaterial, meshEntity, toMesh } from './meshes';
import { personModelFor } from './person-models';

interface Eye {
  x: number;
  y: number;
  z: number;
}

/** How near June is drawn, m. */
const juneSeen = 250;
/** A runner is let go this much farther off than it's taken up, so those at the edge don't flicker, m. */
const slack = 12;
/** Nobody this near the camera is drawn, m. */
const inFace = 1.3;

/** Pins number `bib` on the front and the back of a person's chest: it's backs you see in a race. */
function pin(app: AppBase, actor: PersonActor, model: PersonModel, bib: number) {
  const size = model.height < 1.45 ? 0.17 : 0.21;
  // The shirt's front and back at mid chest, in the chest's own frame.
  const { positions } = model.shell.mesh;
  const [, waist] = model.parts.chest.pivot,
    hips = model.parts.torso.pivot;
  const mid = model.parts.head.pivot[1] * 0.56;
  const y = hips[1] + waist + mid;
  let front = 0,
    rear = 0;
  for (let i = model.shell.body[0]; i < model.shell.body[1]; i++) {
    const [px, py, pz] = [positions[i * 3], positions[i * 3 + 1], positions[i * 3 + 2]];
    if (Math.abs(py - y) > model.height * 0.06 || Math.abs(px) > 0.1) continue;
    front = Math.min(front, pz);
    rear = Math.max(rear, pz);
  }
  for (const back of [false, true]) {
    const e = meshEntity(app.graphicsDevice, 'Bib', cached(app, `dipsea-bib-${bib}-${size}`, () => bibModel(bib, size)), { castShadows: false });
    e.setLocalPosition(0, mid, back ? rear + 0.01 : front - 0.01);
    e.setLocalEulerAngles(0, back ? 180 : 0, 0);
    actor.part('chest').addChild(e);
  }
}

export class DipseaRenderer {
  private june: PersonActor | null = null;
  private course: Entity | null = null;
  private builtFor: DipseaRace | null = null;
  private readonly runners = new Map<Racer, { actor: PersonActor; height: number; y: number }>();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly day: DipseaDay,
  ) {}

  /** How many runners are drawn now, for checks in the browser. */
  get drawn() {
    return this.runners.size;
  }

  /** Draws it all; `most` runners at once, and `talking` whether June's in the middle of saying something. */
  update(dt: number, eye: Eye, most: number, talking: boolean) {
    this.marshal(dt, eye, talking);
    const race = this.day.race;
    if (race !== this.builtFor) {
      for (const r of [...this.runners.keys()]) this.drop(r);
      // Racing again keeps the ribbons that are up.
      if (!race && this.course) {
        this.course.destroy();
        this.course = null;
      }
      this.builtFor = race;
    }
    if (!race) return;
    this.course ??= this.dress(race.course, race.leg);
    this.field(dt, eye, race, most);
  }

  private marshal(dt: number, eye: Eye, talking: boolean) {
    const day = this.day;
    // Where she stands is only worked out once you're near the mountain's top.
    const at = day.here ? day.june : null;
    const near = at !== null && Math.hypot(at.x - eye.x, at.z - eye.z) < juneSeen;
    if (!near) {
      if (this.june) this.june.visible = false;
      return;
    }
    this.june ??= new PersonActor(this.app, 'dipsea-june', personModelFor('dipsea-june', juneLook));
    const toYou = Math.hypot(at.x - eye.x, at.z - eye.z) < 12;
    const yaw = toYou ? Math.atan2(-(eye.x - at.x), -(eye.z - at.z)) : at.yaw;
    this.june.visible = true;
    this.june.apply(this.june.animator.update(dt, { forward: 0, side: 0, airborne: false, vy: 0, swimming: false, height: juneLook.height, yaw, gesture: talking ? 'talk' : this.day.phase === 'countdown' ? 'point' : undefined }));
    this.june.stand(at.x, this.world.terrain.heightAt(at.x, at.z), at.z, yaw);
  }

  /** The nearest `most` runners, each with their own number. */
  private field(dt: number, eye: Eye, race: DipseaRace, most: number) {
    const you = race.at;
    const away = (r: Racer) => Math.hypot(r.x - you.x, r.z - you.z);
    const near = race.field
      .filter((r) => r.near)
      .sort((a, b) => away(a) - (this.runners.has(a) ? slack : 0) - away(b) + (this.runners.has(b) ? slack : 0))
      .slice(0, most);
    const keep = new Set(near);
    for (const r of [...this.runners.keys()]) if (!keep.has(r)) this.drop(r);
    let made = 0;
    for (const r of near) {
      let one = this.runners.get(r);
      if (!one) {
        // A few a frame, so a pack coming into view doesn't stall it.
        if (made++ >= 4) continue;
        const key = racerLookKey(r.bib, r.sex, r.age);
        const model = personModelFor(`dipsea-${key}`, racerLook(key));
        const actor = new PersonActor(this.app, `dipsea-${key}`, model, r.bib % 97);
        pin(this.app, actor, model, r.bib);
        this.runners.set(r, (one = { actor, height: model.height, y: this.world.terrain.heightAt(r.x, r.z) }));
      }
      const home = r.finished !== null && r.v < 0.5;
      const ground = this.world.ground(r.x, r.z, one.y + 1.5).y;
      one.y += (ground - one.y) * Math.min(1, dt * 18);
      one.actor.apply(
        one.actor.animator.update(dt, {
          forward: race.going ? r.v : 0,
          side: 0,
          airborne: false,
          vy: 0,
          swimming: false,
          height: one.height,
          yaw: r.yaw,
          gesture: home && r.bib % 3 === 0 ? 'cheer' : undefined,
        }),
      );
      one.actor.stand(r.x, one.y, r.z, r.yaw);
      // Whoever runs right behind you would fill the view.
      one.actor.visible = Math.hypot(r.x - eye.x, r.z - eye.z) > inFace || Math.abs(one.y + 1.2 - eye.y) > 2;
    }
  }

  private drop(r: Racer) {
    this.runners.get(r)?.actor.root.destroy();
    this.runners.delete(r);
  }

  /** Ribbons, the Swoop's sign and the finish. The stakes are merged by the stretch, so what's out of view costs nothing. */
  private dress(course: DipseaCourse, leg: Leg) {
    const root = new Entity('Dipsea course');
    const device = this.app.graphicsDevice;
    const height = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const from = leg.from(course),
      to = leg.to(course);
    const { main, swoop } = course;
    const stake = ribbonStakeModel();
    const stretch = 10;
    let mesh = new MeshData(),
      n = 0;
    const flush = () => {
      if (!mesh.vertexCount) return;
      const e = new Entity('Dipsea ribbons');
      e.addComponent('render', { meshInstances: [new MeshInstance(toMesh(device, mesh), lowPolyMaterial())], castShadows: false, receiveShadows: true });
      root.addChild(e);
      mesh = new MeshData();
    };
    const put = (x: number, z: number) => {
      const y = height(x, z);
      mesh.append(stake, ([a, b, c]) => [a + x, b + y, c + z]);
    };
    for (let s = from + 15; s < to - 5; s += dipseaRules.ribbons) {
      const side = n % 2 ? 1 : -1;
      const p = main.at(s, side * (main.half(s) + 0.75));
      put(p.x, p.z);
      if (++n % stretch === 0) flush();
    }
    if (swoop) {
      // Down both sides of the Swoop, closer together, and a sign where it leaves.
      for (let s = 4; s < swoop.line.length - 2; s += 9) for (const side of [-1, 1]) {
        const p = swoop.line.at(s, side * 1.6);
        put(p.x, p.z);
      }
      const at = swoop.line.at(1.5, 2.1),
        way = main.way(swoop.from);
      const sign = meshEntity(device, 'Swoop sign', swoopSignModel());
      sign.setPosition(at.x, height(at.x, at.z), at.z);
      // Its face (−z) back toward whoever comes down the trail.
      sign.setEulerAngles(0, (Math.atan2(way.dx, way.dz) * 180) / Math.PI, 0);
      root.addChild(sign);
    }
    flush();
    const end = main.at(to, 0),
      way = main.way(to);
    const finish = meshEntity(device, 'Dipsea finish', finishModel(Math.max(5, main.half(to) * 2 + 1.2)));
    finish.setPosition(end.x, height(end.x, end.z), end.z);
    finish.setEulerAngles(0, (Math.atan2(way.dx, way.dz) * 180) / Math.PI, 0);
    root.addChild(finish);
    this.app.root.addChild(root);
    return root;
  }
}

/** How many runners are drawn, by how far this level draws detail (specs/60-dipsea.md#the-field). */
export const runnersDrawn = (detail: number) => (detail > 3000 ? 24 : detail > 1000 ? 18 : 12);

