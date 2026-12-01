import type { Simulation } from "./simulation.ts";

let simClass: typeof Simulation | null = null;
let loading: Promise<typeof Simulation> | null = null;

/** Dynamically load Simulation + Rapier WASM once and initialize physics. */
export function loadSimulation(): Promise<typeof Simulation> {
  if (simClass) return Promise.resolve(simClass);
  if (!loading) {
    loading = import("./simulation.ts").then(async (mod) => {
      await mod.initPhysics();
      simClass = mod.Simulation;
      return mod.Simulation;
    });
  }
  return loading;
}

/** Synchronous accessor once physics has finished loading (null while pending). */
export function getLoadedSimulation(): typeof Simulation | null {
  return simClass;
}

/** Warm up the physics chunk + WASM in the background during idle menu time. */
export function preloadSimulation(): void {
  void loadSimulation();
}
