// The touch controls on screen, laid out like Minecraft on the iPad (touch-layout.ts decides
// what shows): the movement stick, look by dragging, the buttons, the ☰ options menu and the
// ⋯ actions menu. Each finger keeps the control it started on until it lifts, so you can walk,
// look and jump at once. Shown only while body has `touch-play` (input.ts sets it).
import { heroCars, powerStats } from '../gameplay/heroes';
import type { Simulation } from '../gameplay/simulation';
import {
  canEmote,
  inStickZone,
  isMapTap,
  knobOffset,
  leverAt,
  leverHit,
  leverPush,
  leverReach,
  menuItems,
  stickKeys,
  stickPush,
  stickSchemeOf,
  stickStart,
  stickTravel,
  touchActions,
  touchChoices,
  touchEmotes,
  radioChoices,
  touchButtons,
  touchRules,
  type MenuItem,
  type TouchButton,
  type TouchSituation,
} from './touch-layout';

/** What the controls need from input.ts. */
export interface TouchKeys {
  press(code: string): void;
  lift(code: string): void;
  pause(): void;
}

export interface TouchHooks {
  /** Seated in the lobby, so Chat shows. */
  lobby: () => boolean;
  /** There's something to use (the HUD's prompt starts with Use). */
  usable: () => boolean;
  /** A time trial R would race again. */
  retry?: () => boolean;
  nextLeg?: () => boolean;
  dullDrive?: () => boolean;
  goOn?: () => string | undefined;
  /** A crate can go out the C-130's open ramp. */
  drop?: () => boolean;
  /** Manning the chunkin' cannon. */
  cannon?: () => boolean;
  /** The radio here, if there is one. */
  radio?: () => TouchSituation['radio'];
}

/** What the player is doing, for the buttons. */
export function situationOf(game: Simulation, lobby: boolean, retry = false, drop = false, cannon = false): TouchSituation {
  const c = game.current;
  const spec = c?.spec;
  const fall = game.walker.fall;
  return {
    mode: game.mode === 'passenger' ? 'passenger' : !spec ? 'foot' : spec.kind === 'plane' ? 'plane' : 'car',
    swimming: !c && game.walker.swimming,
    freeFall: !c && Boolean(fall && !fall.opened),
    weapon: c && !game.rider ? null : game.armory.current,
    tool: game.tool,
    oneHanded: Boolean(game.rider),
    // A car's or a boat's own gun (the Sea Pickle's), fired from the driver's seat.
    mounted: Boolean(c?.loadout?.weapon) || Boolean((spec?.kind === 'car' || spec?.kind === 'boat') && spec.turret),
    gunnerSeat: game.gunnerSeat !== null,
    police: spec?.kind === 'car' && (spec.style === 'police' || Boolean(spec.lightBar)),
    ramp: spec?.kind === 'plane' && Boolean(spec.ramp),
    gear: spec?.kind === 'plane' && Boolean(spec.retract),
    flaps: spec?.kind === 'plane' && Boolean(spec.flaps),
    lever: spec?.kind === 'plane' && !spec.feet && game.mode !== 'passenger' && game.yoking,
    helicopter: spec?.kind === 'plane' && Boolean(spec.rotor),
    sleigh: spec?.kind === 'plane' && spec.style === 'sleigh' ? (game.plane?.airborne ? 'flying' : 'ground') : undefined,
    burner: spec?.style === 'f16' && game.plane?.controls.throttle === 1,
    armed: spec?.kind === 'plane' ? (spec.fighter ? 'missiles' : spec.rocketPods ? 'rockets' : undefined) : undefined,
    gunship: spec?.kind === 'plane' && spec.gun?.weapon === 'howitzer',
    retardant: spec?.kind === 'plane' && Boolean(spec.retardant),
    gunner: game.gunner,
    bicycle: spec?.kind === 'car' && spec.bike === 'bicycle',
    mountainBike: spec?.kind === 'car' && spec.style === 'mountainBike',
    airborne: spec?.kind === 'car' && game.car ? !game.car.wheels.some((w) => w.contact) : false,
    ...(spec?.kind === 'boat' ? { boat: spec.drive === 'sail' ? ('sail' as const) : ('power' as const), capsized: (game.boat?.body.up.y ?? 1) < 0.6 } : {}),
    ...(spec?.kind === 'car' && (game.car?.body.up.y ?? 1) < 0.6 ? { capsized: true } : {}),
    retry: retry && game.mode !== 'passenger',
    cannon: cannon && game.mode === 'foot',
    racing: game.footRace !== null,
    goggles: game.goggles,
    drop,
    lobby,
    busy: game.helpless || Boolean(game.walker.airborne || game.binoculars),
    dino: game.dino ?? undefined,
    heroCar: game.hero ? heroCars[game.hero] : undefined,
    jetpack: game.mode === 'foot' && game.jetpack?.worn ? { flying: Boolean(game.walker.jet) } : undefined,
    wearing: game.mode === 'foot' ? game.gear?.kind : undefined,
    horse: game.mode === 'foot' && game.horses?.riding ? (game.horses.struggle ? 'taming' : 'riding') : undefined,
    sneak: game.mode === 'foot' && !game.horses?.riding && Boolean(game.horses?.wildNear(game.walker.x, game.walker.z, 25)),
    hero: game.hero
      ? {
          id: game.hero,
          power: game.powers.current,
          powers: game.powers.list.map((p) => powerStats[p].name),
          airborne: Boolean(game.walker.airborne),
          flying: Boolean(game.walker.flight),
          gliding: Boolean(game.walker.glide),
          carrying: Boolean(game.held || game.carrying),
        }
      : undefined,
  };
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, className: string, parent: HTMLElement) {
  const e = document.createElement(tag);
  e.className = className;
  parent.append(e);
  return e;
}

