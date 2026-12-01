// Draws traffic signals near the camera, lighting each lamp from the signal cycle.
import { type AppBase, Entity } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { MillValley } from '../world/map';
import { propModel, signalLamp } from '../world/models';
import type { Cluster, Light, TrafficControl } from '../gameplay/traffic-control';
import { glowMaterial, meshEntity, night, poolMaterial } from './meshes';
import { lampHalo } from '../world/building-mesh';

const colors: Light[] = ['red', 'yellow', 'green'];
/** Each lamp's halo at night, in its own color. */
const haloColors: Record<Light, number> = { red: 0x8c1c12, yellow: 0x8c6c12, green: 0x128c48 };

/** The middle of a mesh's points. */
function middle(mesh: MeshData): [number, number, number] {
  const p = mesh.positions;
  let x = 0,
    y = 0,
    z = 0;
  for (let i = 0; i < p.length; i += 3) {
    x += p[i];
    y += p[i + 1];
    z += p[i + 2];
  }
  const n = p.length / 3 || 1;
  return [x / n, y / n, z / n];
}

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
  /** [axis][color] halos, shown at night with their lamp. */
  halos: Entity[][];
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
    const halos = [0, 1].map(() => colors.map(() => new MeshData()));
    const pole = propModel('trafficSignal');
    const lit = Object.fromEntries(colors.map((c) => [c, signalLamp(c)])) as Record<Light, MeshData>;
    for (const a of cluster.approaches) {
      const p = this.control.post(a);
      const y = this.world.terrain.heightAt(p.x, p.z);
      // The head faces oncoming traffic.
      const yaw = Math.atan2(p.dx, p.dz);
      poles.append(placed(pole, p.x, y, p.z, yaw));
      colors.forEach((c, i) => {
        const lamp = placed(lit[c], p.x, y, p.z, yaw);
        lamps[a.axis][i].append(lamp);
        const [hx, hy, hz] = middle(lamp);
        lampHalo(halos[a.axis][i], hx, hy, hz, 0.9, haloColors[c]);
      });
    }
    const root = new Entity('Signals');
    root.addChild(meshEntity(device, 'Signal poles', poles));
    const groups = lamps.map((axis) =>
      axis.map((mesh) => {
        // An axis with no approach has no lamps: a bare entity, since an empty mesh can't be drawn.
        if (!mesh.vertexCount) return new Entity('Signal lamps');
        const e = meshEntity(device, 'Signal lamps', mesh, {
          castShadows: false,
          receiveShadows: false,
          material: glowMaterial(),
        });
        root.addChild(e);
        return e;
      }),
    );
    const haloGroups = halos.map((axis) =>
      axis.map((mesh) => {
        // An axis with no approach has no lamps: a bare entity, since an empty mesh can't be drawn.
        if (!mesh.vertexCount) return new Entity('Signal halo');
        const e = meshEntity(device, 'Signal halo', mesh, {
          castShadows: false,
          receiveShadows: false,
          material: poolMaterial(),
        });
        root.addChild(e);
        return e;
      }),
    );
    this.app.root.addChild(root);
    return { root, lamps: groups, halos: haloGroups };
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
        colors.forEach((c, i) => {
          b!.lamps[axis][i].enabled = c === light;
          b!.halos[axis][i].enabled = c === light && night.on;
        });
      }
    }
  }
}
