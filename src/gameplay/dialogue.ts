// What the people of Mill Valley say: scripted lines for each person at each step of the
// story, with a few choices. A line's choices jump to another line; otherwise "Next" goes
// on to the following one, and the conversation ends after the last.
import type { CharacterId, StepId } from './story';

export interface Choice {
  label: string;
  /** Index of the line it leads to (the length of the list ends the conversation). */
  next: number;
}

export interface Line {
  text: string;
  choices?: Choice[];
}

export interface DialogueContext {
  name: string;
  /** Slime samples carried. */
  samples: number;
  acorns: number;
  found: number;
  /** Playing as a superhero: no car, so Kai stays put (specs/22-story.md#ranger-kai-rides-along). */
  hero?: boolean;
}

const say = (...texts: string[]): Line[] => texts.map((text) => ({ text }));

/** The story's lines: what someone says when the current step is theirs. */
function storyLines(id: CharacterId, step: StepId, c: DialogueContext): Line[] | null {
  const n = c.name;
  switch (`${id}:${step}`) {
    case 'mayor:meet':
      return [
        { text: `Oh, ${n}! Thank goodness. I'm Rosa Alvarez, the mayor of Mill Valley.` },
        {
          text: 'Something has been creeping out of the hills at night. Zombies, slimes, even big brutes!',
          choices: [
            { label: "I'll help!", next: 3 },
            { label: 'Monsters? For real?', next: 2 },
          ],
        },
        { text: "For real. Mr. Henderson's fence got flattened, and the dog park smells like old pickles." },
        { text: "Three people saw monsters at the edge of town. Can you check those spots? I've marked them on your map." },
        { text: "Downtown, the airfield and the school are safe. Monsters won't come in. Good luck!" },
      ];
    case 'mayor:scout':
      return say('The three sightings are just outside town. Follow the gold beacon!', 'Come back if you need me. I have a lot of meetings about pickles.');
    case 'scientist:report':
      return [
        { text: `You must be ${n}. I'm Dr. Priya Patel. The mayor said you went looking for monsters.` },
        {
          text: 'Claw marks, slime trails, smashed fences... Fascinating! Disgusting, but fascinating.',
          choices: [
            { label: 'What are they?', next: 2 },
            { label: 'Can we stop them?', next: 3 },
          ],
        },
        { text: "I don't know yet. That's why I need samples." },
        { text: 'Bring me three slime samples. Slimes live by the creeks. Defeat one and it leaves a blob of goo behind.' },
        { text: 'Take your bat. Bullets just sink into slime, but a good whack splats it!' },
        { text: "I've marked a creek where a group of them is hanging around. Wear old shoes!" },
      ];
    case 'scientist:samples':
      if (c.samples >= 3)
        return [
          { text: 'Three samples! Let me look...' },
          { text: "Just as I thought. This goo comes from one place: a nest, somewhere up on Mt. Tamalpais." },
          { text: "Before you go near it, you'll need something stronger than a bat. Visit Dee at the garage and get a weapon on your car." },
        ];
      return say(`You have ${c.samples} of 3 samples so far.`, 'Slimes drop goo when they are defeated. The creek on your map has a bunch of them.', 'Remember: the bat works best on slime.');
    case 'scientist:gear':
      return say('Dee at the garage can bolt machine guns or rockets onto your car. Just drive onto the pad and stop.');
    case 'mechanic:gear':
      return [
        { text: `Hey, ${n}! Dee Okafor. I fix cars, and these days I put guns on them.` },
        { text: 'Drive any car onto the garage pad by my sign and stop. I fix it up for free and you pick what goes on it.' },
        {
          text: 'Machine guns are fast. Rockets go boom. A ram plate is great for running over zombies.',
          choices: [
            { label: 'Rockets, please!', next: 3 },
            { label: 'What about armor?', next: 4 },
          ],
        },
        { text: 'Good choice. Aim at brutes. They hate that.', choices: [{ label: 'Thanks, Dee!', next: 5 }] },
        { text: 'Armor plates take half of every hit. Good for driving through crowds of monsters.' },
      ];
    case 'coach:defend':
      return [
        { text: `${n}! Coach Sam here. Am I glad to see you!` },
        { text: "Monsters are coming for the school! Our safe zone is shrinking. It's only the schoolyard now!" },
        { text: "Stop them before they get to the doors. Twelve of them, from three directions. You've got this!" },
      ];
    case 'ranger:source':
      return [
        { text: `Ranger Kai Moana. I hear you're the one who saved the school, ${n}. Nice work.` },
        { text: "I've been tracking the monsters back up the mountain. They all come from one place." },
        {
          text: "There's a nest at the top of the Old Railroad Grade. A giant pulsing pod. It keeps making more of them.",
          choices: [
            { label: "I'll destroy it.", next: 4 },
            { label: 'How do I get there?', next: 3 },
          ],
        },
        { text: "Drive up the grade. It's a fire road, so take something with good grip. My pickup is right here." },
        { text: "But they know we're coming. They've blocked the grade, and they'll be waiting for us all the way up." },
        { text: 'And the nest has armor. It grows glowing pods on its shell. Pop those first: machine guns are great for that. Then it cracks open, and you hit it with everything!' },
        c.hero
          ? { text: "You don't need a car, do you? Go on, then. I'll hold the bottom of the grade so nothing follows you up." }
          : { text: "So I'm coming with you. Drive up close and I'll hop in and ride shotgun with my rifle." },
      ];
    case 'ranger:nest':
      if (c.hero) return say("I'll hold the bottom of the grade. The nest is at the top. Follow the beacon!", 'Pop its glowing pods first, then hit it with everything!');
      return say("Bring a car with a free seat up close and I'll hop in. The nest is at the top of the grade!", 'Pop its glowing pods first, then hit it with everything!');
    case 'mayor:home':
      return [
        { text: `${n}! Ranger Kai radioed me. The nest is gone?` },
        { text: 'You did it! Mill Valley is safe again. Well, mostly. A few monsters still wander the hills at night.' },
        { text: "The whole town owes you one. Go have fun. There's lots more to discover!" },
      ];
    default:
      return null;
  }
}

