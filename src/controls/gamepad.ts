// The gamepad (specs/87-gamepad.md): read once a frame, it presses the keys, pushes the stick and
// turns the view through the same doors as the touch controls. pad-layout.ts says what does what.
import { aimSpeed, mouseLookSpeed, type Simulation } from '../gameplay/simulation';
import { menuBack, menuMove, menuPress, menuScroll, menuTab, mapOpen, mapZoom, topPanel } from './menu-pad';
import { padButtons, padDrive, padLook, padMenu, padName, padOrder, padRules, padStick, padStrip, padTrigger, type PadAction, type PadButton, type Way } from './pad-layout';
import { radioChoices, stickKeys, touchChoices, touchEmotes, type MenuItem, type TouchSituation } from './touch-layout';

/** What the gamepad needs from input.ts. */
export interface PadKeys {
  press(code: string): void;
  lift(code: string): void;
  pause(): void;
  usePad(on: boolean): void;
}

const ways: Way[] = ['up', 'down', 'left', 'right'];
type Sticks = { lx: number; ly: number; rx: number; ry: number; lt: number; rt: number };

export class GamepadControls {
  /** The gamepad was touched last: it has the game, and the words on screen name its buttons. */
  active = false;
  /** The gamepad's name, for its buttons' names. */
  id = '';
  /** What it's doing now, for the strip of keys. */
  situation: TouchSituation | null = null;
  private index = -1;
  private readonly down = new Set<PadButton>();
  /** Keys held by each button, and those held by the sticks and triggers. */
  private readonly held = new Map<PadButton, string>();
  private pushed: string[] = [];
  /** The More menu; `asked`, End activity has been picked once, and picked again ends it. */
  private menu: { items: MenuItem[]; at: number; asked?: boolean } | null = null;
  private readonly list: HTMLElement;
  /** The direction held in a menu, and how long until it repeats. */
  private way: Way | null = null;
  private wait = 0;
  private zoomWait = 0;

  constructor(
    private readonly game: Simulation,
    private readonly keys: PadKeys,
    private readonly situationNow: () => TouchSituation,
  ) {
    this.list = document.createElement('div');
    this.list.id = 'pad-menu';
    this.list.setAttribute('role', 'menu');
    this.list.setAttribute('aria-label', 'More');
    this.list.hidden = true;
    (document.querySelector('main') ?? document.body).append(this.list);
    // Anything else you touch has the game. Only real presses: the menus' are made up (menu-pad.ts).
    const other = (e: Event) => {
      if (e.isTrusted) this.use(false);
    };
    for (const type of ['keydown', 'pointerdown', 'wheel']) window.addEventListener(type, other, { capture: true, passive: true });
    window.addEventListener('gamepaddisconnected', (e) => {
      if (e.gamepad.index !== this.index || !this.active) return;
      this.use(false);
      if (!this.game.paused) this.keys.pause();
    });
  }

  private use(on: boolean) {
    if (on === this.active) return;
    this.active = on;
    this.keys.usePad(on);
    document.body.classList.toggle('pad-input', on);
    // Whose buttons the words on screen name (src/engine/say.ts).
    if (on) document.body.dataset.pad = this.id;
    else delete document.body.dataset.pad;
    if (!on) this.letGo();
  }

  /** Lets go of everything it holds. */
  private letGo() {
    for (const key of this.held.values()) this.keys.lift(key);
    this.held.clear();
    this.hold([]);
    this.game.pad = null;
    this.game.stick = null;
    this.openMenu(null);
  }

  /** The gamepad being played with: another takes over when something on it is pressed. */
  private read(): Gamepad | null {
    const pads = (navigator.getGamepads?.() ?? []).filter((p): p is Gamepad => !!p && p.connected && p.mapping === 'standard');
    const busy = (p: Gamepad) => p.buttons.some((b) => b.value > padRules.press) || p.axes.some((a) => Math.abs(a) > 0.5);
    const mine = pads.find((p) => p.index === this.index);
    const pad = mine && (busy(mine) || !pads.some(busy)) ? mine : (pads.find(busy) ?? mine ?? null);
    if (pad) {
      this.index = pad.index;
      this.id = pad.id;
      if (busy(pad)) this.use(true);
    }
    return pad;
  }

