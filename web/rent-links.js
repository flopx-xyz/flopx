// Where to rent a GPU on each marketplace: the marketplace's own page for that model, or its general page when it has none.
// Plain links without referral codes. Checked by scripts/check-rent-links.mjs.
(function (root) {
  const LIUM = "https://lium.io/gpu/", AKASH = "https://akash.network/pricing/gpus/", SPHERON = "https://www.spheron.network/gpu-rental/";
  const PAGES = {
    lium: [LIUM, "", "https://lium.io/gpu-rental", { H100_SXM: "h100", H200: "h200", H200_NVL: "h200-nvl", B200: "b200", B300: "b300-sxm6-ac", A100_SXM: "a100-sxm4-80gb", A100_PCIE: "a100-80gb-pcie", L40S: "l40s", L40: "l40", A40: "a40", RTX6000_ADA: "rtx-6000-ada-generation", RTX5090: "rtx-5090", RTX4090: "rtx-4090", RTX3090: "rtx-3090", RTX5080: "rtx-5080", RTX5070: "rtx-5070", RTX4070: "rtx-4070", RTX3060: "rtx-3060", RTX_PRO_6000: "rtx-pro-6000-blackwell-server-edition" }],
    akash: [AKASH, "/", AKASH, { H100_SXM: "h100", H200: "h200", B200: "b200", B300: "b300", A100_SXM: "a100", RTX_PRO_6000: "rtx-pro-6000-server" }],
    spheron: [SPHERON, "/", SPHERON, { H100_SXM: "h100", H100_PCIE: "h100", H200: "h200", B200: "b200", B300: "b300", A100_SXM: "a100", A100_PCIE: "a100", MI300X: "mi300x", L40S: "l40s", RTX_PRO_6000: "rtx-pro-6000", RTX5090: "rtx-5090", RTX4090: "rtx-4090" }],
    nosana: ["", "", "https://deploy.nosana.com/", {}],
  };
  /** @returns {string|null} the page to open, or null for a marketplace we have no address for */
  function rentUrl(marketplace, gpu) {
    const p = Object.hasOwn(PAGES, marketplace) ? PAGES[marketplace] : null;
    if (!p) return null;
    return Object.hasOwn(p[3], gpu) ? p[0] + p[3][gpu] + p[1] : p[2];
  }
  root.FlopxRent = { rentUrl, PAGES };
})(typeof window === "undefined" ? globalThis : window);
