import type { GridPoint } from "./maze.ts";

export const COLLECTIBLE_KINDS = ["heart", "coin", "star", "wings", "ghost"] as const;

export type CollectibleKind = (typeof COLLECTIBLE_KINDS)[number];

export interface CollectibleLists {
  hearts: GridPoint[];
  coins: GridPoint[];
  stars: GridPoint[];
  wings: GridPoint[];
  ghosts: GridPoint[];
}

const LIST_KEY: Record<CollectibleKind, keyof CollectibleLists> = {
  heart: "hearts",
  coin: "coins",
  star: "stars",
  wings: "wings",
  ghost: "ghosts",
};

export function isCollectibleKind(value: string): value is CollectibleKind {
  return (COLLECTIBLE_KINDS as readonly string[]).includes(value);
}

export function collectibleList(host: CollectibleLists, kind: CollectibleKind): GridPoint[] {
  return host[LIST_KEY[kind]];
}

export function setCollectibleList(
  host: CollectibleLists,
  kind: CollectibleKind,
  items: GridPoint[],
): void {
  host[LIST_KEY[kind]] = items;
}

export function ensureCollectibles(host: Partial<CollectibleLists>): void {
  for (const kind of COLLECTIBLE_KINDS) {
    const key = LIST_KEY[kind];
    if (!host[key]) host[key] = [];
  }
}

export function emptyCollectibles(): CollectibleLists {
  return {
    hearts: [],
    coins: [],
    stars: [],
    wings: [],
    ghosts: [],
  };
}

export function cloneCollectibles(src: CollectibleLists): CollectibleLists {
  return {
    hearts: src.hearts.map((p) => ({ c: p.c, r: p.r })),
    coins: src.coins.map((p) => ({ c: p.c, r: p.r })),
    stars: src.stars.map((p) => ({ c: p.c, r: p.r })),
    wings: src.wings.map((p) => ({ c: p.c, r: p.r })),
    ghosts: src.ghosts.map((p) => ({ c: p.c, r: p.r })),
  };
}

export function hasCollectible(
  host: CollectibleLists,
  kind: CollectibleKind,
  cell: GridPoint,
): boolean {
  return collectibleList(host, kind).some((p) => p.c === cell.c && p.r === cell.r);
}

export function collectibleAt(host: CollectibleLists, cell: GridPoint): CollectibleKind | null {
  for (const kind of COLLECTIBLE_KINDS) {
    if (hasCollectible(host, kind, cell)) return kind;
  }
  return null;
}

export function clearCellCollectibles(
  host: CollectibleLists,
  cell: GridPoint,
  keep?: CollectibleKind,
): void {
  for (const kind of COLLECTIBLE_KINDS) {
    if (kind === keep) continue;
    setCollectibleList(
      host,
      kind,
      collectibleList(host, kind).filter((p) => p.c !== cell.c || p.r !== cell.r),
    );
  }
}

export function clearAllCollectibles(host: CollectibleLists): void {
  for (const kind of COLLECTIBLE_KINDS) {
    setCollectibleList(host, kind, []);
  }
}

export function filterCollectibles(
  host: CollectibleLists,
  pred: (point: GridPoint) => boolean,
): void {
  for (const kind of COLLECTIBLE_KINDS) {
    setCollectibleList(host, kind, collectibleList(host, kind).filter(pred));
  }
}

export function mapCollectibles(
  host: CollectibleLists,
  fn: (point: GridPoint) => GridPoint,
): void {
  for (const kind of COLLECTIBLE_KINDS) {
    setCollectibleList(host, kind, collectibleList(host, kind).map(fn));
  }
}

/**
 * Filter collectibles by `allow` and enforce mutual exclusion in priority order
 * (`heart` > `coin` > `star` > `wings` > `ghost`) without duplicate coords.
 */
export function scrubCollectibleLists(
  host: CollectibleLists,
  allow: (point: GridPoint) => boolean,
): void {
  const taken = new Set<string>();
  for (const kind of COLLECTIBLE_KINDS) {
    const kept: GridPoint[] = [];
    for (const point of collectibleList(host, kind)) {
      const key = `${point.c},${point.r}`;
      if (!allow(point) || taken.has(key)) continue;
      taken.add(key);
      kept.push(point);
    }
    setCollectibleList(host, kind, kept);
  }
}
