// Lights that switch on and off through the night (windows, porch lamps and their pools): each
// chunk's are sorted by bedtime, so the lit ones are drawn as one run of a glowing mesh and the
// rest as one run of a plain copy. Switching costs nothing but two draw ranges.
import { type AppBase, Entity, type Material, type Mesh, MeshInstance } from 'playcanvas';
import { holidayShare, litRanges, porchShare, windowShares } from '../gameplay/night-lights';
import type { Season } from '../gameplay/seasons';
import type { LitWindows } from '../world/lit-windows';
import { letGoOfCopy, toMesh } from './meshes';

type Kind = 'window' | 'porch' | 'holiday';

interface Group {
  kind: Kind;
  levels: number[];
  ends: number[];
  glow: { entity: Entity; mesh: Mesh };
  dark: { entity: Entity; mesh: Mesh } | null;
}

const sharesFor = (kind: Kind, hour: number, season: Season) =>
  kind === 'window' ? windowShares(hour, season) : { evening: kind === 'holiday' ? holidayShare(hour, season) : porchShare(hour, season), morning: 0 };

export class SwitchedLights {
  private readonly groups = new Set<Group>();
  private hour = 14;
  private season: Season = 'summer';
  private stamp = '';

  constructor(private readonly app: AppBase) {}

  /**
   * Adds a chunk's collected lights under `parent`: lit ones in `glow`, the others in `dark`
   * (or not drawn when it's null, as for pools of light).
   */
  add(parent: Entity, name: string, lights: LitWindows, kind: Kind, glow: Material, dark: Material | null) {
    if (!lights.count) return;
    const sorted = lights.sorted();
    const device = this.app.graphicsDevice;
    const part = (material: Material, label: string) => {
      const mesh = toMesh(device, sorted.mesh);
      // Switching only moves the drawn range, so the chunk's copy can go (it's rebuilt with the chunk).
      letGoOfCopy(mesh);
      const entity = new Entity(label);
      entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: dark !== null });
      parent.addChild(entity);
      return { entity, mesh };
    };
    const group: Group = { kind, levels: sorted.levels, ends: sorted.ends, glow: part(glow, name), dark: dark ? part(dark, name + ' (dark)') : null };
    this.groups.add(group);
    group.glow.entity.on('destroy', () => this.groups.delete(group));
    this.apply(group);
  }

  /** Switches every chunk's lights for the hour in a season; only does work when a share changes. */
  update(hour: number, season: Season = 'summer') {
    const w = windowShares(hour, season),
      p = porchShare(hour, season);
    const stamp = `${w.evening.toFixed(3)}|${w.morning.toFixed(3)}|${p.toFixed(3)}|${holidayShare(hour, season).toFixed(3)}`;
    this.hour = hour;
    this.season = season;
    if (stamp === this.stamp) return;
    this.stamp = stamp;
    for (const g of this.groups) this.apply(g);
  }

  private apply(g: Group) {
    const { lit, dark } = litRanges(g.levels, sharesFor(g.kind, this.hour, this.season));
    const vertex = (i: number) => (i <= 0 ? 0 : g.ends[i - 1]);
    const range = (part: { entity: Entity; mesh: Mesh }, [a, b]: [number, number]) => {
      const start = vertex(a),
        end = vertex(b);
      part.entity.enabled = end > start;
      const prim = part.mesh.primitive[0];
      prim.base = start;
      prim.count = Math.max(0, end - start);
    };
    range(g.glow, lit);
    if (g.dark) range(g.dark, dark[0]);
  }
}
