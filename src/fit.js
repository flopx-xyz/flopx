// Model -> GPU sizing. How much memory a model needs to serve, and the cheapest GPU setups that hold it,
// priced with the live FLOPX index and filtered by what is rentable right now.

/**
 * Public model specs. params in billions; kv = KV-cache elements per token per layer
 * (2 * kv_heads * head_dim for GQA models; the latent size for MLA models like DeepSeek V3).
 */
export const MODELS = [
  { id: "llama-3.1-8b", label: "Llama 3.1 8B", params: 8.03, layers: 32, kv: 2 * 8 * 128 },
  { id: "llama-3.1-70b", label: "Llama 3.1 70B", params: 70.6, layers: 80, kv: 2 * 8 * 128 },
  { id: "llama-3.1-405b", label: "Llama 3.1 405B", params: 405.9, layers: 126, kv: 2 * 8 * 128 },
  { id: "qwen2.5-32b", label: "Qwen2.5 32B", params: 32.8, layers: 64, kv: 2 * 8 * 128 },
  { id: "qwen2.5-72b", label: "Qwen2.5 72B", params: 72.7, layers: 80, kv: 2 * 8 * 128 },
  { id: "mistral-7b", label: "Mistral 7B", params: 7.25, layers: 32, kv: 2 * 8 * 128 },
  { id: "mixtral-8x7b", label: "Mixtral 8x7B", params: 46.7, layers: 32, kv: 2 * 8 * 128 },
  { id: "gemma-2-27b", label: "Gemma 2 27B", params: 27.2, layers: 46, kv: 2 * 16 * 128 },
  { id: "deepseek-v3", label: "DeepSeek V3 (671B MoE)", params: 671, layers: 61, kv: 576 },
  { id: "flux.1-dev", label: "FLUX.1 dev (image)", params: 12, layers: 0, kv: 0 },
];
export const MODEL_BY_ID = Object.fromEntries(MODELS.map((m) => [m.id, m]));

/** bytes per weight */
export const QUANT = { fp16: 2, fp8: 1, int8: 1, int4: 0.5 };
const OVERHEAD = 1.1; // activations, CUDA context, fragmentation
const USABLE = 0.92; // share of a GPU's VRAM a serving stack can use
const COUNTS = [1, 2, 4, 8];
/** Cards under 24 GB are offered one or two at a time: splitting a model over four or eight of them is not a setup people rent. */
const maxCount = (vram) => (vram < 24 ? 2 : 8);

/**
 * Memory needed to serve a model, in GB.
 * @param {{params:number, layers:number, kv:number}} m
 * @param {{quant?: keyof QUANT, ctx?: number, batch?: number}} o  KV cache is kept in fp16
 */
export function requiredGb(m, { quant = "fp16", ctx = 8192, batch = 1 } = {}) {
  const weights = m.params * QUANT[quant];
  const kv = (m.layers * m.kv * ctx * batch * 2) / 1e9;
  return { weights: round1(weights), kv: round1(kv), total: round1((weights + kv) * OVERHEAD) };
}

/**
 * Cheapest setups that fit `needGb`, from index rows ({gpu,label,vram,index,available}).
 * A setup is n identical GPUs (1, 2, 4 or 8; 1 or 2 for cards under 24 GB). Setups with known availability below n are marked, not dropped.
 * @returns {{gpu:string,label:string,count:number,vram:number,perHour:number,perMonth:number,available:number|null,rentableNow:boolean|null}[]}
 */
export function fit(rows, needGb, { limit = 8 } = {}) {
  const out = [];
  for (const g of rows) {
    const n = COUNTS.find((c) => c <= maxCount(g.vram) && c * g.vram * USABLE >= needGb);
    if (!n) continue;
    const perHour = n * g.index;
    out.push({
      gpu: g.gpu, label: g.label, count: n, vram: n * g.vram,
      perHour: round2(perHour), perMonth: Math.round(perHour * 730),
      available: g.available ?? null, rentableNow: g.available == null ? null : g.available >= n,
    });
  }
  // Rentable setups first, then by hourly cost.
  const rank = (x) => (x.rentableNow === false ? 1 : 0);
  return out.sort((a, b) => rank(a) - rank(b) || a.perHour - b.perHour).slice(0, limit);
}

function round1(x) { return Math.round(x * 10) / 10; }
function round2(x) { return Math.round(x * 100) / 100; }
