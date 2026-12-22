// What the people of Mill Valley say: scripted lines for each person at each step of the
// story, with a few choices. A line's choices jump to another line; otherwise "Next" goes
// on to the following one, and the conversation ends after the last.
import type { CharacterId } from './story';
import { actOneOver, inActTwo, type StepId } from './story-steps';

export interface Choice {
  label: string;
  /** Index of the line it leads to (the length ends the conversation, -1 cancels like Escape). */
  next: number;
}

export interface Line {
  text: string;
  choices?: Choice[];
  /** Someone else saying this line, in a scene with more than one person (specs/22-story.md#the-ending). */
  who?: CharacterId;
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
          text: "Something has been creeping out of the hills at night. Nobody has had a good look at it yet.",
          choices: [
            { label: "I'll help!", next: 3 },
            { label: 'Something? Like what?', next: 2 },
          ],
        },
        { text: "Nobody knows! Mr. Henderson's fence got flattened, and the dog park smells like old pickles." },
        { text: "Three people saw something at the edge of town. Can you check those spots? I've marked them on your map." },
        { text: "Downtown, the airfield and the school are safe. Monsters won't come in. Good luck!" },
      ];
    case 'mayor:scout':
      return say('The three sightings are just outside town. Follow the gold beacon!', 'Come back if you need me. I have a lot of meetings about pickles.');
    case 'scientist:report':
      return [
        { text: `You must be ${n}. I'm Dr. Priya Patel. The mayor said you went looking for monsters.` },
        {
          text: 'Claws, slime, and something big enough to flatten a fence... That’s three kinds of monster, not one! Fascinating. Disgusting, but fascinating.',
          choices: [
            { label: 'Where do they come from?', next: 2 },
            { label: 'Can we stop them?', next: 3 },
          ],
        },
        { text: "Monsters don't come from nowhere. The goo will tell us where they're from. That's why I need samples." },
        { text: 'Bring me three slime samples. Slimes live by the creeks. Defeat one and it leaves a blob of goo behind.' },
        { text: 'Take your bat. Bullets just sink into slime, but a good whack splats it!' },
        { text: "I've marked a creek where a group of them is hanging around. Wear old shoes!" },
      ];
    case 'scientist:samples':
      if (c.samples >= 3)
        return [
          { text: 'Three samples! Let me look under the microscope...' },
          { text: 'Look at this! Redwood needles, and tiny bits of old railroad gravel, mixed right into the goo.' },
          { text: 'This goo came down the mountain, along the old railroad. Something up on Mt. Tamalpais is making these monsters.' },
          c.hero
            ? { text: "Before you go near it, talk to Dee at the garage. She knows how to fight these things." }
            : { text: "Before you go near it, you'll need something stronger than a bat. Visit Dee at the garage and get a weapon on your car." },
        ];
      return say(`You have ${c.samples} of 3 samples so far.`, 'Slimes drop goo when they are defeated. The creek on your map has a bunch of them.', 'Remember: the bat works best on slime.');
    case 'scientist:gear':
      if (c.hero) return say("Dee's at the garage. Go and talk to her before you take on the monsters.");
      return say('Dee at the garage can bolt machine guns or rockets onto your car. Just drive onto the pad and stop.');
    case 'mechanic:gear':
      // A superhero's powers are weapon enough: no car to arm (specs/22-story.md#the-missions).
      if (c.hero)
        return [
          { text: `Hey, ${n}! Dee Okafor. I fix cars, and these days I put guns on them.` },
          { text: "But look at you! You don't need guns bolted onto anything. Those powers are better than anything in my shop." },
          { text: 'One tip from a mechanic: brutes are the tough ones. Hit them with your biggest power.' },
          { text: "I'll keep the garage open. If the monsters come for the town, you'll hear about it. Go get 'em!" },
        ];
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
        { text: "Dr. Patel's railroad gravel, and the kids' green glow on the night of the storm? I know exactly where that is." },
        { text: 'The big storm knocked over an old redwood at the top of the Old Railroad Grade. Under its roots, something had been buried for a long, long time.' },
        {
          text: "A nest. A giant pulsing pod, and the storm woke it up. Every night it sends more of them down the mountain.",
          choices: [
            { label: "I'll destroy it.", next: 5 },
            { label: 'How do I get there?', next: 4 },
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
      // Everyone's gathered at Lytton Square (specs/22-story.md#the-ending).
      return [
        { text: `${n}! Everyone's here! Ranger Kai radioed me. The nest is really gone?` },
        { who: 'ranger', text: 'Gone for good. I watched it pop from the grade. The monsters are running back into the hills.' },
        { who: 'pilot', text: "I saw it from the air. One big purple splat! Then nothing but trees. Best thing I've seen all year." },
        { who: 'coach', text: 'The kids made you a card. It is mostly glitter. Recess is back on!' },
        { who: 'mechanic', text: 'Your car has more dents than a golf ball. Bring it by. The fix is on me, forever.' },
        { who: 'scientist', text: "The goo is drying up all over town. I'm keeping one jar. For science." },
        { text: "Mill Valley is safe again, thanks to you. Well, mostly. A few monsters still wander the hills at night." },
        { text: 'So the town has something for you: the Golden Pickle! Our highest honor. As of today. It stands right here in the square.' },
        { who: 'scientist', text: 'One odd thing, though. The very last of the goo smells like... the sea.' },
        { text: "The sea? Let's worry about that tomorrow. Tonight, Mill Valley celebrates!" },
      ];
    // The second act (specs/49-the-tide-things.md).
    case 'scientist:sea':
      return [
        { text: `${n}! I'm so glad you came. Remember that last jar of goo I kept? For science?` },
        { text: 'I tested it. Sea water, bits of kelp, and beach sand. On top of a mountain!' },
        {
          text: "The nest didn't start up there. Something sent it, like a seed. Something from the sea.",
          choices: [
            { label: 'Something from the sea?', next: 3 },
            { label: 'How do we find it?', next: 4 },
          ],
        },
        { text: "Something big. Bigger than the nest. And if it sent one seed, it can send more. That's the part I don't like." },
        { text: "Pilot Frank says he's seen green lights along the coast at night. Strange ones, on the beaches." },
        { text: 'Go and see Frank at the airfield. If those lights are what I think they are, we need to find every one.' },
      ];
    case 'pilot:glow':
      return [
        { text: `${n}! Dr. Patel radioed me. So it's about my green lights, huh?` },
        { text: "Three nights running I've seen them from the air: green glows on the beaches. Muir Beach, Stinson Beach, and the mouth of Bolinas Lagoon." },
        {
          text: "They only show after dark. And look at that sky: the sun's going down already!",
          choices: [
            { label: "Let's fly!", next: 4 },
            { label: 'Why only at night?', next: 3 },
          ],
        },
        { text: "Same reason as the monsters, I bet. Whatever's out there doesn't like the daylight." },
        { text: "Take any plane with a free seat and taxi over here. I'll hop in and spot for you." },
        { text: "Fly low over each glow, so we can get a good look. I'll call out where they are. Clear prop!" },
      ];
    case 'coach:pools':
      return [
        { text: `${n}! Am I glad to see you. My kids had a field trip to Muir Beach today.` },
        { text: 'In the tide pools they found eggs. Big ones, glowing green, like the pods on the nest.' },
        {
          text: 'Then things like crabs, all made of goo, came walking right out of the waves at them!',
          choices: [
            { label: 'Is everyone OK?', next: 3 },
            { label: 'Where are the eggs?', next: 4 },
          ],
        },
        { text: "Everyone got away. The kids say it was the best field trip ever. I'm still shaking." },
        { text: "On the south end of the beach, right by the water. If they hatch, there'll be hundreds of those things." },
        { text: "Smash every egg. And take Ranger Kai with you: he's at the Old Railroad Grade, and he's a fine shot." },
        { text: 'Watch the water. Those crabs walk right out of it!' },
      ];
    case 'mechanic:boat':
      return [
        { text: `${n}! Coach Sam told me about the crabs. They went back into the sea, right? So that's where we go next.` },
        { text: "I've been building something since Frank saw those glows. A bowrider, painted pickle green. I call her the Sea Pickle." },
        {
          text: "She's got a machine gun on the bow. Whoever sits beside the helm can work it, or you can fire it yourself while you drive.",
          choices: [
            { label: 'Where is she?', next: 4 },
            { label: 'Why pickle green?', next: 3 },
          ],
        },
        { text: "For luck! The Golden Pickle didn't let us down, did it?" },
        { text: 'Moored at Schoonmaker Point Marina in Sausalito. Take her out and run the bay. Kai will meet you on the dock.' },
        { text: "Those pods on the water are what's hatching the swimmers. Sink every raft. And bring her back in one piece!" },
      ];
    case 'mechanic:dive':
      return [
        { text: `${n}! Nice work out there last night. But I watched the last pods from this dock. They sank off Fort Baker, at the mouth of Horseshoe Cove, still glowing.` },
        {
          text: "So we're going down after them. I'll hold the boat while you dive.",
          choices: [
            { label: 'How do I dive?', next: 2 },
            { label: "Let's go!", next: 3 },
          ],
        },
        { text: 'Hop over the side and hold C to dive. Swim right into a pod to pop it. And come up for air before your breath runs out! The bar shows how much you have left.' },
        { text: "Bring a boat by and I'll hop in. Follow the green glow on the water: that's the spot." },
      ];
    case 'scientist:mother':
      return [
        { text: `${n}, I've worked it out. The goo, the eggs, the rafts, the pods: they all came from one creature. A mother.` },
        { text: 'The Tide Mother. She lives out past the Golden Gate, and everything we fought was one of her children.' },
        {
          text: "That glow you popped off Fort Baker woke her. She's coming into the bay tonight.",
          choices: [
            { label: 'How do we stop her?', next: 3 },
            { label: 'Who is helping?', next: 4 },
          ],
        },
        { text: 'Look for the glowing barnacles on her sides. They protect her. Pop them all, and she has to dive and run.' },
        { text: "Everyone! Kai is waiting on the dock by the Sea Pickle, and Frank will fly cover from above. Dee says don't scratch the paint." },
        { text: "She'll rise off Sausalito. Take the Sea Pickle, and good luck. The whole town is counting on you." },
      ];
    case 'mayor:homecoming':
      // Everyone's gathered at Lytton Square again (specs/49-the-tide-things.md#homecoming).
      return [
        { text: `${n}! You did it again! The whole town watched from the shore. She's really gone?` },
        { who: 'ranger', text: 'Gone for good. I saw her sink from the Sea Pickle. The water was glowing green for a whole minute, then nothing.' },
        { who: 'pilot', text: 'From up top it looked like the whole bay sighed. Best strafing run of my life, too.' },
        { who: 'mechanic', text: "The Sea Pickle stays at Schoonmaker Point, for good. She's yours whenever you want her. Not a scratch on her. Well, a few." },
        { who: 'coach', text: 'The kids want to go back to Muir Beach now. This time, just for the tide pools!' },
        { who: 'scientist', text: 'The water tests are clean. No goo, no glow. Just sea water, and some very confused crabs.' },
        { text: "Tonight, the people of Sausalito are floating lanterns across the bay, to say thank you. Look for them after dark." },
        { text: "And I've had the Golden Pickle's plaque redone. Two adventures now. The bay is safe, thanks to you!" },
      ];
    case 'pilot:sea':
      return say("Dr. Patel's looking for you at the library. Something about that goo!", "Funny thing: I keep seeing green lights out on the coast at night.");
    default:
      return null;
  }
}

