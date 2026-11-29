// A made-up park on flat ground, for tests of the dinosaurs and the story.
import { fenceSegments, type MesozoicPark, type Paddock } from '../../src/world/mesozoic';

export const testPaddocks: Paddock[] = [
  { name: 'Brachiosaur Valley', x: 10880, z: 5360, radius: 115 },
  { name: 'Triceratops Flats', x: 9660, z: 5340, radius: 95 },
  { name: 'Stegosaur Ridge', x: 10820, z: 4940, radius: 85 },
  { name: 'Rex Paddock', x: 10080, z: 5160, radius: 100 },
  { name: 'Raptor Pen', x: 10020, z: 5520, radius: 60 },
  { name: 'Parasaur Hollow', x: 9940, z: 4640, radius: 26 },
];

const huts = [
  [9964, 4277],
  [11226, 4955],
  [10827, 5477],
  [9559, 5388],
  [10785, 4845],
  [10057, 5276],
  [10094, 5490],
  [9272, 5232],
].map(([x, z]) => ({ x, z, yaw: 0 }));

export const testPark: MesozoicPark = { gate: { x: 9961, z: 4401, yaw: 0 }, helipads: [], watchtowers: [], huts, paddocks: testPaddocks, fences: testPaddocks.map(fenceSegments) };
