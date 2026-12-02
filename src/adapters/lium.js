// Lium (Bittensor subnet): public nodes feed, no key needed.
// The feed is documented as "Built for price aggregators, comparison sites and AI agents"
// (docs.lium.io/developers/public-nodes-feed.md). Limits: refresh at most once a minute,
// 60 requests/min per IP. We poll every 5 minutes, one request per run.
// Spot (interruptible) nodes are skipped: the index tracks on-demand prices.
import { normalizeGpu } from "../gpus.js";

export const id = "lium";
export const name = "Lium";
const URL = "https://lium.io/api/public/v1/nodes";

/**
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const nodes = Array.isArray(json?.nodes) ? json.nodes : [];
  const out = [];
  for (const n of nodes) {
    if (n.tier === "spot") continue;
    const price = Number(n.price_per_gpu_hour);
    if (!(price > 0)) continue;
    const listed = Number(n.gpu_count) || Number(n.available_gpu_count) || 1;
    // Rentable right now: the node says so and has free GPUs.
    const available = n.available_now === false ? 0 : Math.min(listed, Number(n.available_gpu_count ?? listed) || 0);
    out.push({
      provider: id,
      gpu: normalizeGpu(n.gpu_model, n.gpu_memory_gb),
      price,
      count: listed,
      available,
      region: n.country_code || undefined,
    });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, { headers: { accept: "application/json", "user-agent": "flopx-index/0.3 (+https://flopx.xyz/docs.html)" } });
  if (!r.ok) throw new Error(`lium: HTTP ${r.status}`);
  return parse(await r.json());
}
