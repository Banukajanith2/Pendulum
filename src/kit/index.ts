/**
 * The procedural kit. Every piece is a pure function of its options (including `seed`)
 * that returns one merged BufferGeometry with position, normal and color attributes,
 * vertex-color AO baked in. Use the shared world material (vertexColors + flatShading).
 *
 * Use a piece by:
 *  - merging into a depth band:   bandBuilder.addColored(piece, { x, y, z, rz })
 *  - instancing repeated copies:  instanced(piece, material, placements)
 */
export { GeoBuilder, barMatrix, insideOut, mixHex, placeMatrix, type AO, type Place } from './builder';
export { instanced } from './instancing';
export { girder, type GirderOptions } from './girder';
export { truss, type TrussOptions, type TrussPattern } from './truss';
export { catwalk, type CatwalkOptions } from './catwalk';
export { pipeRun, type PipeOptions } from './pipe';
export { valveWheel, type ValveOptions } from './valve';
export { sluiceGate, type SluiceOptions } from './sluice';
export { gear, type GearOptions } from './gear';
export { ladder, type LadderOptions } from './ladder';
export { rockWall, boulder, type RockWallOptions, type BoulderOptions } from './rock';
export { cable, chain, figureStandIn } from './extras';
