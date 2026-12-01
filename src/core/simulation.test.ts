import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { CELL, layoutTower } from "./layout.ts";
import { conjugate, rotateVec, type Vec3 } from "./math.ts";
import {
  emptyFloor,
  paintOneWay,
  paintSwitch,
  paintWarp,
  bindSwitchWall,
  setCoin,
  setCrumble,
  setGhost,
  setHeart,
  setInteriorWall,
  setPit,
  setStar,
  setWings,
  type Maze,
} from "./maze.ts";
import { PlaySettings } from "./playSettings.ts";
import { Simulation, initPhysics, type Pose, type SimEvent } from "./simulation.ts";
import { repairTower, type Tower } from "./tower.ts";

const activeSims: Simulation[] = [];

function createSim(tower: Tower): Simulation {
  repairTower(tower);
  const settings = new PlaySettings();
  const sim = new Simulation(layoutTower(tower), settings);
  activeSims.push(sim);
  return sim;
}

function localBallPos(pose: Pose): Vec3 {
  return rotateVec(conjugate(pose.board), pose.ballPosition);
}

function stepFor(
  sim: Simulation,
  seconds: number,
  pitch: number,
  roll: number,
): SimEvent[] {
  const events: SimEvent[] = [];
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i += 1) {
    const ev = sim.update(1 / 60, pitch, roll);
    if (ev !== "none") events.push(ev);
  }
  return events;
}

function stepUntil(
  sim: Simulation,
  maxSeconds: number,
  pitch: number,
  roll: number,
  pred: (event: SimEvent, pose: Pose) => boolean,
): { matched: boolean; events: SimEvent[]; pose: Pose } {
  const events: SimEvent[] = [];
  const steps = Math.round(maxSeconds * 60);
  for (let i = 0; i < steps; i += 1) {
    const ev = sim.update(1 / 60, pitch, roll);
    if (ev !== "none") events.push(ev);
    const pose = sim.pose();
    if (pred(ev, pose)) return { matched: true, events, pose };
  }
  return { matched: false, events, pose: sim.pose() };
}

/** Place `goal` away from `(start.c, start.r)` and `(avoidC, avoidR)` on a 4×3 test board. */
function makeCorridor(startC = 0, startR = 1, goalC = 3, goalR = 2): Maze {
  const maze = emptyFloor(4, 3, { c: startC, r: startR });
  maze.goal = { c: goalC, r: goalR };
  return maze;
}

