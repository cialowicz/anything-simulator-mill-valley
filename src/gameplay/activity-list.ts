// The Activities tab's list (specs/46-activities-tab.md): what there is to do, how far you've
// got, and where each button takes you.
//
// Keeping it current: a new giver or a new kind of saved progress won't typecheck until it has
// a row here (`giverRows`, `progressRows`). Anything with neither, like the horses or the
// story's acorns and discoveries, has to be added by hand in `activityList`.
import { petShops } from '../world/pet-sites';
import { carWashes, washPoint } from '../world/wash-sites';
import type { MillValley, Place } from '../world/map';
import { clutchState } from './last-clutch';
import { fireStoryMissions } from './fire-story';
import { activityRules, clockTime, instructorCraft, type ActivityHost, type ActivityProgress, type Activities, type FireJob, type GiverId } from './activities';
import type { ActivityMap } from './activity-map';
import { standSpot } from './destinations';
import { storyPost, storySpots } from '../world/mesozoic';
import type { Layout } from './fleet';
import { missionOrder } from './missions';
import { rewardStatus } from './regulars';
import { actOneMissions, actOneOver, actTwoMissions, actTwoSteps, characterIds, missionTitles, stepIds, storyRules, type Story } from './story';
import { specs } from './vehicles';
import { strikeRules } from './strike-force';
import { gearRacks } from './winter-gear';
import { deliveryRounds, roundUnlocked, type SantaQuest } from './santa';
import { halloweenRules, type NeighborhoodId } from './halloween';
import { hauntedPlan } from './haunted-house';
import { bolinasRules } from './bolinas-patch';
import { cannonPoint, chunkinRules } from './chunkin';
import type { Season } from '../net/town-clock';
import { heroIds, heroStats } from './heroes';
import { rescueList, type RescueId } from './rescues';
import type { Medal } from './activities';

export type SectionId = 'story' | 'park' | 'woods' | 'flight' | 'trials' | 'outdoors' | 'jobs' | 'town' | 'heroes';

/** The sections, in the order the tab lists them. */
const sectionText: Record<SectionId, { title: string; about: string }> = {
  // On the Stories tab, each its own card (specs/41-menus.md#stories), not on Activities.
  story: { title: 'Stories', about: 'The stories, from the monsters in the hills to Santa down on Mt. Tam.' },
  park: { title: 'Mesozoic Mountain', about: 'The dinosaur park on Angel Island: survive the Blackout storm, and fill your field guide.' },
  woods: { title: 'Muir Woods', about: 'The redwood canyon under Mt. Tam: ride the Canopy Line through the giants, and help Ranger Ash.' },
  flight: { title: 'Flight challenges', about: 'Fly rings, pop balloons, climb and land on targets for medals. Each instructor has three.' },
  trials: { title: 'Racing & time trials', about: 'Open the garage for Formula racing. Press E in a green arch for a road time trial, or meet Grandma Dot in Tiburon to race a speedboat.' },
  outdoors: { title: 'Outdoors', about: 'Ride or ski down Mt. Tam, skate on the bay, or set sail from Sausalito.' },
  jobs: { title: 'Jobs', about: 'Runs against the clock for stars. Talk to whoever is hiring. Taxi and pizza regulars have stories, and their stars earn signs and a scooter.' },
  town: { title: 'Around town', about: 'Things to do at your own pace, any time.' },
  heroes: { title: 'Hero rescues', about: 'Suit up as a hero and ride to the top of Vindicators Viewtower: Ops Chief Nova, in the Mission Room, has emergencies made for your powers. Medals for each.' },
};

/** Everyone who gives an activity: their row and its section, in the order listed. */
export const giverRows: Record<GiverId, { section: SectionId; name: string }> = {
  wren: { section: 'flight', name: 'Hang glider · Wren' },
  kestrel: { section: 'flight', name: 'Gyrocopter · Kestrel' },
  swift: { section: 'flight', name: 'Jet pack · Swift' },
  gio: { section: 'jobs', name: 'Pizza deliveries · Chef Gio' },
  lou: { section: 'jobs', name: 'Taxi · Lou' },
  dana: { section: 'jobs', name: 'Ambulance · Dana' },
  ruiz: { section: 'jobs', name: 'Fires · Chief Ruiz' },
  hollis: { section: 'jobs', name: 'Wildfire · Captain Hollis' },
  vega: { section: 'jobs', name: 'Air attack · Air Boss Vega' },
  ortiz: { section: 'jobs', name: 'Police missions · Sergeant Ogden' },
  mara: { section: 'jobs', name: 'Seaplane tours · Captain Vanessa' },
  jo: { section: 'jobs', name: 'Cargo drops · Jo' },
  dot: { section: 'trials', name: 'Speedboat races and sugar run · Grandma Dot' },
  maya: { section: 'town', name: 'Find Biscuit · Maya' },
  ash: { section: 'woods', name: 'Canopy Line (timed) · Ranger Ash' },
};

/** The rows that show each kind of saved progress. */
export const progressRows: Record<keyof ActivityProgress, (map: ActivityMap) => string[]> = {
  trials: (map) => map.trials.map((t) => `trial-${t.id}`),
  rescues: () => ['maya'],
  pizzas: () => ['gio'],
  taxi: () => ['lou'],
  regulars: () => ['lou', 'gio'],
  ambulance: () => ['dana'],
  tours: () => ['mara'],
  drops: () => ['jo'],
  fires: () => ['ruiz'],
  wildfires: () => ['hollis'],
  airAttacks: () => ['vega'],
  fireStory: () => ['fire-season'],
  fireSeason: () => ['danger-close', 'burnover', 'red-flag', 'smokejumpers', 'backburn', 'have-the-radio', 'first-smoke'],
  missions: () => ['ortiz'],
  photos: () => ['photos'],
  challenges: () => Object.keys(instructorCraft),
  dashRecord: () => ['dot'],
  canopy: () => ['ash'],
  salmon: () => ['salmon'],
  hikers: () => ['lost-hiker'],
};

