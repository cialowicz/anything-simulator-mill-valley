// What every Fire Season mission from Red Flag Day on is to the activities (specs/63-fire-season.md):
// they start it, step it, show its objective, and save its stars when it ends.
import type { Point } from '../world/map';
import type { ActivityHost, ObjectiveTarget } from './activities';
import type { Dropper, DropScene } from './danger-close';
import type { Wildfire } from './wildfire';

export const fireRunRules = {
  /** A crew stays after it's won till you're this far from them, m. */
  linger: 300,
};

/** A fire's mark on the maps. */
export interface FireMark extends Point {
  id: string;
  state: 'burning' | 'out' | 'away';
  homes: boolean;
  /** Until it gets away: "1:20"; and how near that is, 0–1. */
  left: string;
  urgent: number;
}

export interface FireObjective {
  text: string;
  target: ObjectiveTarget | null;
  /** Headings to fly, and a line to fly along. */
  headings?: number[];
  line?: [Point, Point];
  marks?: FireMark[];
  /** With no target, what you're to do is right where you are: the nearest vehicle isn't pointed at instead. */
  here?: boolean;
}

/** How a run ended: what's said of it, for `seconds`; only one that's won counts. */
export interface FireRunEnd {
  won: boolean;
  stars: number;
  said: string;
  seconds?: number;
}

export interface FireRun {
  /** It's called this when it starts, ends and is asked about. */
  readonly name: string;
  /** Flown in Tanker 122: it's over if you leave her, or wreck her. */
  readonly tanker: boolean;
  ended: FireRunEnd | null;
  step(dt: number, plane: Dropper | null, wind: Point, host: ActivityHost): void;
  objective(): FireObjective;
  /** Its fires, to draw. */
  wildfires(): readonly Wildfire[];
  /** Retardant has landed, coating `radius` m round (x, z). */
  retardant?(x: number, z: number, radius: number): void;
  /** Q (Drop on a touch screen) would do something now, and what it's called; and doing it (Smokejumpers' going to the back). */
  canGo?(host: ActivityHost): boolean;
  go?(host: ActivityHost): boolean;
  word?(): string;
  /** The button's wanted now: it shows over whatever's being said. */
  readonly urgent?: boolean;
  /** Marker smoke in your hand could be thrown now. */
  readonly ready?: boolean;
  /** The hour it's held at, given when the sun sets. */
  hour?(sunset: number): number;
  /** What a drop landing at `p` now would do. */
  aimAt?(p: Point): 'crew' | 'line' | 'off';
  /** The crew, the line's panels and the marker smoke, to draw. */
  scene?(): DropScene | null;
  /** After it's won, the crew still there and going about their work, stepped until it says false: they've been left. */
  linger?(dt: number, host: ActivityHost): boolean;
  /** Its fire burns on meanwhile. */
  readonly burnsOn?: boolean;
  /** Ground kept clear of monsters, lions and coyotes, while you're on it or on your way down to it. */
  quiet?(): { x: number; z: number; radius: number } | null;
  /** Puts its fires out: it's over, whatever became of it. */
  stop(host: ActivityHost): void;
}
