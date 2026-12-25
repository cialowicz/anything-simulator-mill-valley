// Starting titles (specs/88-starting-titles.md).
import { describe, expect, it } from 'vitest';
import { StartTitles, startTitleRules, titleOf } from '../../src/gameplay/start-title';
import { missionTitles } from '../../src/gameplay/story';
import { stepIds, type StepId } from '../../src/gameplay/story-steps';

const at = 'Downtown Mill Valley';
/** Steps `titles` a frame at a time, as the game does; what came up. */
function watch() {
  const titles = new StartTitles();
  let now = 0;
  const shown: string[] = [];
  const step = (seconds: number, running: string | null, mission: StepId = 'meet', cutting = false) => {
    for (let t = 0; t < seconds; t += 0.1) {
      now += 0.1;
      const title = titles.step({ now, running, mission, cutting, place: at });
      if (title) shown.push(title.name + (title.place ? ' / ' + title.place : ''));
    }
  };
  return { step, shown };
}

describe('starting titles', () => {
  it('say what starts and where, once', () => {
    const { step, shown } = watch();
    step(1, null);
    step(5, 'the pizza shift');
    expect(shown).toEqual([`The pizza shift / ${at}`]);
  });

  it('come again for something else, or the same one much later, but not for a retry', () => {
    const { step, shown } = watch();
    step(1, null);
    step(5, 'Bay Circuit');
    step(startTitleRules.again - 5, null);
    step(5, 'Bay Circuit');
    expect(shown).toHaveLength(1);
    step(5, 'Marsh Sweep');
    step(startTitleRules.again + 5, null);
    step(5, 'Marsh Sweep');
    expect(shown.map((s) => s.split(' / ')[0])).toEqual(['Bay Circuit', 'Marsh Sweep', 'Marsh Sweep']);
  });

  it('a long run retried soon after it ends goes without', () => {
    const { step, shown } = watch();
    step(1, null);
    step(startTitleRules.again * 3, 'Coast Run');
    step(5, null);
    step(5, 'Coast Run');
    expect(shown).toHaveLength(1);
  });

  it('say nothing on loading a save with a mission under way', () => {
    const { step, shown } = watch();
    step(5, 'the island story', 'nest');
    expect(shown).toEqual([]);
  });

  it("come for the story's missions, not its endings, and after a job's", () => {
    const { step, shown } = watch();
    for (const id of stepIds) step(startTitleRules.shown + 1, null, id);
    const missions = stepIds.filter((s) => !['meet', 'done', 'over'].includes(s));
    expect(shown).toEqual(missions.map((s) => `${missionTitles[s]} / ${at}`));

    const both = watch();
    both.step(1, null, 'sea');
    both.step(startTitleRules.shown * 2 + 1, 'the taxi shift', 'glow');
    expect(both.shown).toEqual([`The taxi shift / ${at}`, `Glow Watch / ${at}`]);
  });

  it('leave it to a cut that has just said it', () => {
    const { step, shown } = watch();
    step(1, null);
    step(3, 'Danger Close', 'meet', true);
    step(5, 'Danger Close');
    // The cut a moment after the start counts too; the watcher sees both in one frame.
    step(5, null);
    step(1, null, 'meet', true);
    step(5, 'Gold Mine Loop');
    expect(shown).toEqual([]);
  });

  it('read as a title, the place not said twice', () => {
    expect(titleOf('the plow run (Main Street)', at)).toEqual({ name: 'The plow run (Main Street)', place: at });
    expect(titleOf('Trick-or-treating · Homestead Valley', 'Homestead Valley')).toEqual({ name: 'Trick-or-treating · Homestead Valley', place: '' });
    expect(titleOf('Danger Close', '')).toEqual({ name: 'Danger Close', place: '' });
  });
});
