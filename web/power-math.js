// Power next to rent: the arithmetic behind power.html, kept apart so the tests can run it. Load own-math.js first.
(function (root) {
  // Highest power NVIDIA states for one GPU, in watts. Single cards come from own-math.js; these are the server modules.
  // Left out because no single per-GPU figure could be confirmed: B300, MI300X, and A100 40GB, which is sold in two versions.
  const WATTS = { ...root.FlopxOwn.WATTS, A100_SXM: 400, H100_SXM: 700, H200: 700, H200_NVL: 600, B200: 1000 };
  /** US average retail prices, USD per kWh, October 2026 (EIA, Electric Power Monthly, table 5.3, released 22 December 2026). */
  const PRICES = [{ id: "industry", name: "US industry", kwh: 0.0916 }, { id: "business", name: "US business", kwh: 0.1406 }, { id: "home", name: "US home", kwh: 0.1864 }];
  /** watts at full load, kwh: USD per kWh, rent: USD per hour, extra: percent added for cooling and the rest of the server. Null when an input makes no sense. */
  function power({ watts, kwh, rent, extra = 0 }) {
    if (![watts, kwh, rent, extra].every(Number.isFinite) || !(watts > 0) || kwh < 0 || kwh > 10 || !(rent > 0) || extra < 0 || extra > 300) return null;
    const kw = watts / 1000 * (1 + extra / 100), hour = kw * kwh;
    return { kw, hour, month: hour * 730, share: hour / rent, evenKwh: rent / kw }; // evenKwh: the power price at which one hour of power costs as much as the rent
  }
  /** Every GPU with a known price and wattage, the largest power share first. */
  function rank(gpus, kwh, extra) {
    return gpus.map((g) => ({ g, r: power({ watts: WATTS[g.gpu], kwh, rent: g.index, extra }) })).filter((x) => x.r).sort((a, b) => b.r.share - a.r.share);
  }
  /** Under a dollar in cents, as people say it. */
  const cents = (v) => (v < 0.995 ? `${(v * 100).toFixed(1)}¢` : "$" + v.toFixed(2));
  const pct = (s) => (s > 0 && s < 0.001 ? "under 0.1%" : `${(s * 100).toFixed(1)}%`);
  root.FlopxPower = { WATTS, PRICES, power, rank, cents, pct };
})(globalThis);
