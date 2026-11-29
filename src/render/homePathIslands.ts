import {
  BoxGeometry,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  RingGeometry,
  type MeshToonMaterial,
} from "three";
import { organicProps } from "./boardMaterials.ts";
import type { HomeTowerContext } from "./homeTower.ts";
import { addHomeTrapdoor } from "./homeTrapdoor.ts";
import { voxel } from "./winGalleryKit.ts";

export type HomePathIslandInfo = {
  x: number;
  z: number;
  radius: number;
};

function placeIsle(
  towerIslandSpan: number,
  angle: number,
  distMult: number,
  radiusMult: number,
): { x: number; z: number; radius: number; span: number } {
  const span = towerIslandSpan * 0.52;
  const dist = towerIslandSpan * distMult;
  return {
    x: Math.sin(angle) * dist,
    z: Math.cos(angle) * dist,
    radius: span * radiusMult,
    span,
  };
}

function addRoundPad(
  parent: Group,
  radius: number,
  top: MeshToonMaterial,
  shelf: MeshToonMaterial,
  tide: MeshToonMaterial,
): void {
  const segments = 26;
  const shelfMesh = new Mesh(
    new CylinderGeometry(radius * 1.1, radius * 1.2, 0.36, segments),
    shelf,
  );
  shelfMesh.position.y = -0.26;
  shelfMesh.castShadow = organicProps;
  shelfMesh.receiveShadow = organicProps;

  const pad = new Mesh(
    new CylinderGeometry(radius, radius * 1.03, 0.3, segments),
    top,
  );
  pad.position.y = -0.08;
  pad.castShadow = organicProps;
  pad.receiveShadow = organicProps;

  const deck = new Mesh(new CircleGeometry(radius * 0.97, segments), top);
  deck.rotation.x = -Math.PI / 2;
  deck.position.y = 0.08;
  deck.receiveShadow = organicProps;

  const ring = new Mesh(
    new RingGeometry(radius * 0.8, radius * 0.97, segments),
    tide,
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.085;
  ring.receiveShadow = organicProps;

  parent.add(shelfMesh, pad, deck, ring);
}

/**
 * Workshop islet — drafting table + maze blocks for the Create path.
 * Sits ~120° from the free-play lagoon around the storm tower.
 */
export function addCreateIsland(
  ctx: HomeTowerContext,
  parent: Group,
  towerIslandSpan: number,
  accent: MeshToonMaterial,
): HomePathIslandInfo {
  // Free islet uses angle 2.2 — offset so the three path islands read as a ring.
  const { x, z, radius } = placeIsle(towerIslandSpan, 4.35, 4.05, 0.48);
  const island = new Group();
  island.position.set(x, 0, z);
  island.userData.createIsland = true;

  const wood = ctx.groundMats.wreck;
  const woodDark = ctx.groundMats.wreckDark;
  const stone = ctx.groundMats.moonRock;
  const chalk = ctx.groundMats.snow;
  const shade = ctx.groundMats.failCrack;

  addRoundPad(island, radius, wood, woodDark, stone);

  // Hatch clearing in the center — enter dive lands here.
  const clearing = new Mesh(new CircleGeometry(0.85, 20), woodDark);
  clearing.rotation.x = -Math.PI / 2;
  clearing.position.y = 0.09;
  clearing.receiveShadow = organicProps;
  island.add(clearing);
  addHomeTrapdoor(ctx, island, Math.max(radius * 1.1, 2.1), (root) => {
    ctx.onCreateDoorRoot(root);
  });

  // Raised plank deck under the workspace (offset so the hatch stays open).
  const stage = new Mesh(new BoxGeometry(radius * 0.55, 0.08, radius * 0.42), woodDark);
  stage.position.set(-0.55, 0.12, 0.55);
  stage.castShadow = organicProps;
  stage.receiveShadow = organicProps;
  island.add(stage);

  // Drafting table facing the camera approach.
  const desk = new Group();
  desk.position.set(-0.55, 0.12, 0.55);
  desk.rotation.y = 0.35;
  voxel(desk, woodDark, 0.04, 0.42, 0.04, -0.55, 0.42, -0.28);
  voxel(desk, woodDark, 0.04, 0.42, 0.04, 0.55, 0.42, -0.28);
  voxel(desk, woodDark, 0.04, 0.42, 0.04, -0.55, 0.42, 0.28);
  voxel(desk, woodDark, 0.04, 0.42, 0.04, 0.55, 0.42, 0.28);
  voxel(desk, wood, 1.2, 0.06, 0.7, 0, 0.88, 0);
  // Blueprint board with a chunky maze sketch.
  voxel(desk, chalk, 0.72, 0.02, 0.48, 0, 0.94, 0.02);
  voxel(desk, shade, 0.58, 0.015, 0.04, 0, 0.96, -0.12);
  voxel(desk, shade, 0.04, 0.015, 0.36, -0.18, 0.96, 0.02);
  voxel(desk, shade, 0.04, 0.015, 0.28, 0.12, 0.96, 0.06);
  voxel(desk, accent, 0.08, 0.08, 0.08, 0.28, 0.98, -0.1);
  voxel(desk, accent, 0.08, 0.08, 0.08, -0.32, 0.98, 0.14);
  island.add(desk);

  // Loose build blocks — hint of authored mazes.
  const pile = new Group();
  pile.position.set(0.9, 0.12, -0.55);
  const blockMats = [accent, chalk, wood, stone, shade];
  for (let i = 0; i < 9; i += 1) {
    const s = 0.14 + (i % 3) * 0.04;
    voxel(
      pile,
      blockMats[i % blockMats.length]!,
      s,
      s,
      s,
      (i % 3) * 0.2 - 0.2,
      s * 0.5 + Math.floor(i / 3) * 0.16,
      Math.floor(i / 3) * 0.18 - 0.1,
    );
  }
  island.add(pile);

  // Work stool + lamp post.
  voxel(island, woodDark, 0.28, 0.08, 0.28, -1.05, 0.28, 0.95);
  voxel(island, wood, 0.06, 0.32, 0.06, -1.05, 0.48, 0.95);
  voxel(island, woodDark, 0.05, 0.7, 0.05, 0.85, 0.55, 0.85);
  voxel(island, ctx.groundMats.lamp, 0.14, 0.12, 0.14, 0.85, 1.0, 0.85);

  // Shore scrap planks.
  for (let i = 0; i < 5; i += 1) {
    const a = i * 1.15 + 0.4;
    const scrap = new Mesh(
      new BoxGeometry(0.22 + (i % 2) * 0.1, 0.05, 0.1),
      i % 2 === 0 ? wood : woodDark,
    );
    scrap.position.set(Math.cos(a) * radius * 0.88, 0.1, Math.sin(a) * radius * 0.88);
    scrap.rotation.y = a;
    scrap.castShadow = organicProps;
    island.add(scrap);
  }

  parent.add(island);
  return { x, z, radius };
}

/**
 * Archive islet — stacked level tablets + chests for the Saved library path.
 */
export function addSavedIsland(
  ctx: HomeTowerContext,
  parent: Group,
  towerIslandSpan: number,
  accent: MeshToonMaterial,
): HomePathIslandInfo {
  const { x, z, radius } = placeIsle(towerIslandSpan, 0.15, 4.15, 0.5);
  const island = new Group();
  island.position.set(x, 0, z);
  island.userData.savedIsland = true;

  const stone = ctx.groundMats.moonRock;
  const stoneDark = ctx.groundMats.failGroundDark;
  const wood = ctx.groundMats.wreck;
  const woodDark = ctx.groundMats.wreckDark;
  const parchment = ctx.groundMats.snow;
  const band = ctx.groundMats.failCrack;

  addRoundPad(island, radius, stone, stoneDark, woodDark);

  // Low stone plaza with a hatch well in the middle.
  const plaza = new Mesh(new CylinderGeometry(radius * 0.62, radius * 0.64, 0.1, 20), stoneDark);
  plaza.position.y = 0.12;
  plaza.receiveShadow = organicProps;
  plaza.castShadow = organicProps;
  island.add(plaza);
  addHomeTrapdoor(ctx, island, Math.max(radius * 1.1, 2.1), (root) => {
    ctx.onSavedDoorRoot(root);
  });

  // Twin shelf stacks of "saved levels" (ring the hatch).
  const mkShelf = (sx: number, sz: number, yaw: number): void => {
    const shelf = new Group();
    shelf.position.set(sx, 0.12, sz);
    shelf.rotation.y = yaw;
    voxel(shelf, stoneDark, 0.9, 0.08, 0.28, 0, 0.08, 0);
    voxel(shelf, stone, 0.86, 0.7, 0.08, 0, 0.48, -0.08);
    voxel(shelf, stoneDark, 0.9, 0.06, 0.26, 0, 0.88, 0);
    const colors = [accent, parchment, wood, band, ctx.groundMats.lavender];
    for (let row = 0; row < 3; row += 1) {
      for (let col = 0; col < 4; col += 1) {
        const mat = colors[(row + col) % colors.length]!;
        voxel(
          shelf,
          mat,
          0.16,
          0.12,
          0.04,
          -0.32 + col * 0.22,
          0.28 + row * 0.2,
          0.02,
        );
      }
    }
    island.add(shelf);
  };
  mkShelf(-0.85, -0.35, 0.45);
  mkShelf(0.85, -0.2, -0.55);

  // Treasure / archive chests along the rim.
  const chest = new Group();
  chest.position.set(0.15, 0.12, 0.95);
  voxel(chest, woodDark, 0.42, 0.22, 0.28, 0, 0.22, 0);
  voxel(chest, wood, 0.44, 0.06, 0.3, 0, 0.36, 0);
  voxel(chest, accent, 0.08, 0.08, 0.04, 0, 0.28, 0.16);
  island.add(chest);

  const chest2 = new Group();
  chest2.position.set(-0.85, 0.12, 0.75);
  chest2.rotation.y = 0.7;
  voxel(chest2, wood, 0.32, 0.16, 0.22, 0, 0.16, 0);
  voxel(chest2, woodDark, 0.34, 0.05, 0.24, 0, 0.26, 0);
  island.add(chest2);

  // Banner poles so the library reads from a distant orbit.
  for (const [bx, bz, yaw] of [
    [-0.95, -0.55, 0.2],
    [0.9, -0.4, -0.35],
  ] as const) {
    const pole = new Group();
    pole.position.set(bx, 0.12, bz);
    pole.rotation.y = yaw;
    voxel(pole, stoneDark, 0.06, 0.95, 0.06, 0, 0.95, 0);
    voxel(pole, accent, 0.28, 0.36, 0.04, 0.18, 0.85, 0);
    voxel(pole, parchment, 0.22, 0.08, 0.03, 0.18, 0.72, 0.02);
    island.add(pole);
  }

  // Stone shore markers.
  for (let i = 0; i < 7; i += 1) {
    const a = i * 0.95 + 0.2;
    const rock = new Mesh(
      new BoxGeometry(0.16 + (i % 3) * 0.05, 0.1 + (i % 2) * 0.05, 0.14),
      i % 2 === 0 ? stone : stoneDark,
    );
    rock.position.set(Math.cos(a) * radius * 0.9, 0.1, Math.sin(a) * radius * 0.9);
    rock.rotation.y = a;
    rock.castShadow = organicProps;
    rock.receiveShadow = organicProps;
    island.add(rock);
  }

  parent.add(island);
  return { x, z, radius };
}
