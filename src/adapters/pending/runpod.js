// RunPod: public GraphQL list prices, no key needed for gpuTypes.
// Uses the Secure Cloud price; falls back to Community Cloud when Secure is not offered.
import { normalizeGpu } from "../../gpus.js";

export const id = "runpod";
export const name = "RunPod";
const URL = "https://api.runpod.io/graphql";
export const QUERY = "query { gpuTypes { id displayName memoryInGb securePrice communityPrice } }";

/**
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const types = Array.isArray(json?.data?.gpuTypes) ? json.data.gpuTypes : [];
  const out = [];
  for (const t of types) {
    const price = t.securePrice > 0 ? t.securePrice : t.communityPrice;
    if (!(price > 0)) continue;
    out.push({ provider: id, gpu: normalizeGpu(t.displayName || t.id, t.memoryInGb), price: Number(price), count: 1 });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ query: QUERY }),
  });
  if (!r.ok) throw new Error(`runpod: HTTP ${r.status}`);
  return parse(await r.json());
}
