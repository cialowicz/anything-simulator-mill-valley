// The Dipsea on screen (specs/60-dipsea.md): Marshal June by the start, the runners near you
// with their numbers on, the ribbons along the course and the shortcuts' signs.
import { Entity, MeshInstance, type AppBase } from 'playcanvas';
import type { DipseaDay } from '../gameplay/dipsea-day';
import { dipseaRules, type DipseaCourse, type DipseaRun, type Racer } from '../gameplay/dipsea';
import type { MillValley } from '../world/map';
import { MeshData } from '../world/lowpoly';
import { bibModel, cutSignModel, juneLook, racerLook, racerLookKey, ribbonStakeModel, shirtNumberModel, trophyModel, trophyTable, trophyTableModel } from '../world/models/dipsea';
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

/** Puts number `n` on the front and the back of a person's chest, where it's backs you see in a race: pinned on, or a black shirt's own. */
export function pin(app: AppBase, actor: PersonActor, model: PersonModel, n: number, black = false) {
  const size = (model.height < 1.45 ? 0.17 : 0.21) * (black ? 1.15 : 1);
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
    const e = meshEntity(app.graphicsDevice, 'Bib', cached(app, `dipsea-${black ? 'shirt' : 'bib'}-${n}-${size}`, () => (black ? shirtNumberModel(n, size) : bibModel(n, size))), { castShadows: false });
    e.setLocalPosition(0, mid, back ? rear + 0.01 : front - 0.01);
    e.setLocalEulerAngles(0, back ? 180 : 0, 0);
    actor.part('chest').addChild(e);
  }
}

export class DipseaRenderer {
  private june: PersonActor | null = null;
  private stand: Entity | null = null;
  private trophy: Entity | null = null;
  private course: Entity | null = null;
  private builtFor: DipseaRun | null = null;
  private readonly runners = new Map<Racer, { actor: PersonActor; height: number; y: number }>();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly day: DipseaDay,
    /** You, as you're drawn. */
    private readonly player: () => PersonActor,
    /** Another player who's won it and has the trophy up, as drawn. */
    private readonly winner: () => PersonActor | null = () => null,
  ) {}

  /** How many runners are drawn now, for checks in the browser. */
  get drawn() {
    return this.runners.size;
  }

  /** Whether `r` is drawn. */
  shows(r: Racer) {
    return this.runners.has(r);
  }

  /** Draws it all; `most` runners at once, and `talking` whether June's in the middle of saying something. */
  update(dt: number, eye: Eye, most: number, talking: boolean) {
    this.marshal(dt, eye, talking);
    this.prize(eye);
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
    this.course ??= this.dress(race.course);
    this.field(dt, eye, race, most);
  }

  private marshal(dt: number, eye: Eye, talking: boolean) {
    const at = this.day.june();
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

  /** The trophy: on June's table beside her, or over the winner's head. */
  private prize(eye: Eye) {
    const { day, app, world } = this;
    const at = day.june() && day.table();
    const near = Boolean(at) && Math.hypot(at!.x - eye.x, at!.z - eye.z) < juneSeen;
    if (near && !this.stand) {
      this.stand = meshEntity(app.graphicsDevice, 'Dipsea trophy table', trophyTableModel());
      this.stand.setPosition(at!.x, world.ground(at!.x, at!.z, 1e4).y, at!.z);
      this.stand.setEulerAngles(0, (at!.yaw * 180) / Math.PI, 0);
      app.root.addChild(this.stand);
    }
    if (this.stand) this.stand.enabled = near;
    const holder = day.trophy === 'you' ? this.player() : this.winner();
    const held = holder !== null;
    const shown = held || (near && day.trophy === 'june');
    if (shown && !this.trophy) app.root.addChild((this.trophy = meshEntity(app.graphicsDevice, 'Dipsea trophy', trophyModel())));
    if (!this.trophy) return;
    this.trophy.enabled = shown;
    if (held) {
      // Between your raised hands.
      const p = holder.root.getPosition();
      this.trophy.setPosition(p.x, holder.palm().y - 0.06, p.z);
      this.trophy.setRotation(holder.root.getRotation());
    } else if (shown) {
      this.trophy.setPosition(at!.x, this.stand!.getPosition().y + trophyTable, at!.z);
      this.trophy.setEulerAngles(0, (at!.yaw * 180) / Math.PI, 0);
    }
  }

  /** The nearest `most` runners, each with their own number. */
  private field(dt: number, eye: Eye, race: DipseaRun, most: number) {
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
          forward: race.moving && !r.waiting ? r.v : 0,
          side: 0,
          airborne: false,
          vy: 0,
          swimming: false,
          height: one.height,
          yaw: r.yaw,
          climb: r.walking ? 1 : 0,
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

  /** Ribbons from the park to the sea, and the shortcuts' signs. The stakes are merged by the stretch, so what's out of view costs nothing. */
  private dress(course: DipseaCourse) {
    const root = new Entity('Dipsea course');
    const device = this.app.graphicsDevice;
    const height = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const { main, cuts } = course;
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
    for (let s = course.park + 15; s < course.length - 170; s += dipseaRules.ribbons) {
      const side = n % 2 ? 1 : -1;
      const p = main.at(s, side * (main.half(s) + 0.75));
      put(p.x, p.z);
      if (++n % stretch === 0) flush();
    }
    for (const { line, name, from: top } of cuts) {
      // Down both sides of the shortcut, closer together, and a sign where it leaves.
      for (let s = 4; s < line.length - 2; s += 9) for (const side of [-1, 1]) {
        const p = line.at(s, side * 1.6);
        put(p.x, p.z);
      }
      const at = line.at(1.5, 2.1),
        way = main.way(top);
      const sign = meshEntity(device, `${name} sign`, cutSignModel(name));
      sign.setPosition(at.x, height(at.x, at.z), at.z);
      // Its face (−z) back toward whoever comes down the trail.
      sign.setEulerAngles(0, (Math.atan2(way.dx, way.dz) * 180) / Math.PI, 0);
      root.addChild(sign);
    }
    flush();
    this.app.root.addChild(root);
    return root;
  }
}

/** How many runners are drawn, by how far this level draws detail (specs/60-dipsea.md#the-field). */
export const runnersDrawn = (detail: number) => (detail > 3000 ? 24 : detail > 1000 ? 18 : 12);

