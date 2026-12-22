// A rally stage's pace notes on screen (specs/85-rally-stages.md#pace-notes): the next bend, how
// far off it is, and the one after it. And the countdown on the start line, a time trial's too.
import type { Activities } from '../gameplay/activities';
import { calls, StageProgress, type PaceNote } from '../gameplay/rally';
import type { Simulation } from '../gameplay/simulation';
import { distanceText } from '../gameplay/units';

/** How far each number's arrow bends, degrees; a hairpin turns right round. */
const bends = [115, 95, 75, 55, 38, 22];

function arrow(note: PaceNote) {
  if (!note.side) return 'M6 22 H26 M6 16 H26 M6 10 H26';
  if (note.say.startsWith('Hairpin')) return 'M10 29 V13 A6 6 0 0 1 22 13 V23 M17 18 L22 23 L27 18';
  const a = (bends[Number(note.say.at(-1)) - 1] * Math.PI) / 180;
  const x = 13 + 13 * Math.sin(a), y = 17 - 13 * Math.cos(a);
  const barb = (by: number) => `${(x - 6 * Math.sin(a + by)).toFixed(1)} ${(y + 6 * Math.cos(a + by)).toFixed(1)}`;
  return `M13 29 V17 L${x.toFixed(1)} ${y.toFixed(1)} M${barb(0.75)} L${x.toFixed(1)} ${y.toFixed(1)} L${barb(-0.75)}`;
}

export function installPaceNotes(game: Simulation, activities: Activities) {
  const box = document.getElementById('pace')!;
  const svg = box.querySelector('svg')!, path = svg.querySelector('path')!;
  const say = box.querySelector('strong')!, far = box.querySelector('b')!, then = box.querySelector('small')!;
  const count = document.getElementById('countdown')!;
  let progress: StageProgress | null = null;
  let run: Activities['running'] = null, since = 0;
  const set = (e: Element, words: string) => {
    if (e.textContent !== words) e.textContent = words;
  };

  return {
    frame(dt: number) {
      const go = activities.countdown;
      if (count.hidden !== !go) count.hidden = !go;
      if (go) set(count, String(go));
      const r = activities.running?.kind === 'trial' ? activities.running : null;
      const stage = r && activities.map.trials[r.trial];
      const on = !!(stage?.notes && game.car);
      if (document.body.classList.contains('on-stage') !== on) document.body.classList.toggle('on-stage', on);
      if (!r || !stage?.notes || !game.car) {
        run = progress = null;
        box.hidden = true;
        return;
      }
      // Each start is a new run, Delete's too.
      if (run !== r) {
        run = r;
        progress = new StageProgress(stage.points);
        since = 1;
      }
      since += dt;
      if (since < 0.1) return;
      since = 0;
      const { x, z } = game.car.body.position;
      const next = calls(stage.notes, progress!.at(x, z, (r.next * stage.length) / stage.gates.length), game.car.speed);
      box.hidden = !next.length;
      if (!next.length) return;
      const [{ note, left }, after] = next;
      box.classList.toggle('slow', note.slow);
      if (box.dataset.note !== note.say) {
        box.dataset.note = note.say;
        path.setAttribute('d', arrow(note));
        svg.classList.toggle('left', note.side < 0);
      }
      set(say, note.say);
      set(far, left > 5 ? distanceText(left) : 'Now');
      set(then, after ? `then ${after.note.say}` : '');
    },
  };
}
