// Spheron: public GPU marketplace offers, no key needed.
// GET https://app.spheron.ai/api/gpu-offers is listed in Spheron's OpenAPI spec (spheron.network/openapi.json)
// as a "Public, unauthenticated endpoint that returns live GPU marketplace offers". Their terms
// (spheron.network/terms, v1.1, updated 2026-06-20) do not restrict reading or citing these prices.
// One request per run. Only DEDICATED (on-demand) offers count; SPOT is skipped like on other providers.
// Offer prices are per bundle, so the per-GPU price is price / gpuCount.
import { normalizeGpu } from "../gpus.js";

export const id = "spheron";
export const name = "Spheron";
const URL = "https://app.spheron.ai/api/gpu-offers?computeType=gpu&limit=100";

/**
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const models = Array.isArray(json?.data) ? json.data : [];
  const out = [];
  for (const m of models) {
    for (const o of Array.isArray(m?.offers) ? m.offers : []) {
      if (o.instanceType !== "DEDICATED") continue;
      const n = Number(o.gpuCount) || 0, price = Number(o.price) / n;
      if (!(n > 0) || !(price > 0) || !Number.isFinite(price)) continue;
      out.push({
        provider: id,
        gpu: normalizeGpu(m.displayName || m.gpuModel, Number(o.gpu_memory) || undefined),
        price: Math.round(price * 10000) / 10000,
        count: n,
        available: o.available === false ? 0 : n,
        region: Array.isArray(o.clusters) && o.clusters[0] ? String(o.clusters[0]) : undefined,
      });
    }
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, { headers: { accept: "application/json", "user-agent": "flopx-index/0.3 (+https://flopx.xyz/docs.html)" } });
  if (!r.ok) throw new Error(`spheron: HTTP ${r.status}`);
  return parse(await r.json());
}