/** Small talk, by person, for when the story doesn't need them. */
function idleLines(id: CharacterId, step: StepId, c: DialogueContext): Line[] {
  void c;
  // The second act has its own small talk; after the first, the town's at peace.
  if (inActTwo(step)) return actTwoIdle(id, step, c.name);
  const after = actOneOver(step);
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
      return say('Need a repair? Drive onto any garage pad in town and stop.', 'Want a challenge? Drive into one of the green arches around town and press E to race the clock for a medal.');
    case 'coach':
      if (after) return say(`Recess is back on, thanks to you, ${name}!`);
      if (step === 'meet' || step === 'scout' || step === 'report') return say('Hi there! The kids say they heard groaning from the hills last night. Spooky.');
      // The kids' clue (specs/22-story.md#the-mystery).
      if (step === 'samples' || step === 'gear' || step === 'source')
        return say('The kids keep talking about the night of the big storm. They saw a green glow, way up on Mt. Tam!', 'Tell Ranger Kai about it. He knows that mountain better than anyone.');
      return say('The school is safe now. You were amazing out there!');
    case 'ranger':
      if (after) return say(`The mountain is quiet again, ${name}. Want to race up the grade? The pickup's all yours.`);
      return say('The Old Railroad Grade climbs all the way up Mt. Tamalpais. Try the muddy time trial in my pickup!');
    case 'pilot':
      if (after) return say('I flew over the mountain this morning. No more nest! Take a plane up and see for yourself.');
      if (step === 'nest') return say("I'm keeping an eye on the mountain from the air. I'll radio you what I see up the grade!");
      if (step === 'source') return say("Kai asked me to fly over the mountain once you're heading up the grade. I'll be your eyes in the sky!");
      return say(`Hi, I'm Frank Fontaine. Want to fly, ${name}? Hop in a plane, throttle up and pull back on the mouse!`);
  }
}

