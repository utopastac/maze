import {
  DoubleSide,
  MeshBasicMaterial,
  MeshToonMaterial,
  type CanvasTexture,
  type Material,
  type Texture,
} from "three";
import type { Piece, PieceKind } from "../core/layout.ts";
import { SWITCH_COLOR_COUNT, WARP_COLOR_COUNT } from "../core/maze.ts";
import type { FloorThemeId } from "../core/theme.ts";
import {
  gateSignMaterial,
  glow,
  makeCrumbleMat,
  makeGateTopTexture,
  makeSpecialTileMat,
  makeSwitchTileMat,
  ramp,
  token,
  toon,
} from "./boardMaterials.ts";
import { makeThemeSurfaces, type ThemeSurfaces } from "./themeMaterials.ts";
import {
  makeFailFloorMat,
  makeFloorMats,
  type AnimalMats,
  type TreeMats,
  type WinSceneKind,
} from "./winGalleryKit.ts";

export const WARP_GATE_R = 0.3;
export const WARP_GATE_H = 0.58;
export const WARP_GATE_ALPHA = 0.38;
export const SWITCH_CUBE = 0.48;
export const SWITCH_CUBE_ALPHA = 0.45;
export const EXIT_GATE_R = 0.34;
export const EXIT_GATE_H = 0.58;
export const EXIT_GATE_ALPHA = 0.4;

export interface WorldMaterials {
  materials: Record<PieceKind, MeshToonMaterial>;
  themeSurfaces: Map<FloorThemeId, ThemeSurfaces>;
  goalLightColor: string;
  goalRingMat: MeshToonMaterial;
  startRingMat: MeshToonMaterial;
  groundMats: Record<string, MeshToonMaterial>;
  floorMats: Record<WinSceneKind, MeshToonMaterial>;
  failFloorMat: MeshToonMaterial;
  discoMats: MeshToonMaterial[];
  streamMat: MeshToonMaterial;
  streamDeepMat: MeshToonMaterial;
  oceanMat: MeshToonMaterial;
  oceanDeepMat: MeshToonMaterial;
  cactusMat: MeshToonMaterial;
  cactusLitMat: MeshToonMaterial;
  palmMat: MeshToonMaterial;
  palmLitMat: MeshToonMaterial;
  treeMats: TreeMats;
  flowerMats: MeshToonMaterial[];
  animalMats: AnimalMats;
  warpMats: MeshToonMaterial[];
  warpGateMats: MeshToonMaterial[];
  exitGateMat: MeshToonMaterial;
  switchCubeMats: MeshToonMaterial[];
  switchFloorMats: MeshToonMaterial[];
  gateMarkMat: MeshToonMaterial;
  gateAllowMat: MeshBasicMaterial;
  gateDenyMat: MeshBasicMaterial;
  gateOkWallMat: MeshToonMaterial;
  gateNoWallMat: MeshToonMaterial;
  gateEdgeWallMat: MeshToonMaterial;
  gateTopTextures: Record<NonNullable<Piece["oneWay"]>, CanvasTexture>;
  starFlashColors: string[];
}

