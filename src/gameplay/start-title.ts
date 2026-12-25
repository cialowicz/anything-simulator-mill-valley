// Starting titles (specs/88-starting-titles.md): what's just started and where, once a start.
// Watches what's running and the story's mission rather than being told by each job.
import { missionTitles } from './story';
import type { StepId } from './story-steps';

export const startTitleRules = {
  /** How long a title is up, s; the stylesheet's fade takes as long (#start-title). */
  shown: 3.5,
  /** The same thing started again this soon after it ended is a retry, and goes without, s. */
  again: 60,
  /** A cut said it already, if it was up this lately, s. */
  afterCut: 3,
};

export interface StartTitle {
  name: string;
  /** Where, or '' when it's unknown or in the name already. */
  place: string;
}

/** `name` as X's question has it ("the pizza shift"), as a title, at `place`. */
export function titleOf(name: string, place: string): StartTitle {
  return { name: name.charAt(0).toUpperCase() + name.slice(1), place: name.includes(place) ? '' : place };
}

/** Steps of the story that aren't missions: before the first, and each act's end. */
const untitled: ReadonlySet<StepId> = new Set<StepId>(['meet', 'done', 'over']);

export class StartTitles {
  private running: string | null | undefined;
  private mission: StepId | undefined;
  private readonly ended = new Map<string, number>();
  private job: string | null = null;
  private story: string | null = null;
  private cutAt = -Infinity;
  private busyUntil = -Infinity;

  /** Call each frame: the title to bring up now, or null. `now` in seconds, `cutting` while a cut's screen is up. */
  step(at: { now: number; running: string | null; mission: StepId; cutting: boolean; place: string }): StartTitle | null {
    const { now, running, mission } = at;
    // The first look is at what a save was in the middle of.
    if (this.mission === undefined) {
      this.mission = mission;
      this.running = running;
    }
    if (running !== this.running) {
      if (this.running) this.ended.set(this.running, now);
      this.running = running;
      const before = running === null ? undefined : this.ended.get(running);
      this.job = running !== null && (before === undefined || now - before >= startTitleRules.again) ? running : null;
    }
    if (mission !== this.mission) {
      this.mission = mission;
      this.story = untitled.has(mission) ? null : missionTitles[mission];
    }
    if (at.cutting) this.cutAt = now;
    if (now - this.cutAt < startTitleRules.afterCut) {
      this.job = null;
      return null;
    }
    const name = this.job ?? this.story;
    if (name === null || now < this.busyUntil) return null;
    if (this.job !== null) this.job = null;
    else this.story = null;
    this.busyUntil = now + startTitleRules.shown;
    return titleOf(name, at.place);
  }
}