/** Places to do things at that have no giver and nothing saved. */
const placeRows = [
  { id: 'horses', name: 'Ride and tame horses', place: 'Horse Hill Stables' },
  { id: 'hero-hq', name: 'Launch off Vindicators Viewtower', place: 'Vindicators Viewtower' },
  { id: 'suit-station', name: 'Suit up at Vindicators Viewtower', place: 'Vindicators Viewtower' },
];

export interface ActivityRow {
  id: string;
  name: string;
  /** A sentence about it: the stories' cards say what each is about (specs/41-menus.md#stories). */
  about?: string;
  /** How far you've got, or '' when there's nothing to say. */
  status(): string;
  /** The button's words, or null when there's nothing left to go to. */
  button(): string | null;
  /** Where the button takes you from `from`. */
  go(from: Point): Place | null;
  /** Optional side-effect to run only after fast travel arrives (never inside `go`, which runs before leave confirmation). */
  onArrive?(): void;
  /** Starts it from wherever you are, with no trip first: false if it can't now (Fire Season's cuts). */
  start?(host: ActivityHost): boolean;
  /** The parked vehicle that should be waiting when you arrive. */
  vehicle?: string;
  /** Others that should be waiting with it (a rally stage's second car). */
  alongside?: readonly string[];
  /** Preferred season for travel, and another season in which the activity works. */
  season?: Season;
  alternateSeason?: Season;
}

export interface ActivitySection {
  id: SectionId;
  title: string;
  about: string;
  rows: ActivityRow[];
}

type Point = { x: number; z: number };

interface Sources {
  world: MillValley;
  layout: Layout;
  activities: Pick<Activities, 'map' | 'progress' | 'hasNews' | 'running' | 'storyMission' | 'startStory'>;
  story: Pick<Story, 'map' | 'progress' | 'placeOf'>;
  /** Where the story wants you now. */
  objective: () => Point | null;
  /** Bushes and trunks, so you don't land in them. */
  plants?: { clutter(x: number, z: number, radius: number): boolean };
  /** The parks' equipment, to keep off. */
  pieces?: readonly Point[];
  /** Mesozoic Mountain's story and extras, where the map has the park. */
  park?: ParkProgress;
  /** Santa's rescue (specs/48-seasons.md#santa), in winter. */
  santa?: Pick<SantaQuest, 'progress' | 'places' | 'home' | 'away'>;
  /** Birch's ski runs (specs/48-seasons.md#skiing): where he stands, and your bests. */
  ski?: { birch: Point; bests: Record<string, number> };
  /** Birch's autumn downhill mountain bike runs (specs/52-autumn.md#downhill-mountain-biking). */
  mtb?: { birch: Point; bests: Record<string, number> };
  /** Halloween trick-or-treating & haunted house (specs/52-autumn.md#halloween). */
  halloween?: { best: () => number; startRound?: (hood: NeighborhoodId) => void; visitHaunted?: () => void };
  /** Bolinas pumpkin patch haul & corn maze (specs/52-autumn.md#the-bolinas-pumpkin-patch). */
  bolinas?: { haulBest: () => number; mazeBest: () => number | null; startHaul?: () => void; startMaze?: () => void; chunkinBest?: () => number; startChunkin?: () => void };
  /** Hal's snowplow routes (specs/48-seasons.md#the-snowplow): where he stands, and your bests. */
  plow?: { hal: Point; bests: Record<string, number> };
  /** Whether the dock's sailboat is available for boarding. */
  boatAvailable?: (id: string, at: Place) => boolean;
  /** Horse Hill's herd: how many you've tamed, of how many. */
  horses?: { tamed(): number; total: number };
  /** The Dipsea (specs/60-dipsea.md): where Marshal June is met by the start, and your best place. */
  dipsea?: { beside(): Place | null; status(): string };
  /** Lap times at Lagunitas Ridge (specs/83-ridge-lap-times.md): how many you've set, and the board of vehicles by the pit lane. */
  laps?: { status(): string; open(): void };
  /** Driving points (specs/84-driving-points.md): your best chain and total. */
  points?: { status(): string };
  /** The heroes' rescues (specs/57-rescues.md): each one's best medal, and those built so far. */
  rescues?: { best(id: RescueId): Medal | null; built: readonly RescueId[]; arrive?: () => void };
}

export interface ParkProgress {
  /** The island story's step, what it asks now, and whether its Apache has been earned. */
  story(): { stage: string; objective: string; apache: boolean };
  /** The journal's field guide and ranger jobs (gameplay/park-extras.ts). */
  lines(): { guide: string[]; jobs: string[] };
}

/** Landing by a person: how far off at most, the camera's room behind you, and when a fast-travel place is near enough to use, m. */
const landing = { within: 22, behind: 7, place: 15 };

const dist = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
/** The yaw at `from` that faces `to`: forward is (−sin yaw, −cos yaw). */
const toward = (from: Point, to: Point) => Math.atan2(from.x - to.x, from.z - to.z);
const facing = (at: Point, to: Point): Place => ({ x: at.x, z: at.z, yaw: toward(at, to) });
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const capital = (s: string) => s[0].toUpperCase() + s.slice(1);

