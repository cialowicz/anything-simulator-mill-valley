// Draws pumpkin chunkin' (specs/52-autumn.md#r6--the-bolinas-farm): the air cannon on its
// trailer with the barrel following your aim, a puff at the muzzle when it fires, a marker where
// the shot would land while you build pressure, and the field's hay-bale rings, junk car,
// scarecrow and distance boards.
import { type AppBase, Entity, type Mesh, MeshInstance } from 'playcanvas';
import { chunkinRules } from '../gameplay/chunkin';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import { cannonBarrelMesh, cannonBaseMesh, chunkinFieldMesh } from '../world/farm-models';
import { lowPolyMaterial, toMesh } from './meshes';

export interface ChunkinView {
  yaw: number;
  elevation: number;
  /** 0–1 while building pressure (the barrel shivers a little). */
  pressure: number;
  /** Where the shot being charged would land, or null. */
  landing: { x: number; z: number } | null;
}

export class ChunkinRenderer {
  private readonly root: Entity;
  private readonly mat = lowPolyMaterial();
  private readonly meshes: Mesh[] = [];
  private built = false;
  private barrel: Entity | null = null;
  private pivot: Entity | null = null;
  private puff: Entity | null = null;
  private marker: Entity | null = null;
  private puffTime = 0;
  private yaw = chunkinRules.cannon.yaw;
  private elevation = 0.6;

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
  ) {
    this.root = new Entity('chunkin');
    this.root.enabled = false;
    app.root.addChild(this.root);
  }

  private entity(name: string, data: MeshData, parent: Entity, shadows = true) {
    const mesh = toMesh(this.app.graphicsDevice, data);
    this.meshes.push(mesh);
    const e = new Entity(name);
    e.addComponent('render', { meshInstances: [new MeshInstance(mesh, this.mat)], castShadows: shadows, receiveShadows: true });
    parent.addChild(e);
    return e;
  }

  private build() {
    this.built = true;
    const c = chunkinRules.cannon;
    const g = (x: number, z: number) => this.world.terrain.heightAt(x, z);
    const base = new Entity('cannon');
    base.setPosition(c.x, g(c.x, c.z), c.z);
    base.setEulerAngles(0, (c.yaw * 180) / Math.PI, 0);
    this.root.addChild(base);
    this.entity('cannon-base', cannonBaseMesh(), base);
    const pivot = new Entity('cannon-pivot');
    pivot.setLocalPosition(0, chunkinRules.pivotHeight, 0);
    base.addChild(pivot);
    this.pivot = pivot;
    this.barrel = this.entity('cannon-barrel', cannonBarrelMesh(), pivot);
    const puff = new MeshData();
    puff.lump(0, 0, 0, 1, 0.8, 1, { bottom: 0xc8c4bc, top: 0xf4f2ee });
    this.puff = this.entity('cannon-puff', puff, this.root, false);
    this.puff.enabled = false;
    const marker = new MeshData();
    marker.cone([0, 2.4, 0], [0, 0.2, 0], 0.5, 4, 0xf07a1e);
    marker.cylinder([0, 0.02, 0], [0, 0.08, 0], 1.6, 1.6, 12, 0xf0a040);
    this.marker = this.entity('cannon-marker', marker, this.root, false);
    this.marker.enabled = false;
    this.entity('chunkin-field', chunkinFieldMesh(g), this.root);
  }

  /** The muzzle's world position right now. */
  private muzzle() {
    const c = chunkinRules.cannon;
    const flat = Math.cos(this.elevation) * chunkinRules.muzzle;
    return { x: c.x - Math.sin(this.yaw) * flat, y: this.world.terrain.heightAt(c.x, c.z) + chunkinRules.pivotHeight + Math.sin(this.elevation) * chunkinRules.muzzle, z: c.z - Math.cos(this.yaw) * flat };
  }

  /** A puff of air out of the muzzle. */
  fired() {
    this.puffTime = 0.5;
  }

  update(dt: number, autumn: boolean, eye: { x: number; z: number }, view: ChunkinView | null) {
    const c = chunkinRules.cannon;
    this.root.enabled = autumn && Math.hypot(eye.x - c.x, eye.z - c.z) < 2500;
    if (!this.root.enabled) return;
    if (!this.built) this.build();
    // Back to rest when nobody's at it.
    const yaw = view?.yaw ?? c.yaw;
    const elevation = view?.elevation ?? 0.5;
    const k = 1 - Math.exp(-8 * dt);
    this.yaw += (yaw - this.yaw) * k;
    this.elevation += (elevation - this.elevation) * k;
    const shiver = view && view.pressure > 0.6 ? Math.sin(performance.now() * 0.09) * (view.pressure - 0.6) * 0.6 : 0;
    this.pivot!.setLocalEulerAngles(0, ((this.yaw - c.yaw) * 180) / Math.PI, 0);
    this.barrel!.setLocalEulerAngles((this.elevation * 180) / Math.PI + shiver, 0, 0);
    if (this.puffTime > 0) {
      this.puffTime = Math.max(0, this.puffTime - dt);
      const m = this.muzzle();
      const grow = 1 - this.puffTime / 0.5;
      const along = grow * 2.2;
      this.puff!.enabled = this.puffTime > 0;
      this.puff!.setPosition(m.x - Math.sin(this.yaw) * Math.cos(this.elevation) * along, m.y + Math.sin(this.elevation) * along, m.z - Math.cos(this.yaw) * Math.cos(this.elevation) * along);
      const s = 0.4 + grow * 1.6;
      this.puff!.setLocalScale(s, s, s);
    } else this.puff!.enabled = false;
    const land = view?.landing ?? null;
    this.marker!.enabled = Boolean(land);
    if (land) this.marker!.setPosition(land.x, this.world.terrain.heightAt(land.x, land.z), land.z);
  }

  destroy() {
    this.root.destroy();
    for (const m of this.meshes) m.destroy();
    this.mat.destroy();
  }
}
