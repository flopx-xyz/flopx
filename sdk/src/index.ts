// FLOPX SDK: a thin typed client over https://flopx.xyz/v1. No dependencies; uses the global fetch (Node 18+, browsers, Workers).

export interface GpuPrice {
  gpu: string; label: string; vram: number; tier: "datacenter" | "workstation" | "consumer";
  /** USD per GPU-hour */ index: number; min: number; max: number;
  providers: number; offers: number; /** GPUs rentable right now, null when sources do not say */ available: number | null;
  byProvider: Record<string, number>; change24h: number | null;
}
export interface Index { updatedAt: string; method: number; gpus: GpuPrice[]; providers: Array<{ id: string; name: string; ok: boolean }> }
export type Range = "24h" | "7d" | "30d" | "90d";
export interface History { gpu: string; range: string; points: Array<[number, number]> }
export interface Basket { id: "COMPUTE" | "DATACENTER" | "CONSUMER"; label: string; note: string; gpus: string[]; level: number | null; change24h: number | null; high: number | null; low: number | null; series: Array<[number, number]> }
export interface Baskets { updatedAt: string; method: string; base: { at: string; level: number; prices: Record<string, number> }; baskets: Basket[] }
export type Quant = "fp16" | "fp8" | "int8" | "int4";
export interface Setup { gpu: string; label: string; count: number; vram: number; perHour: number; perMonth: number; available: number | null; rentableNow: boolean }
export interface Fit { model: string; quant: Quant; ctx: number; batch: number; needGb: { weights: number; kv: number; total: number }; updatedAt: string; setups: Setup[] }
export interface Answer { question: string; answer: string; pricesAt: string; tier: string; remainingToday: number; model: string }
export type AlertCondition = { below: number } | { above: number } | { availableAbove: number } | { availableBelow: number };
export interface Alert { id: string; gpu: string; webhook: string; target: "telegram" | "discord" | "slack" | "json"; armed: boolean; active: boolean; created: string; lastFired: string | null; fires: number; below?: number; above?: number; availableAbove?: number; availableBelow?: number; /** only in the create response */ secret?: string }

export class FlopxError extends Error {
  constructor(public status: number, message: string, public body: unknown) { super(message); this.name = "FlopxError"; }
}

export interface FlopxOptions {
  /** API key from https://flopx.xyz/account. Optional: every read works without one. */
  apiKey?: string;
  /** Default https://flopx.xyz */
  baseUrl?: string;
  fetch?: typeof fetch;
}

export class Flopx {
  private base: string; private key?: string; private f: typeof fetch;
  constructor(o: FlopxOptions = {}) {
    this.base = (o.baseUrl ?? "https://flopx.xyz").replace(/\/+$/, "");
    this.key = o.apiKey;
    this.f = o.fetch ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  }

  private async req<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.key) headers["x-api-key"] = this.key;
    if (init.body !== undefined) headers["content-type"] = "application/json";
    const r = await this.f(this.base + path, { method: init.method ?? "GET", headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
    const body: any = await r.json().catch(() => null);
    if (!r.ok) throw new FlopxError(r.status, body?.error ?? `HTTP ${r.status}`, body);
    return body as T;
  }

  /** The live index: one price per GPU-hour for every GPU. */
  index(): Promise<Index> { return this.req("/v1/index"); }
  /** One GPU from the live index, e.g. "H100_SXM". */
  async gpu(id: string): Promise<GpuPrice> {
    const g = (await this.index()).gpus.find((x) => x.gpu === id.toUpperCase());
    if (!g) throw new FlopxError(404, `unknown gpu ${id}`, null);
    return g;
  }
  /** USD per GPU-hour right now. */
  async price(id: string): Promise<number> { return (await this.gpu(id)).index; }
  /** Index history of one GPU as [ms, usd] points. */
  history(gpu: string, range: Range = "7d"): Promise<History> { return this.req(`/v1/history/${encodeURIComponent(gpu)}?range=${range}`); }
  /** Basket indices (Compute, Datacenter, Consumer), base 100. */
  baskets(): Promise<Baskets> { return this.req("/v1/baskets"); }
  /** Cheapest GPU setups that can serve a model, e.g. fit("llama-3.1-70b", "int4"). */
  fit(model: string, quant: Quant = "fp16"): Promise<Fit> { return this.req(`/v1/fit?model=${encodeURIComponent(model)}&quant=${quant}`); }
  /** Cost in USD of running `gpus` GPUs for `hours` hours at the index price. */
  async quote(gpu: string, gpus: number, hours: number): Promise<{ gpu: string; usd: number; perGpuHour: number; rentableNow: number | null; updatedAt: string }> {
    const idx = await this.index(), g = idx.gpus.find((x) => x.gpu === gpu.toUpperCase());
    if (!g) throw new FlopxError(404, `unknown gpu ${gpu}`, null);
    return { gpu: g.gpu, usd: Math.round(g.index * gpus * hours * 100) / 100, perGpuHour: g.index, rentableNow: g.available, updatedAt: idx.updatedAt };
  }
  /** Price of 1M output tokens per GPU, from MLPerf throughput. */
  tokens(): Promise<unknown> { return this.req("/v1/tokens"); }
  /** Health of the index, sources and oracle. */
  status(): Promise<unknown> { return this.req("/v1/status"); }
  /** Ask FLOPX AI a question about what to rent. Daily limits apply (more with an API key). */
  ask(question: string): Promise<Answer> { return this.req("/v1/ask", { method: "POST", body: { question } }); }

  /** Alerts need an API key. */
  alerts = {
    list: (): Promise<{ alerts: Alert[]; limit: number }> => this.req("/v1/alerts"),
    /** gpu: a GPU id, or IDX_COMPUTE / IDX_DATACENTER / IDX_CONSUMER (below / above only). */
    create: (gpu: string, condition: AlertCondition, webhook: string): Promise<Alert> => this.req("/v1/alerts", { method: "POST", body: { gpu, ...condition, webhook } }),
    delete: (id: string): Promise<unknown> => this.req(`/v1/alerts/${encodeURIComponent(id)}`, { method: "DELETE" }),
  };
}

export default Flopx;
