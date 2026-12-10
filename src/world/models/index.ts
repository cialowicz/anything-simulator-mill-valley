// The game's code-built, low-poly model library: flat-shaded, vertex-colored, no textures.
export * from './types';
export { carModel, planeModel, vehicleModel, glass } from './vehicles';
export { eyePupil, eyeWhite, heroLook, officerLook, personModel, randomLook, seniorHair, soleOf } from './people';
export { treeFarModel, treeModel, treeParts, treeKinds, type TreeKind, type TreeParts } from './nature';
export { propColliders, propGround, propModel, propKinds, signalLamp, signalLamps, type PropKind } from './props';
export { hoopRim, parkColliders, parkKinds, parkModel, type ParkCollider, type ParkKind } from './park';
export { animalHip, animalKinds, animalModel, dogKinds, type AnimalKind, type AnimalLeg, type AnimalModel, type AnimalPart } from './animals';
export { bikeModel, type BikeModel } from './bikes';
export { binocularsModel, weaponGrips, weaponModel } from './weapons';
export { capeWingsModel, clawModel, flameModel, suitClassicPaints, suitHeights, suitPaintColors, suitPaintChoices, suitPaintLabels, suitPaintNames, suitPaints, suitRewardPaints, type SuitPaintName } from './suits';
export { camoColors } from './army';
export { clutchGlow, clutchModel, monsterLook, nestCore, nestGlow, nestModel, nestOpenModel, podGlow, podModel, scuttlerModel, slimeModel, swimmerModel, tideMotherGlow, tideMotherModel } from './monsters';
export { seaModel } from './sealife';
export { carParts } from './parts';
export { boatModel } from './boats';
