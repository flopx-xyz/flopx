// Rent or buy: the arithmetic behind rent-or-buy.html, kept apart so the tests can run it.
(function (root) {
  // Cards sold one by one, with the board power NVIDIA states for them, in watts. SXM modules are left out: they are sold as whole servers.
  const WATTS = { RTX3060: 170, RTX3090: 350, RTX4070: 200, RTX4090: 450, RTX5070: 250, RTX5080: 360, RTX5090: 575, RTX6000_ADA: 300, RTX_PRO_6000: 600, A40: 300, L40: 300, L40S: 350, A100_PCIE: 300, H100_PCIE: 350 };
  /** card, resale: USD. rent: USD per hour. watts at full load, kwh: USD per kWh, hours: hours used a day. Null when an input makes no sense. */
  function own({ card, resale = 0, rent, watts, kwh, hours }) {
    if (![card, resale, rent, watts, kwh, hours].every(Number.isFinite)) return null;
    if (!(card > 0) || resale < 0 || !(rent > 0) || !(watts > 0) || kwh < 0 || !(hours > 0 && hours <= 24)) return null;
    const power = watts / 1000 * kwh, saved = rent - power, net = Math.max(0, card - resale);
    const even = saved > 0 ? net / saved : null; // hours of use after which owning has cost less than renting
    return { power, saved, net, evenHours: even, evenDays: even == null ? null : even / hours, rentYear: rent * hours * 365, powerYear: power * hours * 365 };
  }
  /** Days in words a person reads at a glance. */
  function span(days) {
    const one = (v, w) => `${v} ${w}${v === "1" ? "" : "s"}`;
    if (days < 1) return "less than a day";
    if (days < 60) return one(String(Math.round(days)), "day");
    if (days < 730) return one(String(Math.round(days / 30.4375)), "month");
    return one((days / 365.25).toFixed(1).replace(/\.0$/, ""), "year");
  }
  root.FlopxOwn = { WATTS, own, span };
})(globalThis);
