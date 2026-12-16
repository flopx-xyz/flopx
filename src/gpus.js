// Canonical GPU catalog and name normalization across providers.

/** @typedef {{id:string,label:string,vram:number,tier:"datacenter"|"workstation"|"consumer",oracle?:false}} Gpu  oracle: false = in the index, not written on-chain */

/** @type {Gpu[]} */
export const GPUS = [
  { id: "B300", label: "B300", vram: 288, tier: "datacenter" },
  { id: "B200", label: "B200", vram: 192, tier: "datacenter" },
  { id: "H200", label: "H200 SXM", vram: 141, tier: "datacenter" },
  { id: "H200_NVL", label: "H200 NVL", vram: 141, tier: "datacenter" },
  { id: "H100_SXM", label: "H100 SXM", vram: 80, tier: "datacenter" },
  { id: "H100_PCIE", label: "H100 PCIe", vram: 80, tier: "datacenter" },
  { id: "H100_NVL", label: "H100 NVL", vram: 94, tier: "datacenter" },
  { id: "A100_SXM", label: "A100 SXM 80GB", vram: 80, tier: "datacenter" },
  { id: "A100_PCIE", label: "A100 PCIe 80GB", vram: 80, tier: "datacenter" },
  { id: "A100_40G", label: "A100 40GB", vram: 40, tier: "datacenter" },
  { id: "MI300X", label: "MI300X", vram: 192, tier: "datacenter" },
  { id: "L40S", label: "L40S", vram: 48, tier: "datacenter" },
  { id: "L40", label: "L40", vram: 48, tier: "datacenter" },
  { id: "A40", label: "A40", vram: 48, tier: "datacenter" },
  { id: "RTX_PRO_6000", label: "RTX PRO 6000", vram: 96, tier: "workstation" },
  { id: "RTX6000_ADA", label: "RTX 6000 Ada", vram: 48, tier: "workstation" },
  { id: "RTX5090", label: "RTX 5090", vram: 32, tier: "consumer" },
  { id: "RTX4090", label: "RTX 4090", vram: 24, tier: "consumer" },
  { id: "RTX3090", label: "RTX 3090", vram: 24, tier: "consumer" },
  // Mid-range cards, from v0.70. Two or three marketplaces list them, few GPUs each: index only, the oracle does not carry them.
  { id: "RTX5080", label: "RTX 5080", vram: 16, tier: "consumer", oracle: false },
  { id: "RTX5070", label: "RTX 5070", vram: 12, tier: "consumer", oracle: false },
  { id: "RTX4070", label: "RTX 4070", vram: 12, tier: "consumer", oracle: false },
  { id: "RTX3060", label: "RTX 3060", vram: 12, tier: "consumer", oracle: false },
];

export const GPU_BY_ID = Object.fromEntries(GPUS.map((g) => [g.id, g]));

/** Does the oracle carry this id? Basket ids (IDX_*) are not in the catalog and are carried. @param {string} id */
export const onOracle = (id) => GPU_BY_ID[id]?.oracle !== false;

/** The headline index chip. */
export const HEADLINE = "H100_SXM";

/**
 * Map a provider's GPU name (and VRAM in GB when known) to a catalog id.
 * Returns null for GPUs the index does not track.
 * @param {string} raw
 * @param {number} [vramGb]
 * @returns {string|null}
 */
export function normalizeGpu(raw, vramGb) {
  if (!raw) return null;
  const s = String(raw).toLowerCase().replace(/[_\-]+/g, " ").replace(/\s+/g, " ").trim();
  const has = (re) => re.test(s);

  if (has(/\bmig\b/)) return null; // GPU slices are not whole-GPU prices
  if (has(/\bb300\b/)) return "B300";
  if (has(/\bb200\b/)) return "B200";
  if (has(/\bh200\b/)) return has(/\bnvl\b/) ? "H200_NVL" : "H200";
  if (has(/\bh100\b/)) {
    if (has(/\bnvl\b/)) return "H100_NVL";
    if (has(/\bpcie\b/)) return "H100_PCIE";
    return "H100_SXM";
  }
  if (has(/\ba100\b/)) {
    if ((vramGb && vramGb < 60) || has(/\b40 ?gb?\b/)) return "A100_40G";
    if (has(/\bpcie\b/)) return "A100_PCIE";
    return "A100_SXM";
  }
  if (has(/\bmi300x\b/)) return "MI300X";
  if (has(/\bl40s\b/)) return "L40S";
  if (has(/\bl40\b/)) return "L40";
  if (has(/(^|\s)a40(\s|$)/)) return "A40";
  if (has(/\b(rtx ?)?pro ?6000/)) return "RTX_PRO_6000";
  if (has(/\b6000 ?ada\b/) || has(/\brtx6000ada\b/)) return "RTX6000_ADA";
  if (has(/\b5090\b/)) return "RTX5090"; // "5090d" (China variant) does not match \b5090\b
  if (has(/\b4090\b/)) return "RTX4090";
  if (has(/\b3090\b/) && !has(/\b3090 ?ti\b/)) return "RTX3090";
  // Mid-range: the whole name must match, so Ti, SUPER and laptop chips (different GPUs) stay out, and so does the 8 GB RTX 3060.
  const mid = s.match(/^(?:nvidia )?(?:geforce )?(?:rtx ?)?(3060|4070|5070|5080)(?: pcie)?(?: (\d+) ?gb)?$/);
  if (mid) {
    const id = "RTX" + mid[1], gb = vramGb || Number(mid[2]) || 0;
    return gb && gb < GPU_BY_ID[id].vram * 0.9 ? null : id;
  }
  // Akash style compact names: rtx4090, rtx3090ti, pro6000se
  const m = s.match(/\brtx(\d{4})(ti|d)?\b/);
  if (m && !m[2]) return { 5090: "RTX5090", 4090: "RTX4090", 3090: "RTX3090" }[m[1]] ?? null;
  return null;
}
