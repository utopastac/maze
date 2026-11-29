import {
  BoxGeometry,
  Group,
  Mesh,
  PlaneGeometry,
} from "three";
import { organicProps } from "./boardMaterials.ts";
import type { HomeTowerContext } from "./homeTower.ts";

/**
 * Sealed hatch — chunky enough to read from the sky dive (raised stone well +
 * thick plank leaves with top-face grooves). Shared by free / create / saved islets.
 */
export function addHomeTrapdoor(
  ctx: HomeTowerContext,
  parent: Group,
  clearRadius: number,
  onRoot: (root: Group) => void,
): void {
  const wood = ctx.groundMats.wreck;
  const woodDark = ctx.groundMats.wreckDark;
  const stone = ctx.groundMats.moonRock;
  const shade = ctx.groundMats.failCrack;
  const iron = ctx.groundMats.failGroundDark;
  const size = 1.05;
  const frame = 0.16;
  const leaf = size * 0.44;
  const leafT = 0.1;
  const root = new Group();
  onRoot(root);
  root.position.set(0, 0, 0);
  root.rotation.y = 0;
  root.userData.trapdoor = true;
  root.userData.doorCenterY = 0.08;
  root.userData.clearRadius = clearRadius;

  const well = new Mesh(
    new BoxGeometry(size + frame * 2, 0.14, size + frame * 2),
    stone,
  );
  well.position.y = 0.05;
  well.receiveShadow = organicProps;
  well.castShadow = organicProps;
  const pit = new Mesh(new BoxGeometry(size, 0.16, size), iron);
  pit.position.y = -0.04;
  const voidPlane = new Mesh(
    new PlaneGeometry(size * 0.94, size * 0.94),
    ctx.groundMats.failGroundDark,
  );
  voidPlane.rotation.x = -Math.PI / 2;
  voidPlane.position.y = -0.02;
  root.add(well, pit, voidPlane);

  const mkLeaf = (side: -1 | 1): void => {
    const hatch = new Mesh(
      new BoxGeometry(leaf, leafT, size * 0.88),
      side < 0 ? woodDark : wood,
    );
    hatch.position.set(side * (leaf * 0.5 + 0.015), 0.12, 0);
    hatch.castShadow = organicProps;
    hatch.receiveShadow = organicProps;
    for (const z of [-0.28, -0.08, 0.12, 0.3] as const) {
      const plank = new Mesh(new BoxGeometry(leaf * 0.9, 0.02, 0.06), shade);
      plank.position.set(0, leafT * 0.55, z * size * 0.42);
      hatch.add(plank);
    }
    const hinge = new Mesh(new BoxGeometry(0.05, 0.04, size * 0.72), iron);
    hinge.position.set(side * leaf * 0.42, 0.01, 0);
    hatch.add(hinge);
    root.add(hatch);
  };
  mkLeaf(-1);
  mkLeaf(1);

  const bar = new Mesh(new BoxGeometry(0.08, 0.04, size * 0.82), iron);
  bar.position.y = 0.175;
  const ring = new Mesh(new BoxGeometry(0.14, 0.05, 0.14), shade);
  ring.position.set(0, 0.2, size * 0.14);
  const ringHole = new Mesh(new BoxGeometry(0.07, 0.06, 0.07), iron);
  ringHole.position.set(0, 0.205, size * 0.14);
  root.add(bar, ring, ringHole);

  for (const [bx, bz] of [
    [-size * 0.48, -size * 0.48],
    [size * 0.48, -size * 0.48],
    [-size * 0.48, size * 0.48],
    [size * 0.48, size * 0.48],
  ] as const) {
    const bolt = new Mesh(new BoxGeometry(0.08, 0.07, 0.08), iron);
    bolt.position.set(bx, 0.14, bz);
    root.add(bolt);
  }

  parent.add(root);
}
