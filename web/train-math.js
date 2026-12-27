// What a training run costs to rent: the arithmetic behind train.html, kept apart so the tests can run it.
(function (root) {
  /** Runs their makers have published. days for Llama is worked out: 30.84M GPU-hours / 16,000 GPUs / 24. */
  const RUNS = [
    { id: "grok", name: "Grok, 3.6T", gpu: "B300", gpus: 220000, days: 20 },
    { id: "llama", name: "Llama 3.1 405B", gpu: "H100_SXM", gpus: 16000, days: 80.3 },
    { id: "week", name: "8 GPUs for a week", gpu: "H100_SXM", gpus: 8, days: 7 },
    { id: "weekend", name: "One card, one weekend", gpu: "RTX4090", gpus: 1, days: 2 },
  ];
  /** price: USD per GPU-hour. available: GPUs reported free now, or null when no marketplace says. Null when an input makes no sense. */
  function train({ gpus, days, price, available = null }) {
    if (![gpus, days, price].every(Number.isFinite) || !Number.isInteger(gpus) || gpus < 1 || gpus > 1e7 || !(days > 0 && days <= 3650) || !(price > 0)) return null;
    const hours = gpus * days * 24, free = Number.isFinite(available) && available >= 0 ? available : null;
    return {
      hours, cost: hours * price, perDay: gpus * 24 * price,
      share: free == null ? null : Math.min(1, free / gpus),         // part of the order the free GPUs could fill
      freeDays: free > 0 && free < gpus ? hours / free / 24 : null,  // the same GPU-hours on only the free ones, by plain division
    };
  }
  const cut = (v, d) => v.toFixed(d).replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, "");
  /** Large sums in words, small ones in full. */
  function money(v) {
    if (v >= 999.5e6) return `$${cut(v / 1e9, 2)} billion`;
    if (v >= 999500) return `$${cut(v / 1e6, 1)} million`;
    return "$" + v.toLocaleString("en-US", v < 100 ? { minimumFractionDigits: 2, maximumFractionDigits: 2 } : { maximumFractionDigits: 0 });
  }
  function count(v) { return v >= 999500 ? `${cut(v / 1e6, 1)} million` : Math.round(v).toLocaleString("en-US"); }
  function span(days) {
    const one = (v, w) => `${v} ${w}${v === "1" ? "" : "s"}`;
    if (days < 60) return one(cut(days, days < 10 ? 1 : 0), "day");
    if (days < 730) return one(String(Math.round(days / 30.4375)), "month");
    return one(Math.round(days / 365.25).toLocaleString("en-US"), "year");
  }
  root.FlopxTrain = { RUNS, train, money, count, span };
})(globalThis);
