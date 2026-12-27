// The pause menu and the Settings tab (specs/41-menus.md, specs/09-settings.md): directions to a
// chosen place, your car, fast travel and the Activities tab's buttons, where you start, and
// settings that apply at once. Installed by `startGame` (src/engine/game.ts).

import type { AppBase, Entity, GraphicsDevice } from 'playcanvas';
import type { SoundSystem } from '../audio/sound';
import type { Activities } from '../gameplay/activities';
import type { millValleyLayout } from '../gameplay/fleet';
import type { SantaQuest } from '../gameplay/santa';
import type { Simulation } from '../gameplay/simulation';
import type { GameClock } from '../gameplay/sky';
import type { Story } from '../gameplay/story';
import type { horseHerd, townSystems } from '../gameplay/town-setup';
import type { Weather } from '../gameplay/weather';
import type { LobbyClient } from '../net/client';
import type { MillValley } from '../world/map';
import type { layOutParks } from '../world/parks';
import type { Forest } from '../world/trees';
import type { installWinter } from './game-winter';
import type { installAutumn } from './game-autumn';
import type { createHud } from './hud';
import type { NightSkyRenderer } from './night-sky';
import type { ParkScene } from './park';
import type { PostEffects } from './post';
import type { browserStorage } from './settings-panel';
import type { WorldRenderer } from './world-render';
import { type ModelId } from '../gameplay/vehicles';
import { type Place } from '../world/map';
import { graphics, needsQualityPick, type Season, type Settings, type WeatherSetting } from '../settings';
import { Vec3 } from 'playcanvas';
import { activityAction, switchQuestion, type SeasonRole } from '../gameplay/activity-action';
import { activityList, type ActivityRow } from '../gameplay/activity-list';
import { bindSettingsPanel } from './settings-panel';
import { frameRateCounter } from './frame-stats';
import { askForQuality } from './quality-pick';
import { carSections } from '../gameplay/your-car';
import { fillActivitiesMenu } from './activities-menu';
import { fillStoriesMenu } from './stories-menu';
import { fillTravelMenus } from './travel-menu';
import { BuildProgress, LatestBuild, LoadingBar } from './startup';
import { headlightShadows } from './actors';
import { loadStartPlace, saveStartPlace } from '../gameplay/start-place';
import { labSearch } from '../gameplay/vehicle-lab';
import { postFor } from '../gameplay/graphics';
import { weatherLabels } from '../gameplay/weather';
import type { DipseaDay } from '../gameplay/dipsea-day';
import type { Rescues } from '../gameplay/rescue-runner';
import { endQuestion, travelQuestion, type Running } from '../gameplay/mission-end';

/** What the menus need of the game around them. */
export interface MenusSetting {
  app: AppBase;
  device: GraphicsDevice;
  world: MillValley;
  layout: ReturnType<typeof millValleyLayout>;
  game: Simulation;
  storage: ReturnType<typeof browserStorage>;
  settings: Settings;
  /** The graphics level's numbers and the flying setting, both changed here. */
  gfx: { quality: (typeof graphics)[keyof typeof graphics] };
  flightPick: { plane: Settings['planeFlight']; heli: Settings['heliFlight'] };
  clock: GameClock;
  weather: Weather;
  audio: SoundSystem;
  camera: Entity;
  sun: Entity;
  post: PostEffects;
  nightSky: NightSkyRenderer;
  scenery: WorldRenderer;
  town: ReturnType<typeof townSystems>;
  hud: ReturnType<typeof createHud>;
  activities: Activities;
  story: Story;
  forest: Forest;
  parks: ReturnType<typeof layOutParks>;
  park: ParkScene | null;
  santa: SantaQuest;
  winter: ReturnType<typeof installWinter>;
  autumn: ReturnType<typeof installAutumn>;
  horses: ReturnType<typeof horseHerd>;
  /** The heroes' rescues (specs/57-rescues.md), for their rows on the Activities tab. */
  rescues: Rescues;
  /** The Dipsea, for its row on the Activities tab (specs/60-dipsea.md). */
  dipsea: DipseaDay;
  formula: () => void;
  laps: { status(): string; open(): void };
  points: { status(): string };
  /** Puts you at the Mission Room's door, up in the lounge. */
  toMissionRoom: () => void;
  /** Saves your car as chosen. */
  rememberCar: () => void;
  /** What's running that fast travel or the End button would end, and ending it (gameplay/mission-end.ts). */
  running: () => Running | null;
  endRunning: (r: Running) => void;
  client: () => LobbyClient | null;
}

