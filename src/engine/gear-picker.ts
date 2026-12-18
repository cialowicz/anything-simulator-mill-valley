import { gearChoice, racingGear } from '../gameplay/formula-gear';
import { formulaPaints } from '../gameplay/vehicles';
import { bindPerson } from '../gameplay/skinning';
import { personModel } from '../world/models/people';
import { racingHelmet } from '../world/models/racing-gear';
import type { PersonLook } from '../world/models/types';
import { projectPreview } from './formula-actors';

type Choice = ReturnType<typeof gearChoice>;
type Piece = 'raceHelmet' | 'raceSuit';
const hex = (color: number) => '#' + color.toString(16).padStart(6, '0');

function choices(key: Piece, label: string, paint: number) {
  return `<fieldset><legend>${label}</legend>
    ${[-1, ...formulaPaints.keys()]
      .map((i) => {
        const p = formulaPaints[i < 0 ? paint : i];
        const colors =
          p === formulaPaints[2] ? '#009650 25%,#ffd72b 25% 50%,#ed2a23 50% 75%,#1056b7 75%' : hex(p.body) + ' 58%,' + hex(p.trim) + ' 58%';
        return `<button data-piece="${key}" value="${i}"><i style="background:linear-gradient(115deg,${colors})"></i>${i < 0 ? 'Match car' : p.name}<span aria-hidden="true">✓</span></button>`;
      })
      .join('')}
  </fieldset>`;
}

/** One transient studio shared by the You tab, the garage and the live grid.
 * The canvas backing stores and draft disappear when the dialog closes. */
export function chooseGear(look: PersonLook, paint: number, apply: (choice: Choice) => void, live = false) {
  const dialog = document.createElement('dialog');
  dialog.id = 'gear-picker';
  dialog.setAttribute('aria-label', 'Racing gear');
  const draft = gearChoice(look);
  dialog.innerHTML = `
    <header><div><small>FORMULA 88 &nbsp; / &nbsp; ${live ? 'Race continues' : 'DRIVER'}</small>
      <h2>Racing gear</h2></div><button data-match>Match both to car</button></header>
    <div class="gear-content">
      <div class="gear-studio">
        <div class="gear-view">
          <canvas width="300" height="760" aria-label="Driver preview"></canvas>
          <canvas width="300" height="320" aria-label="Helmet close-up"></canvas>
        </div>
        <label>Rotate <input type="range" aria-label="Rotate driver" min="-180" max="180" value="24"></label>
      </div>
      <div class="gear-options">
        <div class="gear-pieces">${choices('raceHelmet', 'Helmet', paint)}${choices('raceSuit', 'Racing suit', paint)}</div>
        <label><input type="checkbox" name="wearHelmet"> Wear helmet outside the car</label>
        <label><input type="checkbox" name="wearSuit"> Wear suit outside the car</label>
      </div>
    </div>
    <footer><span>Car · ${formulaPaints[paint].name}</span><button data-cancel>Cancel</button><button data-apply>Apply</button></footer>`;
  document.body.append(dialog);
  const [driver, close] = dialog.querySelectorAll('canvas');
  const angle = dialog.querySelector<HTMLInputElement>('input[type=range]')!;
  const buttons = dialog.querySelectorAll<HTMLButtonElement>('[data-piece]');
  function refresh() {
    for (const b of buttons) b.setAttribute('aria-pressed', String(draft[b.dataset.piece as Piece] === Number(b.value)));
    const { helmet, suit } = racingGear(draft, paint);
    const model = personModel({
      ...look,
      suit: undefined,
      costume: 'none',
      uniform: undefined,
      candyBag: 'none',
      raceHelmet: helmet,
      raceSuit: suit,
      wearSuit: true,
      wearHelmet: true,
    });
    const body = bindPerson(model).mesh,
      head = racingHelmet(helmet);
    const draw = () => {
      const a = (Number(angle.value) * Math.PI) / 180 - Math.PI / 2;
      projectPreview(driver, body, a, 0.07, Math.min(410, 680 / model.height), model.height * 0.51);
      projectPreview(close, head, a, 0.16, 765, 0.01);
    };
    angle.oninput = draw;
    draw();
  }
  for (const b of buttons)
    b.onclick = () => {
      draft[b.dataset.piece as Piece] = Number(b.value);
      refresh();
    };
  for (const key of ['wearHelmet', 'wearSuit'] as const) {
    const box = dialog.querySelector<HTMLInputElement>('[name=' + key + ']')!;
    box.checked = draft[key];
    box.onchange = () => (draft[key] = box.checked);
  }
  dialog.querySelector<HTMLButtonElement>('[data-match]')!.onclick = () => {
    draft.raceHelmet = draft.raceSuit = -1;
    refresh();
  };
  const view = dialog.querySelector<HTMLElement>('.gear-view')!;
  view.onpointerdown = (e) => {
    view.setPointerCapture(e.pointerId);
    const start = Number(angle.value),
      x = e.clientX;
    view.onpointermove = (move) => {
      if (!view.hasPointerCapture(move.pointerId)) return;
      angle.value = String(((start + (move.clientX - x) * 1.6 + 540) % 360) - 180);
      angle.dispatchEvent(new Event('input'));
    };
  };
  dialog.onkeydown = (e) => e.stopPropagation();
  dialog.onmousemove = (e) => e.stopPropagation();
  dialog.querySelector<HTMLButtonElement>('[data-cancel]')!.onclick = () => dialog.close();
  dialog.querySelector<HTMLButtonElement>('[data-apply]')!.onclick = () => {
    apply(draft);
    dialog.close();
  };
  dialog.addEventListener('close', () => dialog.remove(), { once: true });
  refresh();
  dialog.showModal();
  return dialog;
}
