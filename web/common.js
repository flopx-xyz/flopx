// Shared helpers for every FLOPX page: data loading, formatting, header and footer.
(function () {
  // Fonts: Geist for text, Geist Mono for data (falls back to system fonts offline).
  if (!document.querySelector("link[data-fonts]")) {
    for (const [rel, href, extra] of [["preconnect", "https://fonts.googleapis.com"], ["preconnect", "https://fonts.gstatic.com", "anonymous"],
      ["stylesheet", "https://fonts.googleapis.com/css2?family=Geist:wght@300;400;500;600;700&family=Geist+Mono:wght@400;500;600&display=swap"]]) {
      const l = document.createElement("link"); l.rel = rel; l.href = href; l.dataset.fonts = "1"; if (extra) l.crossOrigin = extra; document.head.appendChild(l);
    }
  }
  const PROVIDER_NAMES = { akash: "Akash", lium: "Lium", nosana: "Nosana", spheron: "Spheron" };
  const X_URL = "https://x.com/flopx_xyz";
  const GH_URL = "https://github.com/flopx-xyz/flopx";
  const NAV = [
    ["index.html", "Index"], ["markets.html", "Markets"], ["index.html#terminal", "Terminal"],
    ["fit.html", "Model fit"], ["ask.html", "Ask"], ["docs.html", "Docs"], ["roadmap.html", "Roadmap"], ["changelog.html", "Changelog"],
  ];

  const usd = (x) => (x == null || !Number.isFinite(x) ? "—" : "$" + (x >= 100 ? x.toFixed(0) : x >= 10 ? x.toFixed(2) : x.toFixed(x < 1 ? 3 : 2)));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const pname = (p) => PROVIDER_NAMES[p] || p;
  /** "6 / 66" GPUs rentable now out of listed; "—" when unknown. */
  const avail = (g) => (g.available == null ? "—" : `${g.available} / ${g.offers}`);
  const availPct = (g) => (g.available == null || !g.offers ? null : Math.round((g.available / g.offers) * 100));
  /** Small inline meter for availability. */
  const availBar = (g) => {
    const p = availPct(g);
    if (p == null) return `<span class="mu">—</span>`;
    return `<span class="av"><i style="width:${p}%"></i></span><span class="mono">${g.available}<span class="mu">/${g.offers}</span></span>`;
  };

  let cache = null;
  /** Live API when served over http(s), otherwise the bundled real snapshot. */
  async function load() {
    if (cache) return cache;
    if (location.protocol.startsWith("http")) {
      try {
        const r = await fetch("/v1/index", { cache: "no-store" });
        if (r.ok) return (cache = { data: await r.json(), live: true });
      } catch (_) { /* offline */ }
    }
    return (cache = { data: window.FLOPX_SNAPSHOT, live: false });
  }

  async function history(gpu, range) {
    if (!location.protocol.startsWith("http")) return [];
    const r = await fetch(`/v1/history/${gpu}?range=${range}`);
    if (!r.ok) return [];
    return (await r.json()).points || [];
  }

  /** Fuzzy GPU lookup: "h100", "4090", "a100 40", "rtx pro" ... */
  function findGpu(gpus, q) {
    const n = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, "");
    const k = n(q);
    if (!k) return null;
    return gpus.find((g) => n(g.gpu) === k || n(g.label) === k)
      || gpus.find((g) => n(g.label).startsWith(k) || n(g.gpu).startsWith(k))
      || gpus.find((g) => n(g.label).includes(k) || n(g.gpu).includes(k))
      || null;
  }

  function barsSvg(points, H = 300) {
    const W = 1000, vs = points.map((p) => p[1]);
    const mn = Math.min(...vs) * 0.97, mx = Math.max(...vs) * 1.01, y = (v) => H - ((v - mn) / (mx - mn || 1)) * H;
    const bw = W / points.length;
    let grid = "";
    for (let i = 1; i <= 3; i++) { const v = mn + ((mx - mn) * i) / 4; grid += `<line x1="0" x2="${W}" y1="${y(v)}" y2="${y(v)}" class="gl"/><text x="${W - 4}" y="${y(v) - 6}" text-anchor="end" class="gt">$${v.toFixed(2)}</text>`; }
    const bars = points.map((p, i) => `<rect x="${i * bw + 1}" y="${y(p[1])}" width="${Math.max(bw - 2, 1)}" height="${H - y(p[1])}" fill="#ffffff" opacity="${0.35 + 0.65 * (i / points.length)}"><title>${new Date(p[0]).toISOString().slice(0, 16).replace("T", " ")} · $${p[1]}</title></rect>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart" style="height:${H}px">${grid}${bars}</svg>`;
  }

  function providerBars(g) {
    const max = Math.max(...Object.values(g.byProvider), g.index);
    return `<div class="prov">${Object.entries(g.byProvider).map(([p, v]) => `
      <div class="row"><span>${esc(pname(p))}</span><div class="track"><div class="bar" style="width:${(v / max) * 100}%"></div></div><span class="mono">${usd(v)}</span></div>`).join("")}
      <div class="row"><span class="mu">FLOPX index</span><div class="track"><div class="bar" style="width:${(g.index / max) * 100}%;background:#fff"></div></div><span class="mono">${usd(g.index)}</span></div></div>`;
  }

  function header(active) {
    const el = document.getElementById("site-header");
    if (!el) return;
    el.className = "nav";
    el.innerHTML = `<div class="wrap navin">
      <a class="logo" href="index.html"><img src="logo.svg" alt="" width="26" height="26"><span>FLOPX</span></a>
      <nav>${NAV.map(([href, label]) => `<a href="${href}"${label === active ? ' class="on"' : ""}>${label}</a>`).join("")}</nav>
      <div class="cta"><a class="btn ghost xbtn" href="${X_URL}" target="_blank" rel="noopener" aria-label="FLOPX on X">𝕏</a><a class="btn ghost" href="token.html">$XFLOP</a><a class="btn solid" href="docs.html">Use the API</a></div></div>`;
  }

  function footer() {
    const el = document.getElementById("site-footer");
    if (!el) return;
    el.innerHTML = `<div class="wrap foot">
      <div><a class="logo" href="index.html"><img src="logo.svg" alt="" width="26" height="26"><span>FLOPX</span></a><p class="mu">GPU spot index for agents and contracts.</p></div>
      <div class="cols">
        <div><b>Product</b><a href="index.html">Index</a><a href="index.html#terminal">Terminal</a><a href="fit.html">Model fit</a><a href="index.html#calc">Calculator</a><a href="token.html">$XFLOP</a></div>
        <div><b>Developers</b><a href="docs.html">Docs</a><a href="docs.html#api">API</a><a href="account.html">API key</a><a href="docs.html#method">Method</a><a href="changelog.html">Changelog</a></div>
        <div><b>Project</b><a href="roadmap.html">Roadmap</a><a href="status.html">Status</a><a href="quantum.html">Quantum prices</a><a href="report-2026-12-03.html">Market report</a><a href="${GH_URL}" target="_blank" rel="noopener">GitHub · source</a><a href="${X_URL}" target="_blank" rel="noopener">X · @flopx_xyz</a><a href="https://dexscreener.com/robinhood/0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da" target="_blank" rel="noopener">DexScreener</a><a href="https://ponsfamily.com/launchpad/0x82b9519671c05e39f12b67197a6a4f14ead3116d" target="_blank" rel="noopener">Pons</a></div>
      </div></div>
      <div class="wrap disc">Independent project. Not affiliated with Robinhood Markets, Inc., Akash Network, Lium or any GPU provider. Prices are public on-demand marketplace prices and may differ from what you pay. Not financial advice.</div>`;
  }

  function motif(el, seed = 42) {
    if (!el) return;
    let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    let g = "";
    for (let x = 0; x < 44; x++) for (let y = 0; y < 26; y++) {
      const h = Math.sin(x / 5) * 6 + 13 + rnd() * 4;
      if (y > h) g += `<rect x="${x * 14}" y="${y * 14}" width="9" height="9" fill="${rnd() > 0.97 ? "#ffffff" : "#222"}"/>`;
    }
    el.innerHTML = `<svg width="620" height="370">${g}</svg>`;
  }

  window.FX = { load, history, findGpu, usd, esc, pname, avail, availPct, availBar, barsSvg, providerBars, header, footer, motif, PROVIDER_NAMES };
})();