/** Small talk in the second act (specs/49-the-tide-things.md): everyone's thinking about the sea. */
function actTwoIdle(id: CharacterId, step: StepId, name: string): Line[] {
  const watching = step === 'glow';
  const beach = step === 'pools';
  const bay = step === 'boat' || step === 'bay';
  // The finale won: gathered at the square, and after (specs/49-the-tide-things.md#homecoming).
  const done = step === 'homecoming' || step === 'over';
  switch (id) {
    case 'mayor':
      if (step === 'mother') return say(`${name}! Everyone's watching the bay tonight. Be careful out there!`);
      if (done) return say(`${name}! The lanterns on the bay are beautiful at night. Go and see them!`);
      return say(`${name}! The Golden Pickle is a big hit with the tourists. But Dr. Patel looks worried.`);
    case 'scientist':
      if (step === 'mother') return say('Pop her barnacles first! While they glow, nothing can hurt her.');
      if (done) return say('Not a drop of goo left in the whole bay. I checked twice. For science.');
      if (watching) return say('Frank knows the coast better than anyone. Fly with him and find those green lights!');
      return say('Green glowing eggs on a beach... I need to see those under the microscope. Carefully.');
    case 'mechanic':
      if (bay) return say('The Sea Pickle is waiting at Schoonmaker Point. Go get those rafts!', 'Need a repair? Drive onto any garage pad in town and stop.');
      if (step === 'dive') return say("Fort Baker, Horseshoe Cove. Bring a boat by and I'll hold her while you dive.");
      if (step === 'mother') return say('The Sea Pickle is gassed up and ready at Schoonmaker Point. Go get her!');
      if (done) return say('The Sea Pickle is all yours now. Take her out any time!', 'Need a repair? Drive onto any garage pad in town and stop.');
      return say("Heard there's trouble at sea. I've been thinking about boats. Big ones. With guns.", 'Need a repair? Drive onto any garage pad in town and stop.');
    case 'coach':
      if (beach) return say('Smash those eggs at Muir Beach! The kids drew me a map, but you know the way.');
      if (step === 'mother') return say("The kids are all at the shore with flashlights. Go get her, champ!");
      if (done) return say('Field trip to Muir Beach next week. For the tide pools, this time!');
      if (step === 'sea' || watching) return say("The kids are on a field trip to the beach tomorrow. I hope it's not a slimy one!");
      return say('The kids want to go back to Muir Beach. Not a chance, until the sea is safe!');
    case 'ranger':
      if (beach) return say(`Eggs on the beach? Pick me up in something with a free seat, ${name}. I'll ride shotgun!`);
      if (step === 'bay' || step === 'mother') return say(`Ready when you are, ${name}. Bring the Sea Pickle round and I'll hop in.`);
      if (done) return say(`The mountain's quiet and so is the bay, ${name}. Just how I like it.`);
      return say(`The mountain's quiet, ${name}. It's the coast I'm watching now.`);
    case 'pilot':
      if (watching) return say('Take any plane with a free seat and come get me!');
      if (beach) return say("Coach Sam's kids found something on Muir Beach, right where I saw the first glow.");
      if (step === 'sea') return say('Funny thing: I keep seeing green lights out on the coast at night.');
      if (step === 'mother') return say("I'll be up over her the whole time. Watch for my strafing runs!");
      if (done) return say('No more green lights on the coast. Just the lanterns on the bay. Lovely from up top.');
      return say("Muir Beach, Stinson, Bolinas... I'll be watching the coast every night now.");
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
  sea: 'scientist',
  glow: 'pilot',
  pools: 'coach',
  boat: 'mechanic',
  bay: null,
  dive: 'mechanic',
  mother: 'scientist',
  homecoming: 'mayor',
  over: null,
};