export function createWorldMaterials(): WorldMaterials {
  const materials: Record<PieceKind, MeshToonMaterial> = {
    floor: toon(token("--maze-floor")),
    boost: makeSpecialTileMat("boost", "--maze-boost", 0.16),
    warp: makeSpecialTileMat("warp", "--maze-warp", 0.14),
    ice: makeSpecialTileMat("ice", "--maze-ice-mark", 0.1),
    crumble: makeCrumbleMat(),
    block: toon(token("--maze-block")),
    switch: makeSwitchTileMat(0),
    start: toon(token("--maze-start")),
    goal: makeSpecialTileMat("goal", "--maze-goal", 0.55),
    wall: toon(token("--maze-wall")),
    grout: toon(token("--maze-grout")),
    frame: toon(token("--maze-frame")),
    pit: toon(token("--maze-pit")),
    void: toon(token("--maze-pit")),
    lip: toon(token("--maze-lip"), token("--maze-lip"), 0.9),
    hatch: toon(token("--maze-hatch"), token("--maze-hatch"), 0.85),
    exit: toon(token("--maze-goal"), token("--maze-goal"), 0.9),
    roof: toon(token("--maze-roof")),
  };
  materials.pit.side = DoubleSide;
  materials.goal.transparent = true;
  materials.goal.opacity = 0.38;
  materials.goal.depthWrite = false;
  materials.goal.toneMapped = false;
  materials.goal.side = DoubleSide;
  materials.lip.toneMapped = false;
  materials.hatch.toneMapped = false;
  materials.exit.toneMapped = false;
  const themeSurfaces = makeThemeSurfaces(ramp);

  const goalLightColor = token("--maze-goal");
  const goalRingMat = glow(goalLightColor);
  goalRingMat.emissiveIntensity = 0.85;
  const groundMats: Record<string, MeshToonMaterial> = {
    grass: toon(token("--maze-grass")),
    grassDark: toon(token("--maze-grass-dark")),
    sand: toon(token("--maze-sand")),
    sandDark: toon(token("--maze-sand-dark")),
    snow: toon(token("--maze-snow")),
    snowShade: toon(token("--maze-snow-shade")),
    dune: toon(token("--maze-dune")),
    duneDark: toon(token("--maze-dune-dark")),
    lavender: toon(token("--maze-lavender")),
    lavenderDark: toon(token("--maze-lavender-dark")),
    seabed: toon(token("--maze-seabed")),
    seabedDark: toon(token("--maze-seabed-dark")),
    seabedLit: toon(token("--maze-seabed-lit")),
    seabedSand: toon(token("--maze-seabed-sand")),
    pavement: toon(token("--maze-pavement")),
    pavementDark: toon(token("--maze-pavement-dark")),
    cobble: toon(token("--maze-cobble")),
    cobbleDark: toon(token("--maze-cobble-dark")),
    coral: toon(token("--maze-coral")),
    coralLit: toon(token("--maze-coral-lit")),
    anemone: toon(token("--maze-anemone")),
    seaweed: toon(token("--maze-seaweed")),
    building: toon(token("--maze-building")),
    buildingLit: toon(token("--maze-building-lit")),
    buildingBrick: toon(token("--maze-building-brick")),
    buildingBrickOld: toon(token("--maze-building-brick-old")),
    buildingGlass: toon(token("--maze-building-glass")),
    awning: toon(token("--maze-awning")),
    lamp: glow(token("--maze-lamp")),
    window: glow(token("--maze-window")),
    roof: toon(token("--maze-roof")),
    plaster: toon(token("--maze-plaster")),
    wreck: toon(token("--maze-wreck")),
    wreckDark: toon(token("--maze-wreck-dark")),
    fire: glow(token("--maze-fire")),
    fireCore: glow(token("--maze-fire-core")),
    ember: toon(token("--maze-ember")),
    moonDust: toon(token("--maze-moon-dust")),
    moonDustDark: toon(token("--maze-moon-dust-dark")),
    moonRock: toon(token("--maze-moon-rock")),
    venusGround: toon(token("--maze-venus-ground")),
    venusGroundDark: toon(token("--maze-venus-ground-dark")),
    venusRock: toon(token("--maze-venus-rock")),
    sulfur: toon(token("--maze-sulfur")),
    sulfurGlow: glow(token("--maze-sulfur-glow")),
    moss: toon(token("--maze-moss")),
    mossLit: toon(token("--maze-moss-lit")),
    mushroom: toon(token("--maze-mushroom")),
    mushroomCap: toon(token("--maze-mushroom-cap")),
    mushroomSpot: toon(token("--maze-mushroom-spot")),
    canopy: toon(token("--maze-canopy")),
    canopyLit: toon(token("--maze-canopy-lit")),
    canopyBright: toon(token("--maze-canopy-bright")),
    vine: toon(token("--maze-vine")),
    bromeliad: toon(token("--maze-bromeliad")),
    orchid: toon(token("--maze-orchid")),
    spaceDark: toon(token("--maze-space-dark")),
    discoFloor: toon(token("--maze-disco-floor")),
    discoFloorDark: toon(token("--maze-disco-floor-dark")),
    winNeon: toon(token("--maze-win-neon"), token("--maze-win-neon"), 0.35),
    failNeon: toon(token("--maze-fail-neon"), token("--maze-fail-neon"), 0.28),
    failGround: toon(token("--maze-fail-ground")),
    failGroundDark: toon(token("--maze-fail-ground-dark")),
    failCrack: toon(token("--maze-fail-crack")),
  };
  const failFloorMat = makeFailFloorMat();
  const discoMats = Array.from({ length: 8 }, (_, index) => glow(token(`--maze-disco-${index}`)));
  for (const mat of discoMats) mat.emissiveIntensity = 0.95;
  groundMats.window.emissiveIntensity = 0.7;
  groundMats.lamp.emissiveIntensity = 0.85;
  groundMats.fire.emissiveIntensity = 0.95;
  groundMats.fireCore.emissiveIntensity = 1.1;
  groundMats.sulfurGlow.emissiveIntensity = 0.85;
  const streamMat = toon(token("--maze-stream"), token("--maze-stream"), 0.2);
  const streamDeepMat = toon(token("--maze-stream-deep"), token("--maze-stream"), 0.12);
  const oceanMat = toon(token("--maze-ocean"), token("--maze-ocean"), 0.18);
  const oceanDeepMat = toon(token("--maze-ocean-deep"), token("--maze-stream"), 0.1);
  const cactusMat = toon(token("--maze-cactus"));
  const cactusLitMat = toon(token("--maze-cactus-lit"));
  const palmMat = toon(token("--maze-palm"));
  const palmLitMat = toon(token("--maze-palm-lit"));
  const treeMats: TreeMats = {
    trunk: toon(token("--maze-trunk")),
    trunkPale: toon(token("--maze-trunk-pale")),
    leaf: toon(token("--maze-leaf")),
    leafLit: toon(token("--maze-leaf-lit")),
    pine: toon(token("--maze-pine")),
    pineLit: toon(token("--maze-pine-lit")),
    autumn: toon(token("--maze-autumn")),
    autumnLit: toon(token("--maze-autumn-lit")),
  };
  const flowerMats = [
    glow(token("--maze-flower-0")),
    glow(token("--maze-flower-1")),
    glow(token("--maze-flower-2")),
    glow(token("--maze-flower-3")),
  ];
  for (const mat of flowerMats) mat.emissiveIntensity = 0.45;
  const animalMats: AnimalMats = {
    cow: toon(token("--maze-cow")),
    cowSpot: toon(token("--maze-cow-spot")),
    sheep: toon(token("--maze-sheep")),
    sheepFace: toon(token("--maze-sheep-face")),
    dog: toon(token("--maze-dog")),
    dogEar: toon(token("--maze-dog-ear")),
    horse: toon(token("--maze-horse")),
    horseMane: toon(token("--maze-horse-mane")),
    crab: toon(token("--maze-crab")),
    seagull: toon(token("--maze-seagull")),
    seagullWing: toon(token("--maze-seagull-wing")),
    turtle: toon(token("--maze-turtle")),
    turtleShell: toon(token("--maze-turtle-shell")),
    seal: toon(token("--maze-seal")),
    penguin: toon(token("--maze-penguin")),
    penguinBelly: toon(token("--maze-penguin-belly")),
    bear: toon(token("--maze-bear")),
    fox: toon(token("--maze-fox")),
    foxTip: toon(token("--maze-fox-tip")),
    hare: toon(token("--maze-hare")),
    camel: toon(token("--maze-camel")),
    giraffe: toon(token("--maze-giraffe")),
    giraffeSpot: toon(token("--maze-giraffe-spot")),
    elephant: toon(token("--maze-elephant")),
    elephantEar: toon(token("--maze-elephant-ear")),
    elephantTusk: toon(token("--maze-elephant-tusk")),
    lizard: toon(token("--maze-lizard")),
    snake: toon(token("--maze-snake")),
    scorpion: toon(token("--maze-scorpion")),
    chicken: toon(token("--maze-chicken")),
    chickenComb: toon(token("--maze-chicken-comb")),
    pig: toon(token("--maze-pig")),
    goat: toon(token("--maze-goat")),
    rabbit: toon(token("--maze-rabbit")),
    deer: toon(token("--maze-deer")),
    owl: toon(token("--maze-owl")),
    raccoon: toon(token("--maze-raccoon")),
    fish: toon(token("--maze-fish")),
    fishFin: toon(token("--maze-fish-fin")),
    octopus: toon(token("--maze-octopus")),
    seahorse: toon(token("--maze-seahorse")),
    ray: toon(token("--maze-ray")),
    shark: toon(token("--maze-shark")),
    sharkBelly: toon(token("--maze-shark-belly")),
    whale: toon(token("--maze-whale")),
    whaleBelly: toon(token("--maze-whale-belly")),
    jelly: toon(token("--maze-jelly"), token("--maze-jelly-glow"), 0.35),
    jellyGlow: glow(token("--maze-jelly-glow")),
    pigeon: toon(token("--maze-pigeon")),
    cat: toon(token("--maze-cat")),
    rat: toon(token("--maze-rat")),
    parrot: toon(token("--maze-parrot")),
    parrotWing: toon(token("--maze-parrot-wing")),
    parrotTail: toon(token("--maze-parrot-tail")),
    frog: toon(token("--maze-frog")),
    frogBelly: toon(token("--maze-frog-belly")),
    toucan: toon(token("--maze-toucan")),
    toucanBeak: toon(token("--maze-toucan-beak")),
    toucanChest: toon(token("--maze-toucan-chest")),
    monkey: toon(token("--maze-monkey")),
    monkeyFace: toon(token("--maze-monkey-face")),
  };
  animalMats.jellyGlow.emissiveIntensity = 0.7;
  const floorMats = makeFloorMats();
  const startRingMat = glow(token("--maze-start-mark"));
  startRingMat.emissiveIntensity = 0.28;
  const warpMats = Array.from({ length: WARP_COLOR_COUNT }, (_, index) => glow(token(`--maze-warp-${index}`)));
  const warpGateMats = Array.from({ length: WARP_COLOR_COUNT }, (_, index) => {
    const mat = glow(token(`--maze-warp-${index}`));
    mat.transparent = true;
    mat.opacity = WARP_GATE_ALPHA;
    mat.depthWrite = false;
    return mat;
  });
  const exitGateMat = glow(token("--maze-goal"));
  exitGateMat.transparent = true;
  exitGateMat.opacity = EXIT_GATE_ALPHA;
  exitGateMat.depthWrite = false;
  const switchCubeMats = Array.from({ length: SWITCH_COLOR_COUNT }, (_, index) => {
    const mat = glow(token(`--maze-switch-${index}`));
    mat.transparent = true;
    mat.opacity = SWITCH_CUBE_ALPHA;
    mat.depthWrite = false;
    return mat;
  });
  const switchFloorMats = Array.from({ length: SWITCH_COLOR_COUNT }, (_, index) =>
    makeSwitchTileMat(index as 0 | 1 | 2 | 3 | 4 | 5),
  );
  const gateMarkMat = glow(token("--maze-gate"));
  gateMarkMat.emissiveIntensity = 0.7;
  const gateAllowMat = gateSignMaterial(token("--maze-gate-ok"), "ok");
  const gateDenyMat = gateSignMaterial(token("--maze-gate-no"), "no");
  const gateOkWallMat = toon(token("--maze-gate-ok"), token("--maze-gate-ok"), 0.35);
  const gateNoWallMat = toon(token("--maze-gate-no"), token("--maze-gate-no"), 0.35);
  const gateEdgeWallMat = toon(token("--maze-gate"), token("--maze-gate"), 0.2);
  const gateTopTextures: Record<NonNullable<Piece["oneWay"]>, CanvasTexture> = {
    e: makeGateTopTexture("e"),
    w: makeGateTopTexture("w"),
    n: makeGateTopTexture("n"),
    s: makeGateTopTexture("s"),
  };
  const starFlashColors = [
    token("--sky-rainbow-0"),
    token("--sky-rainbow-1"),
    token("--sky-rainbow-2"),
    token("--sky-rainbow-3"),
    token("--sky-rainbow-4"),
    token("--sky-rainbow-5"),
    token("--sky-rainbow-6"),
    "#ffffff",
  ];

  return {
    materials,
    themeSurfaces,
    goalLightColor,
    goalRingMat,
    startRingMat,
    groundMats,
    floorMats,
    failFloorMat,
    discoMats,
    streamMat,
    streamDeepMat,
    oceanMat,
    oceanDeepMat,
    cactusMat,
    cactusLitMat,
    palmMat,
    palmLitMat,
    treeMats,
    flowerMats,
    animalMats,
    warpMats,
    warpGateMats,
    exitGateMat,
    switchCubeMats,
    switchFloorMats,
    gateMarkMat,
    gateAllowMat,
    gateDenyMat,
    gateOkWallMat,
    gateNoWallMat,
    gateEdgeWallMat,
    gateTopTextures,
    starFlashColors,
  };
}

export function collectWorldToonTextures(mats: WorldMaterials): Texture[] {
  const out: Texture[] = [];
  const take = (mat: Material | Material[] | undefined): void => {
    if (!mat) return;
    const list = Array.isArray(mat) ? mat : [mat];
    for (const item of list) {
      if (!(item instanceof MeshToonMaterial)) continue;
      if (item.map) out.push(item.map);
    }
  };
  for (const mat of Object.values(mats.materials)) take(mat);
  for (const mat of Object.values(mats.groundMats)) take(mat);
  for (const mat of Object.values(mats.floorMats)) take(mat);
  take(mats.failFloorMat);
  for (const surfaces of mats.themeSurfaces.values()) {
    take(surfaces.floor);
    take(surfaces.wall);
    take(surfaces.start);
  }
  take(mats.materials.crumble);
  return out;
}