describe("Simulation headless physics", () => {
  beforeAll(async () => {
    await initPhysics();
  });

  afterEach(() => {
    while (activeSims.length > 0) {
      activeSims.pop()?.dispose();
    }
  });

  it("spawns at the start cell with default scale and zero power-ups", () => {
    const maze = makeCorridor();
    const layout = layoutTower({ floors: [maze] });
    const sim = createSim({ floors: [maze] });
    const pose = sim.pose();

    expect(pose.ballScale).toBe(1);
    expect(pose.starPower).toBe(0);
    expect(pose.hoverPower).toBe(0);
    expect(pose.ghostPower).toBe(0);
    const local = localBallPos(pose);
    expect(local.x).toBeCloseTo(layout.floors[0]!.start.x, 3);
    expect(local.z).toBeCloseTo(layout.floors[0]!.start.z, 3);
  });

  it("collects hearts and coins when tilting across cells", () => {
    const maze = makeCorridor();
    setHeart(maze, { c: 1, r: 1 }, true);
    setCoin(maze, { c: 2, r: 1 }, true);
    const sim = createSim({ floors: [maze] });

    // Negative roll tilts east (+X).
    stepFor(sim, 1.4, 0, -0.22);

    expect(sim.takeHearts()).toEqual(["1,1"]);
    expect(sim.takeCoins()).toEqual(["2,1"]);
    expect(sim.takeHearts()).toEqual([]);
    expect(sim.takeCoins()).toEqual([]);
  });

  it("activates star power-up, smashes closed walls, and resets cleanly", () => {
    const maze = makeCorridor();
    setStar(maze, { c: 1, r: 1 }, true);
    setInteriorWall(maze, "v", 1, 1, true);
    const sim = createSim({ floors: [maze] });

    const res = stepUntil(
      sim,
      2.5,
      0,
      -0.22,
      (_, pose) => pose.smashed.includes("v:1,1") && localBallPos(pose).x > 0,
    );

    expect(res.matched).toBe(true);
    expect(sim.takeStars()).toEqual(["1,1"]);
    expect(res.pose.starPower).toBeGreaterThan(0);
    expect(res.pose.ballScale).toBeGreaterThan(1);
    expect(res.pose.smashed).toContain("v:1,1");

    sim.resetBall();
    const afterReset = sim.pose();
    expect(afterReset.starPower).toBe(0);
    expect(afterReset.ballScale).toBe(1);
    expect(afterReset.smashed).toEqual([]);
  });

  it("falls into pits without wings, and hovers over pits with wings", () => {
    const pitMaze = makeCorridor();
    setPit(pitMaze, { c: 1, r: 1 }, true);
    const pitSim = createSim({ floors: [pitMaze] });
    const fellRes = stepUntil(pitSim, 2.5, 0, -0.22, (ev) => ev === "fell");
    expect(fellRes.matched).toBe(true);

    const wingMaze = makeCorridor();
    setWings(wingMaze, { c: 1, r: 1 }, true);
    setPit(wingMaze, { c: 2, r: 1 }, true);
    const wingSim = createSim({ floors: [wingMaze] });
    const hoverRes = stepUntil(
      wingSim,
      2.5,
      0,
      -0.22,
      (_, pose) => localBallPos(pose).x > CELL * 1.1,
    );
    expect(hoverRes.matched).toBe(true);
    expect(hoverRes.events).not.toContain("fell");
    expect(hoverRes.pose.hoverPower).toBeGreaterThan(0);
    expect(wingSim.takeWings()).toEqual(["1,1"]);
  });

  it("passes through closed interior walls while ghost power-up is active", () => {
    const maze = makeCorridor();
    setGhost(maze, { c: 1, r: 1 }, true);
    setInteriorWall(maze, "v", 1, 1, true);
    const sim = createSim({ floors: [maze] });

    const res = stepUntil(
      sim,
      2.5,
      0,
      -0.22,
      (_, pose) => localBallPos(pose).x > CELL * 0.3,
    );

    expect(res.matched).toBe(true);
    expect(sim.takeGhosts()).toEqual(["1,1"]);
    expect(res.pose.ghostPower).toBeGreaterThan(0);
    expect(res.pose.smashed).toEqual([]);
  });

  it("advances crumble progress until collapse and restores via restoreCrumbleTiles", () => {
    const maze = makeCorridor();
    setCrumble(maze, { c: 1, r: 1 });
    setInteriorWall(maze, "v", 1, 1, true);
    setInteriorWall(maze, "h", 1, 0, true);
    setInteriorWall(maze, "h", 1, 1, true);
    const sim = createSim({ floors: [maze] });

    // Roll onto (1,1) against v:1,1, then stay settled on it.
    stepFor(sim, 0.8, 0, -0.18);
    const mid = sim.pose().crumbles.find((c) => c.cell === "1,1");
    expect(mid).toBeDefined();
    expect(mid!.progress).toBeGreaterThan(0);

    const broke = stepUntil(
      sim,
      2.0,
      0,
      0,
      (_, pose) => pose.crumbles.some((c) => c.cell === "1,1" && c.gone),
    );
    expect(broke.matched).toBe(true);

    sim.restoreCrumbleTiles();
    const restored = sim.pose().crumbles.find((c) => c.cell === "1,1");
    expect(restored?.gone).toBe(false);
    expect(restored?.progress).toBe(0);
  });

  it("opens switch gates on slow entry and respects one-way gate directions", () => {
    const swMaze = makeCorridor();
    paintSwitch(swMaze, { c: 1, r: 1 });
    bindSwitchWall(swMaze, { axis: "v", c: 1, r: 1 });
    const swSim = createSim({ floors: [swMaze] });

    // Roll gently into (1,1) against the closed gate wall so speed drops below SWITCH_SPEED.
    const opened = stepUntil(
      swSim,
      3.0,
      0,
      -0.06,
      (_, pose) => pose.gates.includes("v:1,1") && localBallPos(pose).x > CELL * 0.25,
    );
    expect(opened.matched).toBe(true);

    // One-way gate allowing eastbound travel from (0,1) -> (1,1), blocking westbound return.
    const gateMaze = makeCorridor();
    paintOneWay(gateMaze, { axis: "v", c: 0, r: 1 });
    const gateSim = createSim({ floors: [gateMaze] });

    const passedEast = stepUntil(
      gateSim,
      2.0,
      0,
      -0.2,
      (_, pose) => localBallPos(pose).x > -CELL * 0.7,
    );
    expect(passedEast.matched).toBe(true);

    // Reverse west: one-way stays closed and keeps ball east of v:0,1 (x >= -CELL).
    stepFor(gateSim, 1.5, 0, 0.2);
    const afterReverse = gateSim.pose();
    expect(afterReverse.oneWays).toEqual([]);
    expect(localBallPos(afterReverse).x).toBeGreaterThan(-CELL);
  });

  it("teleports between paired warp tiles without bouncing back immediately", () => {
    const maze = makeCorridor(0, 1, 0, 0);
    paintWarp(maze, { c: 1, r: 1 });
    paintWarp(maze, { c: 3, r: 2 });
    const layout = layoutTower({ floors: [maze] });
    const dest = layout.floors[0]!.warps.find((w) => w.c === 3 && w.r === 2)!;
    const sim = createSim({ floors: [maze] });

    const warped = stepUntil(
      sim,
      2.0,
      0,
      -0.2,
      (_, pose) => localBallPos(pose).x > CELL * 0.8 && localBallPos(pose).z > CELL * 0.4,
    );
    expect(warped.matched).toBe(true);
    const pos = localBallPos(warped.pose);
    expect(Math.hypot(pos.x - dest.x, pos.z - dest.z)).toBeLessThan(CELL);
  });

  it("descends through a floor hatch and escapes the final goal onto the meadow", () => {
    const f0 = makeCorridor(0, 1, 1, 1);
    f0.hatch = { c: 1, r: 1 };
    const f1 = makeCorridor(1, 1, 3, 1);
    const sim = createSim({ floors: [f0, f1] });

    const descend = stepUntil(sim, 2.5, 0, -0.22, (ev) => ev === "descend");
    expect(descend.matched).toBe(true);

    sim.dropTop();

    const escape = stepUntil(sim, 2.5, 0, -0.22, (ev) => ev === "escape");
    expect(escape.matched).toBe(true);

    sim.beginEscape();
    const goal = stepUntil(sim, 4.0, 0, 0, (ev) => ev === "goal");
    expect(goal.matched).toBe(true);
  });

  it("reuses a frozen empty array for empty take* calls", () => {
    const maze = makeCorridor();
    const sim = createSim({ floors: [maze] });

    const hearts = sim.takeHearts();
    const coins = sim.takeCoins();
    const stars = sim.takeStars();
    const wings = sim.takeWings();
    const ghosts = sim.takeGhosts();

    expect(hearts).toEqual([]);
    expect(Object.isFrozen(hearts)).toBe(true);
    expect(coins).toBe(hearts);
    expect(stars).toBe(hearts);
    expect(wings).toBe(hearts);
    expect(ghosts).toBe(hearts);
  });

  it("keeps pose.gatesSet, pose.oneWaysSet, pose.smashedSet, and pose.crumbleMap synchronized with pose arrays across gameplay and resetBall", () => {
    // 1. Switch gates + resetBall()
    const swMaze = makeCorridor();
    paintSwitch(swMaze, { c: 1, r: 1 });
    bindSwitchWall(swMaze, { axis: "v", c: 1, r: 1 });
    const swSim = createSim({ floors: [swMaze] });

    const initialPose = swSim.pose();
    expect(initialPose.gatesSet?.size).toBe(0);
    expect(initialPose.smashedSet?.size).toBe(0);
    expect(initialPose.oneWaysSet?.size).toBe(0);
    expect(initialPose.crumbleMap?.size).toBe(0);

    const gateOpened = stepUntil(
      swSim,
      3.0,
      0,
      -0.06,
      (_, pose) => pose.gates.includes("v:1,1"),
    );
    expect(gateOpened.matched).toBe(true);
    expect(gateOpened.pose.gates).toEqual(["v:1,1"]);
    expect([...(gateOpened.pose.gatesSet ?? [])]).toEqual(gateOpened.pose.gates);

    swSim.resetBall();
    const swAfterReset = swSim.pose();
    expect(swAfterReset.gates).toEqual([]);
    expect(swAfterReset.gatesSet?.size).toBe(0);

    // 2. Smashed walls + resetBall()
    const smashMaze = makeCorridor();
    setStar(smashMaze, { c: 1, r: 1 }, true);
    setInteriorWall(smashMaze, "v", 1, 1, true);
    const smashSim = createSim({ floors: [smashMaze] });
    const smashedRes = stepUntil(
      smashSim,
      2.5,
      0,
      -0.22,
      (_, pose) => pose.smashed.includes("v:1,1"),
    );
    expect(smashedRes.matched).toBe(true);
    expect([...(smashedRes.pose.smashedSet ?? [])]).toEqual(smashedRes.pose.smashed);

    smashSim.resetBall();
    const smashAfterReset = smashSim.pose();
    expect(smashAfterReset.smashed).toEqual([]);
    expect(smashAfterReset.smashedSet?.size).toBe(0);

    // 3. One-way gates open while entering/crossing, then close and clear on resetBall()
    const owMaze = makeCorridor();
    paintOneWay(owMaze, { axis: "v", c: 0, r: 1 });
    const owSim = createSim({ floors: [owMaze] });
    const owOpen = stepUntil(
      owSim,
      2.0,
      0,
      -0.18,
      (_, pose) => pose.oneWays.includes("v:0,1"),
    );
    expect(owOpen.matched).toBe(true);
    expect([...(owOpen.pose.oneWaysSet ?? [])]).toEqual(owOpen.pose.oneWays);

    owSim.resetBall();
    const owAfterReset = owSim.pose();
    expect(owAfterReset.oneWays).toEqual([]);
    expect(owAfterReset.oneWaysSet?.size).toBe(0);

    // 4. Crumble progress, collapse, and resetBall()
    const crumbleMaze = makeCorridor();
    setCrumble(crumbleMaze, { c: 1, r: 1 });
    setInteriorWall(crumbleMaze, "v", 1, 1, true);
    setInteriorWall(crumbleMaze, "h", 1, 0, true);
    setInteriorWall(crumbleMaze, "h", 1, 1, true);
    const crumbleSim = createSim({ floors: [crumbleMaze] });

    stepFor(crumbleSim, 0.8, 0, -0.18);
    const midPose = crumbleSim.pose();
    const midArr = midPose.crumbles.find((c) => c.cell === "1,1");
    const midMap = midPose.crumbleMap?.get("1,1");
    expect(midArr).toBeDefined();
    expect(midMap).toBe(midArr);
    expect(midMap?.progress).toBeGreaterThan(0);
    expect(midMap?.gone).toBe(false);

    const broke = stepUntil(
      crumbleSim,
      2.0,
      0,
      0,
      (_, pose) => pose.crumbleMap?.get("1,1")?.gone === true,
    );
    expect(broke.matched).toBe(true);
    expect(broke.pose.crumbleMap?.get("1,1")).toEqual({ cell: "1,1", progress: 1, gone: true });
    expect(broke.pose.crumbles.find((c) => c.cell === "1,1")).toEqual({
      cell: "1,1",
      progress: 1,
      gone: true,
    });

    crumbleSim.resetBall();
    const crumbleAfterReset = crumbleSim.pose();
    expect(crumbleAfterReset.crumbleMap?.size).toBe(1);
    expect(crumbleAfterReset.crumbleMap?.get("1,1")).toEqual({
      cell: "1,1",
      progress: 0,
      gone: false,
    });
    expect(crumbleAfterReset.crumbles).toEqual([{ cell: "1,1", progress: 0, gone: false }]);
  });
});