  /** Call each frame, before the game steps. */
  update(dt: number) {
    // Playing something else with it, in another window: this one's menus stay put.
    const pad = document.hasFocus() ? this.read() : null;
    if (!pad || !this.active) {
      this.down.clear();
      return;
    }
    const fresh: PadButton[] = [];
    const lifted: PadButton[] = [];
    padOrder.forEach((name, i) => {
      const value = pad.buttons[i]?.value ?? 0;
      const was = this.down.has(name);
      const now = value > (was ? padRules.release : padRules.press - 0.01);
      if (now && !was) (this.down.add(name), fresh.push(name));
      else if (!now && was) (this.down.delete(name), lifted.push(name));
    });
    for (const b of lifted) this.lift(b);
    const s: Sticks = { lx: pad.axes[0] ?? 0, ly: pad.axes[1] ?? 0, rx: pad.axes[2] ?? 0, ry: pad.axes[3] ?? 0, lt: pad.buttons[6]?.value ?? 0, rt: pad.buttons[7]?.value ?? 0 };
    if (this.game.paused || this.game.liftPanel) {
      for (const b of [...this.held.keys()]) this.lift(b);
      this.hold([]);
      this.game.pad = null;
      this.game.stick = null;
      this.openMenu(null);
      if (this.game.paused) this.menus(fresh, s, dt);
      else this.liftStops(fresh, dt);
      return;
    }
    const now = (this.situation = this.situationNow());
    if (this.menu) this.more(fresh, dt);
    else {
      const actions = padButtons(now);
      for (const b of fresh) {
        const action = actions.find((a) => a.button === b);
        if (action) this.press(action);
        // Pressing it may have paused the game, or opened a panel over it.
        if (this.game.paused) return;
      }
    }
    this.move(now, s, dt);
  }

  private press(action: PadAction) {
    if (action.press === 'pause') return this.keys.pause();
    if (action.press === 'more') return this.openMenu(padMenu(this.situation!));
    if (action.press === 'cycle') return this.game.cycleWeapon(action.button === 'lb' ? -1 : 1, true);
    this.keys.press(action.key!);
    if (action.press === 'hold') this.held.set(action.button, action.key!);
    else this.keys.lift(action.key!);
  }

  private lift(b: PadButton) {
    const key = this.held.get(b);
    if (!key) return;
    this.held.delete(b);
    // Unless the right stick holds the same key to look around.
    if (!this.pushed.includes(key)) this.keys.lift(key);
  }

  /** Holds the sticks' and triggers' keys, letting go of the ones before. */
  private hold(keys: string[]) {
    const pressed = new Set(this.held.values());
    for (const k of this.pushed) if (!keys.includes(k) && !pressed.has(k)) this.keys.lift(k);
    for (const k of keys) if (!this.pushed.includes(k)) this.keys.press(k);
    this.pushed = keys;
  }

  private move(now: TouchSituation, s: Sticks, dt: number) {
    const { game } = this;
    const left = padStick(s.lx, s.ly);
    const right = padStick(s.rx, s.ry);
    const looking = Boolean(right.x || right.y);
    const keys: string[] = [];
    const plane = now.mode === 'plane';
    game.pad = null;
    if (plane || now.mode === 'car') {
      const push = padDrive(s.lx, s.ly, s.rt, s.lt);
      // The keys too, for what only asks whether W or S is down.
      if (push.y > 0) keys.push('KeyW');
      if (push.y < 0) keys.push('KeyS');
      if (plane) {
        game.stick = null;
        const pedals = Number(this.down.has('rb')) - Number(this.down.has('lb'));
        game.pad = { power: push.y, pedals, stick: { x: left.x, y: -left.y || 0, side: left.x } };
      } else game.stick = push;
    } else if (now.mode === 'foot') {
      keys.push(...stickKeys(left.x, left.y, 1, !now.jetpack));
      game.stick = left.x || left.y ? { x: left.x, y: -left.y || 0, side: left.x } : null;
    } else game.stick = null;
    // In a vehicle the right stick looks around as the right button held does, and springs back;
    // where it aims something, or on foot, it turns the view and leaves it there.
    const spec = game.current?.spec;
    const aims = Boolean(spec && spec.kind !== 'plane' && spec.turret) || Boolean(game.gunner) || Boolean(game.rider && game.armory.current);
    const glances = (plane || now.mode === 'car') && !aims;
    if (glances && looking) keys.push('Mouse2');
    this.hold(keys);
    // The first frame only says so: the view's own from the next step.
    if (looking && (!glances || game.lookingAround)) {
      const turn = dt / mouseLookSpeed;
      game.look(padLook(right.x) * padRules.look.yaw * turn, padLook(right.y) * padRules.look.pitch * turn);
    } else if (plane && !looking && !game.yoking && !game.gunner && (left.x || left.y)) {
      const turn = (padRules.aim * dt) / aimSpeed;
      game.look(padLook(left.x) * turn, padLook(left.y) * turn);
    }
  }

  /** A direction pressed or held on the D-pad or left stick, repeating. */
  private direction(s: Sticks | null, dt: number): Way | null {
    const pressed = ways.find((w) => this.down.has(w));
    const far = s ? Math.max(Math.abs(s.lx), Math.abs(s.ly)) > padRules.menu : false;
    const pushed: Way | null = !far ? null : Math.abs(s!.lx) > Math.abs(s!.ly) ? (s!.lx > 0 ? 'right' : 'left') : s!.ly > 0 ? 'down' : 'up';
    const way = pressed ?? pushed;
    if (way !== this.way) {
      this.way = way;
      this.wait = padRules.repeat.first;
      return way;
    }
    if (!way || (this.wait -= dt) > 0) return null;
    this.wait = padRules.repeat.next;
    return way;
  }