export function activityList({ world, layout, activities, story, objective, plants, pieces = [], park, horses, boatAvailable, santa, ski, mtb, halloween, bolinas, plow, dipsea, laps, points, rescues }: Sources): ActivitySection[] {
  const map = activities.map;
  const progress = () => activities.progress;

  // Where you land ---------------------------------------------------------------------------

  /** Everyone who stands about: the activity givers and the story's people. */
  const everyone: Point[] = [...Object.keys(giverRows).map((id) => map[id as GiverId]), ...characterIds.map((id) => story.map.characters[id])];
  // What to keep off when standing you somewhere.
  const inTheWay: Point[] = [...pieces, ...everyone];

  const nearestPlace = (q: Point) => layout.places.reduce((best, p) => (dist(p.place, q) < dist(best.place, q) ? p : best)).place;

  /** A car or bike within `margin` m of reaching (x, z). Aircraft stand high enough to see under. */
  const carAt = (x: number, z: number, margin: number) =>
    layout.vehicles.some((v) => {
      const s = specs[v.model];
      return s.kind === 'car' && Math.hypot(v.x - x, v.z - z) <= Math.max(s.length, s.width) / 2 + margin;
    });

  /** Walking straight at them from `q`, they're the first person E reaches, not a neighbor. */
  const meets = (q: Point, person: Point) => {
    const d = dist(q, person);
    for (let s = 0; s <= d; s += 0.25) {
      const at = { x: q.x + ((person.x - q.x) * s) / d, z: q.z + ((person.z - q.z) * s) / d };
      const reached = everyone.filter((p) => dist(p, at) <= activityRules.talk);
      if (reached.length) return reached.every((p) => dist(person, at) <= dist(p, at));
    }
    return true;
  };

  /** Nothing between the camera behind `q` and the person, and no car door in reach of `q`. */
  const inView = (q: Point, person: Point) => {
    const yaw = toward(q, person),
      y = world.ground(q.x, q.z, 1e4).y;
    if (carAt(q.x, q.z, 2.6)) return false;
    for (let d = -landing.behind; d < dist(q, person) - 1; d++) {
      const x = q.x - Math.sin(yaw) * d,
        z = q.z - Math.cos(yaw) * d;
      if (world.solid(x, z, 0.6, y + 1, y + 2.5) || plants?.clutter(x, z, 0.5) || (d <= 0 && carAt(x, z, 0.3))) return false;
    }
    return true;
  };

  const standable = (q: Point) => {
    const y = world.ground(q.x, q.z, 1e4).y;
    return y >= world.waterLevel + 0.4 && !world.solid(q.x, q.z, 0.8, y + 0.2, y + 1.8) && !plants?.clutter(q.x, q.z, 0.8);
  };

  /** No wall or trunk between `q` and the person. */
  const inSight = (q: Point, person: Point) => {
    const d = dist(q, person);
    for (let s = 0; s < d - 1; s += 0.5) {
      const x = q.x + ((person.x - q.x) * s) / d,
        z = q.z + ((person.z - q.z) * s) / d,
        y = world.ground(x, z, 1e4).y;
      if (world.solid(x, z, 0.2, y + 1, y + 1.7) || plants?.clutter(x, z, 0.2)) return false;
    }
    return true;
  };

  /**
   * In a tight spot, with no room for the camera's view: the nearest place to stand that sees
   * them, in front of them (they face the street) if possible, road or slope as it may be.
   */
  const faceToFace = (person: Point & { yaw?: number }) => {
    const front = person.yaw ?? 0;
    for (const d of [4, 3.5, 3, 5, 6, 8])
      for (const turn of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7, 8]) {
        const a = front + (turn * Math.PI) / 8;
        const q = { x: person.x - Math.sin(a) * d, z: person.z - Math.cos(a) * d };
        if (standable(q) && inSight(q, person) && meets(q, person) && !carAt(q.x, q.z, 2)) return q;
      }
    return null;
  };

  /** A few steps from `person`, facing them: at a fast-travel place right by them, or a clear spot. */
  const besidePerson = (person: Point & { yaw?: number }): Place => {
    const place = nearestPlace(person);
    if (dist(place, person) <= landing.place) {
      // There, or a little to one side of it if something's in the way of the view.
      const yaw = toward(place, person);
      for (const aside of [0, 2, -2, 4, -4]) {
        const q = { x: place.x + Math.cos(yaw) * aside, z: place.z - Math.sin(yaw) * aside };
        if (dist(q, person) > activityRules.talk && standable(q) && inView(q, person) && meets(q, person)) return facing(q, person);
      }
    }
    // Clear of the jet pack racks too, so E talks rather than straps one on.
    const options = { avoid: [person, ...(layout.jetpackRacks ?? [])] };
    const spot =
      standSpot(world, person, landing.within, layout.vehicles, inTheWay, plants, { ...options, ok: (q) => inView(q, person) && meets(q, person) }) ??
      faceToFace(person) ??
      standSpot(world, person, landing.within, layout.vehicles, inTheWay, plants, { ...options, ok: (q) => inSight(q, person) && meets(q, person) });
    return facing(spot ?? place, person);
  };

  /** The nearest point at least `from` m from `q` that you can stand on, level or not. */
  const anywhereBy = (q: Point, from: number) => {
    for (let r = from; r <= landing.within; r += 1)
      for (let k = 0; k < 16; k++) {
        const p = { x: q.x + Math.cos((k * Math.PI) / 8) * r, z: q.z + Math.sin((k * Math.PI) / 8) * r };
        if (standable(p)) return p;
      }
    return q;
  };

  /** Within a photo's reach of its spot, clear of its camera, facing what to photograph. */
  const atPhotoSpot = (spot: ActivityMap['photos'][number]) =>
    facing(standSpot(world, spot, landing.within, layout.vehicles, inTheWay, plants, { avoid: [spot] }) ?? anywhereBy(spot, 3), spot.subject);

  /** Beside a parked car's door: the driver's side if there's room. */
  const besideCar = (car: { x: number; z: number; yaw: number }): Place => {
    const side = (turn: number) => ({ x: car.x - Math.cos(car.yaw + turn) * 2.6, z: car.z + Math.sin(car.yaw + turn) * 2.6 });
    const spots = [0, Math.PI, Math.PI / 2, -Math.PI / 2].map(side);
    // Not in the next car (a rally stage's two stand side by side).
    const free = (q: Point) => layout.vehicles.every((v) => dist(v, car) < 0.1 || dist(v, q) > 2.2);
    return facing(spots.find((q) => standable(q) && free(q)) ?? spots.find(standable) ?? spots[0], car);
  };

  // The rows ---------------------------------------------------------------------------------

  const go = () => 'Go';

  // Continue: beside whoever to talk to; for a mission out in the field, the nearest place to start from.
  const continueTo = () => {
    const goal = objective();
    if (!goal) return null;
    // For the Sea Pickle, the dock she's moored at, not the place nearest where she's needed.
    const { step, rallied, tide } = story.progress;
    if (rallied && (step === 'boat' || (step === 'mother' && (tide ?? 0) < 2))) return besidePerson(story.map.bay.kai);
    // Where they stand now (Dee waits on a dock on The Dive).
    const who = characterIds.find((id) => dist(story.placeOf(id), goal) < 0.5);
    return who ? besidePerson(story.placeOf(who)) : nearestPlace(goal);
  };

  const storyRow: ActivityRow = {
    id: 'story',
    name: 'The Night Things',
    about: 'Monsters are creeping out of the hills, and Mayor Rosa is waiting downtown for someone to help. Nine missions.',
    status: () => {
      const step = story.progress.step;
      return actOneOver(step) ? 'Finished' : `Mission ${stepIds.indexOf(step) + 1} of ${actOneMissions} · ${missionTitles[step]}`;
    },
    button: () => (actOneOver(story.progress.step) ? null : story.progress.step === stepIds[0] ? 'Start' : 'Continue'),
    go: () => (actOneOver(story.progress.step) ? null : continueTo()),
  };

  /** In the second act, and not yet finished. */
  const tideOn = () => story.progress.step !== 'over' && actTwoSteps.includes(story.progress.step as (typeof actTwoSteps)[number]);
  // The second act, once the first is over (specs/49-the-tide-things.md#the-journal-and-the-activities-tab).
  const tideRow: ActivityRow = {
    id: 'tide',
    name: 'The Tide Things',
    about: 'The second act, after The Night Things: something out past the Golden Gate sent the nest, and it’s still out there.',
    status: () => {
      if (story.progress.step === 'over') return 'Finished';
      const i = actTwoSteps.indexOf(story.progress.step as (typeof actTwoSteps)[number]);
      return i < 0 ? 'After The Night Things' : `Mission ${i + 1} of ${actTwoMissions} · ${missionTitles[story.progress.step]}`;
    },
    button: () => (tideOn() && objective() ? 'Continue' : null),
    go: () => (tideOn() ? continueTo() : null),
  };

  const giverStatus: Record<GiverId, () => string> = {
    wren: () => medals('wren'),
    kestrel: () => medals('kestrel'),
    swift: () => medals('swift'),
    dot: () => {
      const record = progress().dashRecord;
      return map.courses.some((c) => c.craft === 'speedboat') ? medals('dot') + (record ? ` · Dash ${clockTime(record.time)}` : '') : '';
    },
    gio: () => (progress().pizzas.delivered ? `${progress().pizzas.delivered} delivered · ${rewardStatus(progress(), 'pizza')}` : ''),
    lou: () => (progress().taxi.runs ? `${plural(progress().taxi.runs, 'fare')} · ${rewardStatus(progress(), 'taxi')}` : ''),
    dana: () => (progress().ambulance.runs ? `${progress().ambulance.runs} rescued` : ''),
    ruiz: () => (progress().fires.runs ? `${progress().fires.runs} put out` : ''),
    // Only on clear, dry days (specs/42-jobs.md#wildfires).
    hollis: () => {
      const w = progress().wildfires;
      const done = w?.contained ? `${w.contained} contained · best ${'★'.repeat(w.best)}` : '';
      if (activities.hasNews('hollis') || activities.running?.kind === 'wildfire') return done;
      return done ? `${done} · Clear, dry days only` : 'Clear, dry days only';
    },
    // The same, from the air (specs/42-jobs.md#air-attack).
    vega: () => {
      const w = progress().airAttacks;
      const done = w?.contained ? `${w.contained} contained · best ${'★'.repeat(w.best)}` : '';
      if (activities.hasNews('vega') || activities.running?.kind === 'airAttack') return done;
      return done ? `${done} · Clear, dry days only` : 'Clear, dry days only';
    },
    ortiz: () => {
      const won = missionOrder.reduce((sum, id) => sum + progress().missions[id], 0);
      return won ? `${won} won` : '';
    },
    mara: () => (progress().tours.runs ? `${progress().tours.runs} flown` : ''),
    jo: () => (progress().drops.runs ? `${progress().drops.runs} dropped` : ''),
    maya: () => (progress().rescues ? `Found ${plural(progress().rescues, 'time')}` : ''),
    ash: () => {
      const rec = progress().canopy;
      return rec ? `${rec.medal ? capital(rec.medal) : 'No medal'} · ${clockTime(rec.time)}` : 'Not ridden';
    },
  };

  function medals(id: keyof typeof instructorCraft) {
    const courses = map.courses.filter((c) => c.craft === instructorCraft[id]);
    return `${courses.filter((c) => progress().challenges[c.id]?.medal).length} of ${courses.length} medals`;
  }

  const giverRow = (id: GiverId): ActivityRow => {
    let spot: Place | null = null;
    return { id, name: giverRows[id].name, status: giverStatus[id], button: go, go: () => (spot ??= besidePerson(map[id])) };
  };

  // Vega's and Hollis's other jobs (specs/63-fire-season.md).
  const fireRow = (job: FireJob, id: string, name: string, did: (runs: number) => string, giver: 'vega' | 'hollis' = 'vega'): ActivityRow => ({
    ...giverRow(giver),
    id,
    name: `${name} · ${giver === 'vega' ? 'Air Boss Vega' : 'Captain Hollis'}`,
    status: () => {
      const t = progress().fireSeason?.[job];
      const done = t?.runs ? `${did(t.runs)} · best ${'★'.repeat(t.best)}` : '';
      if (activities.hasNews(giver) || activities.running?.kind === job) return done;
      return done ? `${done} · Clear, dry days only` : 'Clear, dry days only';
    },
  });
  const hollisRows = [fireRow('firstSmoke', 'first-smoke', 'First Smoke', (n) => `${plural(n, 'smoke')} found`, 'hollis'), fireRow('backburn', 'backburn', 'Backburn', (n) => `${plural(n, 'ridge')} held`, 'hollis')];
  const vegaRows = [fireRow('dangerClose', 'danger-close', 'Danger Close', (n) => `${plural(n, 'line')} laid`), fireRow('burnover', 'burnover', 'Burnover', (n) => `${plural(n, 'crew')} brought out`), fireRow('redFlag', 'red-flag', 'Red Flag Day', (n) => `${plural(n, 'day')} held`), fireRow('smokejumpers', 'smokejumpers', 'Smokejumpers', (n) => plural(n, 'jump')), fireRow('radio', 'have-the-radio', 'You Have the Radio', (n) => `${plural(n, 'night')} held`)];

  const trialRows = map.trials.map((t): ActivityRow => {
    const vehicle = `trial-${t.id}-car`;
    const car = layout.vehicles.find((v) => v.id === vehicle);
    const second = layout.vehicles.find((v) => v.id === `${vehicle}-2`);
    return {
      id: `trial-${t.id}`,
      name: t.notes ? `${t.name} · Rally stage` : t.name,
      status: () => {
        const rec = progress().trials[t.id];
        return rec ? `${rec.medal ? capital(rec.medal) : 'No medal'} · ${clockTime(rec.best)}` : 'Not raced';
      },
      button: go,
      go: () => (car ? besideCar(car) : nearestPlace(t.start)),
      ...(car ? { vehicle } : {}),
      ...(second ? { alongside: [second.id] } : {}),
    };
  });

  const untaken = () => map.photos.filter((p) => !progress().photos.includes(p.id));
  const photoRow: ActivityRow = {
    id: 'photos',
    name: 'Photo spots',
    status: () => `${map.photos.length - untaken().length} of ${map.photos.length}`,
    button: () => (untaken().length ? 'Nearest new spot' : null),
    go: (from) => {
      const left = untaken();
      return left.length ? atPhotoSpot(left.reduce((best, p) => (dist(p, from) < dist(best, from) ? p : best))) : null;
    },
  };

  const placeStatus: Record<string, () => string> = {
    horses: () => (horses ? `${horses.tamed()} of ${horses.total} tamed` : ''),
  };
  const atPlaces = placeRows.flatMap(({ id, name, place }): ActivityRow[] => {
    const found = layout.places.find((p) => p.name === place)?.place;
    return found ? [{ id, name, status: placeStatus[id] ?? (() => ''), button: go, go: () => found }] : [];
  });

  // The story's extras, kept through a new story: things to come across, so no button to them.
  const findRows: ActivityRow[] = [
    {
      id: 'acorns',
      name: 'Golden acorns',
      status: () => `${story.progress.acorns.length} of ${story.map.acorns.length} found`,
      button: () => null,
      go: () => null,
    },
    {
      id: 'discoveries',
      name: 'Discover places',
      status: () => {
        const n = story.progress.found.length;
        return `${n} of ${story.map.discoveries.length} · gold paint ${n >= storyRules.rewardEvery ? 'earned' : `at ${storyRules.rewardEvery}`}`;
      },
      button: () => null,
      go: () => null,
    },
    // Five stars (specs/32-wanted.md#five-stars-the-military): it comes to you, so no button.
    {
      id: 'military',
      name: 'Hold off the military ★★★★★',
      status: () => `${strikeRules.takedowns} police takedowns in one chase, then ${strikeRules.holdOut / 60} minutes`,
      button: () => null,
      go: () => null,
    },
  ];

  // Mesozoic Mountain (specs/45-mesozoic-mountain.md): from the landing, where the ranger post stands.
  const landingPlace = layout.places.find((p) => p.name === 'Mesozoic Mountain Landing')?.place;
  const parkRows: ActivityRow[] = [{ id: 'play-dino', name: 'Play as a dinosaur', status: () => 'Roar, chomp and stomp anywhere', button: () => 'Choose', go: () => null }];
  /** The stories after the main two, as the map has them: Blackout, The Last Clutch and Santa's rescue. */
  const storyRows: ActivityRow[] = [];
  if (landingPlace) {
    // In front of the ranger post, within reach of it.
    const post = storySpots.ranger;
    const atPost = facing({ x: post.x - Math.sin(storyPost.yaw) * storyPost.front, z: post.z - Math.cos(storyPost.yaw) * storyPost.front }, post);
    const there = () => landingPlace;
    storyRows.push({
      id: 'blackout',
      name: 'Blackout, the island story',
      about: 'Mesozoic Mountain on Angel Island: a storm puts the power out, and the T. rex gets loose. Start at the ranger post.',
      status: () => {
        const s = park?.story();
        if (!s) return '';
        if (s.stage === 'done') return 'Finished · Apache earned';
        if (s.stage === 'off') return s.apache ? 'Apache earned' : 'Not started';
        return s.objective;
      },
      button: go,
      go: () => atPost,
    });
    parkRows.push(
      { id: 'mesozoic', name: 'Explore the dinosaur park', status: () => '', button: go, go: there },
      {
        id: 'field-guide',
        name: 'Field guide and ranger jobs (J)',
        status: () => {
          const lines = park?.lines();
          if (!lines) return '';
          return `${lines.guide.filter((l) => !l.startsWith('???')).length} of ${lines.guide.length} dinosaurs · ${lines.jobs.filter((l) => l.startsWith('✓')).length} of ${lines.jobs.length} jobs`;
        },
        button: go,
        go: there,
      },
    );
  }

  // Winter's racks (specs/48-seasons.md): skating on the bay and snowshoeing on the mountain.
  const rackRows: ActivityRow[] = gearRacks(world)
    .filter((r) => r.kind !== 'skis')
    .map((r) => {
      const front = { x: r.x + Math.sin(r.yaw) * 2, z: r.z + Math.cos(r.yaw) * 2 };
      return {
        id: `${r.kind}-${r.name.toLowerCase().replace(/[^a-z]+/g, '-')}`,
        name: `${r.kind === 'skates' ? 'Ice skating' : 'Snowshoes'} · ${r.name}`,
        status: () => '',
        button: go,
        go: () => facing(front, r),
        season: 'winter',
      };
    });

  const townRows: ActivityRow[] = carWashes.map((s, i) => ({
    id: 'wash-' + i,
    name: s.name,
    status: () => 'Car wash · Stop on the belt before the brushes for a free repair',
    button: go,
    go: () => ({ ...washPoint(s, -13, -3), yaw: s.yaw - 0.45 }),
  }));
  const petEntrance = ({ x, z, yaw }: Place) => ({ x, z, yaw });
  townRows.push({
    id: 'pet',
    name: 'Adopt a pet',
    status: () => 'Visit the nearest pet store',
    button: go,
    go: (from) => {
      const nearest = petShops.reduce((best, spot) => (dist(from, spot.shop) < dist(from, best.shop) ? spot : best));
      return petEntrance(nearest);
    },
  });
  for (const spot of petShops) {
    const { neighborhood } = spot;
    townRows.push({
      id: 'pet-' + neighborhood.toLowerCase().replaceAll(' ', '-'),
      name: spot.name,
      status: () => neighborhood + ' · Pet store · Adopt a companion for free',
      button: go,
      go: () => petEntrance(spot),
    });
  }
  // Santa's rescue, from Juniper at Pantoll: a story (its delivery rounds are activities).
  const santaRows: ActivityRow[] = [];
  if (santa) {
    const j = santa.places.juniper;
    const stepText: Record<string, string> = { meet: 'Not started', santa: 'Find Santa', reindeer: `Reindeer: ${santa.progress.found.length} of 8`, runners: 'Meet Hal on the road below the crash', fix: 'Fit the runners', ready: 'Sleigh ready' };
    santaRows.push({
      id: 'santa',
      name: "Santa's rescue · Juniper",
      about: 'Santa’s sleigh is down on Mt. Tam: find him and his eight reindeer, and help Hal fit new runners. Winter only.',
      status: () => (santa.progress.best ? `Best delivery ${santa.progress.best} points` : stepText[santa.progress.step]),
      button: go,
      go: () => facing({ x: j.x + 2, z: j.z }, j),
      season: 'winter',
    });
    // The delivery round, from Santa by his sleigh once the rescue's done.
    for (const d of deliveryRounds)
      townRows.push({
        id: `santa-${d.id}`,
        name: `Presents: ${d.name} · Santa`,
        status: () => {
          if (santa.progress.step !== 'ready') return "After Santa's rescue";
          const best = santa.progress.bests[d.id];
          return best === undefined ? 'Not flown' : `Best ${best}${best >= 90 ? ' · gold' : best >= 70 ? ' · silver' : best >= 50 ? ' · bronze' : ''}`;
        },
        // Before the rescue, Santa has nothing to offer yet: no button until it opens.
        button: () => (santa.progress.step === 'ready' && roundUnlocked(santa.progress, d.id) ? 'Go' : null),
        go: () => {
          const h = santa.home();
          return facing({ x: h.x + 3, z: h.z + 4 }, h);
        },
        onArrive: () => { santa.away = false; },
        season: 'winter',
      });
  }

  // Hal's snowplow routes, from beside the plow downtown.
  if (plow) {
    const h = plow.hal;
    townRows.push({
      id: 'plow',
      name: 'Snowplow routes · Hal',
      status: () => {
        const golds = Object.values(plow.bests).filter((s) => s >= 90).length;
        return Object.keys(plow.bests).length ? `${golds} of 3 gold` : 'Not plowed';
      },
      button: go,
      go: () => facing({ x: h.x + 2, z: h.z }, h),
      season: 'winter',
    });
  }

  const outdoors: ActivityRow[] = [];
  // Birch's downhill mountain bike runs, from Gardner Lookout (autumn only).
  if (mtb) {
    const b = mtb.birch;
    outdoors.push({
      id: 'mtb',
      name: 'Mountain biking on Mt. Tam · Birch',
      status: () => {
        const golds = Object.values(mtb.bests).filter((s) => s >= 90).length;
        return Object.keys(mtb.bests).length ? `${golds} of 4 gold` : 'Not ridden';
      },
      button: go,
      go: () => facing({ x: b.x + 2, z: b.z }, b),
      season: 'autumn',
    });
  }

  // Birch's ski runs, from Gardner Lookout (winter only).
  if (ski) {
    const b = ski.birch;
    outdoors.push({
      id: 'ski',
      name: 'Skiing on Mt. Tam · Birch',
      status: () => {
        const golds = Object.values(ski.bests).filter((s) => s >= 90).length;
        return Object.keys(ski.bests).length ? `${golds} of 3 gold` : 'Not skied';
      },
      button: go,
      go: () => facing({ x: b.x + 2, z: b.z }, b),
      season: 'winter',
    });
  }

  outdoors.push(...rackRows);

  // The club stays on open water in winter. Project the helm onto the dock's centerline.
  const club = 'Sausalito Yacht Club';
  const index = layout.marinas?.findIndex(m => m.name === club) ?? -1;
  const sloop = layout.vehicles.find(v => v.id === `marina-${index}-sloop`);
  const dock = layout.marinas?.[index];
  if (sloop && dock) {
    const x = Math.sin(sloop.yaw), z = Math.cos(sloop.yaw);
    const along = (sloop.x - dock.x) * x + (sloop.z - dock.z) * z + specs.sloop.eye[2];
    const at = facing({ x: dock.x + x * along, z: dock.z + z * along }, sloop);
    const available = () => boatAvailable?.(sloop.id, at) ?? true;
    outdoors.push({
      id: 'sailing', name: `Sailing · ${club}`, vehicle: sloop.id,
      status: () => available() ? '' : 'Boat in use',
      button: () => available() ? 'Go' : null,
      go: () => at,
    });
  }
  outdoors.push(...atPlaces.filter(r => r.id === 'horses'));

  // The Dipsea, from beside Marshal June at Lytton Square (summer only, specs/60-dipsea.md).
  if (dipsea)
    outdoors.push({
      id: 'dipsea',
      name: 'The Dipsea',
      status: () => dipsea.status(),
      button: go,
      go: () => dipsea.beside(),
      season: 'summer',
    });

  // Halloween in autumn: trick-or-treating in Sycamore & Tam Valley, and the haunted house at Mountain Home Inn.
  if (halloween) {
    for (const id of ['sycamore', 'kayPark'] as NeighborhoodId[]) {
      const hood = halloweenRules.neighborhoods[id];
      townRows.push({
        id: `halloween-${id}`,
        name: `Trick-or-treating · ${hood.name}`,
        status: () => {
          const b = halloween.best();
          return b > 0 ? `Best ${b} candy` : 'Knock on lit doors at dusk';
        },
        button: go,
        go: () => ({ x: hood.center.x, z: hood.center.z, yaw: 0 }),
        onArrive: () => halloween.startRound?.(id),
        season: 'autumn',
      });
    }
    townRows.push({
      id: 'haunted-house',
      name: 'Haunted house · Mountain Home Inn',
      status: () => 'Six rooms, one way through',
      button: go,
      // In front of the front door on Panoramic Highway (specs/52-autumn.md#r5--the-haunted-house).
      go: () => ({ ...hauntedPlan.arrival }),
      onArrive: () => halloween.visitHaunted?.(),
      season: 'autumn',
    });
  }

  // Bolinas pumpkin patch, corn maze & pumpkin chunkin' (specs/52-autumn.md#the-bolinas-pumpkin-patch,
  // #r6--the-bolinas-farm): autumn only.
  if (bolinas) {
    const stand = bolinasRules.stand;
    townRows.push({
      id: 'pumpkin-haul',
      name: 'Pumpkin haul · Bolinas',
      status: () => {
        const b = bolinas.haulBest();
        return b > 0 ? `Best ${b} kg` : 'Haul giant pumpkins to the stand';
      },
      button: go,
      go: () => ({ x: stand.x + 5, z: stand.z, yaw: Math.PI / 2 }),
      onArrive: () => bolinas.startHaul?.(),
      season: 'autumn',
    });
    const m = bolinasRules.maze;
    const exitX = m.x0 + m.cols * m.cellSize + 3;
    const exitZ = m.z0 + (Math.floor(m.rows / 2) + 0.5) * m.cellSize;
    townRows.push({
      id: 'corn-maze',
      name: 'Corn maze · Bolinas',
      status: () => {
        const b = bolinas.mazeBest();
        return b !== null ? `Best ${b.toFixed(1)} s` : 'Punch all five stations and back out, on foot';
      },
      button: go,
      go: () => ({ x: exitX, z: exitZ, yaw: Math.PI / 2 }),
      onArrive: () => bolinas.startMaze?.(),
      season: 'autumn',
    });
    const gun = cannonPoint(chunkinRules.operator.x, chunkinRules.operator.z);
    townRows.push({
      id: 'pumpkin-chunkin',
      name: "Pumpkin chunkin' · Bolinas",
      status: () => {
        const b = bolinas.chunkinBest?.() ?? 0;
        return b > 0 ? `Best ${b} pts` : 'Fire six pumpkins from an air cannon';
      },
      button: go,
      go: () => ({ x: gun.x, z: gun.z, yaw: chunkinRules.cannon.yaw }),
      onArrive: () => bolinas.startChunkin?.(),
      season: 'autumn',
    });
  }

  // Someone the map couldn't place is left far off it, and has no row.
  const givers = (section: SectionId) =>
    (Object.keys(giverRows) as GiverId[]).filter((id) => giverRows[id].section === section && map[id].x < 1e6).map(giverRow);

  // The Canopy Line's free ride: straight to the launch deck, facing the first post (specs/55-muir-woods.md#the-activities-tab-and-the-journal).
  const canopy = map.canopy;
  const rideRows: ActivityRow[] = canopy
    ? [{ id: 'canopy-ride', name: 'Ride the Canopy Line', status: () => '', button: go, go: () => ({ x: canopy.launch.x, z: canopy.launch.z, yaw: canopy.launch.yaw }) }]
    : [];

  // The Last Clutch (specs/55-muir-woods.md#the-last-clutch): finding it is the point, so no button.
  const clutchRow: ActivityRow[] = story.map.clutch
    ? [
        {
          id: 'last-clutch',
          name: 'The Last Clutch',
          about: 'One clutch of the Tide Mother’s eggs got away, up Redwood Creek in Muir Woods. After Tide Pools, and seen only at night.',
          status: () => ({ later: 'After Tide Pools', out: 'A glow up Redwood Creek, at night', smashed: 'Smashed' })[clutchState(story.progress, story.map.clutch)],
          button: () => null,
          go: () => null,
        },
      ]
    : [];

  // Ash's ranger jobs (specs/55-muir-woods.md#ranger-jobs): the salmon count only in winter, when the coho are in the creek.
  const ashJobs: ActivityRow[] =
    map.ash.x < 1e6 && map.canopy
      ? [
          {
            id: 'salmon',
            name: 'Salmon count · Ranger Ash',
            status: () => {
              const s = progress().salmon;
              return s?.fish ? `${plural(s.counts, 'count')} · ${s.fish} fish` : '';
            },
            button: go,
            go: () => besidePerson(map.ash),
            season: 'winter',
          },
          {
            id: 'lost-hiker',
            name: 'Lost hiker · Ranger Ash',
            status: () => (progress().hikers?.found ? `${plural(progress().hikers!.found, 'hiker')} found` : ''),
            button: go,
            go: () => besidePerson(map.ash),
          },
        ]
      : [];

  // A row for each hero's rescues (specs/57-rescues.md#the-activities-tab-and-the-journal), to the tower.
  const tower = layout.places.find((p) => p.name === 'Vindicators Viewtower')?.place;
  const heroRows: ActivityRow[] =
    rescues && tower
      ? heroIds.map((h): ActivityRow => {
          const built = () => rescueList.filter((r) => r.hero === h && rescues.built.includes(r.id));
          return {
            id: `rescues-${h}`,
            name: heroStats[h].name,
            status: () => {
              const list = built();
              if (!list.length) return 'Coming soon';
              const medals = list.map((r) => rescues.best(r.id)).filter((m): m is Medal => m !== null);
              if (!medals.length) return `${plural(list.length, 'rescue')} · no medals yet`;
              const counts = (['gold', 'silver', 'bronze'] as const).map((m) => [m, medals.filter((x) => x === m).length] as const).filter(([, n]) => n);
              return `${medals.length} of ${list.length} won · ${counts.map(([m, n]) => `${n} ${m}`).join(', ')}`;
            },
            button: () => (built().length ? 'Go' : null),
            go: () => tower,
            onArrive: () => rescues.arrive?.(),
          };
        })
      : [];

  // Fire Season (specs/63-fire-season.md#the-story): it cuts straight to the next mission.
  const fireStoryRow: ActivityRow = {
    id: 'fire-season',
    name: 'Fire Season',
    season: 'summer',
    alternateSeason: 'autumn',
    about: 'One fire on Mt. Tam, and the crew that stops it. Find it, fight it from the air, jump in after it. Eight missions. Summer and autumn only.',
    status: () => {
      const m = activities.storyMission;
      if (!m) return 'Finished · Crew helmet earned';
      return progress().fireStory ? `Mission ${fireStoryMissions.indexOf(m) + 1} of ${fireStoryMissions.length} · ${m.name}` : 'Not started';
    },
    button: () => (!activities.storyMission ? 'Play again' : progress().fireStory ? 'Continue' : 'Start'),
    go: () => besidePerson(map.hollis),
    start: (host) => activities.startStory(host),
  };

  const circuitRows: ActivityRow[] = [];
  const pits = layout.places.find(p => p.name === 'Lagunitas Ridge Racetrack');
  if (pits) circuitRows.push({id:'formula',name:'Formula racing',status:()=> 'Practice · AI race · LAN race',button:()=> 'Garage', go:()=>pits.place});
  if (pits && world.lagunitas) {
    const { board } = world.lagunitas;
    circuitRows.push({
      id: 'laps', name: 'Lap times in any vehicle',
      status: () => laps?.status() ?? 'Any vehicle · chase your own ghost',
      button: () => 'Choose', go: () => ({ x: board.x, z: board.z, yaw: board.yaw - Math.PI / 2 }), onArrive: () => laps?.open(),
    });
  }
  for (const [place, name, id] of [['Lagunitas Ridge Racetrack', 'Drive Lagunitas Ridge', 'ridge-sport'], ['Ridge Paddock', 'Ride a pit bike', 'pit-bike-paddock-1']]) {
    const spot = layout.places.find(p => p.name === place);
    if (spot) circuitRows.push({ id, name, vehicle: id, status: () => place, button: go, go: () => spot.place });
  }
  if (pits) circuitRows.push({
    id: 'points', name: 'Driving points', vehicle: 'ridge-sport',
    status: () => points?.status() ?? 'Slides, near misses and jumps', button: go, go: () => pits.place,
  });
  const truck = layout.vehicles.find(v => v.id === 'transporter');
  if (truck) circuitRows.push({
    id: truck.id, name: 'Drive the 18-wheeler', vehicle: truck.id,
    status: () => 'Richardson Bay Airfield', button: go, go: () => besideCar(truck),
  });
  const rows: Record<SectionId, ActivityRow[]> = {
    story: [storyRow, tideRow, fireStoryRow, ...storyRows, ...clutchRow, ...santaRows],
    park: parkRows,
    woods: [...givers('woods'), ...rideRows, ...ashJobs],
    flight: givers('flight'),
    trials: [...circuitRows, ...trialRows, ...givers('trials')],
    outdoors,
    jobs: givers('jobs').flatMap((r) => (r.id === 'vega' ? [r, ...vegaRows] : r.id === 'hollis' ? [r, ...hollisRows] : [r])),
    town: [...givers('town'), ...(map.photos.length ? [photoRow] : []), ...atPlaces.filter(r => r.id !== 'horses'), ...townRows, ...findRows],
    heroes: heroRows,
  };
  return (Object.keys(sectionText) as SectionId[]).map((id) => ({ id, ...sectionText[id], rows: rows[id] })).filter((s) => s.rows.length);
}
