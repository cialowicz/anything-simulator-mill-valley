import { playDinos } from '../gameplay/play-dino';
import { boatMapScale } from '../gameplay/dot';
import type { ObjectiveTarget } from '../gameplay/activities';
import { horseRules } from '../gameplay/horses';
import { neverExceed } from '../gameplay/cockpit-warnings';
import { gearNames, type GearKind } from '../gameplay/winter-gear';
import type { Season } from '../net/town-clock';

/** On foot in winter gear, what the keys do (specs/48-seasons.md#skiing). */
const gearKeys: Record<GearKind, string> = {
  skis: 'A/D steer · S snowplow · W pole or climb · Space jump',
  skates: 'W stride · A/D carve · S stop',
  snowshoes: 'WASD walk · Shift run · Space jump',
};
import { onIsland } from '../world/mesozoic';
import { inMuirWoods } from '../world/muir-woods';
import { airspeedText, climbText, distanceText, feetPerMeter, heightText, knotsText, speedText } from '../gameplay/units';
import { jetpackRules } from '../gameplay/jetpack';
import type { EAction, Simulation, Walker } from '../gameplay/simulation';
import { clearBelow, controlHints, gaugeRules, gaugeTop, powerGauge } from '../gameplay/hud-layout';
import { closestOnSegment, type Edge, type MillValley } from '../world/map';
import { MapEdgeTags, type EdgeFriend } from './edge-tags';
import { MAP_METERS_PER_PIXEL as METERS_PER_PIXEL, MapPictures } from './map-tiles';
import { clockText } from '../gameplay/sky';
import { Navigator, progress, type Route } from '../gameplay/navigation';
import { petShops } from '../world/pet-sites';
import { shopTitle } from '../gameplay/shops';
import { mountStats } from '../gameplay/garage';
import { turretWeapons } from '../gameplay/turrets';
import { fighterWeapons, noseCannon } from '../gameplay/missiles';
import { weaponStats } from '../gameplay/weapons';
import { heroStats, powerStats } from '../gameplay/heroes';
import { mapTitle } from '../controls/touch-layout';
import { padName } from '../controls/pad-layout';
import { padId, sayPrompt, saySpeech } from './say';
import { keyLabel } from '../controls/bindings';
import { flapText } from '../gameplay/flaps';
import { Helicopter } from '../physics/helicopter';
import { Gyro } from '../physics/gyro';
import { surfaceLabel } from '../physics/world';
import { waterName } from '../gameplay/water';
import { localityAt } from '../gameplay/localities';
import { labelsThatFit } from '../gameplay/travel';
import { centerOn, clampView, maxZoom, panBy, scaleOf, useTiles, viewRect, wholeView, zoomAt, type MapView } from './map-view';
import { quietFocus } from './quiet-focus';
import { boardVerbs, formulaRaceId, gunOf } from '../gameplay/vehicles';
import { monsterRules, monstersNearby, type Monster } from '../gameplay/monsters';
import { hitMarkTime } from '../gameplay/weapons';
import type { Boat } from '../physics/boat';
import type { FireMark } from '../gameplay/fire-run';
import { northMarker, turnAround } from './minimap-turn';
import { bearingTo, Compass, headingOf } from './compass';
import { windDial, windNote } from '../gameplay/sailing-wind';
import { nearestBase } from '../gameplay/seaplane-base';


const compass = (dx: number, dz: number) =>
  ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'][(Math.round(Math.atan2(dx, -dz) / (Math.PI / 4)) + 8) % 8];

/**
 * A boat's details line: a powerboat's throttle and whether it's planing; a sailboat's sail
 * power, point of sail and the true wind (specs/40-watercraft.md#sailing).
 */
export function boatDetails(boat: Boat, wind: { x: number; z: number; gusting?: boolean; squall?: number }) {
  if (boat.spec.drive === 'sail') {
    const speed = Math.hypot(wind.x, wind.z);
    // The wind is named for where it blows from.
    const from = speed > 0.3 ? ` from the ${compass(-wind.x, -wind.z)}` : '';
    const motor = boat.controls.motor ? ' · Outboard running' : '';
    return `Sail ${Math.round(boat.controls.sail * 100)}% · ${boat.pointOfSail} · Wind ${speedText(speed)}${from}${windNote(wind)}${motor}`;
  }
  const t = boat.controls.throttle;
  const power = t > 0 ? `${Math.round(t * 100)}% ahead` : t < 0 ? 'Astern' : 'Idle';
  return `${power}${boat.planing > 0.5 ? ' · On the plane' : boat.afloat ? '' : ' · Aground'}`;
}

/** A fire's color on the maps: yellow turning to red as it gets ready to get away; gray once it has, green once it's out. */
const fireColor = (f: FireMark) => (f.state === 'burning' ? `hsl(${Math.round(48 - 48 * f.urgent)}, 95%, 55%)` : f.state === 'out' ? '#6fbf73' : '#9aa0a6');

