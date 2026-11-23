// Draws traffic signals near the camera, lighting each lamp from the signal cycle.
import { type AppBase, Entity } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import { propModel, signalLamp } from '../world/models';
import type { Cluster, Light, TrafficControl } from '../gameplay/traffic-control';
import { glowMaterial, meshEntity } from './meshes';

const colors: Light[] = ['red', 'yellow', 'green'];

/** Rotates and moves a model so its front (-z) faces along yaw. */
function placed(mesh: MeshData, x: number, y: number, z: number, yaw: number) {
  const c = Math.cos(yaw),
    s = Math.sin(yaw);
  const out = new MeshData();
  out.append(
    mesh,
    ([px, py, pz]) => [x + px * c + pz * s, y + py, z - px * s + pz * c],
    ([nx, ny, nz]) => [nx * c + nz * s, ny, -nx * s + nz * c],
  );
  return out;
}

interface Built {
  root: Entity;
  /** [axis][color] lamp groups. */
  lamps: Entity[][];
}

export class SignalRenderer {
  private built = new Map<Cluster, Built>();

  constructor(
    private readonly app: AppBase,
    private readonly world: MillValley,
    private readonly control: TrafficControl,
  ) {}

  private build(cluster: Cluster): Built {
    const device = this.app.graphicsDevice;
    const poles = new MeshData();
    const lamps = [0, 1].map(() => colors.map(() => new MeshData()));
    const pole = propModel('trafficSignal');
    const lit = Object.fromEntries(colors.map((c) => [c, signalLamp(c)])) as Record<Light, MeshData>;
    for (const a of cluster.approaches) {
      const p = this.control.post(a);
      const y = this.world.terrain.heightAt(p.x, p.z);
      // The head faces oncoming traffic.
      const yaw = Math.atan2(p.dx, p.dz);
      poles.append(placed(pole, p.x, y, p.z, yaw));
      colors.forEach((c, i) => lamps[a.axis][i].append(placed(lit[c], p.x, y, p.z, yaw)));
    }
    const root = new Entity('Signals');
    root.addChild(meshEntity(device, 'Signal poles', poles));
    const groups = lamps.map((axis) =>
      axis.map((mesh) => {
        const e = meshEntity(device, 'Signal lamps', mesh.vertexCount ? mesh : new MeshData(), {
          castShadows: false,
          receiveShadows: false,
          material: glowMaterial(),
        });
        if (mesh.vertexCount) root.addChild(e);
        return e;
      }),
    );
    this.app.root.addChild(root);
    return { root, lamps: groups };
  }

  update(camera: { x: number; z: number }, time: number, range = 500) {
    for (const cluster of this.control.clusters) {
      const near = Math.hypot(cluster.center.x - camera.x, cluster.center.z - camera.z) < range;
      let b = this.built.get(cluster);
      if (!near) {
        if (b) b.root.enabled = false;
        continue;
      }
      if (!b) this.built.set(cluster, (b = this.build(cluster)));
      b.root.enabled = true;
      for (const axis of [0, 1]) {
        const a = cluster.approaches.find((x) => x.axis === axis);
        if (!a) continue;
        const light = this.control.light(a, time);
        colors.forEach((c, i) => (b!.lamps[axis][i].enabled = c === light));
      }
    }
  }
}
