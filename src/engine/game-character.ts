// Your character (specs/16-character.md, specs/37-superheroes.md, specs/21-garage.md): the
// creator and the shops, the hero picker, how you're dressed (suit, goggles), and the garage's
// paint and fittings. Installed by `startGame` (src/engine/game.ts).
import { carOnly, outsideGear, type gearChoice } from '../gameplay/formula-gear';
import type { Simulation } from '../gameplay/simulation';
import type { Story } from '../gameplay/story';
import type { millValleyLayout } from '../gameplay/fleet';
import type { MillValley } from '../world/map';
import type { PersonLook } from '../world/models/types';
import type { WalkerActor } from './actors';
import type { browserStorage } from './settings-panel';
import type { bindControls } from '../controls/input';
import type { LobbyPanel } from './lobby-panel';
import { visitPetShop } from './pet-shop';
import { Creator } from './creator';
import { GaragePanel } from './garage-panel';
import { type Hero, sanitizeHero, saveHero } from '../gameplay/character';
import { HeroPicker } from './hero-picker';
import { shopTitle } from '../gameplay/shops';
import { takesTires } from '../gameplay/your-car';
import { badges, takesBadge, type Badge } from '../gameplay/garage';
import { takesLook, takesStripes } from '../gameplay/car-look';

/** What your character needs of the game around it. */
export interface CharacterSetting {
  game: Simulation;
  world: MillValley;
  layout: ReturnType<typeof millValleyLayout>;
  story: Story;
  storage: ReturnType<typeof browserStorage>;
  walker: WalkerActor;
  /** Who you are now, and keeping who you've become. */
  hero: () => Hero;
  setHero: (changed: Hero) => void;
  /** Whether your look has night vision goggles (a suit replaces them). */
  goggled: () => boolean;
  /** Worn over your own look, hero's suit and all: your runner's kit in the Dipsea (specs/60-dipsea.md). */
  costume: () => PersonLook | null;
  /** Seeing through the goggles, or not. */
  seeNight: (seeing: boolean) => void;
  rememberCar: () => void;
  /** The signs you've earned (specs/21-garage.md#signs). */
  signs: () => readonly Badge[];
  /** The mouse and keys, and the lobby: made after this is installed. */
  controls: () => ReturnType<typeof bindControls>;
  lobby: () => LobbyPanel;
}

