// Lights that switch on and off through the night (windows, porch lamps and their pools): each
// chunk's are sorted by bedtime, so the lit ones are drawn as one run of a glowing mesh and the
// rest as one run of a plain copy. Switching costs nothing but two draw ranges.
import { type AppBase, Entity, type Material, type Mesh, MeshInstance } from 'playcanvas';
import { halloweenShare, holidayShare, litRanges, porchShare, windowShares } from '../gameplay/night-lights';
import type { Season } from '../gameplay/seasons';
import type { LitWindows } from '../world/lit-windows';
import type { PackedMesh } from '../world/lowpoly';
import { letGoOfCopy, toMesh } from './meshes';

type Kind = 'window' | 'porch' | 'holiday' | 'halloween';

interface Group {
  kind: Kind;
  levels: number[];
  ends: number[];
  glow: { entity: Entity; mesh: Mesh };
  dark: { entity: Entity; mesh: Mesh } | null;
}

const sharesFor = (kind: Kind, hour: number, season: Season) =>
  kind === 'window'
    ? windowShares(hour, season)
    : {
        evening: kind === 'holiday' ? holidayShare(hour, season) : kind === 'halloween' ? halloweenShare(hour, season) : porchShare(hour, season),
        morning: 0,
      };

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
    const { mesh, levels, ends } = lights.sorted();
    const shaded = dark !== null;
    // No closures here: one made here would share this call's scope, and keep `mesh` (hundreds
    // of MB across the town) alive as long as the chunk stands (specs/35-graphics.md#memory).
    this.track({
      kind,
      levels,
      ends,
      glow: this.part(parent, mesh, glow, name, shaded),
      dark: dark ? this.part(parent, mesh, dark, name + ' (dark)', shaded) : null,
    });
  }

  /** Uploads the lights as one mesh under `parent`, keeping no copy of them. */
  private part(parent: Entity, data: PackedMesh, material: Material, label: string, shaded: boolean) {
    const mesh = toMesh(this.app.graphicsDevice, data);
    // Switching only moves the drawn range, so the chunk's copy can go (it's rebuilt with the chunk).
    letGoOfCopy(mesh);
    const entity = new Entity(label);
    entity.addComponent('render', { meshInstances: [new MeshInstance(mesh, material)], castShadows: false, receiveShadows: shaded });
    parent.addChild(entity);
    return { entity, mesh };
  }

  /** Switches the group with the rest from now on, until its chunk goes. */
  private track(group: Group) {
    this.groups.add(group);
    group.glow.entity.on('destroy', () => this.groups.delete(group));
    this.apply(group);
  }

  /** Switches every chunk's lights for the hour in a season; only does work when a share changes. */
  update(hour: number, season: Season = 'summer') {
    const w = windowShares(hour, season),
      p = porchShare(hour, season);
    const stamp = `${w.evening.toFixed(3)}|${w.morning.toFixed(3)}|${p.toFixed(3)}|${holidayShare(hour, season).toFixed(3)}|${halloweenShare(hour, season).toFixed(3)}`;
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
