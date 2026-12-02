// Vast.ai marketplace: public search API, no key needed.
// POST https://console.vast.ai/api/v0/bundles/ returns at most ~64 offers per query,
// so we query each tracked GPU name separately.
import { normalizeGpu } from "../../gpus.js";

export const id = "vast";
export const name = "Vast.ai";
const URL = "https://console.vast.ai/api/v0/bundles/";

export const VAST_GPU_NAMES = [
  "B200", "H200", "H200 NVL", "H100 SXM", "H100 PCIE", "H100 NVL",
  "A100 SXM4", "A100 PCIE", "L40S", "L40", "A40", "RTX 6000Ada",
  "RTX PRO 6000 S", "RTX PRO 6000 WS", "RTX 5090", "RTX 4090", "RTX 3090",
];

/** @param {string} gpuName */
export const query = (gpuName) => ({
  rentable: { eq: true },
  rented: { eq: false },
  type: "on-demand",
  gpu_name: { eq: gpuName },
  limit: 64,
});

/**
 * Pure parser: Vast search response -> observations.
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const offers = Array.isArray(json?.offers) ? json.offers : [];
  const out = [];
  for (const o of offers) {
    const n = Number(o.num_gpus) || 1;
    const base = Number(o.dph_base ?? o.search?.gpuCostPerHour);
    if (!(base > 0)) continue;
    const vramGb = o.gpu_ram ? o.gpu_ram / 1024 : undefined;
    out.push({
      provider: id,
      gpu: normalizeGpu(o.gpu_name, vramGb),
      price: base / n,
      count: 1,
      region: String(o.geolocation ?? "").split(",").pop()?.trim() || undefined,
    });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const results = await Promise.allSettled(
    VAST_GPU_NAMES.map(async (g) => {
      const r = await fetchFn(URL, {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json" },
        body: JSON.stringify(query(g)),
      });
      if (!r.ok) throw new Error(`vast ${g}: HTTP ${r.status}`);
      return parse(await r.json());
    }),
  );
  const ok = results.filter((r) => r.status === "fulfilled");
  if (!ok.length) throw new Error(String(results[0]?.reason ?? "vast: all queries failed"));
  return ok.flatMap((r) => r.value);
}