export function createHud(
  game: Simulation,
  world: MillValley,
  hour: () => number,
  project: (x: number, y: number, z: number) => { x: number; y: number; z: number } | null) {
  const labels = Object.fromEntries(
    ['view', 'mode', 'activity', 'objective', 'record', 'speed', 'details', 'prompt', 'keys', 'location'].map((id) => [
      id,
      document.getElementById(id)!,
    ]),
  );
  // A caption of who's speaking and what they say.
  const speech = document.getElementById('speech')!;
  const [who, line] = [speech.querySelector('strong')!, speech.querySelector('span')!];
  const caption = (said: { name: string; color: string; text: string } | null) => {
    speech.hidden = !said;
    if (!said || (line.textContent === said.text && who.textContent === said.name)) return;
    who.textContent = said.name;
    who.style.color = said.color;
    line.textContent = said.text;
  };
  const statusPanel = document.querySelector<HTMLElement>('#hud .mode')!;
  /** How far the ammo panel is pushed down below the status panel (px). */
  let weaponPush = 0;
  const conditionRow = document.getElementById('condition-row')!;
  const conditionValue = document.getElementById('condition-value')!;
  const breathRow = document.getElementById('breath-row')!;
  /** A 0–100 bar: its width, its value for screen readers, amber below 60 and red below 30. */
  const meter = (id: string, current: number, max = 100) => {
    const value = current / max * 100;
    const bar = document.getElementById(id)!;
    const span = bar.firstElementChild as HTMLElement;
    const width = Math.round(value) + '%';
    if (span.style.width !== width) span.style.width = width;
    bar.setAttribute('aria-valuemax', String(max));
    bar.setAttribute('aria-valuenow', String(Math.round(current)));
    bar.classList.toggle('hurt', value < 60 && value >= 30);
    bar.classList.toggle('low', value < 30);
  };
  const aboard = document.getElementById('aboard')!;
  let listed = '';
  const roster = (riders: { name: string; color: string }[]) => {
    const key = riders.map((r) => r.name).join('|');
    aboard.hidden = !riders.length;
    if (key === listed) return;
    listed = key;
    aboard.querySelector('ul')!.replaceChildren(
      ...riders.map((r) => {
        const item = document.createElement('li');
        item.textContent = r.name;
        item.style.setProperty('--dot', r.color);
        return item;
      }),
    );
  };
  const minimap = document.getElementById('map') as HTMLCanvasElement;
  const ctx = minimap.getContext('2d')!;
  // The minimap is drawn in the units of its 180 × 130 canvas, onto as many pixels as it covers
  // on the screen (up to 2 per point), so it's sharp on a Retina screen or an iPad.
  const mapUnits = { w: minimap.width, h: minimap.height };
  let mapShown = mapUnits.w;
  if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => (mapShown = minimap.clientWidth || mapUnits.w)).observe(minimap);
  const edgeTags = new MapEdgeTags(minimap);
  const overlay = document.getElementById('overlay') as HTMLCanvasElement;
  const octx = overlay.getContext('2d')!;
  // The pictures under both maps: tiles for the minimap, one small picture for the big map.
  const pictures = new MapPictures(world);
  const { px, pz } = pictures;
  const map = pictures.size;
  const nav = new Navigator(world);
  const sign = document.getElementById('direction')!;
  const compassStrip = new Compass();
  const bigmap = document.getElementById('bigmap') as HTMLCanvasElement;
  const bigmapTools = document.getElementById('bigmap-tools')!;
  // The big map pauses the game, and pans and zooms (specs/13-navigation.md#the-big-map).
  let bigView: MapView = wholeView(map);
  /** Where you were and whether flying, as last drawn, to redraw the map as it moves. */
  let bigPose: { p: { x: number; z: number; yaw: number }; flying: boolean } | null = null;
  const bigScreen = () => ({ w: bigmap.clientWidth || window.innerWidth, h: bigmap.clientHeight || window.innerHeight });
  let redrawing = false;
  const redrawBig = () => {
    if (redrawing) return;
    redrawing = true;
    requestAnimationFrame(() => {
      redrawing = false;
      if (!bigmap.hidden && bigPose) drawBigMap(bigPose.p, bigPose.flying);
    });
  };
  const moveBig = (next: MapView) => {
    bigView = next;
    redrawBig();
  };
  const zoomBig = (factor: number, at?: { x: number; y: number }) => {
    const screen = bigScreen();
    moveBig(zoomAt(bigView, factor, at ?? { x: screen.w / 2, y: screen.h / 2 }, screen, map));
  };
  const showBig = (open: boolean) => {
    bigmap.hidden = bigmapTools.hidden = !open;
    document.body.classList.toggle('map-open', open);
    if (open) bigView = wholeView(map);
  };
  const closeBig = () => {
    if (bigmap.hidden) return;
    showBig(false);
    self.mapClosed();
  };
  {
    const at = (e: MouseEvent) => {
      const r = bigmap.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    // One pointer drags; two pinch, zooming about the point between them as it moves.
    const pointers = new Map<number, { x: number; y: number }>();
    const pinchOf = () => {
      if (pointers.size < 2) return null;
      const [a, b] = [...pointers.values()];
      return { d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
    };
    let pinch: ReturnType<typeof pinchOf> = null;
    bigmap.addEventListener('pointerdown', (e) => {
      bigmap.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, at(e));
      pinch = pinchOf();
      bigmap.classList.add('dragging');
    });
    bigmap.addEventListener('pointermove', (e) => {
      const before = pointers.get(e.pointerId);
      if (!before) return;
      const now = at(e);
      pointers.set(e.pointerId, now);
      const screen = bigScreen();
      if (pointers.size === 1) return moveBig(panBy(bigView, now.x - before.x, now.y - before.y, screen, map));
      const next = pinchOf();
      if (pinch && next) moveBig(panBy(zoomAt(bigView, next.d / pinch.d, pinch.mid, screen, map), next.mid.x - pinch.mid.x, next.mid.y - pinch.mid.y, screen, map));
      pinch = next;
    });
    const lift = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      pinch = pinchOf();
      if (!pointers.size) bigmap.classList.remove('dragging');
    };
    bigmap.addEventListener('pointerup', lift);
    bigmap.addEventListener('pointercancel', lift);
    // The wheel zooms about the pointer; a trackpad pinch comes as the wheel with Ctrl, in finer steps.
    bigmap.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
        zoomBig(Math.exp(-e.deltaY * lines * (e.ctrlKey ? 0.01 : 0.002)), at(e));
      },
      { passive: false },
    );
    bigmap.addEventListener('dblclick', (e) => zoomBig(2, at(e)));
    // Safari on a Mac sends a trackpad pinch as gestures, not the wheel. On an iPad the fingers'
    // own pointers already pinch, so the gestures are only kept from zooming the page.
    let gestured = 1;
    const gesture = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale: number; clientX: number; clientY: number };
      if (e.type === 'gesturestart') gestured = 1;
      else if (pointers.size < 2 && g.scale > 0) zoomBig(g.scale / gestured, at(g as unknown as MouseEvent));
      gestured = g.scale || 1;
    };
    for (const type of ['gesturestart', 'gesturechange']) bigmap.addEventListener(type, gesture);
    document.getElementById('bigmap-in')!.addEventListener('click', () => zoomBig(2));
    document.getElementById('bigmap-out')!.addEventListener('click', () => zoomBig(0.5));
    document.getElementById('bigmap-whole')!.addEventListener('click', () => moveBig(wholeView(map)));
    document.getElementById('bigmap-me')!.addEventListener('click', () => {
      const screen = bigScreen(),
        me = game.active;
      moveBig(centerOn({ x: px(me.x), z: pz(me.z) }, maxZoom(screen, map), screen, map));
    });
    document.getElementById('bigmap-close')!.addEventListener('click', closeBig);
    // Its keys, while the game (and so its own keys) is paused under it.
    const nudge: Record<string, [number, number]> = { ArrowLeft: [1, 0], KeyA: [1, 0], ArrowRight: [-1, 0], KeyD: [-1, 0], ArrowUp: [0, 1], KeyW: [0, 1], ArrowDown: [0, -1], KeyS: [0, -1] };
    document.addEventListener('keydown', (e) => {
      if (bigmap.hidden) return;
      if (e.code === 'Tab' || e.code === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        // Tab held to open it would close it again on its first repeat.
        if (!e.repeat) closeBig();
        return;
      }
      const step = nudge[e.code];
      if (step) {
        e.preventDefault();
        const screen = bigScreen();
        return moveBig(panBy(bigView, (step[0] * screen.w) / 5, (step[1] * screen.h) / 5, screen, map));
      }
      if (e.code === 'Equal' || e.code === 'NumpadAdd') zoomBig(1.5);
      if (e.code === 'Minus' || e.code === 'NumpadSubtract') zoomBig(1 / 1.5);
    });
  }
  /** 'auto' follows the current goal; 'ride' the nearest vehicle; a number picks a place. */
  let choice: 'auto' | 'ride' | 'off' | number = 'auto';
  let arrivedAt = -Infinity;
  let onArrive: () => void = () => {};
  let flightTarget: { x: number; z: number; label: string } | null = null;
  /** Where Directions leads when it isn't the objective: the place picked, or the nearest ride. */
  let picked: { x: number; z: number } | null = null;
  /** The objective's own way to follow, and the rest of its route to trace on the maps, this frame. */
  let goalWay: Route | null = null,
    goalTrace: { x: number; z: number }[] | null = null;
  /** Headings to fly and a line to fly along, in an aircraft (specs/05-flight.md#the-compass); the line's drawn on this far past each end, m. */
  let goalHeadings: number[] = [],
    goalLine: [{ x: number; z: number }, { x: number; z: number }] | null = null;
  const lineOn = 2000;
  /** Whether the objective asks for arrows on the road, and the route they lie along while you drive to it. */
  let goalArrows = false,
    roadWay: { route: Route; at: { x: number; z: number } } | null = null;
  const self = {
    threats: (): { x: number; y: number; z: number }[] => [],
    /** Every monster about, for the bars over those just hurt. */
    monsters: (): readonly Monster[] => [],
    /** Whether F would drop a crate out of the C-130 now (specs/42-jobs.md#cargo-drops). */
    dropReady: (): boolean => false,
    /** What it would do: the crate, or Smokejumpers' green light. */
    dropDoes: (): string => 'Drop the crate',
    /**
     * The story's objective, when there is one. `way`, if given, is the road to follow from here
     * (its turns called and drawn as the route) instead of the shortest to the target, and
     * `trace` more of the way to draw on the maps. With `arrows`, driving there shows arrows on the
     * road along the route (specs/45-mesozoic-mountain.md#directions). The directions keep off the
     * roads in `avoid` (the T. rex standing in one, #the-fork).
     */
    objective: (): {
      text: string;
      target: ObjectiveTarget | null;
      way?: Route;
      trace?: { x: number; z: number }[];
      arrows?: boolean;
      avoid?: ReadonlySet<Edge>;
      /** In an aircraft: headings to fly, marked on the compass, and a line to fly along, drawn on the maps and on past its ends. */
      headings?: number[];
      line?: [{ x: number; z: number }, { x: number; z: number }];
      /** Red Flag Day's fires, marked on the maps (specs/63-fire-season.md#red-flag-day). */
      marks?: FireMark[];
      /** Said under the objective in place of how far off its target is (the Dipsea's passing). */
      note?: string;
      /** What's to do is right here: with no target, the nearest vehicle isn't pointed at instead. */
      here?: boolean;
    } | null => null,
    /** The island's motion tracker: dinosaurs on the move near you. */
    motion: (): { x: number; z: number }[] => [],
    /** Who rides with you (specs/08-player-and-carjacking.md#whos-aboard). */
    aboard: (): { name: string; color: string }[] => [],
    /** What someone on Mesozoic Mountain is saying (specs/45-mesozoic-mountain.md#the-people). */
    speech: (): { name: string; color: string; text: string } | null => null,
    /** People in the story, and whether they have news. */
    people: (): { x: number; z: number; news: boolean }[] => [],
    /** Activity markers: time trial starts, photo spots and the people with activities. */
    places: (): { x: number; z: number; kind: 'trial' | 'photo' | 'giver' | 'police'; done: boolean }[] => [],
    /** Other players in the town, in their colors; allies get a tag on the minimap's edge when off it. */
    players: (): { id: string; x: number; z: number; name: string; color: string; ally: boolean }[] => [],
    /** A match's arena edge and flags, while one is on. */
    arena: (): { x: number; z: number; radius: number; flags: { x: number; z: number; color: string }[] } | null => null,
    /** Santa's round: the town's ring and the houses to deliver to, each reached or not (specs/48-seasons.md#the-delivery-challenge). */
    deliveries: (): { rings: { x: number; z: number; radius: number }[]; houses: readonly { x: number; z: number }[]; reached: readonly boolean[] } | null => null,
    /** Playing with touch controls: prompts name buttons, not keys. */
    touch: () => false,
    /** The strip of buttons while a gamepad has the game, or null for the keys' (specs/87-gamepad.md#on-screen). */
    padKeys: (): string | null => null,
    /** The story's next stop can be skipped to (specs/22-story.md#skipping-a-dull-drive). */
    dullDrive: () => false,
    /** Y goes on to Fire Season's next mission, or tries again the one just lost: what it says, by key and in the ⋯ menu (specs/63-fire-season.md#the-story). */
    goOn: (): { key: string; touch: string } | null => null,
    /** A time trial or challenge, running or just over, that Delete starts again (specs/24-activities.md#time-trials). */
    retry: () => false,
    /** The big map closed: back into the game. */
    mapClosed: () => {},
  };
  const set = (id: string, text: string) => {
    if (labels[id].textContent !== text) labels[id].textContent = text;
  };
  let lastKeys = '';
  const showKeys = (text: string) => {
    if (text === lastKeys) return;
    lastKeys = text;
    const hints = controlHints(text).map(([shortcut, action], i) => {
      const hint = document.createElement('span');
      if (i) {
        const separator = document.createElement('span');
        separator.hidden = true;
        separator.textContent = ' · ';
        hint.append(separator);
      }
      if (shortcut) {
        const key = document.createElement('kbd');
        key.textContent = shortcut;
        hint.append(key);
        if (!action.startsWith(':')) hint.append(' ');
      }
      hint.append(action);
      return hint;
    });
    labels.keys.replaceChildren(...hints);
  };
  // The wind dial beside a sailboat's speed (specs/40-watercraft.md#sailing): the arrow points
  // the way the wind blows, the bow up, and stretches with the wind.
  const dial = document.getElementById('wind-dial') as unknown as SVGSVGElement;
  const telemetry = dial.parentElement!;
  const [shaft, head] = [dial.querySelector('.arrow line')!, dial.querySelector('.arrow path')!];
  let dialShown = '';
  // The throttle gauge beside an aircraft's speed, flying with the keys (specs/05-flight.md#the-hud-in-the-air).
  const load = document.getElementById('g-load')!;
  const burner = document.getElementById('ab-light')!;
  const shade = document.getElementById('g-shade')!;
  const gauge = document.getElementById('power-gauge')!;
  const [gaugeLabel, gaugeFill, gaugeReading] = [gauge.querySelector('.label')!, gauge.querySelector<HTMLElement>('.bar i')!, gauge.querySelector('.reading')!];
  let gaugeShown = '';
  const showGauge = (g: ReturnType<typeof powerGauge>) => {
    const key = g ? `${g.label}:${g.text}:${g.share.toFixed(2)}` : '';
    if (key === gaugeShown) return;
    gaugeShown = key;
    gauge.hidden = !g;
    telemetry.classList.toggle('powered', !!g);
    if (!g) return;
    if (gaugeLabel.textContent !== g.label) gaugeLabel.textContent = g.label;
    gauge.setAttribute('aria-label', g.label);
    gauge.setAttribute('aria-valuenow', String(Math.round(g.share * 100)));
    gaugeFill.style.height = `${g.share * 100}%`;
    gaugeReading.textContent = g.text;
    gauge.classList.toggle('braking', g.braking);
  };
  const showDial = (d: { angle: number; length: number } | null) => {
    const key = d ? `${Math.round(d.angle)}:${d.length.toFixed(2)}` : '';
    if (key === dialShown) return;
    dialShown = key;
    telemetry.classList.toggle('sailing', !!d);
    if (!d) return;
    // Tail to tip across the ring (radius 46), as long as the wind says.
    const half = 44 * d.length;
    shaft.setAttribute('y1', String(half));
    shaft.setAttribute('y2', String(-half + 10));
    head.setAttribute('d', `M0 ${-half} L8 ${-half + 13} L-8 ${-half + 13} Z`);
    dial.querySelector('.arrow')!.setAttribute('transform', `rotate(${Math.round(d.angle)})`);
    dial.dataset.angle = String(Math.round(d.angle));
    dial.dataset.length = d.length.toFixed(2);
  };

  function place(x: number, z: number) {
    if (world.raceDistance(x, z, 12) !== undefined) return 'Old Railroad Grade';
    for (const f of world.airfields) {
      const [a, b] = f.centerline;
      if (closestOnSegment(x, z, a, b).distance < (f === world.airfield ? 650 : 180)) return f.name;
    }
    const road = world.roadAt(x, z);
    if (road?.name) return road.name;
    if (world.terrain.heightAt(x, z) < 0) return waterName(x, z);
    // Angel Island is the dinosaur park (specs/45-mesozoic-mountain.md#the-island).
    if (onIsland(x, z)) return 'Mesozoic Mountain';
    if (Math.hypot(x, z) < 400) return 'Downtown Mill Valley';
    if (world.muirWoods && inMuirWoods(world.muirWoods, x, z)) return 'Muir Woods';
    return localityAt(x, z, world.terrain.heightAt(x, z));
  }

  /** What the herd invites: climbing on, or minding your step round a wild one. */
  function horseHint() {
    const horses = game.horses;
    const w = game.walker;
    if (!horses || game.mode !== 'foot' || w.swimming) return '';
    const mount = game.horseToMount();
    if (mount) return horses.wild(mount) ? `E · Swing up onto ${mount.name}` : `E · Ride ${mount.name}`;
    const wild = horses.wildNear(w.x, w.z, 20);
    if (wild?.state === 'wary') return `${wild.name} is nervous · stand still or hold C`;
    return wild && wild.state !== 'bolt' && !w.sneaking && !game.nearby() ? `${wild.name} is wild · hold C to creep up` : '';
  }

  /** What the prompt calls E's action on foot. */
  function eLabel(a: EAction): string {
    switch (a.kind) {
      case 'chute':
        return 'E · Open the parachute';
      case 'getOff': {
        const ride = game.horses!.riding!;
        return game.horses!.struggle ? `Space · Soothe ${ride.name}! · E jump off` : Math.abs(ride.speed) <= horseRules.getOff ? 'E · Get off' : '';
      }
      case 'leaveShelter':
        return a.hut ? 'E · Come out' : 'E · Climb down';
      case 'helpUp':
        return `E · Help ${a.name} up`;
      case 'park':
        return 'E · ' + a.label;
      case 'shelter':
        return a.hut ? 'E · Hide in the ranger hut' : 'E · Climb the watchtower';
      case 'talk':
        return 'E · Talk to ' + a.name;
      case 'pack':
        return 'E · Strap on the jet pack';
      case 'extra':
        return 'E · ' + a.label;
      case 'lift':
        return game.liftPanel ? 'E · Close the floor panel' : 'E · Elevator';
      case 'launch': {
        const aim = game.launchAim?.();
        return aim ? `E · Launch to ${aim.name}` : 'E · Launch';
      }
      case 'suits':
        return 'E · Suit up';
      case 'clip':
        return 'E · Clip on';
      case 'ladder':
        return a.down ? 'E · Climb down the ladder' : 'E · Climb up the ladder';
      case 'gear':
        return a.on ? `E · Put on the ${gearNames[a.gear]}` : `E · Put the ${gearNames[a.gear]} back`;
      case 'visit':
        if (a.spot.kind === 'pet') return 'E · Meet the pets at ' + shopTitle(a.spot);
        return (a.spot.kind === 'barber' ? 'E · Get a haircut at ' : 'E · Try on clothes at ') + shopTitle(a.spot);
      case 'mount':
        return game.horses!.wild(a.horse) ? `E · Swing up onto ${a.horse.name}` : `E · Ride ${a.horse.name}`;
      case 'feed':
        return 'E · Feed the brachiosaurus';
      case 'target': {
        if (a.id.startsWith('officer:'))
          return game.police?.officers.find((o) => 'officer:' + o.id === a.id)?.recruit != null ? `E · Send ${game.targetName(a.id)} back to the station` : `E · Ask ${game.targetName(a.id)} to come along`;
        if (a.id.startsWith('npc:')) return 'E · Take the ' + game.targetName(a.id);
        // You ride a bike rather than enter it (specs/17-bikes.md#riding).
        const spec = game.targetSpec(a.id);
        return `E · ${spec ? boardVerbs(spec).on : 'Enter'} ${game.targetName(a.id)}`;
      }
    }
    return '';
  }

  function text() {
    const p = game.active;
    const c = game.current;
    const plane = game.plane;
    const sky = game.walker.fall;
    telemetry.classList.toggle('skydiving', !!sky);
    // Wearing the jet pack (specs/43-flight-challenges.md#the-jet-pack).
    const jet = !c && game.jetpack?.worn ? game.jetpack : null;
    // On horseback (specs/44-horses.md#riding).
    const ride = !c && !game.walker.tumble ? (game.horses?.riding ?? null) : null;
    // On the Canopy Line (specs/55-muir-woods.md#riding).
    const zip = !c ? (game.walker.zip ?? null) : null;
    const name = game.vehicle?.name ?? (zip ? 'Zip line' : game.walker.ladder && !c ? 'Rope ladder' : game.hold ? 'Tanker 122 · In the hold' : sky ? (sky.opened ? 'Parachute' : sky.seat ? 'Ejection seat' : 'Free fall') : jet ? 'Jet pack' : ride ? 'On horseback' : 'On foot');
    set('view', game.gunner ? 'Gunner' : game.firstPerson ? 'First person' : 'Third person');
    set('mode', game.dino ? playDinos[game.dino].name : name);
    const boat = game.boat;
    labels.activity.classList.toggle('boating', !!boat);
    set('activity', ride ? 'Riding' : jet ? 'Jet pack' : plane ? (plane.airborne ? 'Flying' : plane.spec.feet ? 'Hang gliding' : 'Airfield') : boat ? (boat.spec.drive === 'sail' ? 'Sailing' : 'Boating') : c ? 'Driving' : game.footRace && !game.footRace.over ? 'Racing' : 'Free roam');
    // Objective and a pointer to the next thing worth doing.
    let objective: string;
    let target: { x: number; z: number; label: string } | null = null;
    let note: string | null = null;
    goalWay = goalTrace = null;
    goalHeadings = [];
    goalLine = null;
    goalArrows = false;
    let avoid: ReadonlySet<Edge> | null = null;
    if (plane) {
      const entry = c!;
      // Floatplanes take off from and land on the water, and steer with water rudders.
      const floats = entry.spec.kind === 'plane' && Boolean(entry.spec.floats);
      const heli = plane instanceof Helicopter;
      // The gesture that raises the nose, for this device and yoke style.
      const lift = self.touch() ? (game.yoke ? 'Drag down' : 'Drag up') : game.yoke ? 'Pull the mouse back' : 'Push the mouse forward';
      objective = heli
        ? plane.rotor < 0.95
          ? 'Rotor spooling up…'
          : 'Raise the collective to lift off · W'
        : floats
          ? `${lift} to take off from the water · W throttle · A/D water rudders`
          : `${lift} to take off · W throttle`;
      if (plane.airborne) objective = heli ? 'Fly anywhere · land anywhere' : floats ? 'Fly anywhere · land on the water' : 'Fly anywhere · land on a runway';
      if (plane.landed && !plane.airborne) objective = floats ? `Throttle back and settle to a stop · ${keyLabel('throttleDown')}` : `Brake to a stop · ${keyLabel('brake')}`;
      // The hang glider: run off a launch, glide, and land on your feet (specs/43-flight-challenges.md).
      const glider = Boolean(plane.spec.feet);
      if (glider) objective = plane.airborne ? 'Glide anywhere · land on your feet' : plane.landed ? 'Landed! · S to stop · E to unclip' : 'Run off the launch · hold W';
      // The gyrocopter: let its rotor spin up before the takeoff run (specs/43-flight-challenges.md#the-gyrocopter).
      if (plane instanceof Gyro && !plane.airborne && !plane.landed && plane.rotor < 0.95) objective = `Rotor ${Math.round(plane.rotor * 100)}% · let it spin up, then W throttle`;
      if (entry.complete) objective = 'Landing complete';
      if (plane.crashed) objective = plane.crashReason + ' · Press Delete';
      const p = game.active;
      const base = nearestBase(game.layout.seaplaneBases ?? (game.layout.seaplaneBase ? [game.layout.seaplaneBase] : []), p.x, p.z);
      if (floats && base) target = { x: base.x, z: base.z, label: 'Seaplane base' };
      else if (heli || plane.spec.feet) target = null;
      else {
        const [a, b] = world.nearestAirfield(p.x, p.z).centerline;
        target = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2, label: 'Runway' };
      }
      // A flying job (a seaplane tour, a cargo drop) leads the way instead (specs/42-jobs.md).
      const job = plane.crashed ? null : self.objective();
      if (job) {
        objective = job.text;
        target = job.target;
        goalHeadings = job.headings ?? [];
        goalLine = job.line ?? null;
      }
    } else if (game.dino) {
      objective = 'Roar to make people drop sandwiches';
      const w = game.walker;
      let nearest = 45;
      for (const f of game.dinoTown.food) {
        const distance = Math.hypot(w.x - f.x, w.z - f.z);
        if (distance >= nearest) continue;
        nearest = distance;
        target = { x: f.x, z: f.z, label: 'Sandwich' };
      }
      if (target) objective = 'Face a sandwich and chomp';
    } else if (self.objective()) {
      const o = self.objective()!;
      objective = o.text;
      target = o.target;
      goalWay = o.way ?? null;
      goalTrace = o.trace ?? null;
      goalArrows = Boolean(o.arrows && target);
      note = o.note ?? null;
      avoid = o.avoid ?? null;
      if (!target) {
        // Free roam after the story: point at the nearest vehicle when on foot.
        let best = Infinity;
        if (!c && !o.here)
          for (const e of game.vehicles) {
            const b = e.physics.body.position;
            const d = Math.hypot(b.x - p.x, b.z - p.z);
            if (d < best) (best = d), (target = { x: b.x, z: b.z, label: e.spec.name.split(' · ')[0] });
          }
      }
    } else if (boat) {
      // Boats (specs/40-watercraft.md): anywhere on the water, pointed at the nearest marina.
      objective = boat.spec.drive === 'sail' ? (boat.luffing ? 'Haul in the sail · W · and steer across the wind' : 'Sail anywhere on the water') : 'Cruise anywhere on the water';
      const p = game.active;
      let best = Infinity;
      for (const m of game.layout.marinas ?? []) {
        const d = Math.hypot(m.x - p.x, m.z - p.z);
        if (d < best) (best = d), (target = { x: m.x, z: m.z, label: m.name });
      }
    } else if (ride) {
      objective = game.horses!.struggle ? `Calm ${ride.name} before you fall off` : 'Ride anywhere';
    } else if (c) {
      objective = 'Drive anywhere in Mill Valley';
      const t = world.places.trailhead;
      target = { x: t.x, z: t.z, label: 'Trail pickup' };
    } else {
      objective = game.nearby() ? 'Hop in!' : 'Explore on foot or find a ride';
      let best = Infinity;
      for (const e of game.vehicles) {
        const b = e.physics.body.position;
        const d = Math.hypot(b.x - p.x, b.z - p.z);
        if (d < best) {
          best = d;
          target = { x: b.x, z: b.z, label: e.spec.name.split(' · ')[0] };
        }
      }
    }
    set('objective', sayPrompt(objective, self.touch(), game.yoking));
    nav.setAvoid(avoid);
    directions(p, target, plane !== undefined || boat !== undefined || game.falling, c !== undefined);
    if (note !== null) set('record', note);
    else if (target) {
      const d = Math.hypot(target.x - p.x, target.z - p.z);
      // The story's next stop far off with nothing on the way (specs/22-story.md#skipping-a-dull-drive).
      const skip = self.dullDrive() ? (padId() !== undefined ? ' · D-pad ← · Skip the drive' : self.touch() ? ' · ⋯ Skip the drive' : ' · Y · Skip the drive') : '';
      set('record', d < 8 ? '' : `${target.label} · ${distanceText(d)} ${compass(target.x - p.x, target.z - p.z)}${skip}`);
    } else {
      const on = self.goOn();
      set('record', on ? (padId() !== undefined ? `D-pad ← · ${on.touch}` : self.touch() ? `⋯ ${on.touch}` : `Y · ${on.key}`) : '');
    }
    load.hidden = !plane?.flightEffects;
    if (plane?.flightEffects) {
      load.textContent = (Math.abs(plane.normalG) < 0.05 ? 0 : plane.normalG).toFixed(1) + ' g';
      load.classList.toggle('high', plane.normalG > 4);
    }
    shade.hidden = !plane?.shade;
    if (plane?.shade) shade.style.opacity = plane.shade.toFixed(3);
    burner.hidden = plane?.spec.style !== 'f16' || (plane.controls.throttle < 1 && !plane.burner);
    if (plane && !burner.hidden) {
      burner.textContent = plane.afterburner || plane.burner ? 'AB' : self.touch() ? 'AB ready' : (padId() !== undefined ? padName('rt', padId()!) : keyLabel('throttleUp')) + ' for AB';
      burner.classList.toggle('lit', plane.burner > 0);
    }
    // Out of an aircraft the throttle gauge goes, rather than staying at its last reading.
    if (!plane) showGauge(null);
    if (plane) {
      const climb = plane.body.velocity.y;
      set('speed', airspeedText(plane.indicatedAirspeed));
      // The gauge shows the power, unless the touch lever does, or you're a passenger.
      const lever = game.mode !== 'passenger' && self.touch() && game.yoking && !plane.spec.feet;
      const g =
        game.mode === 'passenger' || lever
          ? null
          : powerGauge({
              throttle: plane.controls.throttle,
              collective: plane instanceof Helicopter ? plane.command.collective : undefined,
              brake: plane.controls.brake,
              onGround: plane.onGround,
              feet: Boolean(plane.spec.feet),
            });
      showGauge(g);
      const power = g || lever
        ? ''
        : plane instanceof Helicopter
          ? ` · ${Math.round(plane.command.collective * 100)}% collective`
          : plane.spec.feet
            ? ` · ${plane.airborne ? 'no engine' : 'on your feet'}`
            : ` · ${Math.round(plane.controls.throttle * 100)}% throttle`;
      // Retractable gear (specs/05-flight.md#retractable-gear).
      const gear = plane.spec.retract ? ` · ${plane.gear >= 1 ? 'Gear down' : plane.gear <= 0 ? 'Gear up' : 'Gear moving'}` : '';
      // Flaps (specs/05-flight.md#flaps).
      const flaps = plane.spec.flaps ? ` · ${flapText(plane)}` : '';
      // A gyrocopter's rotor, while it isn't up to speed on the ground.
      const rotor = plane instanceof Gyro && plane.onGround && plane.rotor < 0.95 ? ` · rotor ${Math.round(plane.rotor * 100)}%` : '';
      set('details', `${heightText(p.y)} up · ${climbText(climb)}${power}${rotor}${gear}${flaps}`);
    } else if (boat && c) {
      set('speed', speedText(p.speed));
      const wind = game.water?.wind?.() ?? { x: 0, z: 0 };
      set('details', boatDetails(boat, wind));
    } else if (c) {
      set('speed', speedText(p.speed));
      const car = game.car;
      set(
        'details',
        car?.flooded
          ? 'Engine flooded'
          : surfaceLabel(game.surface, game.world.wetness ?? 0, game.snow) + (car?.wheels.some((w) => w.skidding) ? ' · skidding!' : ''),
      );
    } else {
      const w = game.walker;
      set(
        'speed',
        game.knockedOut > 0
          ? 'Knocked out'
          : w.tumble
            ? w.tumble.mode === 'tuck' ? 'Rolling!' : 'Tumbling!'
            : w.getUp < 1
              ? 'Getting up'
              : w.underwater
                ? 'Diving'
                : w.swimming
                ? 'Swimming'
                : w.crouch
                  ? 'Crouching to leap'
                  : w.grapple
                  ? 'Grappling'
                  : w.glide
                  ? 'Gliding'
                  : w.flight
                  ? w.flight.boost
                    ? 'Boosting'
                    : 'Flying'
                  : w.airborne
                  ? 'Jumping'
                  : w.stance
                  ? stanceLabel(w.stance, p.speed)
                  : !game.footRace?.walking && p.speed > 5
                    ? 'Running'
                    : p.speed > 0.3
                      ? 'Walking'
                      : 'Standing',
      );
      set(
        'details',
        w.underwater
          ? `${heightText(Math.max(0, game.surfaceAt(w.x, w.z) - w.y - 1.6))} under water`
          : jet
            ? `${heightText(p.y)} up · ${climbText(w.jet ? w.jet.velocity.y : 0)} · ${Math.round((jet.pack.thrust / jetpackRules.full) * 100)}% thrust · fuel ${Math.round(jet.pack.fuel * 100)}%`
            : `${heightText(p.y)} above the sea`,
      );
      if (jet && w.jet) set('speed', speedText(Math.hypot(w.jet.velocity.x, w.jet.velocity.z)));
      // Skydiving: speed over the ground, and height over where you'd land, to time a flare by.
      if (sky && !w.tumble) {
        set('speed', speedText(Math.hypot(sky.vx, sky.vz)));
        set('details', `${heightText(Math.max(0, game.heightOverLanding()))} above the ground · ${climbText(w.vy)}`);
      }
      if (ride) {
        set('speed', speedText(Math.abs(ride.speed)));
        set('details', `${ride.name} · ${heightText(p.y)} above the sea`);
      }
      if (zip) {
        set('speed', speedText(Math.abs(zip.ride.v)));
        set('details', zip.ride.stalled ? 'W · Pull yourself in' : padId() !== undefined ? `Left stick: tuck, brake · ${padName('a', padId()!)} let go` : self.touch() ? 'Stick: tuck, brake · Jump: let go' : 'W tuck · S brake · Space let go');
      }
    }
    showDial(boat?.spec.drive === 'sail' && c ? windDial(game.water?.wind?.() ?? { x: 0, z: 0 }, boat.body.forward) : null);
    // Your health, and above it the condition of the vehicle you drive: each its own labeled bar
    // (specs/08-player-and-carjacking.md#health, specs/14-car-damage.md#condition).
    meter('health', game.health, game.maxHealth);
    conditionRow.hidden = !c;
    if (c) {
      const shown = Math.max(0, Math.round(c.condition));
      meter('condition', shown);
      if (conditionValue.textContent !== shown + '%') conditionValue.textContent = shown + '%';
    }
    // Calm and Hold on, while taming a wild horse.
    const taming = document.getElementById('taming')!;
    const struggle = game.horses?.struggle;
    taming.hidden = !struggle;
    if (struggle)
      for (const [name, value] of [['calm', struggle.calm], ['grip', struggle.grip]] as const)
        (taming.querySelector(`.${name} span`) as HTMLElement).style.width = Math.round(Math.max(0, value) * 100) + '%';
    // Breath shows while you hold it.
    const breath = document.getElementById('breath')!;
    const holding = game.breath < 24.95 || game.walker.underwater || game.cabinFlooded();
    breathRow.hidden = !holding;
    if (holding) {
      (breath.firstElementChild as HTMLElement).style.width = Math.round((game.breath / 25) * 100) + '%';
      breath.setAttribute('aria-valuenow', String(Math.round(game.breath)));
    }
    let prompt = game.notice;
    if (!prompt) {
      // On foot, the prompt names what E will do: the same decision the key makes (finding 4.22).
      const act = c ? null : game.eAction();
      // Co-op: down and waiting for a friend, or helping one up.
      if (game.helpUp?.waiting()) prompt = `Waiting for a friend to help you up · ${Math.ceil(game.helpUp.waitLeft())} s · Space to wake up downtown`;
      else if (game.helpUp?.helping) prompt = `Helping ${game.helpUp.helping.name} up…`;
      else if (sky?.seat && !sky.opened) prompt = sky.seat.drogue ? 'Drogue out · Slowing down' : 'Ejecting! · Automatic parachute';
      else if (sky) prompt = sky.opened ? 'A/D turn · W dive · S flare' : 'E · Open the parachute';
      else if (act) prompt = eLabel(act);
      else if (game.passenger) prompt = 'E · ' + (game.parkOffer?.() ?? 'Get out');
      else if (!c && horseHint()) prompt = horseHint();
      else if (!c && game.canClimb) prompt = 'Space · Climb out';
      else if (jet && jet.pack.fuel < 0.999 && game.rackNear() !== null) prompt = 'G · Hang it on the rack';
      else if (jet && !game.walker.jet && self.retry()) prompt = 'Delete · Fly again';
      else if (jet && jet.pack.fuel < jetpackRules.low) prompt = jet.pack.fuel > 0 ? '⚠ Fuel low' : '⚠ Out of fuel';
      // A job lost or won on foot (Y says so for the story's): Backburn, say (specs/63-fire-season.md#backburn).
      else if (!c) prompt = self.retry() && !self.goOn() ? 'Delete · Go again' : '';
      // Driving through Mesozoic Mountain: a flare out of the window.
      else if (game.parkOffer?.()) prompt = 'E · ' + game.parkOffer!();
      else if (c.burning !== undefined) prompt = '🔥 On fire! Get out · E';
      else if (c.burnt) prompt = 'Burnt out · Delete to tow';
      else if (game.raceCall) prompt = `E · Race ${game.raceCall}`;
      else if (game.car && self.retry()) prompt = 'Delete · Race again';
      else if (game.boat && game.boat.body.up.y < 0.6) prompt = 'R · Turn the boat upright';
      else if (game.boat && self.retry()) prompt = 'Delete · Go again';
      else if (game.boat && Math.abs(p.speed) > 4) prompt = 'E · Jump in the water';
      else if (game.car && Math.abs(p.speed) > 4) prompt = 'E · Jump out (ouch!)';
      else if (plane && self.retry()) prompt = 'Delete · Fly again';
      else if (plane?.crashed) prompt = 'Delete · Reset aircraft';
      // The cockpit warnings, most urgent first (specs/05-flight.md#cockpit-warnings).
      else if (game.pullUpWarning) prompt = '⚠ Pull up!';
      else if (plane?.stallWarning && plane.spec.feet) prompt = '⚠ Too slow! Pull the bar in to lower the nose';
      else if (plane?.stallWarning && plane.spec.gyro) prompt = '⚠ Too slow! Lower the nose and add throttle';
      else if (plane?.stallWarning) prompt = '⚠ Stall! Lower the nose and add throttle';
      else if (game.gearWarning) prompt = `⚠ Gear up! · ${keyLabel('gear')}`;
      else if (game.overspeedWarning && plane) prompt = `⚠ Overspeed · ${plane.spec.style === 'cargo' ? `${neverExceed(plane.spec)} KTAS` : knotsText(neverExceed(plane.spec))}`;
      // Past the flaps' limit speed (specs/05-flight.md#flaps).
      else if (game.flapWarning && plane) prompt = `⚠ Too fast for flaps · ${knotsText(plane.flapLimit)}`;
      else if (plane && c.ramp !== undefined && c.ramp >= 1 && plane.airborne) prompt = 'E · Jump out the back · Ramp open';
      else if (plane?.airborne) prompt = 'E · Bail out';
      else if (plane && c.ramp !== undefined && c.ramp >= 1 && c.cargo && Math.abs(p.speed) <= 0.5)
        prompt = 'E · Drive the ' + (game.entry(c.cargo)?.spec.name ?? 'cargo') + ' out';
      else if (plane && c.ramp !== undefined && c.ramp > 0) prompt = c.ramp >= 1 ? 'Ramp open · B raises it' : c.rampDown ? 'Lowering the ramp…' : 'Raising the ramp…';
      else if (game.car?.flooded) prompt = 'Delete · Tow the car back';
      else if (game.car && c.condition <= 0) prompt = c.spec.kind === 'car' && c.spec.bike === 'bicycle' ? 'Bike wrecked · Delete to reset' : 'Engine wrecked · Delete to tow';
      else if (Math.abs(p.speed) <= 0.5 && !(plane?.airborne ?? false)) prompt = `E · ${boardVerbs(c.spec).off} ${name}`;
    }
    if (self.dropReady()) prompt = `${keyLabel('drop')} · ${self.dropDoes()}`;
    const exit = game.movingExit;
    const confirm = game.confirmingExit;
    const exitHint = (padId() !== undefined ? padName('y', padId()!) : self.touch() ? 'Tap Use' : 'E') + (confirm ? ' again' : ' twice') + ' · ' + exit;
    const ordinary = !prompt || /^E · (Jump|Bail|Get out|Exit|Get off)/.test(prompt);
    if (exit && ordinary) prompt = exitHint + (prompt.includes('Ramp open') ? ' · Ramp open' : '');
    else {
      const burning = prompt.includes('On fire!');
      if (exit && burning) prompt = prompt.replace('Get out · E', '');
      prompt = sayPrompt(prompt, self.touch(), game.yoking);
      if (exit && (confirm || burning)) prompt += ' · ' + exitHint;
    }
    if (game.dino && game.dinoBite) prompt = padId() !== undefined ? `${padName('rt', padId()!)} · Chomp` : self.touch() ? 'Tap Chomp to eat' : 'Left click · Chomp';
    set('prompt', prompt);
    // What's said names buttons on a touch screen, as the story's lines do (specs/30-touch-controls.md#what-people-say).
    const said = self.speech();
    caption(said && { ...said, text: saySpeech(said.text, self.touch(), game.flownBy !== 'aim') });
    roster(self.aboard());
    // Wearing night vision goggles, every set of keys names theirs.
    const goggleKey = (keys: string) => (game.goggles ? keys.replace('Esc pause', 'N night vision · Esc pause') : keys);
    showKeys(
      self.padKeys() ?? (game.dino ? `WASD walk · Shift sprint · Space ${playDinos[game.dino].special} · R roar · Left click chomp · Right click stomp · Tab map · Esc pause` : goggleKey(game.gunner
        ? 'Mouse aims the howitzer · Click fire · K back to flying · Tab map · Esc pause'
        : plane instanceof Helicopter
        ? `${game.yoking ? `Mouse cyclic (${game.heliFlight === 'arcade' ? 'tilts it' : 'turns it'}) · ${keyLabel('center')} center · ${keyLabel('throttleUp')}/${keyLabel('throttleDown')} collective · ${keyLabel('pedalLeft')}/${keyLabel('pedalRight')} pedals · ${keyLabel('hover')} hover · ${keyLabel('look')} look · ` : `Look down to fly forward, up to slow · Mouse turns · ${keyLabel('throttleUp')}/${keyLabel('throttleDown')} collective · ${keyLabel('pedalLeft')}/${keyLabel('pedalRight')} sidestep, or turn at speed · ${keyLabel('hover')} hover · `}${c?.spec.kind === 'plane' && c.spec.gun ? `${keyLabel('primary')} gun · ${keyLabel('secondary')} rockets · ${game.yoking ? '' : `${keyLabel('look')} look · `}` : ''}Tab map · V view · Delete reset · Esc pause`
        : plane?.spec.feet
        ? `${game.yoking ? `Mouse yoke (${game.yoke ? 'pull back' : 'push up'} to raise the nose) · Wheel or [ ] trim · C center` : `Mouse aim (${game.yoke ? 'pull back' : 'push up'} to climb)`} · W run · A/D turn on the ground · S stop · E unclip or bail out · X quit a challenge · Tab map · V view · Delete reset · Esc pause`
        : plane
        ? `${game.yoking ? (game.flight === 'arcade' ? `Arcade yoke (${game.yoke ? 'pull back' : 'push up'} to climb, let go to hold) · ${keyLabel('center')} center · ${keyLabel('look')} look` : `Mouse yoke (${game.yoke ? 'pull back' : 'push up'} to climb) · Wheel or ${keyLabel('trimDown')} ${keyLabel('trimUp')} trim · ${keyLabel('center')} center · ${keyLabel('look')} look`) : `Mouse aim (${game.yoke ? 'pull back' : 'push up'} to climb)`} · ${keyLabel('throttleUp')}/${keyLabel('throttleDown')} throttle (${keyLabel('throttleDown')} brakes on the ground) · ${keyLabel('pedalLeft')}/${keyLabel('pedalRight')} rudder · ${keyLabel('pull')}/${keyLabel('push')} pitch · ${c?.spec.kind === 'plane' && c.spec.flaps ? `${keyLabel('flaps')} flaps · ` : ''}${c?.spec.kind === 'plane' && c.spec.retract ? `${keyLabel('gear')} gear · ` : ''}${c?.spec.kind === 'plane' && c.spec.ramp ? `${keyLabel('ramp')} ramp · ` : ''}${c?.spec.kind === 'plane' && c.spec.retardant ? `${keyLabel('primary')} drops retardant · ` : ''}${c?.spec.kind === 'plane' && c.spec.fighter ? `${keyLabel('primary')} gun · ${keyLabel('secondary')} missile (hold to lock on) · ` : ''}${c?.spec.kind === 'plane' && c.spec.cannon ? `${keyLabel('primary')} cannon · ${keyLabel('secondary')} rockets · ` : ''}${c?.spec.kind === 'plane' && c.spec.gun?.weapon === 'howitzer' ? `${keyLabel('primary')} howitzer · ${keyLabel('gunner')} gunner · ` : ''}Tab map · V view · Delete reset · Esc pause`
        : boat
          ? boat.spec.drive === 'sail'
            ? 'W haul in the sail · S let it out · A/D steer · Space outboard · Tab map · V view · Delete tow to the dock · Esc pause'
            : `W ahead · S slow/astern · A/D steer · ${c && gunOf(c.spec) ? 'Mouse aims the gun · Click fire · ' : ''}Tab map · V view · Delete tow to the dock · Esc pause`
        : ride
          ? game.horses!.struggle
            ? 'Space again and again to calm · E jump off · Esc pause'
            : game.armory.current
              ? 'W trot · Shift+W gallop · S slow · A/D steer · Mouse aim · Click fire · R reload · 0 put away · E get off · Esc pause'
              : `W trot · Shift+W gallop · S slow and back · A/D or mouse steer · Space jump · E get off · ${game.rider ? '2 pistol · ' : ''}V view · Tab map · Esc pause`
        : c && c.spec.kind === 'car' && c.spec.style === 'mountainBike'
          ? `W pedal · S brake · A/D steer · Space hop / trick (with WASD in air) · ${game.rider ? (game.armory.current ? 'Mouse aim · Click fire · R reload · 0 put away' : '2 pistol · H bell') : 'H bell'} · Tab map · V view · Delete reset · Esc pause`
        : c
          ? `W gas · S brake/reverse · A/D steer · Space handbrake · ${c?.loadout?.weapon ? 'Click fire' : game.rider ? (game.armory.current ? 'Mouse aim · Click fire · R reload · 0 put away' : '2 pistol · H horn') : 'H horn'} · ${c?.spec.kind === 'car' && (c.spec.style === 'police' || c.spec.lightBar) ? 'L lights & siren · ' : ''}Tab map · V view · Delete reset · Esc pause`
          : game.walker.zip
            ? `${game.walker.zip.ride.stalled ? 'W pull yourself in' : 'W tuck · S brake'} · A/D twist · Mouse look · Space let go · Esc pause`
          : game.walker.ladder
            ? 'Climbing the rope ladder · Esc pause'
          : jet
            ? `Space full thrust · Shift hover · WASD lean · Mouse turns · ${keyLabel('gear')} take it off · X quit a challenge · Tab map · V view · Esc pause`
          : game.gear
            ? `${gearKeys[game.gear.kind]} · ${keyLabel('gear')} take the ${gearNames[game.gear.kind]} off · Tab map · Esc pause`
          : game.hold
            ? 'WASD walk · Shift run · Mouse look · V view · Delete start again · Esc pause'
          : game.footRace
            ? 'W run · Mouse steer · Shift push · E “On your left!” · Delete start again · X quit · Tab map · Esc pause'
          : game.tool
            ? `WASD walk · Shift run · ${game.tool === 'torch' ? 'Hold click drip torch' : 'Click throw smoke · Look up to throw farther'} · Delete start again · Tab map · Esc pause`
          : game.binoculars
            ? 'Mouse look · Wheel zoom · B lower binoculars · WASD walk · Esc pause'
            : game.hero
              ? `WASD walk · Shift run · Space jump · E enter or take a car · ${heroKeys(game)}${keyLabel('binoculars')} binoculars · Tab map · Esc pause`
              : `WASD walk · Shift run · Space jump · E enter or take a car · 1–5 weapons · ${game.armory.current ? 'Click fire · R reload' : 'Click punch'} · ${keyLabel('binoculars')} binoculars · Tab map · Esc pause`)),
    );
    set('location', place(p.x, p.z) + ' · ' + clockText(hour()));
    // The weapon in hand and its magazine.
    const armory = game.armory;
    const weapon = document.getElementById('weapon')!;
    // On foot, the weapon in hand; in a car, its mounted weapon.
    const mounted = c?.loadout?.weapon ? c.loadout : null;
    const power = game.powers.current;
    // A Humvee's or tank's turret (specs/39-military-vehicles.md).
    const turret = c && game.mode === c.id ? gunOf(c.spec) : undefined;
    const fighter = c && game.mode === c.id && c.spec.kind === 'plane' ? c.spec.fighter : undefined;
    const cannon = c && game.mode === c.id && c.spec.kind === 'plane' && c.spec.cannon !== undefined;
    weapon.hidden = !game.tool && !armory.current && !mounted && !power && !turret && !fighter && !cannon;
    let ammo = '';
    if (game.tool) ammo = game.tool === 'torch' ? 'Drip torch' : 'Marker smoke';
    else if (power) ammo = powerStats[power].name;
    else if (armory.current) {
      const s = weaponStats[armory.current];
      ammo = !s.magazine ? s.name : armory.reloading > 0 ? `${s.name} · Reloading…` : `${s.name} · ${armory.loaded[armory.current]} / ${s.magazine}`;
    } else if (mounted) {
      const s = mountStats[mounted.weapon!];
      ammo = `${s.name} · ${mounted.ammo} / ${s.ammo}`;
    } else if (fighter) {
      // The F-16 (specs/39-military-vehicles.md#the-f-16): its gun, and its seeker's lock.
      const lock = { off: '', search: ' · Searching…', locking: ' · Locking…', locked: ' · LOCK, let go to fire' }[game.seeker.state];
      ammo = `${fighterWeapons.vulcan.name} · ${keyLabel('secondary')} ${fighterWeapons.sidewinder.name}${lock}`;
    } else if (cannon) ammo = `${noseCannon.name} · ${keyLabel('secondary')} rockets`;
    else if (turret) {
      const s = turretWeapons[turret.weapon];
      ammo = turret.weapon === 'cannon' && (c?.reload ?? 0) > 0 ? `${s.name} · Reloading…` : c?.spec.kind === 'plane' && c.spec.rocketPods ? `${s.name} · ${keyLabel('secondary')} rockets` : s.name;
    }
    const el = document.getElementById('ammo')!;
    if (ammo && el.textContent !== ammo) el.textContent = ammo;
    // On a phone it sits under the status panel, which grows with the Vehicle bar and Aboard: kept clear of it.
    const push = self.touch() && !weapon.hidden ? clearBelow(statusPanel.getBoundingClientRect(), weapon.getBoundingClientRect(), weaponPush) : 0;
    if (push !== weaponPush) {
      weaponPush = push;
      weapon.style.translate = push ? `0 ${push}px` : '';
    }
    const heading = ((Math.round((-p.yaw * 180) / Math.PI) % 360) + 360) % 360;
    minimap.setAttribute('aria-label', `Local map, east ${Math.round(p.x * feetPerMeter)} ft, north ${Math.round(-p.z * feetPerMeter)} ft, heading ${heading}°`);
    const threats = self.threats();
    const threat = document.getElementById('threat')!;
    threat.hidden = !monstersNearby(p, threats);
    // Under a parachute there are no roads to follow either (specs/13-navigation.md#straight-there).
    const aloft = plane !== undefined || game.falling;
    bigPose = { p: { x: p.x, z: p.z, yaw: p.yaw }, flying: aloft };
    if (!bigmap.hidden) drawBigMap(p, aloft);
    // The race panel has its own course map. Free driving in the same
    // model still uses the town map.
    else if (game.mode !== formulaRaceId) drawMinimap(p, aloft, c !== undefined, threats);
  }

  function nearestRide(p: { x: number; z: number }) {
    let best: { x: number; z: number; label: string } | null = null,
      distance = Infinity;
    for (const e of game.vehicles) {
      if (e.id === game.mode) continue;
      const b = e.physics.body.position;
      const d = Math.hypot(b.x - p.x, b.z - p.z);
      if (d < distance) {
        distance = d;
        best = { x: b.x, z: b.z, label: e.spec.name.split(' · ')[0] };
      }
    }
    return best;
  }

  /** Routes to the chosen place (or the current goal) and shows the next maneuver. */
  function directions(p: { x: number; z: number }, goal: { x: number; z: number; label: string } | null, flying: boolean, driving: boolean) {
    let dest: { x: number; z: number; label: string } | null = null;
    if (choice === 'auto') dest = goal;
    else if (choice === 'ride') dest = nearestRide(p);
    else if (typeof choice === 'number') {
      const place = game.layout.places[choice];
      dest = { x: place.place.x, z: place.place.z, label: place.name };
    }
    picked = choice === 'auto' ? null : dest;
    const show = (arrow: string, text: string, distance: string) => {
      sign.hidden = false;
      const [a, t, d] = sign.children as unknown as HTMLElement[];
      if (a.textContent !== arrow) a.textContent = arrow;
      if (t.textContent !== text) t.textContent = text;
      if (d.textContent !== distance) d.textContent = distance;
    };
    flightTarget = null;
    roadWay = null;
    if (game.time - arrivedAt < 3) return show('⚑', "You've arrived", '');
    if (!dest) {
      nav.setDestination(null);
      sign.hidden = true;
      return;
    }
    // The objective's own way, followed as given: its turns, and straight on between them.
    if (choice === 'auto' && goalWay && !flying) {
      nav.follow(goalWay, dest.label);
      nav.update(p, driving ? 'drive' : 'walk', game.time);
      const m = nav.instruction;
      if (!m || m.arrow === '⚑') return show('↑', 'Straight on', '');
      return show(m.arrow, m.text, m.distance > 0 ? distanceText(m.distance) : '');
    }
    const d = nav.destination;
    if (!d || nav.followed || Math.hypot(d.x - dest.x, d.z - dest.z) > 5) nav.setDestination(dest, dest.label);
    if (flying) {
      flightTarget = dest;
      const dist = Math.hypot(dest.x - p.x, dest.z - p.z);
      // On the water there are no roads to follow: steer straight for it, as in the air.
      return show('↑', `${game.boat ? 'Head' : 'Fly'} to ${dest.label} · ${compass(dest.x - p.x, dest.z - p.z)}`, distanceText(dist));
    }
    nav.update(p, driving ? 'drive' : 'walk', game.time);
    if (nav.arrived && typeof choice === 'number') {
      arrivedAt = game.time;
      choice = 'auto';
      onArrive();
      return show('⚑', "You've arrived", '');
    }
    const m = nav.instruction;
    // Beside the current goal (a chosen place announced its arrival above): nothing to say.
    if (!m || nav.arrived) {
      sign.hidden = true;
      return;
    }
    // Driving to an objective that asks for them: arrows on the road along the route.
    if (choice === 'auto' && goalArrows && driving && nav.route) roadWay = { route: nav.route, at: { x: p.x, z: p.z } };
    show(m.arrow, m.text, m.distance > 0 ? distanceText(m.distance) : '');
  }

  function drawRoute(context: CanvasRenderingContext2D, scale: number, flying: boolean, p: { x: number; z: number }) {
    context.lineCap = 'round';
    context.lineJoin = 'round';
    // The rest of the objective's route, under the way ahead.
    if (goalTrace && goalTrace.length > 1 && !flying) {
      context.strokeStyle = 'rgba(240, 122, 24, 0.85)';
      context.lineWidth = 2.4 / scale;
      context.setLineDash([]);
      context.beginPath();
      goalTrace.forEach((q, i) => (i ? context.lineTo(px(q.x), pz(q.z)) : context.moveTo(px(q.x), pz(q.z))));
      context.stroke();
    }
    // A line to fly along, dashed on past both its ends to line up on.
    if (flying && goalLine) {
      const [a, b] = goalLine;
      const k = lineOn / Math.hypot(b.x - a.x, b.z - a.z);
      const on = { x: (b.x - a.x) * k, z: (b.z - a.z) * k };
      context.strokeStyle = '#6df08c';
      context.lineWidth = 1.6 / scale;
      context.setLineDash([5 / scale, 4 / scale]);
      context.beginPath();
      context.moveTo(px(a.x - on.x), pz(a.z - on.z));
      context.lineTo(px(b.x + on.x), pz(b.z + on.z));
      context.stroke();
      context.lineWidth = 4 / scale;
      context.setLineDash([]);
      context.beginPath();
      context.moveTo(px(a.x), pz(a.z));
      context.lineTo(px(b.x), pz(b.z));
      context.stroke();
    }
    context.strokeStyle = '#33d6ff';
    context.lineWidth = 3.2 / scale;
    context.setLineDash([]);
    context.beginPath();
    if (flying && flightTarget) {
      context.moveTo(px(p.x), pz(p.z));
      context.lineTo(px(flightTarget.x), pz(flightTarget.z));
    } else if (nav.route) {
      nav.route.points.forEach((q, i) => (i ? context.lineTo(px(q.x), pz(q.z)) : context.moveTo(px(q.x), pz(q.z))));
    }
    context.stroke();
    const d = nav.destination;
    if (nav.route && d) {
      // A dotted last stretch when the place is off the road.
      const end = nav.route.points[nav.route.points.length - 1];
      context.setLineDash([3 / scale, 4 / scale]);
      context.beginPath();
      context.moveTo(px(end.x), pz(end.z));
      context.lineTo(px(d.x), pz(d.z));
      context.stroke();
      context.setLineDash([]);
    }
  }

  /**
   * Santa's round: each house a dot, red while waiting and gold once reached, `size` pixels across
   * up close and about a house's size (never under 1.2 px) zoomed out, and the town's edge over
   * them as a dashed gold ring.
   */
  function drawDeliveries(g: CanvasRenderingContext2D, scale: number, size: number) {
    const d = self.deliveries();
    if (!d) return;
    // One path for each color: hundreds of houses in two fills.
    const radius = Math.max(1.2 / scale, Math.min(size / 2 / scale, 10 / METERS_PER_PIXEL));
    for (const [reached, color] of [
      [false, '#ff4d3d'],
      [true, '#ffd34d'],
    ] as const) {
      g.fillStyle = color;
      g.beginPath();
      d.houses.forEach((h, i) => {
        if (d.reached[i] !== reached) return;
        g.moveTo(px(h.x) + radius, pz(h.z));
        g.arc(px(h.x), pz(h.z), radius, 0, Math.PI * 2);
      });
      g.fill();
    }
    g.strokeStyle = '#ffd34d';
    g.lineWidth = 3 / scale;
    g.setLineDash([10 / scale, 6 / scale]);
    for (const r of d.rings) {
      g.beginPath();
      g.arc(px(r.x), pz(r.z), r.radius / METERS_PER_PIXEL, 0, Math.PI * 2);
      g.stroke();
    }
    g.setLineDash([]);
  }

  /** Garages as blue squares with a white wrench bar, `size` pixels across at this scale. */
  /** A match's arena: its edge dashed, and each flag as a pennant in its team's color. */
  function drawArena(g: CanvasRenderingContext2D, scale: number) {
    const a = self.arena();
    if (!a) return;
    g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
    g.lineWidth = 2 / scale;
    g.setLineDash([6 / scale, 4 / scale]);
    g.beginPath();
    g.arc(px(a.x), pz(a.z), a.radius / METERS_PER_PIXEL, 0, Math.PI * 2);
    g.stroke();
    g.setLineDash([]);
    for (const f of a.flags) {
      const x = px(f.x),
        z = pz(f.z);
      g.fillStyle = f.color;
      g.strokeStyle = '#1b2b20';
      g.lineWidth = 1.5 / scale;
      g.beginPath();
      g.moveTo(x, z);
      g.lineTo(x, z - 12 / scale);
      g.lineTo(x + 9 / scale, z - 8.5 / scale);
      g.lineTo(x, z - 5 / scale);
      g.closePath();
      g.fill();
      g.stroke();
    }
  }

  /** Other players: a dot in each one's color, with names where there's room (the big map). */
  function drawPlayers(g: CanvasRenderingContext2D, scale: number, size: number, named: boolean) {
    g.lineWidth = 1.5 / scale;
    for (const p of self.players()) {
      g.fillStyle = p.color;
      g.strokeStyle = '#1b2b20';
      g.beginPath();
      g.arc(px(p.x), pz(p.z), size / scale, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      if (!named) continue;
      g.font = `bold ${12 / scale}px system-ui`;
      g.textAlign = 'center';
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 3 / scale;
      g.strokeText(p.name, px(p.x), pz(p.z) - (size + 5) / scale);
      g.fillStyle = p.color;
      g.fillText(p.name, px(p.x), pz(p.z) - (size + 5) / scale);
      g.lineWidth = 1.5 / scale;
    }
  }

  /** Red Flag Day's fires, each with how long till it gets away and a house by those near homes (specs/63-fire-season.md#red-flag-day); upright on a map turned by `yaw`. */
  function drawFires(g: CanvasRenderingContext2D, scale: number, size: number, yaw: number) {
    for (const f of self.objective()?.marks ?? []) {
      g.save();
      g.translate(px(f.x), pz(f.z));
      g.rotate(-yaw);
      g.scale(size / scale, size / scale);
      g.fillStyle = fireColor(f);
      g.strokeStyle = '#1b2b20';
      g.lineWidth = 0.25;
      // A flame: round below, to a point.
      g.beginPath();
      g.moveTo(0, -1.5);
      g.bezierCurveTo(0.3, -0.7, 1, -0.3, 1, 0.35);
      g.arc(0, 0.35, 1, 0, Math.PI);
      g.bezierCurveTo(-1, -0.3, -0.3, -0.7, 0, -1.5);
      g.fill();
      g.stroke();
      if (f.homes) {
        g.fillStyle = '#fff';
        g.beginPath();
        g.moveTo(1.5, 1.3);
        g.lineTo(1.5, 0.3);
        g.lineTo(2.2, -0.4);
        g.lineTo(2.9, 0.3);
        g.lineTo(2.9, 1.3);
        g.closePath();
        g.stroke();
        g.fill();
      }
      if (f.left) {
        g.font = 'bold 2px system-ui';
        g.textAlign = 'center';
        g.strokeStyle = 'rgba(0,0,0,0.75)';
        g.lineWidth = 0.5;
        g.strokeText(f.left, 0, 3.4);
        g.fillStyle = '#fff';
        g.fillText(f.left, 0, 3.4);
      }
      g.restore();
    }
  }

  function drawGarages(g: CanvasRenderingContext2D, scale: number, size: number) {
    const half = size / 2 / scale;
    for (const shop of petShops) {
      const x = px(shop.x), z = pz(shop.z);
      g.fillStyle = '#15745f';
      g.strokeStyle = '#fff';
      g.lineWidth = 1.3 / scale;
      g.beginPath();
      g.arc(x,z,half*1.6,0,Math.PI*2);
      g.fill();
      g.stroke();
      g.fillStyle = '#fff';
      for (const a of [-1.2,-0.4,0.4,1.2,0]) {
        g.beginPath();
        g.arc(x+Math.sin(a)*half, z+half*(a ? 0.13-Math.cos(a) : 0.54),half*(a?0.29:0.65),0,2*Math.PI);
        g.fill();
      }
    }
    for (const site of game.wash.sites) {
      const x = px(site.x), z = pz(site.z);
      g.strokeStyle = '#fff';
      g.fillStyle = '#008da9';
      g.lineWidth = 1.3 / scale;
      for (const [dx, dz, r] of [[-0.25, 0.25, 0.94], [0.67, -0.7, 0.63], [-0.65, -1.05, 0.38]]) {
        g.beginPath();
        g.arc(x + dx * half, z + dz * half, r * half, 0, Math.PI * 2);
        g.fill();
        g.stroke();
      }
    }
    for (const garage of game.garages) {
      const x = px(garage.x),
        z = pz(garage.z);
      g.fillStyle = '#2b5fb8';
      g.fillRect(x - half, z - half, half * 2, half * 2);
      g.fillStyle = '#fff';
      g.fillRect(x - half * 0.6, z - half * 0.18, half * 1.2, half * 0.36);
    }
  }

  function drawBigMap(p: { x: number; z: number; yaw: number }, flying: boolean) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = bigmap.clientWidth,
      h = bigmap.clientHeight;
    if (bigmap.width !== Math.round(w * dpr) || bigmap.height !== Math.round(h * dpr)) {
      bigmap.width = Math.round(w * dpr);
      bigmap.height = Math.round(h * dpr);
    }
    const g = bigmap.getContext('2d')!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    g.fillStyle = 'rgba(15, 26, 22, 0.88)';
    g.fillRect(0, 0, w, h);
    // Panned and zoomed: the view kept within its limits, as the screen may have changed size.
    const screen = { w, h };
    bigView = clampView(bigView, screen, map);
    const scale = scaleOf(bigView, screen, map);
    bigmap.dataset.zoom = bigView.zoom.toFixed(2);
    bigmap.dataset.center = `${Math.round(bigView.cx)},${Math.round(bigView.cz)}`;
    g.save();
    g.translate(w / 2 - bigView.cx * scale, h / 2 - bigView.cz * scale);
    g.scale(scale, scale);
    // Up close, the minimap's sharper tiles; otherwise the whole map's picture.
    if (useTiles(bigView, screen, map)) pictures.drawView(g, viewRect(bigView, screen, map), scale * dpr);
    else pictures.drawWhole(g);
    drawRoute(g, scale, flying, p);
    drawGarages(g, scale, 9);
    const goal = self.objective()?.target;
    if (goal) star(g, px(goal.x), pz(goal.z), 9 / scale);
    g.font = `bold ${12 / scale}px system-ui`;
    g.textAlign = 'center';
    const places = [...game.layout.places, ...[...game.wash.sites, ...petShops].map(place => ({ name: place.name, place }))];
    g.fillStyle = '#ffe68e';
    for (const { place } of game.layout.places) {
      g.beginPath();
      g.arc(px(place.x), pz(place.z), 4 / scale, 0, Math.PI * 2);
      g.fill();
    }
    // Their names, in the list's order: one that would cover another is left off.
    const fits = labelsThatFit(
      places.map(({ name, place }) => {
        const width = g.measureText(name).width;
        return { x: px(place.x) - width / 2, y: pz(place.z) - 20 / scale, w: width, h: 14 / scale };
      }),
    );
    g.fillStyle = '#fff';
    g.strokeStyle = 'rgba(0,0,0,0.6)';
    g.lineWidth = 3 / scale;
    places.forEach(({ name, place }, i) => {
      if (!fits[i]) return;
      g.strokeText(name, px(place.x), pz(place.z) - 8 / scale);
      g.fillText(name, px(place.x), pz(place.z) - 8 / scale);
    });
    drawFires(g, scale, 6, 0);
    drawDeliveries(g, scale, 6);
    drawArena(g, scale);
    drawPlayers(g, scale, 6, true);
    g.translate(px(p.x), pz(p.z));
    g.rotate(-p.yaw);
    g.scale(1 / scale, 1 / scale);
    g.fillStyle = '#fff';
    g.strokeStyle = '#1b2b20';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(0, -10);
    g.lineTo(7, 7);
    g.lineTo(0, 4);
    g.lineTo(-7, 7);
    g.closePath();
    g.fill();
    g.stroke();
    g.restore();
    // Top center, clear of the corner panels; and how to close it on this device.
    g.fillStyle = '#fff';
    g.font = 'bold 13px system-ui';
    g.textAlign = 'center';
    g.shadowColor = 'rgba(0, 0, 0, 0.8)';
    g.shadowBlur = 4;
    g.fillText(mapTitle(self.touch()), w / 2, 30);
    g.shadowBlur = 0;
  }

  function star(g: CanvasRenderingContext2D, x: number, z: number, r: number, color = '#ffd23a') {
    g.fillStyle = color;
    g.strokeStyle = '#1b2b20';
    g.lineWidth = r * 0.25;
    g.beginPath();
    for (let k = 0; k < 10; k++) {
      const a = (k / 10) * Math.PI * 2 - Math.PI / 2;
      const rr = k % 2 ? r * 0.45 : r;
      if (k) g.lineTo(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
      else g.moveTo(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
    }
    g.closePath();
    g.fill();
    g.stroke();
  }

  function drawMinimap(p: { x: number; z: number; yaw: number }, flying: boolean, driving: boolean, threats: { x: number; z: number }[] = []) {
    const k = (mapShown / mapUnits.w) * Math.min(window.devicePixelRatio || 1, 2);
    const pixels = { w: Math.round(mapUnits.w * k), h: Math.round(mapUnits.h * k) };
    if (minimap.width !== pixels.w || minimap.height !== pixels.h) {
      minimap.width = pixels.w;
      minimap.height = pixels.h;
    }
    ctx.setTransform(k, 0, 0, k, 0, 0);
    const W = mapUnits.w,
      H = mapUnits.h;
    const goal = self.objective()?.target;
    const metersPerPixel = goal?.preview ? boatMapScale(p, goal.preview, H) : game.falling ? 4 : flying ? 14 : driving ? 3 : 1.1;
    const s = METERS_PER_PIXEL / metersPerPixel;
    ctx.fillStyle = '#3f7a99';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    // Heading up: the map turns so the way you head is straight up (see minimap-turn.ts).
    ctx.translate(W / 2, H / 2);
    ctx.rotate(p.yaw);
    ctx.scale(s, s);
    ctx.translate(-px(p.x), -pz(p.z));
    // Turned, the minimap shows a circle's worth of the map round you.
    const reach = Math.hypot(W, H) / 2 / s;
    const half = { x: reach, z: reach };
    if (goal?.preview && metersPerPixel > 14) pictures.drawWhole(ctx);
    else pictures.drawView(ctx, { x0: px(p.x) - half.x, z0: pz(p.z) - half.z, x1: px(p.x) + half.x, z1: pz(p.z) + half.z }, s);
    drawRoute(ctx, s, flying, p);
    drawGarages(ctx, s, 8);
    // People in the story (gold when they have news), and a star on the objective.
    for (const person of self.people()) {
      ctx.fillStyle = person.news ? '#ffd23a' : '#f4f1ea';
      ctx.beginPath();
      ctx.arc(px(person.x), pz(person.z), (person.news ? 3.6 : 2.4) / s, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const place of self.places()) {
      const x = px(place.x),
        z = pz(place.z),
        r = 3.4 / s;
      if (place.kind === 'police') {
        // A blue star: the police station.
        ctx.fillStyle = '#2f6bf0';
        ctx.beginPath();
        for (let k = 0; k < 10; k++) {
          const a = (k * Math.PI) / 5 - Math.PI / 2,
            rr = (k % 2 ? 2 : 4.6) / s;
          ctx.lineTo(x + Math.cos(a) * rr, z + Math.sin(a) * rr);
        }
        ctx.closePath();
        ctx.fill();
      } else if (place.kind === 'giver') {
        ctx.fillStyle = place.done ? '#bcd8f0' : '#4fb3ff';
        ctx.beginPath();
        ctx.arc(x, z, (place.done ? 2.4 : 3.6) / s, 0, Math.PI * 2);
        ctx.fill();
      } else if (place.kind === 'trial') {
        // A checkered flag.
        for (let i = 0; i < 2; i++)
          for (let j = 0; j < 2; j++) {
            ctx.fillStyle = (i + j) % 2 ? '#1b1b1b' : place.done ? '#ffd23a' : '#ffffff';
            ctx.fillRect(x - r + i * r, z - r + j * r, r, r);
          }
      } else {
        ctx.fillStyle = place.done ? '#9aa0a6' : '#f4f1ea';
        ctx.fillRect(x - r, z - r * 0.7, r * 2, r * 1.4);
        ctx.fillStyle = '#1b2b20';
        ctx.beginPath();
        ctx.arc(x, z, r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (goal?.radius) {
      ctx.strokeStyle = '#ffd23a';
      ctx.lineWidth = 2 / s;
      ctx.setLineDash([5 / s, 4 / s]);
      ctx.beginPath();
      ctx.arc(px(goal.x), pz(goal.z), goal.radius / METERS_PER_PIXEL, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (goal?.preview) star(ctx, px(goal.preview.x), pz(goal.preview.z), 5 / s, '#ff882e');
    if (goal) star(ctx, px(goal.x), pz(goal.z), 6 / s);
    // The motion tracker's blips.
    ctx.fillStyle = '#b8ff4a';
    for (const m of self.motion()) {
      ctx.beginPath();
      ctx.arc(px(m.x), pz(m.z), 3 / s, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.fillStyle = '#ff4a3d';
    for (const t of threats) {
      ctx.beginPath();
      ctx.arc(px(t.x), pz(t.z), 2.6 / s, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const e of game.vehicles) {
      if (e.id === game.mode) continue;
      const b = e.physics.body.position;
      ctx.fillStyle = e.id === game.layout.yours ? '#9ed755' : e.id === 'pickup' ? '#f5a551' : e.spec.kind === 'plane' ? '#ffffff' : '#bbd6e1';
      ctx.beginPath();
      ctx.arc(px(b.x), pz(b.z), 3.2 / s, 0, Math.PI * 2);
      ctx.fill();
    }
    drawFires(ctx, s, 5, p.yaw);
    drawDeliveries(ctx, s, 5);
    drawArena(ctx, s);
    drawPlayers(ctx, s, 4, false);
    ctx.restore();
    // Tabs on the edge for friends off the map, and straight to the objective, or wherever Directions leads.
    const friends: EdgeFriend[] = self.players().filter((o) => o.ally);
    const ahead = picked ?? goal;
    const searching = !picked && goal?.radius !== undefined && Math.hypot(goal.x - p.x, goal.z - p.z) < goal.radius;
    if (ahead && !searching) friends.push({ id: 'objective', name: picked ? '⚑' : '★', color: '#ffd23a', x: ahead.x, z: ahead.z, goal: true });
    for (const f of self.objective()?.marks ?? []) if (f.state === 'burning' && Math.hypot(f.x - (goal?.x ?? Infinity), f.z - (goal?.z ?? Infinity)) > 1) friends.push({ id: f.id, name: `${f.homes ? '⌂ ' : ''}${f.left}`, color: fireColor(f), x: f.x, z: f.z });
    edgeTags.update(p, turnAround(p, friends, p.yaw), metersPerPixel);
    // Your arrow, always pointing up.
    ctx.save();
    ctx.translate(W / 2, H / 2);
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = '#1b2b20';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -7);
    ctx.lineTo(5, 5);
    ctx.lineTo(0, 3);
    ctx.lineTo(-5, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    // The N rides round the rim, where north is.
    const n = northMarker(p.yaw, W, H, 10);
    ctx.fillStyle = 'rgba(20, 30, 26, 0.75)';
    ctx.beginPath();
    ctx.arc(n.x, n.y, 7.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 11px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', n.x, n.y + 0.5);
    ctx.textAlign = 'start';
    ctx.textBaseline = 'alphabetic';
    // In the canvas's own pixels.
    const at = `${Math.round(n.x * k)},${Math.round(n.y * k)}`;
    if (minimap.dataset.north !== at) minimap.dataset.north = at;
  }

  /**
   * The yoke's position (a dot in a square), the trim (a mark beside it), and the slip ball
   * (in the tube below): the ball rolls off center in a slip or skid; rudder on its side
   * centers it.
   */
  function yokeGauge(w: number, h: number, b: NonNullable<typeof game.plane>['body']) {
    const size = gaugeRules.size;
    // Clear of the prompt (E · Bail out) and the key list, however tall they wrap.
    const top = overlay.getBoundingClientRect().top;
    const blockers = [labels.prompt, labels.keys].filter((e) => e.textContent).map((e) => e.getBoundingClientRect().top - top);
    const x = w / 2 - size / 2,
      y = gaugeTop(h, blockers);
    octx.lineWidth = 1.5;
    octx.strokeStyle = 'rgba(255,255,255,0.7)';
    octx.fillStyle = 'rgba(0,0,0,0.25)';
    octx.fillRect(x, y, size, size);
    octx.strokeRect(x, y, size, size);
    octx.beginPath();
    octx.moveTo(x + size / 2, y + 4);
    octx.lineTo(x + size / 2, y + size - 4);
    octx.moveTo(x + 4, y + size / 2);
    octx.lineTo(x + size - 4, y + size / 2);
    octx.strokeStyle = 'rgba(255,255,255,0.25)';
    octx.stroke();
    // Back (nose up) is down the square, as the yoke comes toward you.
    octx.beginPath();
    octx.arc(x + size / 2 + (game.yokeRoll * size) / 2, y + size / 2 + (game.yokePitch * size) / 2, 4.5, 0, Math.PI * 2);
    octx.fillStyle = 'rgba(197,231,138,0.95)';
    octx.fill();
    // Trim: a mark on the right edge, nose-up trim lower down.
    const ty = y + size / 2 + (game.trim * size) / 2;
    octx.beginPath();
    octx.moveTo(x + size + 3, ty);
    octx.lineTo(x + size + 11, ty - 4);
    octx.lineTo(x + size + 11, ty + 4);
    octx.closePath();
    octx.fillStyle = 'rgba(255,255,255,0.85)';
    octx.fill();
    // The slip ball.
    const local = b.orientation.unrotate(b.velocity);
    const slip = local.z < -1 ? Math.atan2(local.x, -local.z) : 0;
    const tube = { x: w / 2, y: y + size + 16, half: 34 };
    octx.beginPath();
    octx.moveTo(tube.x - tube.half, tube.y);
    octx.lineTo(tube.x + tube.half, tube.y);
    octx.lineWidth = 12;
    octx.lineCap = 'round';
    octx.strokeStyle = 'rgba(0,0,0,0.3)';
    octx.stroke();
    octx.lineCap = 'butt';
    octx.lineWidth = 1.5;
    octx.strokeStyle = 'rgba(255,255,255,0.6)';
    octx.beginPath();
    for (const side of [-1, 1]) {
      octx.moveTo(tube.x + side * 7, tube.y - 7);
      octx.lineTo(tube.x + side * 7, tube.y + 7);
    }
    octx.stroke();
    const off = Math.max(-1, Math.min(1, slip / (10 * (Math.PI / 180)))) * (tube.half - 5);
    octx.beginPath();
    octx.arc(tube.x + off, tube.y, 5, 0, Math.PI * 2);
    octx.fillStyle = 'white';
    octx.fill();
    octx.lineWidth = 2;
  }

  /** Whether anything was drawn on the overlay last frame: cleared only then, not every frame for nothing. */
  let overlayDrawn = true;
  /** Each monster's health when last drawn, the most it's had, and when it last lost some. */
  const hurt = new Map<number, { health: number; most: number; at: number }>();
  /** Aim circle and nose marker for mouse flying. Call every frame. */
  function reticle() {
    const plane = game.plane;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = overlay.clientWidth,
      h = overlay.clientHeight;
    if (overlay.width !== Math.round(w * dpr) || overlay.height !== Math.round(h * dpr)) {
      overlay.width = Math.round(w * dpr);
      overlay.height = Math.round(h * dpr);
    }
    octx.setTransform(dpr, 0, 0, dpr, 0, 0);
    compassStrip.show(plane ? headingOf(plane.body.yaw) : null, goalHeadings, plane && flightTarget ? bearingTo(game.active, flightTarget) : null);
    if (overlayDrawn) octx.clearRect(0, 0, w, h);
    overlayDrawn = false;
    // The big map is a pause: should the game go on some other way, it closes.
    if (!game.paused && !bigmap.hidden) showBig(false);
    // A red flash around the edges when hurt, and a dim screen while knocked out.
    const since = game.time - game.lastHurt;
    if (since < 0.7 || game.knockedOut > 0) {
      overlayDrawn = true;
      const strength = game.knockedOut > 0 ? 0.55 : 0.45 * (1 - since / 0.7);
      const glow = octx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.25, w / 2, h / 2, Math.max(w, h) * 0.75);
      glow.addColorStop(0, 'rgba(160, 20, 10, 0)');
      glow.addColorStop(1, `rgba(160, 20, 10, ${strength})`);
      octx.fillStyle = glow;
      octx.fillRect(0, 0, w, h);
      if (game.knockedOut > 0) {
        // Darkening over the first moments; less while waiting for a friend, so you see them come.
        const down = game.knockedOutFor - game.knockedOut;
        octx.fillStyle = `rgba(10, 12, 14, ${Math.min(game.helpUp?.waiting() ? 0.4 : 0.6, down * 0.4)})`;
        octx.fillRect(0, 0, w, h);
      }
    }
    // Through binoculars: two overlapping round views in black, and the zoom.
    if (game.binoculars && game.mode === 'foot') {
      overlayDrawn = true;
      const r = Math.min(h * 0.46, w * 0.27);
      const cx = w / 2,
        cy = h / 2,
        apart = r * 0.78;
      octx.save();
      octx.beginPath();
      octx.rect(0, 0, w, h);
      // Both circles as one hole: the outline of their union, drawn against the frame.
      const a = Math.acos(apart / r);
      octx.moveTo(cx, cy - Math.sqrt(r * r - apart * apart));
      octx.arc(cx - apart, cy, r, -a, a, true);
      octx.arc(cx + apart, cy, r, Math.PI - a, Math.PI + a, true);
      octx.closePath();
      // The frame's shadow falls a little way into the view, for a soft edge.
      octx.fillStyle = 'rgb(6, 8, 10)';
      octx.shadowColor = 'rgba(0, 0, 0, 0.9)';
      octx.shadowBlur = r * 0.12;
      octx.fill('evenodd');
      octx.shadowBlur = 0;
      octx.fillStyle = 'rgba(255, 255, 255, 0.75)';
      octx.font = `600 ${Math.round(Math.max(12, h * 0.022))}px system-ui, sans-serif`;
      octx.textAlign = 'center';
      octx.fillText(`${Math.round(game.binoculars * 10) / 10}×`, cx, cy - r * 0.62);
      octx.restore();
    }
    // How hurt a monster is, over its head for a while after each hit (specs/18-weapons.md#on-screen-and-in-your-ears).
    if (!game.paused && !game.binoculars) {
      const me = game.active;
      const about = self.monsters();
      for (const m of about) {
        const rules = monsterRules.kinds[m.kind];
        const had = hurt.get(m.id) ?? { health: m.health, most: Math.max(rules.health, m.health), at: -Infinity };
        if (m.health < had.health - 0.01) had.at = game.time;
        had.health = m.health;
        hurt.set(m.id, had);
        const age = game.time - had.at;
        // The nest and the Tide Mother have theirs with the mission.
        if (m.state === 'defeated' || age > 4 || (rules.stationary && rules.health > 1000)) continue;
        if (Math.hypot(m.x - me.x, m.y - me.y, m.z - me.z) > 80) continue;
        const at = project(m.x, m.y + rules.height * 1.05 + 0.1, m.z);
        if (!at) continue;
        overlayDrawn = true;
        const wide = m.kind === 'brute' ? 74 : 44,
          left = at.x - wide / 2;
        octx.globalAlpha = Math.min(1, (4 - age) / 0.5);
        octx.fillStyle = 'rgba(8,12,14,0.65)';
        octx.fillRect(left - 1.5, at.y - 4.5, wide + 3, 8);
        const share = Math.max(0, m.health / had.most);
        octx.fillStyle = share > 0.5 ? '#9be36b' : share > 0.25 ? '#ffc94d' : '#ff6a4d';
        octx.fillRect(left, at.y - 3, wide * share, 5);
        octx.globalAlpha = 1;
      }
      if (hurt.size > 64) for (const id of hurt.keys()) if (!about.some((m) => m.id === id)) hurt.delete(id);
    }
    // A round of yours landed: four ticks around the crosshair, gold for a head, red for a defeat.
    const mark = game.hitMark;
    const landed = mark ? game.time - mark.at : Infinity;
    if (mark && landed < hitMarkTime && !game.paused) {
      overlayDrawn = true;
      const big = mark.kind !== 'hit',
        near = 13 + landed * 20,
        long = big ? 13 : 9;
      octx.globalAlpha = 1 - landed / hitMarkTime;
      octx.beginPath();
      for (const [dx, dy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) {
        octx.moveTo(w / 2 + dx * near * 0.71, h / 2 + dy * near * 0.71);
        octx.lineTo(w / 2 + dx * (near + long) * 0.71, h / 2 + dy * (near + long) * 0.71);
      }
      // Edged in black, to show against the puff where the round landed.
      const thick = big ? 4 : 3;
      octx.strokeStyle = 'rgba(0,0,0,0.8)';
      octx.lineWidth = thick + 3;
      octx.stroke();
      octx.strokeStyle = mark.kind === 'down' ? '#ff5a45' : mark.kind === 'head' ? '#ffd24a' : 'white';
      octx.lineWidth = thick;
      octx.stroke();
      octx.globalAlpha = 1;
    }
    // A crosshair for guns, a dot for the bat.
    const gunner = game.current?.spec;
    // At a turret's gun, yours or a friend's from the gunner's seat (specs/49-the-tide-things.md#dees-boat).
    // Glancing around, the gun stays where it was aimed, so its crosshair goes (specs/01-browser-prototype.md#camera-and-mouse).
    const aimingTurret = ((Boolean(gunner && gunOf(gunner)) && game.mode === game.current?.id) || game.gunnerSeat !== null) && !game.glancing;
    if (((game.armory.current || game.aimingPower) && !game.binoculars && (game.mode === 'foot' || game.rider) && !game.helpless && !game.paused) || (aimingTurret && !game.paused)) {
      overlayDrawn = true;
      const cx = w / 2,
        cy = h / 2;
      octx.strokeStyle = 'rgba(255,255,255,0.92)';
      octx.fillStyle = 'rgba(255,255,255,0.92)';
      octx.shadowColor = 'rgba(0,0,0,0.6)';
      octx.shadowBlur = 3;
      octx.lineWidth = 2;
      if (aimingTurret && game.gunOutOfReach) {
        // Past where the gun can swing to: a red X (specs/39-military-vehicles.md#the-turret).
        const r = 9;
        octx.strokeStyle = 'rgba(235,50,40,0.95)';
        octx.lineWidth = 3;
        octx.beginPath();
        octx.moveTo(cx - r, cy - r);
        octx.lineTo(cx + r, cy + r);
        octx.moveTo(cx + r, cy - r);
        octx.lineTo(cx - r, cy + r);
        octx.stroke();
      } else if (game.armory.current === 'bat') {
        octx.beginPath();
        octx.arc(cx, cy, 2.5, 0, Math.PI * 2);
        octx.fill();
      } else {
        const gap = game.armory.current === 'shotgun' ? 12 : 6,
          len = 7;
        octx.beginPath();
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ]) {
          octx.moveTo(cx + dx * gap, cy + dy * gap);
          octx.lineTo(cx + dx * (gap + len), cy + dy * (gap + len));
        }
        octx.stroke();
      }
      octx.shadowBlur = 0;
    }
    // An armed car: a ring 40 m down its line of fire.
    const car = game.current;
    if (car?.loadout?.weapon && game.mode === car.id && !game.paused) {
      overlayDrawn = true;
      const b = car.physics.body;
      const f = b.forward;
      const x = b.position.x + f.x * 40,
        z = b.position.z + f.z * 40;
      const a = project(x, world.ground(x, z, b.position.y + 30).y + 1, z);
      if (a && a.z > 0) {
        octx.lineWidth = 2;
        octx.strokeStyle = 'rgba(255,255,255,0.85)';
        octx.shadowColor = 'rgba(0,0,0,0.5)';
        octx.shadowBlur = 3;
        octx.beginPath();
        octx.arc(a.x, a.y, 11, 0, Math.PI * 2);
        octx.moveTo(a.x - 17, a.y);
        octx.lineTo(a.x - 6, a.y);
        octx.moveTo(a.x + 6, a.y);
        octx.lineTo(a.x + 17, a.y);
        octx.stroke();
        octx.shadowBlur = 0;
      }
    }
    if (!plane || plane.crashed || game.paused) return;
    overlayDrawn = true;
    const b = plane.body;
    const aim = game.aim;
    const at = (dx: number, dy: number, dz: number) => project(b.position.x + dx * 800, b.position.y + dy * 800, b.position.z + dz * 800);
    const a = at(aim.x, aim.y, aim.z);
    const f = b.forward;
    const n = at(f.x, f.y, f.z);
    octx.lineWidth = 2;
    octx.strokeStyle = 'rgba(255,255,255,0.9)';
    octx.shadowColor = 'rgba(0,0,0,0.45)';
    octx.shadowBlur = 3;
    if (game.yoking) {
      // Where the airplane is going: a ring with wings, at the flight path.
      const v = b.velocity;
      const speed = v.length();
      const fp = speed > 3 ? at(v.x / speed, v.y / speed, v.z / speed) : null;
      if (fp && fp.z > 0) {
        octx.beginPath();
        octx.arc(fp.x, fp.y, 6, 0, Math.PI * 2);
        octx.moveTo(fp.x - 16, fp.y);
        octx.lineTo(fp.x - 6, fp.y);
        octx.moveTo(fp.x + 6, fp.y);
        octx.lineTo(fp.x + 16, fp.y);
        octx.moveTo(fp.x, fp.y - 6);
        octx.lineTo(fp.x, fp.y - 12);
        octx.stroke();
      }
      yokeGauge(w, h, b);
    } else if (a && a.z > 0) {
      octx.beginPath();
      octx.arc(a.x, a.y, 13, 0, Math.PI * 2);
      octx.stroke();
      octx.beginPath();
      octx.arc(a.x, a.y, 2, 0, Math.PI * 2);
      octx.fillStyle = 'white';
      octx.fill();
    }
    if (n && n.z > 0) {
      octx.strokeStyle = plane.stallWarning ? 'rgba(255,120,90,0.95)' : 'rgba(197,231,138,0.95)';
      octx.beginPath();
      octx.moveTo(n.x - 9, n.y);
      octx.lineTo(n.x + 9, n.y);
      octx.moveTo(n.x, n.y - 9);
      octx.lineTo(n.x, n.y + 9);
      octx.stroke();
    }
    // The seeker's box on its target: dashed while locking, solid once locked.
    const seeker = game.seeker;
    const t = seeker.at && (seeker.state === 'locking' || seeker.state === 'locked') ? project(seeker.at.x, seeker.at.y, seeker.at.z) : null;
    if (t && t.z > 0) {
      const locked = seeker.state === 'locked';
      octx.strokeStyle = locked ? 'rgba(255,96,72,0.95)' : 'rgba(255,214,90,0.9)';
      octx.setLineDash(locked ? [] : [5, 4]);
      octx.strokeRect(t.x - 16, t.y - 16, 32, 32);
      octx.setLineDash([]);
    }
    octx.shadowBlur = 0;
  }

  return {
    text,
    reticle,
    nav,
    /** The route to lay arrows along on the road, and how far along it you are, or null (specs/45-mesozoic-mountain.md#directions). */
    roadArrows(): { route: Route; along: number } | null {
      return roadWay ? { route: roadWay.route, along: progress(roadWay.route, roadWay.at).along } : null;
    },
    /** The maps' pictures. */
    pictures,
    stepMap() {
      if (game.mode === formulaRaceId && bigmap.hidden) pictures.hide();
      else pictures.nextFrame();
    },
    /** Set to report where monsters are, for the minimap and the warning. */
    set objective(fn: typeof self.objective) {
      self.objective = fn;
    },
    set people(fn: typeof self.people) {
      self.people = fn;
    },
    set places(fn: typeof self.places) {
      self.places = fn;
    },
    set monsters(fn: () => readonly Monster[]) {
      self.monsters = fn;
    },
    set threats(fn: () => { x: number; y: number; z: number }[]) {
      self.threats = fn;
    },
    /** The island's motion tracker. */
    set motion(fn: typeof self.motion) {
      self.motion = fn;
    },
    /** Set to name the gamepad's buttons in place of the keys. */
    set padKeys(fn: typeof self.padKeys) {
      self.padKeys = fn;
    },
    /** What the location panel calls (x, z). */
    place,
    /** Set to list who rides with you. */
    set aboard(fn: typeof self.aboard) {
      self.aboard = fn;
    },
    /** Set to caption what the island's people say. */
    set speech(fn: typeof self.speech) {
      self.speech = fn;
    },
    /** Set to report other players in the town, for the minimap and big map. */
    set players(fn: typeof self.players) {
      self.players = fn;
    },
    /** Set to report Santa's round, its ring and houses, for the minimap and big map. */
    set deliveries(fn: typeof self.deliveries) {
      self.deliveries = fn;
    },
    /** Set to report a match's arena and flags, for the minimap and big map. */
    set arena(fn: typeof self.arena) {
      self.arena = fn;
    },
    /** Set to say when touch controls are in use. */
    set touch(fn: () => boolean) {
      self.touch = fn;
    },
    set dullDrive(fn: () => boolean) {
      self.dullDrive = fn;
    },
    set goOn(fn: () => { key: string; touch: string } | null) {
      self.goOn = fn;
    },
    /** Set to say when R races a time trial again. */
    set dropReady(fn: () => boolean) {
      self.dropReady = fn;
    },
    set dropDoes(fn: () => string) {
      self.dropDoes = fn;
    },
    set retry(fn: () => boolean) {
      self.retry = fn;
    },
    /** Set to go back into the game when the big map closes. */
    set mapClosed(fn: () => void) {
      self.mapClosed = fn;
    },
    /** Opens the big map, on the whole map; call with the game paused (specs/13-navigation.md#the-big-map). */
    openMap() {
      showBig(true);
      text();
      // Enter or Space closes it, as the journal's Close does.
      quietFocus(document.getElementById('bigmap-close'));
    },
    /** 'auto', 'ride', 'off' or a place index; `arrive` runs when a chosen place is reached. */
    setDirections(value: string, arrive: () => void) {
      choice = value === 'auto' || value === 'ride' || value === 'off' ? value : Number(value);
      onArrive = arrive;
      arrivedAt = -Infinity;
    },
    setSeason(season: Season) {
      pictures.setSeason(season);
    },
  };
}

/** A hero's keys on foot: his powers by number, and what a click does (specs/37-superheroes.md). */
function heroKeys(game: Simulation) {
  const hero = heroStats[game.hero!];
  const powers = hero.powers.map((id, i) => `${i + 1} ${powerStats[id].name.toLowerCase()}`).join(' · ');
  const power = game.powers.current;
  const click =
    power === 'web'
      ? 'Click web · Look up and hold to swing · Q put away'
      : power === 'blaster' || power === 'missiles'
        ? 'Click fire · Q put away'
        : power === 'beam'
          ? 'Hold click: eye beam · Q put away'
          : power === 'wingblade' || power === 'grapple'
            ? `Click ${power === 'wingblade' ? 'throw' : 'grapple'} · Q put away`
            : power === 'smash' || power === 'pound' || power === 'throw'
              ? `Click ${power === 'smash' ? 'smash' : power === 'pound' ? 'pound (in the air: dive)' : game.held || game.carrying ? 'throw' : 'pick something up'} · Q put away`
        : power
          ? `Click ${power === 'claws' ? 'slash' : 'use'} · Q put away`
          : 'Click punch';
  // Steelsuit flies: from a jump, or in the air already.
  if (game.hero === 'hangreen') return (powers ? powers + ' · ' : '') + click + ' · Hold Space to leap · ';
  if (game.hero === 'billionaire') return (powers ? powers + ' · ' : '') + click + ' · ' + (game.walker.glide ? 'Space fold the cape · W dive · S slow · ' : `Jump, then Space to glide · ${keyLabel('heroCar')} Nightcar · `);
  const fly = game.hero !== 'steelsuit' ? '' : game.walker.flight ? 'Space up · C down · Shift+W boost · Come down to land · ' : 'Jump, then Space again to fly · ';
  if (game.hero === 'webshot') return (powers ? powers + ' · ' : '') + click + ` · ${keyLabel('heroCar')} Webcar · `;
  return (powers ? powers + ' · ' : '') + click + ' · ' + fly;
}

/** What you're doing on skis or skates (specs/48-seasons.md#skiing). */
function stanceLabel(s: NonNullable<Walker['stance']>, speed: number) {
  if (s.gear === 'skates') return speed < 0.3 ? 'On skates' : s.brake ? 'Stopping' : 'Skating';
  if (s.climb) return s.climb === 'scoot' ? 'Scooting uphill' : s.climb === 'herringbone' ? 'Herringbone climb' : 'Sidestepping up';
  if (speed < 0.3) return 'On skis';
  if (s.brake) return 'Snowplow';
  return s.turn ? 'Carving' : speed > 12 ? 'Schussing' : 'Skiing';
}