/** Small talk, by person, for when the story doesn't need them. */
function idleLines(id: CharacterId, step: StepId, c: DialogueContext): Line[] {
  void c;
  const after = step === 'done';
  const early = step === 'meet';
  const name = c.name;
  switch (id) {
    case 'mayor':
      if (after) return say(`Our hero, ${name}! The pickle smell is almost gone.`);
      if (early) return say('Hello! I could use your help.');
      return say('Keep going! The whole town is counting on you.');
    case 'scientist':
      if (after) return say(`Hi, ${name}! I'm writing a paper about the goo. It's going to be very sticky.`);
      return say('The library has great books about the Mt. Tam railroad. It was called the Crookedest Railroad in the World!');
    case 'mechanic':
      if (after) return say('Bring your car by any time. Free fix-ups for the hero of Mill Valley!');
      return say('Need a repair? Drive onto any garage pad in town and stop.', 'Want a challenge? Stop your car in one of the green arches around town and race the clock for a medal.');
    case 'coach':
      if (after) return say(`Recess is back on, thanks to you, ${name}!`);
      if (['scout', 'report', 'samples', 'gear', 'meet'].includes(step)) return say('Hi there! The kids say they heard groaning from the hills last night. Spooky.');
      return say('The school is safe now. You were amazing out there!');
    case 'ranger':
      if (after) return say(`The mountain is quiet again, ${name}. Want to race up the grade? The pickup's all yours.`);
      return say('The Old Railroad Grade climbs all the way up Mt. Tamalpais. Try the muddy time trial in my pickup!');
    case 'pilot':
      if (after) return say('I flew over the mountain this morning. No more nest! Take a plane up and see for yourself.');
      if (step === 'nest') return say("I spotted something huge and purple at the top of the grade from up here. That's your nest!");
      return say(`Hi, I'm Frank Fontaine. Want to fly, ${name}? Hop in a plane, throttle up and pull back on the mouse!`);
  }
}

/** What someone says right now, with your name in it. */
export function linesFor(id: CharacterId, step: StepId, context: DialogueContext): Line[] {
  const story = storyLines(id, step, context);
  if (story) return story;
  const lines = idleLines(id, step, context);
  // A nudge toward the extras, in idle talk only: never at the end of a story briefing.
  if (id === 'pilot' && context.found < 10) lines.push({ text: `You've found ${context.found} places in Mill Valley. Explore some more. There's lots to see!` });
  if (id === 'ranger' && context.acorns < 20) lines.push({ text: `Golden acorns are hidden in the parks and along the fire roads. You have ${context.acorns} of 20.` });
  return lines;
}

/** Who has new story to tell at each step. */
export const storyTeller: Record<StepId, CharacterId | null> = {
  meet: 'mayor',
  scout: null,
  report: 'scientist',
  samples: 'scientist',
  gear: 'mechanic',
  defend: 'coach',
  source: 'ranger',
  nest: null,
  home: 'mayor',
  done: null,
};