type Panel = 'Options' | 'Actions' | 'Weapons' | 'Powers' | 'Radio' | 'Emotes';

export class TouchControls {
  readonly layer: HTMLElement;
  private readonly stick: HTMLElement;
  private readonly knob: HTMLElement;
  /**
   * The throttle and rudder lever (Pro and Arcade, specs/59-flight-controls.md#on-touch): the rail
   * that rides up and down with the knob, the knob, its reading, and the word over the rail.
   */
  private readonly lever: HTMLElement;
  private readonly leverRail: HTMLElement;
  private readonly leverWord: HTMLElement;
  private readonly leverKnob: HTMLElement;
  private readonly leverText: HTMLElement;
  /** The finger on the lever and where it landed. */
  private leverFinger: { id: number; x: number } | null = null;
  private readonly buttons: HTMLElement;
  private readonly panel: HTMLElement;
  private openPanel: Panel | null = null;
  private readonly view: HTMLButtonElement;
  private readonly hand: HTMLButtonElement;
  private readonly chat: HTMLButtonElement;
  /** The finger on the stick, its neutral point, and the keys it holds. */
  private stickFinger: { id: number; x: number; y: number } | null = null;
  private stickHeld: string[] = [];
  /** The finger on the stick from its middle, px, right and down positive, for the drive log (specs/30-touch-controls.md#drive-log). */
  finger: { x: number; y: number } | null = null;
  /** The stick as it is, or the old one (?steer=old) for comparing in playtests (specs/30-touch-controls.md#the-old-stick). */
  readonly scheme = stickSchemeOf(location.search);
  /** The stick's reach for the finger on it, px: the drawn ring's radius (the old stick's 56 px everywhere). */
  reach: number = touchRules.radius;
  /** A finger that landed on the minimap, where and when: lifted soon and still, it opens the big map. */
  private mapFinger: { id: number; x: number; y: number; at: number } | null = null;
  /** Fingers looking around, and where each was last. */
  private readonly lookers = new Map<number, { x: number; y: number }>();
  /** Buttons under a finger, and the keys they hold. */
  private readonly held = new Map<HTMLElement, string | null>();
  private readonly toggled = new Set<string>();
  /**
   * Buttons pressed by a pointer whose click is still to come, by id: a press that changes the
   * buttons (Weapon relabelling Fire) rebuilds them before the tap's click, which then lands
   * on the new button in the same place and must not press it again.
   */
  private readonly pressed = new Set<string>();
  private shown = '';
  private shownMenu = '';
  private situation: TouchSituation | null = null;

