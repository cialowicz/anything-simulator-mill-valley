// Hero Headquarters' elevator floor panel (specs/53-hero-headquarters.md#elevator): open while
// `game.liftPanel` is, listing the stops with the one you're at greyed out. 1–3 pick one (the
// key intercept in game.ts), and so does a click or a tap on its button.
import type { Simulation } from '../gameplay/simulation';
import { heroHQStops } from '../world/hero-hq-site';

export function installLiftPanel(game: Simulation, parent: HTMLElement = document.body) {
  const panel = document.createElement('div');
  panel.id = 'lift-panel';
  Object.assign(panel.style, {
    position: 'fixed',
    left: '50%',
    bottom: '22%',
    transform: 'translateX(-50%)',
    display: 'none',
    flexDirection: 'column-reverse',
    gap: '6px',
    padding: '10px 12px',
    background: 'rgba(20, 24, 30, 0.82)',
    border: '1px solid rgba(255, 223, 166, 0.6)',
    borderRadius: '10px',
    font: '600 15px system-ui, sans-serif',
    color: '#fff',
    zIndex: '30',
    pointerEvents: 'auto',
  } satisfies Partial<CSSStyleDeclaration>);
  const buttons = heroHQStops.map((stop, i) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.dataset.stop = String(i);
    b.textContent = `${i + 1}  ${stop.name}`;
    Object.assign(b.style, {
      minWidth: '220px',
      padding: '8px 14px',
      font: 'inherit',
      textAlign: 'left',
      color: '#2a1d0c',
      background: '#ffdfa6',
      border: 'none',
      borderRadius: '6px',
      cursor: 'pointer',
    } satisfies Partial<CSSStyleDeclaration>);
    // Before the touch controls or the canvas see it.
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      game.chooseLift(i);
    });
    panel.appendChild(b);
    return b;
  });
  parent.appendChild(panel);
  // The launch platform, marked while a rescue's launch waits there (specs/57-rescues.md#the-rescue-launch).
  const platform = heroHQStops.findIndex((s) => s.name === 'Launch Platform');
  let shown = '';
  return {
    /** Shows or hides it as the game's panel opens and closes. */
    update() {
      const from = game.liftPanel?.from ?? null;
      const mark = game.launchAim?.() ? platform : null;
      if (`${from}:${mark}` === shown) return;
      shown = `${from}:${mark}`;
      panel.style.display = from === null ? 'none' : 'flex';
      buttons.forEach((b, i) => {
        const here = i === from,
          rescue = i === mark && !here;
        b.disabled = here;
        b.style.opacity = here ? '0.45' : '1';
        b.style.background = rescue ? '#ffb347' : '#ffdfa6';
        b.style.boxShadow = rescue ? '0 0 0 2px #fff inset' : 'none';
        b.textContent = `${i + 1}  ${heroHQStops[i].name}${here ? ' · here' : rescue ? ' · rescue launch' : ''}`;
      });
    },
  };
}

/** The number key that picks a stop on the open panel: its index, or null. */
export function liftKey(code: string): number | null {
  const n = /^Digit([1-9])$/.exec(code);
  return n && Number(n[1]) <= heroHQStops.length ? Number(n[1]) - 1 : null;
}