export function installMenus(setting: MenusSetting) {
  const { app, device, world, layout, game, storage, settings, gfx, flightPick, clock, weather, audio, camera, sun, post, nightSky, scenery, town, hud, activities, story, forest, parks, park, santa, winter, autumn, horses, rescues, toMissionRoom, rememberCar } = setting;
  const { traffic, wildlife, monsters } = town;
  const lobby = { get client() {
    return setting.client();
  } };
  // Directions to a chosen place, picked in the pause menu.
  const directions = document.getElementById('directions') as HTMLSelectElement;
  directions.addEventListener('input', () => hud.setDirections(directions.value, () => (directions.value = 'auto')));
  directions.addEventListener('keydown', (e) => e.stopPropagation());
  // Your car, picked from the pause menu.
  const yourCar = document.getElementById('your-car') as HTMLSelectElement;
  const yourCarNote = document.getElementById('your-car-note')!;
  for (const { label, cars } of carSections()) {
    const group = document.createElement('optgroup');
    group.label = label;
    for (const { model, name } of cars) group.appendChild(new Option(name, model));
    yourCar.appendChild(group);
  }
  yourCar.value = game.yourCar()?.model ?? '';
  yourCar.addEventListener('input', () => {
    yourCarNote.textContent = '';
    if (game.chooseCar({ model: yourCar.value as ModelId })) rememberCar();
    else {
      yourCar.value = game.yourCar()?.model ?? '';
      yourCarNote.textContent = 'Step out of your car first';
    }
  });
  yourCar.addEventListener('keydown', (e) => e.stopPropagation());
  const play = document.getElementById('play') as HTMLButtonElement;
  const status = document.getElementById('startup-status')!;
  const bar = document.getElementById('loading')!;
  // The loading card, back in the middle of the screen for the wait (specs/41-menus.md#loading).
  const waiting = new LoadingBar(bar, bar.querySelector('span')!.style, status, document.getElementById('loading-card')!);
  const building = new LatestBuild();
  /**
   * Holds Play (or Resume) while the town is built where you're going, with the loading card in
   * the middle of the screen saying so, even paused (specs/13-navigation.md#jumping). The
   * picture behind the menu stands still meanwhile: drawing a frame between each batch made a
   * trip on Ultra take twice as long as building it.
   */
  const holdPlay = (held: boolean) => {
    play.disabled = held;
    app.autoRender = !held;
    if (held) waiting.again('Building the town…');
    else {
      waiting.done();
      status.textContent = 'Ready to play';
    }
  };
  let busy: HTMLElement | null = null;
  /**
   * The bar along the foot of the button that started a trip, `fraction` full, so it's clear the
   * town is being built there (specs/13-navigation.md#jumping); null takes it off.
   */
  const showProgress = (on: HTMLElement | null, fraction = 0) => {
    if (busy && busy !== on) {
      busy.classList.remove('travelling');
      busy.removeAttribute('aria-busy');
      busy.style.removeProperty('--progress');
    }
    busy = on;
    if (!on) return;
    on.classList.add('travelling');
    on.setAttribute('aria-busy', 'true');
    on.style.setProperty('--progress', String(Math.round(fraction * 1000) / 1000));
  };
  /**
   * On foot to a place, then the town built around it a few chunks at a time with Play held, so
   * what building throws away is collected as it goes (specs/35-graphics.md#memory): true once
   * it's built, false where fast travel isn't allowed or another place was picked meanwhile.
   */
  const goTo = async (place: Place, from: HTMLElement = play) => {
    if (!game.travel(place)) return false;
    const at = new Vec3(place.x, 0, place.z);
    holdPlay(true);
    const progress = new BuildProgress();
    showProgress(from);
    const built = await building.run(() => {
      const work = scenery.primeStep(at);
      const fraction = progress.step(work, scenery.left);
      showProgress(from, fraction);
      waiting.progress(fraction);
      return work;
    });
    if (!built) return false;
    showProgress(null);
    holdPlay(false);
    if (game.npcs) traffic.spawnAll(game.active, 25, 700);
    wildlife.spawnAll(game.active);
    monsters.spawnAll(game.active);
    return true;
  };
  /**
   * Fast travel ends whatever is running, once you've said so: false to stay (specs/24-activities.md#ending-early).
   * Where you can't go anyway, it stays running and `goTo` says why.
   */
  const mayLeave = () => {
    const r = setting.running();
    if (!r || game.travelBlocked() !== null) return true;
    if (!confirm(travelQuestion(r.name))) return false;
    setting.endRunning(r);
    return true;
  };
  // The pause menu's End button, beside Resume while something is running, asks first.
  const endButton = document.getElementById('end-running') as HTMLButtonElement;
  const showEnd = () => {
    const r = setting.running();
    endButton.hidden = !r;
    endButton.textContent = r ? `End ${r.name}` : '';
  };
  endButton.addEventListener('click', () => {
    const r = setting.running();
    if (r && confirm(endQuestion(r.name))) setting.endRunning(r);
    showEnd();
  });
  const menu = document.getElementById('menu')!;
  new MutationObserver(() => {
    if (!menu.hidden) showEnd();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden'] });
  showEnd();
  // The Activities tab's buttons: there, as by fast travel, with whatever was running ended
  // once you've said so and, for a time trial, its car waiting (specs/46-activities-tab.md#going-there).
  const parkProgress = park ? { story: () => park.progress(), lines: () => park.extras.lines() } : undefined;
  const boatAvailable = (id: string, at: Place) => {
    const boat = game.entry(id);
    if (!boat || game.isElsewhere(id) || game.mode === id) return false;
    if (!game.shared) return true; // Solo travel brings the boat home.
    return boat.condition > 0 && Math.abs(boat.physics.speed) <= 0.5 && [-1, 1].some(side => {
      const door = game.entryPoint(id, side);
      return Math.hypot(door.x - at.x, door.z - at.z) <= 3;
    });
  };
  const sections = activityList({ boatAvailable, world, layout, activities, story, objective: () => story.objective(game).target, plants: forest, pieces: parks.pieces, park: parkProgress, santa, ski: winter.birchAt ? { birch: winter.birchAt, bests: winter.skiBests } : undefined, mtb: autumn.birchAt ? { birch: autumn.birchAt, bests: autumn.mtbBests } : undefined, halloween: { best: autumn.halloweenBest, startRound: autumn.startTrickOrTreat, visitHaunted: autumn.visitHaunted }, bolinas: { haulBest: autumn.haulBest, mazeBest: autumn.mazeBest, startHaul: autumn.startPumpkinHaul, startMaze: autumn.startCornMaze, chunkinBest: autumn.chunkinBest, startChunkin: autumn.startChunkin }, plow: { hal: santa.places.hal, bests: winter.plowBests }, horses: horses ? { tamed: () => horses.tamed.length, total: horses.horses.filter((h) => h.presses !== undefined).length } : undefined, dipsea: setting.dipsea, rescues: { best: (id) => rescues.progress.best[id]?.medal ?? null, built: rescues.built, arrive: toMissionRoom }, laps: setting.laps, points: setting.points });
  // A skipped drive sets you down where Continue would (specs/22-story.md#skipping-a-dull-drive).
  const storyRows = sections.find((s) => s.id === 'story')?.rows ?? [];
  story.landing = () => storyRows.map((r) => r.go(game.active)).find((at) => at) ?? null;
  const role = (): SeasonRole => !lobby.client?.view ? 'solo' : lobby.client.host ? 'host' : 'guest';
  const action = (row: ActivityRow) => activityAction(row, clock.season, role());

  // The frame updates ice, equipment, trails and characters even while paused. In a lobby
  // wait for the server's clock to agree before starting a mission or moving the player.
  const switchSeason = async (target: Season) => {
    const client = lobby.client;
    const until = performance.now() + 10000;
    menu.inert = true;
    try {
      setSeason(target);
      do {
        await new Promise<void>(resolve => app.once('update', () => resolve()));
        if (menu.hidden || settings.season !== target || client !== lobby.client) return false;
        if (clock.season === target && (!client?.view || client.sky?.season === target)) return true;
      } while (performance.now() < until);
      game.message('Waiting for the host’s season. Try again.');
      return false;
    } finally {
      menu.inert = false;
    }
  };
  const goToRow = async (row: ActivityRow, button: HTMLButtonElement) => {
    const { label, target } = action(row);
    if (!label || menu.inert || busy) return;
    if (row.id === 'play-dino' || game.dino) {
      document.getElementById('tab-you')!.click();
      if (row.id === 'play-dino') {
        const button = document.querySelector<HTMLButtonElement>('#play-as [data-mode=dino]')!;
        button.click();
        button.focus();
      } else document.getElementById('form-status')!.textContent = 'Choose Human or Superhero before starting an activity.';
      return;
    }
    const no = game.travelBlocked();
    if (no !== null) return void (no && game.message(no));
    const to = row.start ? null : row.go(game.active);
    if (!row.start && !to) return;
    if (target && role() === 'host') {
      const r = setting.running();
      if (!confirm(switchQuestion(target, r?.name, !!setting.dipsea.race))) return;
      if (r) setting.endRunning(r);
    } else if (!mayLeave()) return;
    if (target && !(await switchSeason(target))) return;
    if (row.start) {
      if (row.start(game)) play.click();
      return;
    }
    if (!to || !(await goTo(to, button))) return;
    if (row.vehicle) game.bringHome(row.vehicle);
    for (const id of row.alongside ?? []) game.bringHome(id);
    if (row.id === 'formula') return setting.formula();
    row.onArrive?.();
    // The pit lane's board needs the mouse; closing it goes into the game (specs/83-ridge-lap-times.md#any-vehicle-in-the-pit-lane).
    if (row.id === 'laps') return;
    play.click();
  };
  // The stories on their own tab (specs/41-menus.md#stories), everything else on Activities.
  const storySection = sections.find((s) => s.id === 'story');
  const refreshStories = storySection ? fillStoriesMenu(storySection, goToRow, action) : () => {};
  const refreshOthers = fillActivitiesMenu(
    sections.filter((s) => s !== storySection),
    goToRow,
    action,
  );
  const refreshActivities = () => {
    refreshStories();
    refreshOthers();
  };
  // The You tab's note on the Suit Station: Go takes you to Vindicators Viewtower (specs/56-suit-station.md#the-menus-note).
  const tower = layout.places.find((p) => p.name === 'Vindicators Viewtower');
  const suitGo = document.getElementById('suit-note-go') as HTMLButtonElement;
  if (tower)
    suitGo.addEventListener('click', () => {
      if (!mayLeave()) return;
      void goTo(tower.place, suitGo).then((arrived) => arrived && play.click());
    });
  else suitGo.hidden = true;
  // The place picker (fast travel paused, where you start before playing) and the places in
  // Directions, all grouped (specs/13-navigation.md#the-place-picker).
  const startAt = document.getElementById('start-at') as HTMLButtonElement;
  const travelMenu = fillTravelMenus(
    layout.places,
    (layout.marinas ?? []).map((m) => m.name),
    {
      pick: (i, button) => {
        const { name, place } = layout.places[i];
        if (!menu.classList.contains('paused')) {
          // Before playing: where you start, remembered. You go at once, so the town loads
          // around it while the menu is up.
          saveStartPlace(storage, name);
          startAt.textContent = name;
          travelMenu.markStart(i);
          void goTo(place, button);
          return;
        }
        if (!mayLeave()) return;
        void goTo(place, button).then((arrived) => arrived && play.click());
      },
      route: (i) => {
        directions.value = String(i);
        directions.dispatchEvent(new Event('input'));
      },
    },
  );
  /** The picker as the menu opens: titled for starting or travelling, and blocked where fast travel isn't allowed. */
  const syncTravel = () => {
    const paused = menu.classList.contains('paused');
    travelMenu.setPaused(paused);
    travelMenu.setBlocked(paused ? game.travelBlocked() : null);
    travelMenu.showRoute();
  };
  new MutationObserver(() => {
    if (!menu.hidden) syncTravel();
  }).observe(menu, { attributes: true, attributeFilter: ['hidden', 'class'] });
  document.getElementById('tab-locations')!.addEventListener('click', syncTravel);
  syncTravel();
  // Where you start, picked in the start menu (and remembered). Loading built the town around
  // it already (game.ts), so this only moves you there.
  const startIndex = loadStartPlace(storage, layout.places.map((p) => p.name), labSearch(location.search));
  startAt.textContent = layout.places[startIndex].name;
  travelMenu.markStart(startIndex);
  if (startIndex > 0) void goTo(layout.places[startIndex].place);
  // Start at opens the Play tab, the picker in view.
  startAt.addEventListener('click', () => {
    document.getElementById('tab-locations')!.click();
    travelMenu.picker.root.scrollIntoView({ block: 'start' });
    travelMenu.picker.focusSearch();
  });

  // Settings apply immediately from the menu.
  /** Names the Weather setting's choices for the season: Sunny, Snowy and Stormy in winter. */
  let labeledFor: Season | null = null;
  let labeledRole: SeasonRole | null = null;
  const labelWeather = (season: Season) => {
    if (season === labeledFor && role() === labeledRole) return;
    labeledRole = role();
    refreshActivities();
    labeledFor = season;
    const labels = weatherLabels(season);
    for (const option of document.querySelectorAll<HTMLOptionElement>('#weather option')) option.textContent = labels[option.value as WeatherSetting] ?? option.textContent;
  };
  labelWeather(clock.season);
  const showFrameRate = frameRateCounter(app);
  showFrameRate(settings.fps);
  const applySetting = (s: Settings, changed: keyof Settings) => {
    if (changed === 'quality') {
      gfx.quality = graphics[s.quality];
      device.maxPixelRatio = Math.min(window.devicePixelRatio, gfx.quality.pixelRatio);
      app.resizeCanvas();
      scenery.setQuality(gfx.quality);
      camera.camera!.farClip = gfx.quality.view;
      nightSky.setReach(gfx.quality.view);
      sun.light!.castShadows = gfx.quality.shadows > 0;
      if (gfx.quality.shadows) sun.light!.shadowResolution = gfx.quality.shadows;
      post.setQuality(s.quality);
      headlightShadows.size = postFor(s.quality).headlightShadows;
      traffic.resize(gfx.quality.cars, game.active);
    } else if (changed === 'traffic') {
      // The shared town's traffic is everyone's: the setting waits for single player.
      if (game.shared) return;
      if (s.traffic && !game.npcs) {
        game.npcs = traffic;
        traffic.spawnAll(game.active, 25, 700);
      } else if (!s.traffic) {
        game.npcs = undefined;
        traffic.clear();
      }
    } else if (changed === 'mouse') game.sensitivity = s.mouse;
    else if (changed === 'drivingModel') game.drivingModel = s.drivingModel;
    else if (changed === 'yoke') game.yoke = s.yoke;
    else if (changed === 'gore') game.gore = s.gore;
    else if (changed === 'fps') showFrameRate(s.fps);
    else if (changed === 'planeFlight') flightPick.plane = s.planeFlight;
    else if (changed === 'heliFlight') flightPick.heli = s.heliFlight;
    else if (changed === 'time' || changed === 'weather' || changed === 'season') {
      clock.season = s.season;
      clock.setting = s.time;
      weather.setting = s.weather;
      weather.season = s.season;
      activities.season = s.season;
      labelWeather(s.season);
      // The host's choice is everyone's.
      if (lobby.client?.host) lobby.client.sendSky(s);
    }
    else if (changed === 'volume') audio.volume = s.volume;
    else if (changed === 'radioVolume') audio.radioVolume = s.radioVolume;
  };
  const setSeason = bindSettingsPanel(document.getElementById('settings') as HTMLFormElement, settings, storage, applySetting);
  // The first visit ever: no graphics level until one is picked (specs/09-settings.md#picking-a-level-first).
  askForQuality(needsQualityPick(storage, location.search));
  return { labelWeather };
}
