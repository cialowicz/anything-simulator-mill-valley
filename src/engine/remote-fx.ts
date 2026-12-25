// What other players fire and set off, seen and heard here: their shots' flashes and tracers,
// their rockets in flight, their blasts, their horns, and the police cars chasing them. Played
// a little in the past, as the players themselves are drawn. Only seen and heard: what it does
// to the town is the server's, and to you, a match's. See
// specs/31-multiplayer.md#what-everyone-sees-and-hears.
import { escortObstacles, type CopHit, type DrawnEscort } from '../gameplay/escort-hits';
import type { AppBase } from 'playcanvas';
import { V3 } from '../physics/math';
import type { PhysicsWorld } from '../physics/world';
import type { KinematicBox } from '../physics/vehicle';
import { specs, type ModelId } from '../gameplay/vehicles';
import type { Shot } from '../gameplay/simulation';
import type { LobbyClient } from '../net/client';
import { outboxRules } from '../net/outbox';
import type { RidePose } from '../net/presence';
import { hornOf, styleOf } from '../audio/horns';
import type { SoundSystem } from '../audio/sound';
import type { Effects } from './effects';
import { RemoteVehicle, type RemoteAction } from './remote-players';
import type { Dent } from '../gameplay/damage';

/** Seconds between two sounds of one player's weapon (a Vulcan fires 100 a second). */
const soundEvery = 0.06;
/** Seconds a chase car missing from its owner's updates is still drawn. */
const escortGone = 1;

export class RemoteFx {
  private readonly heard = new Map<string, number>();
  private readonly escorts = new Map<string, { vehicle: RemoteVehicle; pose: RidePose; owner: string }>();
  private elapsed = 0;
  /** A dent in the vehicle player `id` drives. */
  dented: (id: string, d: Dent) => void = () => {};
  /** A blast of theirs went off here, for the camera's shake. */
  onBlast: (at: { x: number; y: number; z: number }, big: boolean) => void = () => {};
  /** What has played here so far, and the last shot's weapon: for checking it in the browser. */
  readonly played = { shots: 0, blasts: 0, honks: 0, swings: 0, lastShot: null as string | null };

  constructor(
    private readonly app: AppBase,
    private readonly world: PhysicsWorld,
    private readonly client: () => LobbyClient | null,
    private readonly effects: Effects,
    private readonly audio: SoundSystem,
    /** Where a player is drawn now, and in what, for their horn. */
    private readonly whereIs: (id: string) => { x: number; y: number; z: number; model?: string } | null,
    /** A player fired or swung: for their body's recoil, swing, punch or slash. */
    private readonly acted: (id: string, a: RemoteAction) => void = () => {},
  ) {}

  /** Plays what's due and draws the chase cars; `eye` is the camera. */
  update(dt: number, eye: { x: number; y: number; z: number }) {
    this.elapsed += dt;
    const client = this.client();
    if (!client || client.status !== 'open') {
      this.clear();
      return;
    }
    const time = client.drawTime();
    const fx = client.fx;
    let due = 0;
    while (due < fx.length && fx[due].time <= time) due++;
    for (const { id, fx: f } of fx.splice(0, due)) {
      if (f.k === 'shot') {
        const from = new V3(...f.f);
        const shot: Shot = { weapon: f.w, from, to: new V3(...f.t), hit: (f.h ?? null) as Shot['hit'] };
        this.effects.shot(shot);
        this.played.shots++;
        this.played.lastShot = f.w;
        this.acted(id, { move: 'shot' });
        const key = `${id} ${f.w}`;
        if (this.elapsed - (this.heard.get(key) ?? -Infinity) >= soundEvery) {
          this.heard.set(key, this.elapsed);
          this.audio.shotAt(f.w, from);
        }
        // Then where it strikes, as theirs did: metal, flesh, or the world.
        if (f.h && f.w !== 'rpg') this.audio.impact(f.h === 'car' || f.h === 'vehicle' ? 'metal' : f.h === 'world' ? 'world' : 'flesh', shot.to);
      } else if (f.k === 'blast') {
        const at = { x: f.at[0], y: f.at[1], z: f.at[2] };
        if (f.big || f.sh) this.effects.explosion(at);
        else this.effects.blast(at);
        this.audio.boom(at, !!f.big, !!f.sh);
        this.onBlast(at, !!(f.big || f.sh));
        this.played.blasts++;
      } else if (f.k === 'dent') {
        // A dent in the vehicle they drive.
        this.dented(id, { point: f.p, normal: f.n, depth: f.d });
      } else if (f.k === 'swing') {
        // Their bat, fist or claws: the move on their body, a whoosh, and a pow where it landed.
        const at = f.at ? { x: f.at[0], y: f.at[1], z: f.at[2] } : this.whereIs(id);
        if (f.at && at) this.effects.thwack(at);
        if (at) this.audio.swingAt(!!f.at, at);
        this.acted(id, f.h ? { move: f.m, hand: f.h === 'l' ? 'left' : 'right' } : { move: f.m });
        this.played.swings++;
      } else if (f.k === 'crash') {
        // Their vehicle's crash, as they heard it.
        this.audio.crashAt({ x: f.at[0], y: f.at[1], z: f.at[2] }, f.i, f.c);
      } else {
        const at = this.whereIs(id);
        if (at) this.audio.honkAt(at, f.bell ? 0.3 : 0.5, hornOf(styleOf(at.model)));
        this.played.honks++;
      }
    }
    this.drawEscorts(dt, client, time, eye);
  }

