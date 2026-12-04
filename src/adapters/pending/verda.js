// Verda (formerly DataCrunch): NOT ENABLED. Waiting for written permission (docs/outreach/verda.md).
// GET https://api.datacrunch.io/v1/instance-types is an open endpoint in Verda's OpenAPI spec ("security": []).
// Verda's Terms of Service (updated 2026-10-30) bind customers and forbid distributing "Information" about the
// Service; FLOPX is not a customer, but an on-chain feed cannot be taken back, so we ask first.
// One request per run. On-demand price only (spot skipped); the per-GPU price is the cheapest location price
// divided by the GPU count. Confidential-computing ("CC") variants are skipped, they are a different product.
import { normalizeGpu } from "../../gpus.js";

export const id = "verda";
export const name = "Verda";
const URL = "https://api.datacrunch.io/v1/instance-types";

/** @param {any} json @returns {import("../../indexer.js").Observation[]} */
export function parse(json) {
  const out = [];
  for (const t of Array.isArray(json) ? json : []) {
    const n = Number(t?.gpu?.number_of_gpus) || 0;
    const desc = String(t?.gpu?.description ?? "").replace(/^\d+x\s*/, "");
    if (!(n > 0) || !desc || /\bCC\b/.test(desc)) continue;
    const list = Array.isArray(t.location_prices) && t.location_prices.length ? t.location_prices.map((l) => Number(l.price_per_hour)) : [Number(t.price_per_hour)];
    const prices = list.filter((p) => p > 0 && Number.isFinite(p));
    if (!prices.length) continue;
    out.push({
      provider: id,
      gpu: normalizeGpu(desc, Number(t?.gpu_memory?.size_in_gigabytes) / n || undefined),
      price: Math.round((Math.min(...prices) / n) * 10000) / 10000,
      count: n,
    });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, { headers: { accept: "application/json", "user-agent": "flopx-index/0.19 (+https://flopx.xyz/docs.html)" } });
  if (!r.ok) throw new Error(`verda: HTTP ${r.status}`);
  return parse(await r.json());
}
