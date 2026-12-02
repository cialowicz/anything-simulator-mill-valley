// A flight or speedboat challenge's results card, while it shows (specs/43-flight-challenges.md#scoring):
// each part's points, the total and the medal, how it compares with your best, and R to go again.
import type { Activities } from '../gameplay/activities';

/** Returns what shows the card for the latest result, called each frame. */
export function challengeCard(activities: Activities) {
  const card = document.getElementById('challenge-card')!;
  let cardFor: object | null = null;
  const showCard = () => {
    const r = activities.result;
    card.hidden = !r;
    if (!r || cardFor === r) return;
    cardFor = r;
    const { ended, course } = r;
    const medal = ended.medal ? ended.medal[0].toUpperCase() + ended.medal.slice(1) : 'No medal';
    const reason = { landed: 'Landed', crashed: course.craft === 'speedboat' ? 'Capsized' : 'Crashed', climbed: 'Climbed', time: 'Out of time', finished: 'Finished', delivered: 'Delivered' }[ended.reason];
    card.querySelector('.title')!.textContent = `${course.name} · ${reason}`;
    const parts = card.querySelector('.parts')!;
    const rows: [string, number, number][] = [
      [course.craft === 'speedboat' ? 'Gates' : 'Rings', ended.parts.rings, course.parts.rings],
      ['Sugar', ended.parts.sugar, course.parts.sugar ?? 0],
      ['Balloons', ended.parts.balloons, course.parts.balloons],
      ['Climb', ended.parts.climb, course.parts.climb],
      ['Time', ended.parts.time, course.parts.time],
      ['Landing', ended.parts.landing, course.parts.landing],
    ];
    parts.replaceChildren(
      ...rows
        .filter(([, , of]) => of > 0)
        .map(([name, got, of]) => {
          const li = document.createElement('li');
          const a = document.createElement('span'),
            b = document.createElement('span');
          a.textContent = name;
          b.textContent = `${got} / ${of}`;
          li.append(a, b);
          return li;
        }),
    );
    const total = card.querySelector('.total')!;
    total.textContent = `${ended.total} points · ${medal}`;
    total.className = `total ${ended.medal ?? ''}`;
    card.querySelector('.compare')!.textContent = `${r.compare.replace(/^ · /, '')}${r.compare ? ' · ' : ''}R to ${course.craft === 'speedboat' ? 'go' : 'fly'} again`;
  };
  return showCard;
}