export function installCharacter(setting: CharacterSetting) {
  const { game, world, layout, story, storage, walker, goggled, rememberCar } = setting;
  const notices = [...document.querySelectorAll<HTMLElement>('.outside-gear')];
  function showOutsideGear(look: PersonLook) {
    for (const notice of notices) {
      notice.hidden = !(look.wearHelmet || look.wearSuit) || (notice.closest('#creator') !== null && creator.shown !== 'all');
      if (notice.hidden) continue;
      const pieces = look.wearHelmet && look.wearSuit ? 'Helmet & suit' : look.wearHelmet ? 'Helmet' : 'Suit';
      const when = look.costume && look.costume !== 'none' ? 'After costume' : 'On foot';
      notice.querySelector('span')!.textContent = when + ' · ' + pieces;
    }
  }
  // The full creator shows the saved on-foot outfit. Shops preview the clothes underneath.
  const dress = () => {
    const hero = setting.hero();
    if (creator.open && (creator.shown === 'hair' || creator.shown === 'clothes')) {
      const { suit: _suit, paint: _paint, ...plain } = hero.look;
      walker.setLook(carOnly(plain));
    } else {
      walker.setLook(creator.open ? hero.look : (setting.costume() ?? (game.nightVision ? { ...hero.look, nvgDown: true } : hero.look)));
    }
    showOutsideGear(hero.look);
    setting.seeNight(game.nightVision && !creator.open);
  };
  /** Your character changed: kept, shown, saved and shared. */
  const heroChanged = (raw: Hero) => {
    // Cleaned, so the hero you play wears his own paints (specs/56-suit-station.md).
    const changed = sanitizeHero({ ...raw, pet: game.pet });
    setting.setHero(changed);
    const hero = changed;
    story.heroName = hero.name;
    if (!setting.costume()) game.hero = hero.look.suit ?? null;
    game.wearGoggles(goggled());
    game.wearSnowshoes(!hero.dino && hero.look.boots === 'snowshoes' && !hero.look.suit && outsideGear(hero.look).suit === undefined);
    dress();
    saveHero(storage, hero);
    setting.lobby().lookChanged();
  };
  // The crew's helmet, unless you're in a suit or a costume (specs/63-fire-season.md#the-story).
  game.giveCrewHelmet = () => {
    const hero = setting.hero();
    if (hero.look.suit || (hero.look.costume ?? 'none') !== 'none') return;
    heroChanged({ ...hero, look: { ...hero.look, helmet: 'crew' } });
  };
  // Say how to use goggles once you've put them on.
  let hadGoggles = game.goggles;
  const creator = new Creator(
    setting.hero(),
    // The creator edits your own look; your hero choice stays.
    (changed) => heroChanged({ ...changed, dino: setting.hero().dino, look: { ...changed.look, ...(game.hero ? { suit: game.hero } : {}) } }),
    (resume) => {
      dress();
      if (game.goggles && !hadGoggles) game.message('Press N for night vision', 6);
      hadGoggles = game.goggles;
      if (resume) setting.controls().capture();
    },
    // At the Suit Station: who you play and his colors, kept as the menu's Play as row would.
    (changed) => {
      game.changeDino(null);
      heroChanged({ ...changed, dino: undefined });
      picker.set(game.hero);
    },
  );
  for (const notice of notices) {
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'secondary';
    remove.textContent = 'Remove racing gear';
    remove.onclick = () => {
      const hero = setting.hero();
      heroChanged({ ...hero, look: carOnly(hero.look) });
      if (creator.open) creator.load(setting.hero());
      document.getElementById(creator.open ? 'creator-done' : 'racing-gear')!.focus();
    };
    notice.append(document.createElement('span'), remove);
  }
  showOutsideGear(setting.hero().look);
  const picker = new HeroPicker(game.hero, game.dino, (suit, dino) => {
    const error = game.changeDino(dino);
    if (error) return error;
    const hero = setting.hero();
    const { suit: _old, ...look } = hero.look;
    heroChanged({ ...hero, dino: dino ?? undefined, look: suit ? { ...look, suit } : look });
    return '';
  });
  document.getElementById('character')!.addEventListener('click', () => {
    // In a vehicle, show your character standing at the driver's door.
    const c = game.current;
    if (c) {
      const door = game.entryPoint(c.id, -1);
      Object.assign(game.walker, { x: door.x, z: door.z, y: world.ground(door.x, door.z, door.y + 1).y, yaw: c.physics.body.yaw + Math.PI / 2 });
    }
    creator.load(setting.hero());
    creator.show('all', 'Your character', false);
    dress();
  });
  const garage = new GaragePanel(
    (change) => {
      const c = game.current;
      if (c) game.fit(c, change);
    },
    () => {
      // New paint or fittings on your car are remembered.
      if (game.mode === layout.yours) rememberCar();
      setting.controls().capture();
    },
    () => {
      if (game.makeMine()) rememberCar();
    },
  );
  game.onGarage = (g, e) => {
    const spec = e.spec;
    garage.show(
      g.name || 'Garage',
      e.loadout,
      e.paint ?? (spec.kind === 'car' ? spec.paint : undefined),
      spec.kind === 'car' && Boolean(spec.bike),
      story.unlockedPaints(),
      e.id === layout.yours,
      takesTires(spec) ? e.physics.tires : null,
      badges.filter((b) => takesBadge(spec, b) && setting.signs().includes(b)),
      { look: e.look, takes: takesLook(spec), stripes: takesStripes(spec) },
    );
    game.pause();
    setting.controls().release();
  };
  game.onSuitStation = () => {
    creator.load(setting.hero());
    creator.show('suit', 'Suit Station', true);
    dress();
    game.pause();
    setting.controls().release();
  };
  game.onVisit = (spot) => {
    if (spot.kind === 'pet') {
      game.pause();
      setting.controls().release();
      visitPetShop(spot.name, game.pet, (choice) => {
        game.pet = choice;
        heroChanged(setting.hero());
      }, () => setting.controls().capture());
      return;
    }
    creator.load(setting.hero());
    creator.show(spot.kind === 'barber' ? 'hair' : 'clothes', spot.kind === 'barber' ? `Haircut at ${shopTitle(spot)}` : `Clothes at ${shopTitle(spot)}`, true);
    dress();
    game.pause();
    setting.controls().release();
  };
  function setGear(choice: ReturnType<typeof gearChoice>, racePaint: number) {
    const hero = setting.hero();
    heroChanged({ ...hero, look: { ...hero.look, ...choice, racePaint } });
  }
  return { creator, dress, setGear, garage };
}
