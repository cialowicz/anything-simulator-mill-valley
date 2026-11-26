// Capture the flag's two flags: a pole with a cloth in its team's color, at its base, where it
// was dropped, or over its carrier. See specs/31-multiplayer.md#capture-the-flag.
import type { AppBase, Entity } from 'playcanvas';
import { MeshData } from '../world/lowpoly';
import type { Team } from '../net/lobby';
import type { MatchView } from '../net/match';
import type { ArenaGeometry } from '../gameplay/arena';
import { meshEntity } from './meshes';

const colors: Record<Team, number> = { red: 0xd8433a, blue: 0x3a6fd8 };

function flagMesh(color: number) {
  const m = new MeshData();
  m.cylinder([0, 0, 0], [0, 3.2, 0], 0.05, 0.04, 6, 0xd9d6cc);
  m.box(0, 3.2, 0, 0.14, 0.14, 0.14, 0xf2c230);
  // The cloth, out to one side of the pole, a little wavy.
  m.box(0.55, 2.75, 0, 1.0, 0.7, 0.04, color);
  m.box(1.1, 2.72, 0.03, 0.2, 0.62, 0.04, color);
  return m;
}

export class FlagMarkers {
  private readonly flags: Record<Team, Entity>;

  constructor(app: AppBase) {
    const make = (t: Team) => {
      const e = meshEntity(app.graphicsDevice, `${t} flag`, flagMesh(colors[t]), { castShadows: true });
      e.enabled = false;
      app.root.addChild(e);
      return e;
    };
    this.flags = { red: make('red'), blue: make('blue') };
  }

  /** Where each flag is now (null outside capture the flag), from the match and where carriers are drawn. */
  static where(match: MatchView | undefined, arena: ArenaGeometry | null, carrier: (id: string) => { x: number; y: number; z: number } | null) {
    if (!match?.flags || !arena) return null;
    const out = {} as Record<Team, { x: number; y: number; z: number; carried: boolean } | null>;
    for (const t of ['red', 'blue'] as Team[]) {
      const f = match.flags[t];
      if (f.at === 'home') out[t] = { ...arena.bases[t], carried: false };
      else if (f.at === 'dropped') out[t] = { x: f.x, y: f.y, z: f.z, carried: false };
      else {
        const p = carrier(f.by);
        // Over the carrier's head, or their vehicle's roof.
        out[t] = p ? { x: p.x, y: p.y + 1.2, z: p.z, carried: true } : null;
      }
    }
    return out;
  }

  update(where: ReturnType<typeof FlagMarkers.where>, time: number) {
    for (const t of ['red', 'blue'] as Team[]) {
      const e = this.flags[t];
      const p = where?.[t];
      e.enabled = !!p;
      if (!p) continue;
      e.setPosition(p.x, p.y, p.z);
      // The cloth turns a little in the wind, and streams behind a carrier.
      e.setEulerAngles(0, (time * 20 + (t === 'red' ? 0 : 140)) % 360, 0);
    }
  }
}
