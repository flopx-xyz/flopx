// Nosana (Solana GPU network): public market list, no key needed. The same data backs the open Nosana explorer,
// and every market's price is an on-chain parameter of the Nosana program on Solana.
// One market = one GPU class with one fixed price. The renter pays the host reward plus the network fee,
// so price = usd_reward_per_hour * (1 + network_fee_percentage / 100).
// Skipped: markets without a USD price, reserved/enterprise pools, confidential-computing variants
// (TEE, CC, SOC2: a different product), bare "H100" / "A100 80GB" whose form factor (SXM vs PCIe) is not stated,
// and an RTX 3060 whose memory (8 or 12 GB) is not stated.
// Nosana does not publish free-node counts in this feed, so availability is left unknown.
import { normalizeGpu } from "../gpus.js";

export const id = "nosana";
export const name = "Nosana";
const URL = "https://dashboard.k8s.prd.nos.ci/api/markets/";
const SKIP = /reserved|enterprise|\btee\b|\bsev\b|\(cc\)|soc2/i;
const AMBIGUOUS = /\b(h100|a100 80gb)\b/i;

/**
 * @param {any} json
 * @returns {import("../indexer.js").Observation[]}
 */
export function parse(json) {
  const markets = Array.isArray(json) ? json : [];
  const out = [];
  for (const m of markets) {
    const reward = Number(m?.usd_reward_per_hour);
    if (!(reward > 0) || !["PREMIUM", "COMMUNITY"].includes(m.type)) continue;
    const label = String(m.name ?? "").replace(/\s+community$/i, "").replace(/^[a-z]+-[a-z]+\s+/, ""); // "zephyr-skyline NVIDIA 4090" -> "NVIDIA 4090"
    if (SKIP.test(label) || AMBIGUOUS.test(label)) continue;
    const n = Number(label.match(/\((\d+)x\)/i)?.[1]) || 1; // "Pro 6000 (6x)" is a 6-GPU bundle
    const vram = parseInt((m.metadata || []).find((x) => x.key === "vram")?.value ?? "", 10);
    if (/\b3060\b/.test(label) && !vram) continue; // sold with 8 or 12 GB: the market has to say which
    const gpu = normalizeGpu(label.replace(/\(\d+x\)/i, ""), vram ? vram / n : undefined);
    if (!gpu) continue;
    const fee = Number(m.network_fee_percentage) || 0;
    out.push({ provider: id, gpu, price: (reward * (1 + fee / 100)) / n, count: 1, region: undefined });
  }
  return out;
}

/** @param {typeof fetch} fetchFn */
export async function fetchObservations(fetchFn) {
  const r = await fetchFn(URL, { headers: { accept: "application/json", "user-agent": "flopx-index/0.6 (+https://flopx.xyz/docs.html)" } });
  if (!r.ok) throw new Error(`nosana: HTTP ${r.status}`);
  return parse(await r.json());
}
