// Price of 1M generated tokens: the FLOPX GPU index divided by published inference throughput.
//
//   USD per 1M output tokens = index (USD per GPU-hour) / (tokens per second per GPU x 3600) x 1,000,000
//
// Throughput comes from MLPerf Inference (MLCommons), closed division, datacenter suite, Offline scenario,
// available systems, one node: the best published result per GPU and model, divided by the number of GPUs
// in the system. Offline is the throughput at full load with the best-tuned software of each submitter, so
// these are BEST-CASE costs: a real deployment with fewer concurrent requests or a less tuned stack pays more.
// Results: https://github.com/mlcommons/inference_results_v5.1 and inference_results_v5.0 (summary_results.json).
// Tokens are output tokens, as MLPerf counts them for these LLM benchmarks.

export const MODELS = {
  "llama2-70b": { label: "Llama 2 70B", note: "MLPerf llama2-70b-99 (99% of FP32 accuracy), OpenOrca prompts" },
  "llama3.1-8b": { label: "Llama 3.1 8B", note: "MLPerf llama3.1-8b, CNN/DailyMail summarization" },
};

/** One row per GPU and model: best Offline result per GPU, from the MLCommons summary files. */
export const BENCH = [
  { model: "llama2-70b", gpu: "B200", tokensPerSec: 12863.6, systemGpus: 8, accelerator: "NVIDIA B200-SXM-180GB", weights: "fp4", submitter: "Lenovo", result: "5.1-0061", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/Lenovo/results/SR680a_V3_B200SXMx8_TRT" },
  { model: "llama2-70b", gpu: "H200", tokensPerSec: 4414.6, systemGpus: 8, accelerator: "NVIDIA H200-SXM-141GB", weights: "fp8", submitter: "Dell", result: "5.1-0026", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/Dell/results/XE9680_H200_SXM_141GBx8_TRT" },
  { model: "llama2-70b", gpu: "H200_NVL", tokensPerSec: 3908.4, systemGpus: 8, accelerator: "NVIDIA H200-NVL-141GB", weights: "fp8", submitter: "Dell", result: "5.1-0023", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/Dell/results/XE7745_H200_NVL_141GBx8_TRT" },
  { model: "llama2-70b", gpu: "H100_SXM", tokensPerSec: 3913.4, systemGpus: 8, accelerator: "NVIDIA H100-SXM-80GB", weights: "fp8", submitter: "NVIDIA", result: "5.0-0057", details: "https://github.com/mlcommons/inference_results_v5.0/tree/main/closed/NVIDIA/results/DGX-H100_H100-SXM-80GBx8_TRT" },
  { model: "llama2-70b", gpu: "H100_PCIE", tokensPerSec: 1753.3, systemGpus: 4, accelerator: "NVIDIA H100-PCIe-80GB", weights: "fp8", submitter: "Quanta Cloud Technology", result: "5.0-0064", details: "https://github.com/mlcommons/inference_results_v5.0/tree/main/closed/Quanta_Cloud_Technology/results/D54U_3U_H100_PCIe_80GBx4_TRT" },
  { model: "llama2-70b", gpu: "H100_NVL", tokensPerSec: 2260.6, systemGpus: 8, accelerator: "NVIDIA H100-NVL-94GB", weights: "fp8", submitter: "Fujitsu", result: "5.0-0023", details: "https://github.com/mlcommons/inference_results_v5.0/tree/main/closed/Fujitsu/results/H100-NVL-94GBx8_TRT" },
  { model: "llama2-70b", gpu: "MI300X", tokensPerSec: 3481.8, systemGpus: 8, accelerator: "AMD Instinct MI300X 192GB HBM3", weights: "fp8", submitter: "MangoBoost", result: "5.1-0066", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/MangoBoost/results/8xMI300X_2xEPYC_9534" },
  { model: "llama2-70b", gpu: "RTX_PRO_6000", tokensPerSec: 3275.7, systemGpus: 8, accelerator: "NVIDIA RTX PRO 6000 Blackwell Server Edition", weights: "fp4", submitter: "HPE", result: "5.1-0051", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/HPE/results/HPE_PROLIANT_DL380A_RTX_PRO_6000_PCIE_96GBx8_TRT_TRT" },
  { model: "llama2-70b", gpu: "L40S", tokensPerSec: 457, systemGpus: 8, accelerator: "NVIDIA L40S", weights: "fp16", submitter: "HPE", result: "5.0-0046", details: "https://github.com/mlcommons/inference_results_v5.0/tree/main/closed/HPE/results/HPE_ProLiant_DL380a_L40S_PCIe_48GBx8_TRT_9.0" },
  { model: "llama3.1-8b", gpu: "B200", tokensPerSec: 18370, systemGpus: 8, accelerator: "NVIDIA B200-SXM-180GB", weights: "fp4", submitter: "Lenovo", result: "5.1-0062", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/Lenovo/results/SR780a_V3_B200SXMx8_TRT" },
  { model: "llama3.1-8b", gpu: "H200", tokensPerSec: 8254.6, systemGpus: 8, accelerator: "NVIDIA H200-SXM-141GB", weights: "fp8", submitter: "HPE", result: "5.1-0049", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/HPE/results/HPE_Cray_XD670_H200_SXM_141GBx8_TRT" },
  { model: "llama3.1-8b", gpu: "H200_NVL", tokensPerSec: 6347.1, systemGpus: 8, accelerator: "NVIDIA H200-NVL-141GB", weights: "fp8", submitter: "Cisco", result: "5.1-0011", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/Cisco/results/C845A_H200_NVLx8_TRT" },
  { model: "llama3.1-8b", gpu: "H100_SXM", tokensPerSec: 5777.1, systemGpus: 1, accelerator: "NVIDIA H100-SXM-80GB", weights: "fp8", submitter: "RedHat", result: "5.1-0083", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/RedHat/results/XE8640_4xH100_vLLM" },
  { model: "llama3.1-8b", gpu: "L40S", tokensPerSec: 1642.2, systemGpus: 1, accelerator: "NVIDIA L40S", weights: "fp8", submitter: "RedHat", result: "5.1-0082", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/RedHat/results/IBM_Cloud_gx3-48x240x2l40s_vLLM" },
  { model: "llama3.1-8b", gpu: "RTX_PRO_6000", tokensPerSec: 5855.2, systemGpus: 8, accelerator: "NVIDIA RTX PRO 6000 Blackwell Server Edition", weights: "fp4", submitter: "HPE", result: "5.1-0051", details: "https://github.com/mlcommons/inference_results_v5.1/tree/main/closed/HPE/results/HPE_PROLIANT_DL380A_RTX_PRO_6000_PCIE_96GBx8_TRT_TRT" },
];

/** Where the benchmarked card differs from what the index lists. */
const GPU_NOTES = {
  RTX_PRO_6000: "Benchmark is the Server Edition; the index may include Workstation Edition listings (same chip and memory).",
};

const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

/**
 * @param {{updatedAt:string, gpus:Array<{gpu:string,label:string,index:number,available:number|null,providers:number}>}} idx
 */
export function tokenPrices(idx) {
  const byGpu = Object.fromEntries(idx.gpus.map((g) => [g.gpu, g]));
  const models = Object.entries(MODELS).map(([id, m]) => {
    const rows = BENCH.filter((b) => b.model === id && byGpu[b.gpu]?.index > 0).map((b) => {
      const g = byGpu[b.gpu];
      return {
        gpu: b.gpu, label: g.label, gpuPerHour: g.index, available: g.available ?? null, providers: g.providers,
        tokensPerSecPerGpu: b.tokensPerSec, tokensPerHourPerGpu: Math.round(b.tokensPerSec * 3600),
        usdPerMillionTokens: round((g.index / (b.tokensPerSec * 3600)) * 1e6, 4),
        ...(GPU_NOTES[b.gpu] ? { note: GPU_NOTES[b.gpu] } : {}),
        benchmark: { accelerator: b.accelerator, weights: b.weights, submitter: b.submitter, systemGpus: b.systemGpus, result: b.result, round: "v" + b.result.slice(0, 3), details: b.details },
      };
    }).sort((a, b) => a.usdPerMillionTokens - b.usdPerMillionTokens);
    /** cheapest per weight precision, so fp4 and fp8 results are not compared as if equal */
    const byWeights = {};
    for (const r of rows) byWeights[r.benchmark.weights] ??= { gpu: r.gpu, label: r.label, usdPerMillionTokens: r.usdPerMillionTokens };
    return { model: id, label: m.label, benchmark: m.note, cheapest: rows[0] ?? null, cheapestByWeights: byWeights, gpus: rows };
  });
  return {
    updatedAt: idx.updatedAt, unit: "USD per 1M output tokens", formula: "gpuPerHour / (tokensPerSecPerGpu * 3600) * 1e6",
    caveat: "Best case: MLPerf Offline throughput at full load with each submitter's tuned software. Real deployments usually get less throughput and pay more per token. Weights differ by result (fp4 on Blackwell, fp8 or fp16 elsewhere).",
    source: "MLPerf Inference v5.0 and v5.1, closed division, datacenter, Offline, available systems (MLCommons)",
    models,
  };
}