  constructor(
    private readonly game: Simulation,
    private readonly keys: TouchKeys,
    private readonly hooks: TouchHooks,
  ) {
    game.stickScheme = this.scheme;
    const main = document.querySelector('main') ?? document.body;
    this.layer = element('div', '', main);
    this.layer.id = 'touch';
    this.stick = element('div', 'stick', this.layer);
    if (this.scheme === 'old') this.stick.classList.add('old');
    this.stick.setAttribute('aria-label', 'Movement stick');
    this.stick.setAttribute('role', 'group');
    this.knob = element('div', 'knob', this.stick);
    this.lever = element('div', 'lever', this.layer);
    this.lever.setAttribute('aria-label', 'Throttle and rudder');
    this.lever.setAttribute('role', 'slider');
    this.lever.setAttribute('aria-valuemin', '-100');
    this.lever.setAttribute('aria-valuemax', '100');
    this.lever.hidden = true;
    element('div', 'lever-idle', element('div', 'lever-track', this.lever));
    this.leverRail = element('div', 'lever-rail', this.lever);
    this.leverWord = element('span', 'lever-word', this.leverRail);
    element('span', 'lever-arrow left', this.leverRail);
    element('span', 'lever-arrow right', this.leverRail);
    this.leverKnob = element('div', 'lever-knob', this.leverRail);
    this.leverText = element('span', 'lever-text', this.leverKnob);
    this.buttons = element('div', 'touch-buttons', this.layer);
    const top = element('div', 'touch-top', this.layer);
    const menu = element('button', 'touch-menu', top);
    menu.type = 'button';
    menu.textContent = '☰';
    menu.setAttribute('aria-label', 'Menu');
    menu.addEventListener('click', () => this.toggle('Options'));
    this.view = element('button', 'touch-view', top);
    this.view.type = 'button';
    this.view.setAttribute('aria-label', 'View');
    this.view.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 12Q12 -3 22 12Q12 27 2 12Z"/><circle cx="12" cy="12" r="3.5"/></svg>';
    this.view.addEventListener('click', () => {
      this.showPanel(null);
      this.tap('KeyV');
    });
    this.chat = element('button', 'touch-chat', top);
    this.chat.type = 'button';
    this.chat.textContent = 'Chat';
    this.chat.addEventListener('click', () => this.openChat());
    this.hand = element('button', 'touch-hand', top);
    this.hand.type = 'button';
    this.hand.setAttribute('aria-label', 'Emotes');
    this.hand.setAttribute('aria-haspopup', 'menu');
    this.hand.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 13 4 7q-1-2 1.5-2l4 5L6 4q-.6-2 1.8-1.7L12 9 9 3q0-2 2-1l4 7-1-4q.3-2 2-1l3 8c2 8-7 13-12 8l-5-6q0-2 2-1l4 3M20 3q2 2 2 5M2 19l3 3"/></svg>';
    this.hand.addEventListener('click', () => this.toggle('Emotes'));
    this.panel = element('div', 'touch-pop', this.layer);
    this.panel.setAttribute('role', 'menu');
    this.panel.hidden = true;

    this.layer.addEventListener('pointerdown', (e) => this.down(e));
    this.layer.addEventListener('pointermove', (e) => this.move(e));
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) this.layer.addEventListener(type, (e) => this.up(e));
    // No long-press menu or pinch zoom while playing.
    this.layer.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('gesturestart', (e) => {
      if (this.playing) e.preventDefault();
    });
  }

  private get playing() {
    // Not while a gamepad has the game (specs/87-gamepad.md#whichever-you-touched-last).
    return document.body.classList.contains('touch-play') && !document.body.classList.contains('pad-input');
  }

  /** What the player is doing now, for the buttons, here and on a gamepad. */
  now(): TouchSituation {
    const s = situationOf(this.game, this.hooks.lobby(), this.hooks.retry?.() ?? false, this.hooks.drop?.() ?? false, this.hooks.cannon?.() ?? false);
    s.nextLeg = this.hooks.nextLeg?.();
    s.dullDrive = this.hooks.dullDrive?.();
    s.goOn = this.hooks.goOn?.();
    s.radio = this.hooks.radio?.();
    return s;
  }

  /** Call each frame: shows the buttons for what you're doing, and lets go when play stops. */
  update() {
    if (!this.playing) {
      this.reset();
      return;
    }
    const s = this.now();
    if (this.situation?.mode !== s.mode) this.showPanel(null);
    this.situation = s;
    this.view.hidden = Boolean(s.dino);
    this.hand.hidden = !canEmote(s);
    this.chat.hidden = !s.lobby;
    this.showLever(Boolean(s.lever), Boolean(s.helicopter));
    // A button is never swapped out from under a finger.
    if (!this.held.size) this.showButtons(touchButtons(s));
    this.buttons.querySelector('.tb-use')?.classList.toggle('ready', this.hooks.usable());
    if (this.openPanel) this.showPanel(this.openPanel);
  }

  /** Lets go of everything: play stopped. */
  private reset() {
    if (this.stickFinger) this.endStick();
    this.leverFinger = null;
    this.lever.classList.remove('down');
    this.game.lever = { ...this.game.lever, rudder: 0 };
    this.lookers.clear();
    this.game.touchLooking = false;
    for (const [button, key] of this.held) {
      button.classList.remove('down');
      if (key) this.keys.lift(key);
    }
    this.held.clear();
    this.pressed.clear();
    for (const key of this.toggled) this.keys.lift(key);
    this.toggled.clear();
    this.buttons.querySelectorAll('.on').forEach((b) => b.classList.remove('on'));
    if (this.openPanel) this.showPanel(null);
  }

  private showButtons(list: TouchButton[]) {
    const signature = list.map((b) => b.id + ':' + b.label).join(',');
    if (signature === this.shown) return;
    this.shown = signature;
    // Aim stays on only while its button is there.
    for (const key of this.toggled) if (!list.some((b) => b.key === key && b.press === 'toggle')) {
      this.keys.lift(key);
      this.toggled.delete(key);
    }
    this.buttons.replaceChildren(
      ...list.map((b) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'tb tb-' + b.id;
        button.textContent = b.label;
        if (b.label === 'Handbrake') button.classList.add('handbrake');
        if (b.id === 'actions') {
          // A native tap opens the panel after lift. Cancelling pointerdown can suppress
          // the click in WebKit, and opening earlier can tap a newly revealed item.
          button.setAttribute('aria-label', 'Actions');
          button.setAttribute('aria-haspopup', 'menu');
          button.addEventListener('click', () => this.toggle('Actions'));
          return button;
        }
        if (b.press === 'toggle') {
          button.setAttribute('aria-pressed', String(this.toggled.has(b.key!)));
          button.classList.toggle('on', this.toggled.has(b.key!));
        }
        button.addEventListener('pointerdown', (e) => this.pressButton(e, button, b));
        const letGo = () => this.liftButton(button);
        button.addEventListener('pointerup', letGo);
        button.addEventListener('pointercancel', letGo);
        button.addEventListener('lostpointercapture', letGo);
        // Presses act on pointerdown. The click that follows a tap does nothing more; a click
        // with no press before it (Enter on a focused button) acts.
        button.addEventListener('click', () => {
          if (this.pressed.delete(b.id)) return;
          this.run(b);
        });
        return button;
      }),
    );
  }

  private pressButton(e: PointerEvent, button: HTMLElement, b: TouchButton) {
    e.preventDefault();
    e.stopPropagation();
    button.setPointerCapture?.(e.pointerId);
    button.classList.add('down');
    this.held.set(button, b.press === 'hold' ? b.key! : null);
    this.pressed.add(b.id);
    this.run(b);
  }

  /** What a button does when pressed. */
  private run(b: TouchButton) {
    // Through binoculars it zooms, going round from 12× back to 3×.
    if (b.id === 'weapon') this.game.cycleWeapon(1, true);
    else if (b.press === 'hold') this.keys.press(b.key!);
    else if (b.press === 'tap') this.tap(b.key!);
    else if (b.press === 'toggle') {
      const key = b.key!;
      const on = !this.toggled.has(key);
      if (on) {
        this.toggled.add(key);
        this.keys.press(key);
      } else {
        this.toggled.delete(key);
        this.keys.lift(key);
      }
      const button = this.buttons.querySelector('.tb-' + b.id);
      button?.classList.toggle('on', on);
      button?.setAttribute('aria-pressed', String(on));
    }
  }

  private liftButton(button: HTMLElement) {
    if (!this.held.has(button)) return;
    const key = this.held.get(button);
    this.held.delete(button);
    button.classList.remove('down');
    if (key) this.keys.lift(key);
  }

  private tap(key: string) {
    this.keys.press(key);
    this.keys.lift(key);
  }

  /** T opens the chat line; focus it now, within the tap, so the iPad brings up its keyboard. */
  private openChat() {
    this.showPanel(null);
    this.tap('KeyT');
    document.getElementById('chat-line')?.focus();
  }

  private toggle(panel: Panel) {
    const current = this.openPanel;
    const close = panel === current || (panel === 'Actions' && (current === 'Weapons' || current === 'Powers' || current === 'Radio'));
    this.showPanel(close ? null : panel);
  }

  private showPanel(panel: Panel | null) {
    const s = this.situation;
    if (!panel || !s) {
      this.openPanel = null;
      this.panel.hidden = true;
      this.hand.setAttribute('aria-expanded', 'false');
      return;
    }
    const items: MenuItem[] = panel === 'Options' ? menuItems(s)
      : panel === 'Actions' ? touchActions(s)
      : panel === 'Emotes' ? touchEmotes(s)
      : panel === 'Radio' ? radioChoices(s)
      : touchChoices(s);
    if (!items.length) {
      this.showPanel(null);
      return;
    }
    const menu = this.panel;
    if (this.openPanel !== panel) {
      this.openPanel = panel;
      menu.className = 'touch-pop ' + (panel === 'Options' ? 'touch-options' : panel === 'Emotes' ? 'touch-emotes' : 'touch-actions');
      menu.setAttribute('aria-label', panel);
      this.hand.setAttribute('aria-expanded', String(panel === 'Emotes'));
      menu.hidden = false;
      menu.scrollTop = 0;
    }
    const signature = items.map((i) => i.id + ':' + i.label).join(',');
    if (this.shownMenu === signature) return;
    this.shownMenu = signature;
    menu.replaceChildren(
      ...items.map((item) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.setAttribute('role', 'menuitem');
        button.textContent = item.label;
        if (item.key === 'choices') button.setAttribute('aria-haspopup', 'menu');
        if (item.key === 'back') button.className = 'touch-back';
        button.addEventListener('click', () => {
          if (item.key === 'choices') return this.showPanel(item.id === 'powers' ? 'Powers' : item.id === 'radio' ? 'Radio' : 'Weapons');
          if (item.key === 'back') return this.showPanel('Actions');
          this.showPanel(null);
          if (item.key === 'pause') this.keys.pause();
          else if (item.id === 'chat') this.openChat();
          else this.tap(item.key);
        });
        return button;
      }),
    );
  }

  private down(e: PointerEvent) {
    if (!this.playing) return;
    const target = e.target as HTMLElement;
    // Buttons and menu items handle their own presses.
    if (target.closest('button, .touch-pop')) return;
    e.preventDefault();
    if (this.openPanel) {
      this.showPanel(null);
      return;
    }
    this.layer.setPointerCapture?.(e.pointerId);
    // The minimap's panel is under this layer; a tap on it opens the big map (specs/30-touch-controls.md#menus).
    if (isMapTap(this.minimapBox(), { x: e.clientX, y: e.clientY }, { x: e.clientX, y: e.clientY }, 0))
      this.mapFinger = { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() };
    if (!this.lever.hidden && !this.leverFinger && leverHit(this.lever.getBoundingClientRect(), { x: e.clientX, y: e.clientY })) {
      this.leverFinger = { id: e.pointerId, x: e.clientX };
      this.lever.classList.add('down');
      this.moveLever(e.clientX, e.clientY);
      return;
    }
    const view = { width: innerWidth, height: innerHeight };
    const resting = !this.stickFinger && this.stick.getBoundingClientRect();
    if (resting && inStickZone(e.clientX, e.clientY, view, resting)) {
      // Keep the thumb neutral even if the ring expands and its center shifts away from the edge.
      const start = stickStart(e.clientX, e.clientY, resting.width / 2, view);
      this.stick.classList.add('down');
      const box = this.stick.getBoundingClientRect();
      const home = { x: box.left + box.width / 2, y: box.top + box.height / 2 };
      // The stick centers where the thumb lands, its ring on the screen (specs/30-touch-controls.md#how-far-you-push).
      const old = this.scheme === 'old';
      const at = old ? home : stickStart(e.clientX, e.clientY, box.width / 2, view);
      this.reach = old ? touchRules.radius : box.width / 2;
      this.stickFinger = { id: e.pointerId, ...(old ? home : start) };
      if (!old) this.stick.style.translate = `${at.x - home.x}px ${at.y - home.y}px`;
      this.moveStick(e.clientX, e.clientY);
      return;
    }
    this.lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    this.game.touchLooking = true;
  }

  private move(e: PointerEvent) {
    if (this.leverFinger?.id === e.pointerId) {
      this.moveLever(e.clientX, e.clientY);
      return;
    }
    if (this.stickFinger?.id === e.pointerId) {
      this.moveStick(e.clientX, e.clientY);
      return;
    }
    const last = this.lookers.get(e.pointerId);
    if (!last) return;
    this.game.look(e.clientX - last.x, e.clientY - last.y);
    last.x = e.clientX;
    last.y = e.clientY;
  }

  private up(e: PointerEvent) {
    if (this.stickFinger?.id === e.pointerId) this.endStick();
    if (this.leverFinger?.id === e.pointerId) {
      // The power stays where it's left; the rudder springs back.
      this.leverFinger = null;
      this.lever.classList.remove('down');
      this.game.lever = { ...this.game.lever, rudder: 0 };
    }
    this.lookers.delete(e.pointerId);
    this.game.touchLooking = this.lookers.size > 0;
    const f = this.mapFinger;
    if (f?.id !== e.pointerId) return;
    this.mapFinger = null;
    if (e.type === 'pointerup' && this.playing && isMapTap(this.minimapBox(), f, { x: e.clientX, y: e.clientY }, (performance.now() - f.at) / 1000)) this.tap('Tab');
  }

  /** The minimap's panel on the screen, or an empty box while it's hidden. */
  private minimapBox() {
    const panel = document.getElementById('map')?.closest('.map');
    return panel ? panel.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0 };
  }

  private moveStick(x: number, y: number) {
    const f = this.stickFinger!;
    this.finger = { x: x - f.x, y: y - f.y };
    const { x: dx, y: dy } = stickTravel({ x, y }, f, this.reach, { width: innerWidth, height: innerHeight });
    const knob = knobOffset(dx, dy, this.reach);
    this.knob.style.transform = `translate(${knob.x}px, ${knob.y}px)`;
    // Flying by the yoke, the stick is the yoke alone: the lever is the throttle and rudder.
    this.holdStick(this.situation?.lever ? [] : stickKeys(dx, dy, this.reach, !this.situation?.jetpack));
    this.game.stick = stickPush(dx, dy, this.reach, this.scheme);
  }

  /** Sets the lever's power from how far up its track the finger is, and the rudder from how far sideways. */
  private moveLever(x: number, y: number) {
    const f = this.leverFinger!;
    const box = this.lever.getBoundingClientRect();
    const dx = x - f.x;
    this.game.lever = leverPush((box.bottom - y) / Math.max(1, box.height), dx, leverReach(f.x, dx, box.width, innerWidth));
    this.drawLever();
  }

  /** Shows or hides the lever, and keeps its knob where the power is (W and S move it too). */
  private showLever(on: boolean, helicopter: boolean) {
    const word = helicopter ? 'Pedals' : 'Rudder';
    if (this.leverWord.textContent !== word) this.leverWord.textContent = word;
    if (this.lever.hidden === !on) {
      if (on) this.drawLever();
      return;
    }
    this.lever.hidden = !on;
    // The prompt makes room for it (style.css).
    document.body.classList.toggle('touch-lever', on);
    if (!on) {
      this.leverFinger = null;
      this.lever.classList.remove('down');
    } else this.drawLever();
  }

  private drawLever() {
    const { power, rudder } = this.game.lever;
    this.leverRail.style.bottom = `${leverAt(power) * 100}%`;
    this.leverKnob.style.setProperty('--push', String(rudder));
    this.lever.classList.toggle('steer-left', rudder < 0);
    this.lever.classList.toggle('steer-right', rudder > 0);
    this.lever.classList.toggle('braking', power < 0);
    this.lever.setAttribute('aria-valuenow', String(Math.round(power * 100)));
    const text = power < 0 ? 'BRK' : power > 0 ? `${Math.round(power * 100)}` : 'IDLE';
    if (this.leverText.textContent !== text) this.leverText.textContent = text;
  }

  private endStick() {
    this.stickFinger = null;
    this.finger = null;
    this.stick.classList.remove('down');
    this.stick.style.translate = '';
    this.knob.style.transform = '';
    this.holdStick([]);
    this.game.stick = null;
  }

  /** Presses the stick's new keys and lets go of the old ones. */
  private holdStick(keys: string[]) {
    for (const k of this.stickHeld) if (!keys.includes(k)) this.keys.lift(k);
    for (const k of keys) if (!this.stickHeld.includes(k)) this.keys.press(k);
    this.stickHeld = keys;
  }
}
