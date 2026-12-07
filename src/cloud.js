// Open market against a cloud list price: the FLOPX index of a GPU next to what the same GPU costs per hour
// inside an on-demand virtual machine on Microsoft Azure, read from Azure's public Retail Prices API
// (https://learn.microsoft.com/rest/api/cost-management/retail-prices/azure-retail-prices, no key).
// The two are not the same product: a cloud VM comes with CPUs, memory, network, support and a contract;
// a marketplace GPU comes with whatever its host offers. This is a comparison of prices, not of services.

const API = "https://prices.azure.com/api/retail/prices";
export const REGION = "eastus";
export const REGION_LABEL = "East US";
/** Refresh the list prices at most this often. They change a few times a year. */
export const MAX_AGE = 12 * 3_600_000;

/**
 * One Azure VM size per FLOPX GPU: the size whose GPUs are that exact model (Microsoft Learn, "sizes/gpu-accelerated").
 * @type {Array<{gpu:string, sku:string, size:string, gpus:number, vm:string}>}
 */
export const SIZES = [
  { gpu: "H100_SXM", sku: "Standard_ND96isr_H100_v5", size: "ND96isr H100 v5", gpus: 8, vm: "8x H100 80GB, 96 vCPU, 1900 GB RAM, InfiniBand" },
  { gpu: "H100_NVL", sku: "Standard_NC40ads_H100_v5", size: "NC40ads H100 v5", gpus: 1, vm: "1x H100 NVL 94GB, 40 vCPU, 320 GB RAM" },
  { gpu: "A100_SXM", sku: "Standard_ND96amsr_A100_v4", size: "ND96amsr A100 v4", gpus: 8, vm: "8x A100 80GB, 96 vCPU, 1900 GB RAM, InfiniBand" },
  { gpu: "A100_PCIE", sku: "Standard_NC24ads_A100_v4", size: "NC24ads A100 v4", gpus: 1, vm: "1x A100 PCIe 80GB, 24 vCPU, 220 GB RAM" },
];

const r4 = (x) => Math.round(x * 1e4) / 1e4;

/**
 * The on-demand Linux price of one VM size from the API's items: not Spot, not Low Priority, not Windows, per hour.
 * @param {any[]} items @returns {{price:number, since:string|null}|null}
 */
export function onDemand(items) {
  const hit = (items ?? []).filter((i) => i && i.type === "Consumption" && i.unitOfMeasure === "1 Hour" && i.retailPrice > 0
    && !/spot|low priority/i.test(String(i.meterName)) && !/windows/i.test(String(i.productName)));
  if (hit.length !== 1) return null; // none, or more than one meter we cannot tell apart: no number rather than a guess
  return { price: Number(hit[0].retailPrice), since: hit[0].effectiveStartDate ? String(hit[0].effectiveStartDate).slice(0, 10) : null };
}

/** Read the list prices of every size in SIZES. A size the API does not price is left out. @param {typeof fetch} fetchFn */
export async function fetchList(fetchFn, now = Date.now()) {
  const sizes = {};
  for (const s of SIZES) {
    const q = `armSkuName eq '${s.sku}' and armRegionName eq '${REGION}' and priceType eq 'Consumption'`;
    try {
      const r = await fetchFn(`${API}?$filter=${encodeURIComponent(q)}`, { headers: { accept: "application/json" } });
      if (!r.ok) continue;
      const p = onDemand((await r.json()).Items);
      if (p) sizes[s.sku] = p;
    } catch {}
  }
  return { at: now, region: REGION, sizes };
}

/**
 * @param {{updatedAt:string, gpus:Array<{gpu:string,label:string,index:number,providers:number,available:number|null}>}} idx  latestIndex()
 * @param {{at:number, region:string, sizes:Record<string,{price:number, since:string|null}>}|null} list  fetchList()
 */
export function buildCloud(idx, list) {
  const by = Object.fromEntries((idx?.gpus ?? []).map((g) => [g.gpu, g]));
  const rows = SIZES.map((s) => {
    const g = by[s.gpu], p = list?.sizes?.[s.sku];
    if (!g || !(g.index > 0) || !p) return null;
    const perGpu = r4(p.price / s.gpus);
    return {
      gpu: s.gpu, label: g.label, index: g.index, providers: g.providers, available: g.available ?? null,
      cloud: { provider: "Azure", size: s.size, sku: s.sku, vm: s.vm, region: REGION_LABEL, vmPerHour: p.price, gpus: s.gpus, perGpuHour: perGpu, priceSince: p.since },
      // how many times the list price is the open-market index, and the share of the list price that the difference is
      times: Math.round((perGpu / g.index) * 10) / 10,
      lowerPct: Math.round((1 - g.index / perGpu) * 1000) / 10,
    };
  }).filter(Boolean).sort((a, b) => b.times - a.times);
  return {
    updatedAt: idx?.updatedAt ?? null,
    listReadAt: list ? new Date(list.at).toISOString() : null,
    source: "Azure Retail Prices API, pay-as-you-go, Linux, " + REGION_LABEL + ", no reservation or savings plan",
    gpus: rows,
    notes: [
      "The cloud number is the on-demand price of a whole virtual machine divided by its GPUs. The machine includes CPUs, memory, storage, network, support and a service agreement; a marketplace GPU does not promise those.",
      "List price, not what a large customer pays: reservations, savings plans and negotiated discounts lower it, spot capacity lowers it further.",
      "The open-market number is the FLOPX index: the median of what open GPU marketplaces ask for one GPU-hour. It is a list price too, and availability and reliability vary by host.",
      "Only GPUs that both sides price as the same model are compared. A comparison of prices, not of services, and not advice on where to rent.",
    ],
  };
}