  /** Others' rockets in flight, carried on along their velocity since their last update. */
  rockets(): { position: V3; velocity: V3; missile: boolean }[] {
    const client = this.client();
    if (!client || client.status !== 'open') return [];
    const time = client.drawTime();
    const out: { position: V3; velocity: V3; missile: boolean }[] = [];
    for (const { time: sent, list } of client.rockets.values()) {
      const age = time - sent;
      if (age < -0.2 || age > outboxRules.rocketGone) continue;
      const t = Math.max(0, age);
      for (const [x, y, z, vx, vy, vz, missile] of list) out.push({ position: new V3(x + vx * t, y + vy * t, z + vz * t), velocity: new V3(vx, vy, vz), missile: missile === 1 });
    }
    return out;
  }

  private drawEscorts(dt: number, client: LobbyClient, time: number, eye: { x: number; y: number; z: number }) {
    const present = new Set(client.present().map((p) => p.id));
    const seen = new Set<string>();
    for (const [key, e] of client.escorts) {
      if (!present.has(e.owner) || time - e.track.latest > escortGone) continue;
      const pose = e.track.sample(time);
      if (pose?.k !== 'ride' || !(pose.model in specs)) continue;
      seen.add(key);
      const model = pose.model as ModelId;
      const look = `${model}-${(pose.paint ?? -1).toString(16)}`;
      let drawn = this.escorts.get(key);
      if (drawn && drawn.vehicle.key !== look) {
        drawn.vehicle.destroy();
        drawn = undefined;
      }
      if (!drawn) this.escorts.set(key, (drawn = { vehicle: new RemoteVehicle(this.app, look, model, pose.paint), pose, owner: e.owner }));
      drawn.pose = pose;
      drawn.vehicle.update(dt, pose, this.world, eye, time);
    }
    for (const [key, e] of this.escorts)
      if (!seen.has(key)) {
        e.vehicle.destroy();
        this.escorts.delete(key);
      }
  }

  /** Other players' chase cars as drawn here, with whose they are: for shots and blasts to hit. */
  drawnEscorts(): DrawnEscort[] {
    return [...this.escorts.values()].map(({ owner, pose }) => ({ owner, pose }));
  }

  /** Sends a bump on another player's chase car to them: `points` of wear and a shove. */
  onEscortHit?: CopHit;

  /** The chase cars near (x, z), solid like other players' vehicles: running into one hurts it, and is attacking the police. */
  obstacles(x: number, z: number, radius: number): KinematicBox[] {
    return escortObstacles(this.drawnEscorts(), x, z, radius, (owner, vid, n, push) => this.onEscortHit?.(owner, vid, n, push));
  }

  /** The chase cars with their sirens on, for the town's sirens. */
  sirens(): { key: string; at: { x: number; y: number; z: number } }[] {
    const out: { key: string; at: { x: number; y: number; z: number } }[] = [];
    for (const [key, { pose }] of this.escorts) if (pose.siren) out.push({ key: `escort ${key}`, at: { x: pose.x, y: pose.y + 1, z: pose.z } });
    return out;
  }

  private clear() {
    for (const e of this.escorts.values()) e.vehicle.destroy();
    this.escorts.clear();
  }
}
