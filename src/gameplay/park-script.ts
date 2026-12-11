// What Mesozoic Mountain's people say (specs/45-mesozoic-mountain.md#the-people). Our own
// characters and words. Each scene is a short exchange; whoever isn't there skips their line.

export type Speaker = 'founder' | 'scientist' | 'hiker' | 'officer';

export const cast: Record<Speaker, { name: string; color: string }> = {
  founder: { name: 'Mr. Pemberton', color: '#ffd166' },
  scientist: { name: 'Dr. Vance', color: '#9be08a' },
  hiker: { name: 'Jamie', color: '#ffab6e' },
  officer: { name: 'Officer Brooks', color: '#8fd0ff' },
};

export interface Line {
  who: Speaker;
  text: string;
}

export interface Scene {
  lines: Line[];
  /** Cuts in over whatever is being said. */
  urgent?: boolean;
  /** Says what to do next: never dropped for urgent news. */
  keep?: boolean;
  /** Seconds before it may play again; once otherwise. */
  again?: number;
}

const founder = (text: string): Line => ({ who: 'founder', text });
const scientist = (text: string): Line => ({ who: 'scientist', text });
const hiker = (text: string): Line => ({ who: 'hiker', text });
const officer = (text: string): Line => ({ who: 'officer', text });

export const scenes = {
  greet: { again: 90, lines: [founder('Welcome! Welcome! Step up to the map board and press E for the grand tour.')] },
  welcome: {
    keep: true,
    lines: [
      founder('Welcome to Mesozoic Mountain! I’m Aldous Pemberton, and all of this is mine.'),
      founder('Real dinosaurs on a real island. And let me tell you, we spared no expense!'),
      scientist('Paleontology is my field. Lately, so is how things go wrong. I’m coming with you.'),
      founder('Ha! The doctor worries. And tonight is our very first night tour! Watch the lamps.'),
      founder('Take a tour car. First stop: Triceratops Flats!'),
    ],
  },
  setOff: { lines: [scientist('Seatbelt. Around animals that weigh more than this car, I like seatbelts.')] },
  gate: { lines: [founder('Through the gate we go! That gate cost more than my house. My second house.')] },
  hollow: {
    lines: [
      founder('And there: Parasaur Hollow! Look at them!'),
      scientist('Oh. Oh, look at that. That crest is a horn. They’re talking to each other.'),
      hiker('They sound like a school band warming up.'),
    ],
  },
  ankylosaur: {
    lines: [
      founder('Coming up: Ankylosaur Glen! A living tank with a club for a tail.'),
      scientist('I see a very nice sign. I see no ankylosaurus.'),
      founder('She’s shy.'),
    ],
  },
  iguanodon: {
    lines: [
      founder('Iguanodon Grove! Thumb spikes like daggers!'),
      scientist('Also empty. Does this park actually have dinosaurs?'),
      founder('Of course it does! Some of them are simply napping. Very expensive napping.'),
    ],
  },
  paddockRex: { lines: [founder('Somewhere in there is our star: the Tyrannosaurus rex!'), scientist('Somewhere. That’s the word I don’t like.')] },
  paddockRaptor: { lines: [founder('The Raptor Pen. Clever little things.'), scientist('Keep your windows up. Clever is the problem.')] },
  ptero: { lines: [scientist('Look up: a pteranodon. Not technically a dinosaur. Don’t tell the brochure.')] },
  chat1: { lines: [founder('Every lamp you see along this road: imported. Every single one.')] },
  chat2: { lines: [scientist('Twenty years digging up bones. Not once did I worry a bone was hungry.')] },
  chat3: { lines: [founder('Ten thousand volts in every fence. Twelve on the T. rex side.'), scientist('All of that off one generator?'), founder('A very, very good generator.')] },
  chat4: { lines: [scientist('Big systems don’t fail one piece at a time. They fail all at once. Just saying.')] },
  chat5: { lines: [founder('We have the finest computers money can buy. Could buy. Last spring.')] },
  chat6: { lines: [scientist('Have you noticed the road runs right past every pen? Great views. Terrible idea.')] },
  chat7: { lines: [hiker('Is the souvenir shop open? I’d like a hat that says I survived.'), scientist('Don’t buy it early.')] },
  chat8: { lines: [officer('Stay in the car between stops. That’s the one rule nobody ever follows.')] },
  trikeStop: {
    lines: [
      founder('Triceratops Flats! Three horns and a frill. Don’t crowd them; they hate surprises.'),
      scientist('Look at the size of that frill. I’m not crying. It’s the wind.'),
    ],
  },
  brachioStop: {
    lines: [
      founder('Brachiosaur Valley, our gentle giants! At the fence, press E to offer them lunch.'),
      scientist('Twelve meters tall. They move like slow buildings.'),
    ],
  },
  stegoStop: { lines: [founder('Stegosaur Ridge! Those plates are for... well, they’re very handsome...')] },
  // After a stop, where to next: one of those not yet seen, whatever order you take them in (park-banter.ts).
  nextTrike: { lines: [founder('Next stop: Triceratops Flats! Just follow the arrows on the road.')] },
  nextBrachio: { lines: [founder('Next stop: Brachiosaur Valley! Just follow the arrows on the road.')] },
  nextStego: { lines: [founder('Next stop: Stegosaur Ridge! Just follow the arrows on the road.')] },
  lastTrike: { lines: [founder('Last stop after this: Triceratops Flats! Follow the arrows!')] },
  lastBrachio: { lines: [founder('Last stop after this: Brachiosaur Valley! Follow the arrows!')] },
  lastStego: { lines: [founder('Last stop after this: Stegosaur Ridge! Follow the arrows!')] },
  brachio: { lines: [scientist('Hello, gorgeous. Don’t mind us.')] },
  pairSpot: {
    again: 90,
    lines: [
      officer('Hey! Over here! Park security. My truck died, and I found this hiker past the staff gate.'),
      hiker('I was looking for the Ayala Cove trail. I found the Cretaceous.'),
    ],
  },
  pairJoin: {
    keep: true,
    lines: [
      officer('We’ll stick with you. I’ve got the tranquilizer rifle: stay behind me if anything gets close.'),
      hiker('I call the middle seat. No windows.'),
    ],
  },
  pairHome: { lines: [officer('Safe at the landing. Nice work, ranger.'), hiker('I am never leaving a parking lot again.')] },
  gather1: {
    lines: [
      scientist('Is it just me, or is the sky getting darker?'),
      founder('A little weather! Nothing our systems can’t handle.'),
      officer('That’s coming in fast off the Pacific.'),
      hiker('My phone says “severe storm”. Now it says nothing.'),
    ],
  },
  gather2: {
    lines: [
      scientist('Feel that? The pressure’s dropping. The animals feel it too. Listen to them.'),
      hiker('Can we go back? I vote we go back.'),
      founder('Back? There’s still one more stop!'),
    ],
  },
  // The bolt takes the power, and the lamps die (specs/45-mesozoic-mountain.md#the-power-cut).
  blackout: {
    urgent: true,
    lines: [
      founder('...that’s odd. The lights just... hold on...'),
      scientist('That bolt hit the line. The power’s out. So are the fences.'),
      hiker('So everything that was in is now...'),
      scientist('Not in. Yes.'),
    ],
  },
  // Then, the way to fix it: the drive to the fort.
  crossingGo: {
    keep: true,
    lines: [
      officer('The backup generator’s at Fort McDowell. Drive. Now.'),
      scientist('Fort McDowell. Back in the car, and don’t stop for anything.'),
      founder('(crackle) ...generator... Fort McDowell... (static)'),
    ],
  },
  crossing1: { lines: [scientist('Notice how quiet it is? Things go quiet when something big is hunting.')] },
  crossing2: { lines: [hiker('Is... is the thunder walking?')] },
  crossing3: { lines: [officer('Keep your speed up. Don’t stop for anything.')] },
  crossing4: { lines: [scientist('I would love to be wrong about all this. I almost never am. It’s very annoying.')] },
  // Seen in the lightning on the crossing (specs/45-mesozoic-mountain.md#sightings).
  sight1: {
    urgent: true,
    lines: [hiker('WHAT WAS THAT?!'), scientist('In the flash. Out in the trees. Tell me you saw that.'), officer('Eyes on the road. Keep driving.')],
  },
  // Standing in the road at the fork (specs/45-mesozoic-mountain.md#the-fork).
  sight2: {
    urgent: true,
    lines: [
      hiker('LEFT! In the road! It’s right there!'),
      officer('Go right! RIGHT! That road gets to the fort too!'),
      scientist('Don’t stop. Don’t look at it. Just... gently... bear right.'),
      hiker('It’s watching us go.'),
    ],
  },
  // At the fort, before the raptors come (specs/45-mesozoic-mountain.md#at-the-generator).
  deer: {
    lines: [officer('Hold up. Deer. What’s left of them.'), scientist('Slashed, not bitten. Several animals, working together.'), hiker('How long ago?'), scientist('...Not long.')],
  },
  shapes: {
    urgent: true,
    keep: true,
    lines: [hiker('By the trees! In the flash!'), scientist('Raptors. Three of them, just standing there. Watching us.'), officer('They know we’re here. Get that generator going, fast.')],
  },
  // The escape (specs/45-mesozoic-mountain.md#the-chase).
  escape: {
    keep: true,
    lines: [
      scientist('Power’s on, fences are live. Now get us out of here: back to a car, and down to the landing.'),
      officer('Move! Before those raptors wake up.'),
    ],
  },
  chaseStart: {
    urgent: true,
    lines: [scientist('Footsteps. Big ones. Behind us.'), officer('T. REX! FLOOR IT!'), hiker('GO GO GO GO GO!'), scientist('Go! Don’t look, just drive!')],
  },
  chaseMid: { urgent: true, lines: [scientist('It’s matching our speed! Don’t brake!'), hiker('WHY is it so fast?!'), officer('Hold it steady, I’ve got a shot!')] },
  ram: { urgent: true, again: 9, lines: [hiker('It bit the bumper!'), scientist('Don’t stop! Keep moving!')] },
  lost: {
    urgent: true,
    lines: [
      scientist('The tree! It stopped at the tree!'),
      hiker('Did we lose it? Tell me we lost it.'),
      scientist('Listen... It’s still out there. Keep going.'),
    ],
  },
  burst: {
    urgent: true,
    lines: [officer('IT’S BACK! RIGHT BEHIND US!'), hiker('NO NO NO NO NO!'), scientist('The landing! Make for the lights!')],
  },
  // It leaves the car for a parasaurolophus by the hollow (specs/45-mesozoic-mountain.md#the-chase).
  kill: {
    urgent: true,
    lines: [
      hiker('It’s- it went for the parasaur! Behind us!'),
      officer('Better it than us. Don’t slow down!'),
      scientist('Don’t look back. The landing. Go.'),
    ],
  },
  // At the landing, talking it over while it feeds; then it comes to the gate.
  landingTalk: {
    keep: true,
    lines: [
      hiker('Is it... is it still eating?'),
      scientist('It traded us for an easier meal. We were never the only thing on the menu tonight.'),
      officer('Will it come down here?'),
      scientist('The landing’s lit up again. Big predators keep to the dark.'),
      founder('(crackle) ...every light at the cove is on. You’re safe there. I think.'),
    ],
  },
  gateLights: {
    urgent: true,
    lines: [
      hiker('THERE! At the gate!'),
      scientist('It won’t come in. Not into the lights.'),
      officer('Then let’s not give it a reason to change its mind.'),
    ],
  },
  // Walking up to a helicopter in the storm (specs/45-mesozoic-mountain.md#the-people).
  heli: {
    again: 120,
    lines: [
      hiker('Wait, a helicopter! We could just fly out!'),
      officer('In this? You can’t see eighty meters, and the wind would put us in the bay.'),
      scientist('Lightning, a gale and no visibility. Flying tonight is madness. We drive.'),
    ],
  },
  // It stops short at the gate (specs/45-mesozoic-mountain.md#the-chase).
  chaseEnd: {
    lines: [
      scientist('It’s stopping at the gate... It won’t come into the lights!'),
      hiker('I am never hiking again.'),
      founder('(crackle) Did you see her? Magnificent, isn’t she!'),
    ],
  },
  generator: {
    keep: true,
    lines: [
      scientist('There’s the generator. Dry, I’d bet. There’s a fuel can by the ranger hut.'),
      scientist('Get out, walk up to the can and press E. Follow the blinking red lamp.'),
      officer('I’ll watch your back.'),
    ],
  },
  fuel: { lines: [scientist('Got it. Back to the generator, and press E to fill it.')] },
  fill: {
    keep: true,
    urgent: true,
    lines: [
      scientist('...did you hear that? Two of them, calling back and forth. Raptor scouts.'),
      officer('Work fast. I’ll keep them off you.'),
      scientist('They hunt as a team: they ring you, and the one you’re not watching strikes.'),
      scientist('Keep moving between presses. Prime it twice, then the three breakers.'),
    ],
  },
  primed: {
    keep: true,
    urgent: true,
    lines: [
      scientist('Primed. Now the three breakers... wait. Listen.'),
      scientist('Those were the scouts. That’s the rest of the pack.'),
      officer('Behind me! Make those breakers quick!'),
    ],
  },
  breaker1: { lines: [hiker('The road lamps! They’re back!')] },
  breaker2: { lines: [scientist('Exhibit lights. One more breaker.')] },
  roundup: {
    keep: true,
    lines: [
      founder('...hello? HELLO? The lights! I told you: no expense spared!'),
      scientist('You spared the expense of a backup generator.'),
      scientist('The strays won’t go back on their own, but they’ll follow a flare. There’s a box in every car.'),
      scientist('Get to the fence of a stray’s own pen, where the red lamp blinks, and press E to throw one over.'),
      officer('Near the T. rex, stay in the car. Throw it out of the window.'),
    ],
  },
  flare: { again: 6, lines: [scientist('Look at that, straight after the flare. Like an enormous cat.')] },
  radio: { keep: true, lines: [founder('Wonderful! Now, the radio mast on the summit. We must call the mainland.')] },
  camp: { keep: true, lines: [scientist('Mast’s up. Help comes at dawn. The hut at Camp Reynolds is solid. Sit tight.')] },
  dawn: {
    keep: true,
    lines: [
      founder('Magnificent! The Apache at Point Blunt is yours. Spared no expense on that one either.'),
      scientist('Sunrise. I have never been so glad to see one.'),
      scientist('Next time, spare some expense for the fences.'),
      hiker('Can we go home now? Please?'),
      officer('Good work out there.'),
    ],
  },
  rexStill: { again: 45, urgent: true, lines: [scientist('Don’t. Move. It sees movement.')] },
  raptors: {
    again: 40,
    urgent: true,
    lines: [officer('Raptors! Stay close!'), scientist('Don’t just run, they love that. Get to the car, a hut or a tower.')],
  },
  hurt: { again: 18, urgent: true, lines: [officer('Get up, get up! I’ve got them!'), scientist('Up! Get to cover!')] },
  idle1: { lines: [hiker('Is it normal that my knees won’t stop?')] },
  idle2: { lines: [officer('I signed up to check tickets. Tickets.')] },
  idle3: { lines: [scientist('Every animal here is perfectly built for an island. We are not.')] },
  idle4: { lines: [hiker('Do raptors open doors? Asking for no reason.'), officer('Don’t ask that.')] },
  idle5: { lines: [scientist('If we get out of this, I’m writing a very long, very smug paper.')] },
  idle6: { lines: [officer('Stick together and we’ll be fine.'), hiker('Is that a promise?'), officer('It’s a plan.')] },
} satisfies Record<string, Scene>;

export type SceneId = keyof typeof scenes;
