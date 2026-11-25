// Where an edge's lanes lie across the road. Seen in the direction of travel, the oncoming
// lanes are on the left, then any center turn lane, then this direction's lanes, numbered
// from 0 on the left. Offsets are from the edge's centerline, positive to the right.
import type { Edge } from './map';

type Lanes = Pick<Edge, 'lanes' | 'width'>;

/** Lanes travelling the given way along the edge. */
export const lanesFor = (edge: Pick<Edge, 'lanes'>, forward: boolean) => Math.max(forward ? edge.lanes[0] : edge.lanes[1], 0);

/** Width of one lane: the road's width shared over all its lanes, at most 3.6 m. */
export function laneWidth(edge: Lanes) {
  return Math.min(3.6, edge.width / Math.max(1, edge.lanes[2], edge.lanes[0] + edge.lanes[1]));
}

/** Offset of lane `lane` (0 on the left) for travel along the edge (`forward`) or against it. */
export function laneCenter(edge: Lanes, forward: boolean, lane: number) {
  const w = laneWidth(edge);
  const [f, b] = edge.lanes;
  const total = Math.max(1, edge.lanes[2], f + b);
  const own = forward ? f : b;
  // Everything left of this direction's lanes: the oncoming lanes and any center lane.
  const left = total - own;
  return (-total / 2 + left + lane + 0.5) * w;
}

/**
 * Painted lines, as offsets right of the edge's own direction: the center lines between the two
 * directions (both sides of a center lane) and the dashes between lanes going the same way.
 */
export function laneLines(edge: Lanes): { center: number[]; dashes: number[] } {
  const w = laneWidth(edge);
  const [f, b] = edge.lanes;
  const total = Math.max(1, edge.lanes[2], f + b);
  const at = (k: number) => (-total / 2 + k) * w;
  const center = b > 0 ? (total > f + b ? [at(b), at(total - f)] : [at(b)]) : [];
  const dashes: number[] = [];
  for (let k = 1; k < b; k++) dashes.push(at(k));
  for (let k = 1; k < f; k++) dashes.push(at(total - f + k));
  return { center, dashes };
}
