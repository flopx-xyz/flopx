// Akash Network: public aggregated GPU prices, no key needed.
// Each model row is already a market summary, so we take its median as one observation
// and its total GPU count as the offer weight.
import { normalizeGpu } from "../gpus.js";

export const id = "akash";
export const name = "Akash Network";
const URL = "https://console-api.akash.network/v1/gpu-prices";

/**
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const models = Array.isArray(json?.models) ? json.models : [];
  const out = [];
  for (const m of models) {
    const price = m?.price?.med;
    if (!(price > 0)) continue;
    const vramGb = parseInt(String(m.ram ?? ""), 10) || undefined;
    out.push({
      provider: id,
      gpu: normalizeGpu(`${m.model} ${m.interface ?? ""}`, vramGb),
      price: Number(price),
      count: Number(m?.availability?.total) || 1,
      available: Math.max(0, Number(m?.availability?.available) || 0),
    });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, { headers: { accept: "application/json", "user-agent": "flopx-index/0.3 (+https://flopx.xyz/docs.html)" } });
  if (!r.ok) throw new Error(`akash: HTTP ${r.status}`);
  return parse(await r.json());
}
