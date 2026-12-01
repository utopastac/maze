import { emptyFloor } from "./maze.ts";
import type { Tower } from "./tower.ts";

/** One empty 7×7 floor — the starting canvas for the level editor. */
export function blankAuthorTower(): Tower {
  return {
    floors: [emptyFloor(7, 7)],
  };
}
