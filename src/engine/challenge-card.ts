// A flight or speedboat challenge's results card, while it shows (specs/43-flight-challenges.md#scoring):
// each part's points, the total and the medal, how it compares with your best, and Delete to go again.
// A Canopy Line timed run's card too (specs/55-muir-woods.md#free-ride-and-the-timed-run).
import { clockTime, type Activities } from '../gameplay/activities';
import type { Medal } from '../gameplay/activities';
import { lid } from '../gameplay/dot';
import { touchPrompt } from '../controls/touch-layout';
import { ziplineRules } from '../gameplay/zipline';

/** What a results card says: its title, a row per part (name, points), the total, the medal and the last line. */
export interface CardView {
  title: string;
  rows: [string, string][];
  total: string;
  medal: Medal | null;
  compare: string;
  /** Off to the side rather than over you. */
  aside?: boolean;
}

const medalName = (m: Medal | null) => (m ? m[0].toUpperCase() + m.slice(1) : 'No medal');

/** The card for a finished Canopy Line run: arrivals out of 60 (how many smooth, bumpy, slammed), time out of 40. */
export function canopyCard(r: NonNullable<Activities['canopyResult']>): CardView {
  const count = (g: string) => r.grades.filter((x) => x === g).length;
  const smooth = count('smooth'),
    bumpy = count('bumpy'),
    slam = count('slam');
  const how = [`${smooth} smooth`, ...(bumpy ? [`${bumpy} bumpy`] : []), ...(slam ? [`${slam} slam${slam > 1 ? 's' : ''}`] : [])].join(', ');
  const { arrivals, time } = ziplineRules.score;
  return {
    title: 'Canopy Line · Finished',
    rows: [
      [`Arrivals · ${how}`, `${r.score.arrivals} / ${arrivals}`],
      [`Time · ${clockTime(r.time)}, par ${clockTime(r.par)}`, `${r.score.time} / ${time}`],
    ],
    total: `${r.score.total} points · ${medalName(r.score.medal)}`,
    medal: r.score.medal,
    compare: `${r.compare.replace(/^ · /, '')}${r.compare ? ' · ' : ''}Delete to ride again`,
  };
}

/** The card for a flight or speedboat challenge. */
function challengeView(r: NonNullable<Activities['result']>): CardView {
  const { ended, course } = r;
  const reason = { landed: 'Landed', crashed: course.craft === 'speedboat' ? 'Capsized' : 'Crashed', climbed: 'Climbed', time: 'Out of time', finished: 'Finished', delivered: 'Delivered' }[ended.reason];
  const rows: [string, number, number][] = [
    [course.craft === 'speedboat' ? `Gates · ${r.gates} / ${course.rings.length}` : 'Rings', ended.parts.rings, course.parts.rings],
    ['Sugar', ended.parts.sugar, course.parts.sugar ?? 0],
    ['Balloons', ended.parts.balloons, course.parts.balloons],
    ['Climb', ended.parts.climb, course.parts.climb],
    [course.voyage ? `Time · ${clockTime(ended.time)}` : 'Time', ended.parts.time, course.parts.time],
    ['Landing', ended.parts.landing, course.parts.landing],
  ];
  return {
    title: `${course.name} · ${reason}`,
    rows: rows.filter(([, , of]) => of > 0).map(([name, got, of]) => [name, `${got} / ${of}`]),
    total: `${ended.total} points · ${medalName(ended.medal)}`,
    medal: ended.medal,
    compare: `${r.compare.replace(/^ · /, '')}${r.compare ? ' · ' : ''}Delete to ${course.craft === 'speedboat' ? 'go' : 'fly'} again`,
  };
}

/** Returns what shows the card for the latest result, called each frame. `other` gives the Dipsea's (specs/60-dipsea.md). */
export function challengeCard(activities: Activities, other: () => CardView | null = () => null) {
  const card = document.getElementById('challenge-card')!;
  const log = document.createElement('div');
  log.className = 'tin-lid';
  const quote = document.createElement('div');
  quote.className = 'dot-line';
  card.querySelector('.compare')!.before(log, quote);
  let cardFor: object | null = null;
  const showCard = () => {
    const raced = other();
    const r: object | null = raced ?? activities.result ?? activities.canopyResult;
    card.hidden = !r;
    if (!r || cardFor === r) return;
    cardFor = r;
    const view = raced ?? (activities.result ? challengeView(activities.result) : canopyCard(activities.canopyResult!));
    card.classList.toggle('aside', view.aside ?? false);
    const trip = r === activities.result && activities.result.course.voyage ? activities.result : null;
    card.classList.toggle('voyage', !!trip);
    quote.textContent = trip?.line ?? '';
    quote.hidden = !quote.textContent;
    log.hidden = !(trip?.line && trip.course.id !== 'sugarRun');
    if (!log.hidden) {
      const best = activities.progress.dashRecord;
      const times = [lid.first, lid.second, lid.finish].map(clockTime).join('  ·  ');
      log.textContent = `Dot & Ruth · 1968\n${times}${best ? `\n${best.name} · ${clockTime(best.time)}` : ''}`;
    }
    card.querySelector('.title')!.textContent = view.title;
    card.querySelector('.parts')!.replaceChildren(
      ...view.rows.map(([name, points]) => {
        const li = document.createElement('li');
        const a = document.createElement('span'),
          b = document.createElement('span');
        a.textContent = name;
        b.textContent = points;
        li.append(a, b);
        return li;
      }),
    );
    const total = card.querySelector('.total')!;
    total.textContent = view.total;
    total.className = `total ${view.medal ?? ''}`;
    card.querySelector('.compare')!.textContent = document.body.classList.contains('touch-play') ? touchPrompt(view.compare) : view.compare;
  };
  return showCard;
}