  /** In the menu, or a panel over the game. */
  private menus(fresh: PadButton[], s: Sticks, dt: number) {
    const way = this.direction(s, dt);
    if (way) menuMove(way);
    menuScroll(padStick(s.rx, s.ry).y, dt);
    this.zoomWait = Math.max(0, this.zoomWait - dt);
    const zoom = padTrigger(s.rt) - padTrigger(s.lt);
    if (mapOpen() && Math.abs(zoom) > 0.3 && !this.zoomWait) {
      mapZoom(zoom);
      this.zoomWait = 0.2;
    }
    for (const b of fresh) {
      if (b === 'a') menuPress();
      else if (b === 'b' || b === 'start' || (b === 'back' && mapOpen())) {
        // Out of a panel; out of the menu itself, back to the game once it's begun.
        if (!menuBack() && topPanel()?.classList.contains('paused')) document.getElementById('play')!.click();
      } else if (b === 'lb') menuTab(-1);
      else if (b === 'rb') menuTab(1);
      else continue;
      return;
    }
  }

  /** Hero Headquarters' elevator panel, over the game: up and down move between its stops, A rides there, B leaves it. */
  private liftStops(fresh: PadButton[], dt: number) {
    const stops = [...document.querySelectorAll<HTMLButtonElement>('#lift-panel button')];
    const at = stops.indexOf(document.activeElement as HTMLButtonElement);
    const way = this.direction(null, dt);
    const up = way === 'up' ? 1 : way === 'down' ? -1 : 0;
    // Drawn from the bottom up, the stop you're at not to be picked.
    if (up || at < 0) {
      const start = at < 0 ? (this.game.liftPanel?.from ?? 0) : at;
      const past = (from: number, by: number) => stops.findIndex((b, i) => !b.disabled && (by > 0 ? i > from : i < from && !stops.some((c, j) => !c.disabled && j > i && j < from)));
      const next = up ? past(start, up) : stops.findIndex((b) => !b.disabled);
      if (next >= 0) stops[next].focus();
    }
    if (fresh.includes('a') && at >= 0) {
      stops[at].blur();
      this.game.chooseLift(at);
    } else if (fresh.includes('y') || fresh.includes('b')) this.tap('KeyE');
  }

  private tap(key: string) {
    this.keys.press(key);
    this.keys.lift(key);
  }

  // The More menu, over the game as it goes on.

  private more(fresh: PadButton[], dt: number) {
    const way = this.direction(null, dt);
    const menu = this.menu!;
    if (way === 'up' || way === 'down') {
      menu.asked = false;
      menu.at = (menu.at + (way === 'down' ? 1 : -1) + menu.items.length) % menu.items.length;
      this.drawMenu();
    }
    for (const b of fresh) {
      if (b === 'b' || b === 'left') return this.openMenu(null);
      if (b === 'start') return this.keys.pause();
      if (b === 'a') return this.pick(menu.items[menu.at]);
    }
  }

  private pick(item: MenuItem) {
    const s = this.situation!;
    if (item.id === 'radio') return this.openMenu(radioChoices(s));
    if (item.key === 'choices') return this.openMenu(touchChoices(s));
    if (item.key === 'emotes') return this.openMenu(touchEmotes(s));
    if (item.key === 'back') return this.openMenu(padMenu(s));
    // It asks first: the menu stays, for the second press (specs/24-activities.md#ending-early).
    if (item.id === 'quit' && !this.menu!.asked) this.menu!.asked = true;
    else this.openMenu(null);
    this.tap(item.key);
  }

  private openMenu(items: MenuItem[] | null) {
    if (!items && !this.menu) return;
    this.menu = items?.length ? { items, at: 0 } : null;
    this.way = ways.find((w) => this.down.has(w)) ?? null;
    this.wait = padRules.repeat.first;
    this.list.hidden = !this.menu;
    if (this.menu) this.drawMenu();
  }

  private drawMenu() {
    const { items, at } = this.menu!;
    this.list.replaceChildren(
      ...items.map((item, i) => {
        const row = document.createElement('div');
        row.setAttribute('role', 'menuitem');
        row.textContent = item.label;
        row.classList.toggle('on', i === at);
        return row;
      }),
      Object.assign(document.createElement('small'), { textContent: `${padName('a', this.id)} pick · ${padName('b', this.id)} close` }),
    );
    this.list.children[at].scrollIntoView({ block: 'nearest' });
  }

  /** The strip of keys along the bottom, or null while something else has the game. */
  strip() {
    return this.active && this.situation ? padStrip(this.situation, this.id) : null;
  }
}
