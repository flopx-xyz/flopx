// Runs every provider adapter, isolates failures, and computes the index.
import * as akash from "./adapters/akash.js";
import * as lium from "./adapters/lium.js";
import * as nosana from "./adapters/nosana.js";
import * as spheron from "./adapters/spheron.js";
import { computeIndex } from "./indexer.js";

// Only sources whose terms allow use in an index. Vast.ai and RunPod live in
// adapters/pending/ until they grant written permission (see its README).
export const ADAPTERS = [akash, lium, nosana, spheron];

/**
 * @param {typeof fetch} fetchFn
 * @param {Array<{id:string,name:string,fetchObservations:(f:typeof fetch)=>Promise<any[]>}>} [adapters]
 */
export async function collect(fetchFn, adapters = ADAPTERS) {
  const at = Date.now();
  const settled = await Promise.allSettled(adapters.map((a) => a.fetchObservations(fetchFn)));
  /** @type {import("./indexer.js").Observation[]} */
  const observations = [];
  /** @type {{id:string,name:string,ok:boolean,observations:number,error?:string}[]} */
  const providers = [];
  settled.forEach((r, i) => {
    const a = adapters[i];
    if (r.status === "fulfilled") {
      observations.push(...r.value);
      providers.push({ id: a.id, name: a.name, ok: true, observations: r.value.filter((o) => o.gpu).length });
    } else {
      providers.push({ id: a.id, name: a.name, ok: false, observations: 0, error: String(r.reason?.message ?? r.reason) });
    }
  });
  return { at, providers, rows: computeIndex(observations), observations };
}
