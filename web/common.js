// Shared helpers for every FLOPX page: data loading, formatting, header and footer.
(function () {
  // Fonts: Barlow Condensed for headings, Barlow for text, IBM Plex Mono for data (falls back to system fonts offline).
  if (!document.querySelector("link[data-fonts]")) {
    for (const [rel, href, extra] of [["preconnect", "https://fonts.googleapis.com"], ["preconnect", "https://fonts.gstatic.com", "anonymous"],
      ["stylesheet", "https://fonts.googleapis.com/css2?family=Barlow:wght@400;500;600&family=Barlow+Condensed:wght@600;700&family=IBM+Plex+Mono:wght@400;500&display=swap"]]) {
      const l = document.createElement("link"); l.rel = rel; l.href = href; l.dataset.fonts = "1"; if (extra) l.crossOrigin = extra; document.head.appendChild(l);
    }
  }
  // Theme colors for code-drawn charts. Light grey paper is the default; "dark" is near-black.
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  window.FXT = { ink: () => css("--ink") || "#111111", paper: () => css("--paper") || "#ededea", rgb: () => css("--ink-rgb") || "17,17,17" };
  const PROVIDER_NAMES = { akash: "Akash", lium: "Lium", nosana: "Nosana", spheron: "Spheron" };
  const X_URL = "https://x.com/flopx_xyz";
  const GH_URL = "https://github.com/flopx-xyz/flopx";
  const NAV = [
    ["index.html", "Terminal"], ["overview.html", "Index"], ["markets.html", "Markets"],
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
    const j = await r.json();
    const pts = j.points || [];
    pts.moves = j.moves || null;
    return pts;
  }

  // Under a chart: how much of the move is price, and how much is a marketplace joining or leaving the index.
  function movesNote(pts) {
    const m = pts && pts.moves;
    if (!m || m.indexChange == null) return "";
    const sg = (v) => (v > 0 ? "+" : v < 0 ? "−" : "") + Math.abs(v).toFixed(1) + "%";
    const day = (iso) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
    if (!m.sourceChangesTotal) return `<p class="mu small moves" style="margin-top:16px;line-height:1.6">Index ${sg(m.indexChange)} over this period. The set of marketplaces did not change, so this is a price move.</p>`;
    const c = m.sourceChanges[0];
    const what = [c.joined.length ? esc(c.joined.join(", ")) + " joined" : "", c.left.length ? esc(c.left.join(", ")) + " left" : ""].filter(Boolean).join(", ");
    const lfl = m.likeForLike == null ? "" : ` <b>Same marketplaces: ${sg(m.likeForLike)}.</b>`;
    if (m.sourceChangesTotal > 3) return `<p class="mu small moves" style="margin-top:16px;line-height:1.6">Index ${sg(m.indexChange)} over this period.${lfl} The set of marketplaces in the index changed ${m.sourceChangesTotal} times in this period, last on ${day(c.at)}, so the index move is not a clean price move. Read the second number.</p>`;
    const more = m.sourceChangesTotal > 1 ? ` ${m.sourceChangesTotal} such changes in this period, the latest:` : "";
    return `<p class="mu small moves" style="margin-top:16px;line-height:1.6">Index ${sg(m.indexChange)} over this period.${lfl} Part of the index move is the set of marketplaces changing, not prices.${more} ${what} on ${day(c.at)}${c.changePct == null ? "" : `, which moved the index ${sg(c.changePct)} in one step`}.</p>`;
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
    // a line with the marker colour under it; an invisible strip per point keeps the hover titles
    const xs = (i) => (points.length > 1 ? (i / (points.length - 1)) * W : W / 2);
    const line = points.map((p, i) => (i ? "L" : "M") + xs(i).toFixed(1) + " " + y(p[1]).toFixed(1)).join("");
    const hit = points.map((p, i) => `<rect x="${Math.max(0, xs(i) - bw / 2)}" y="0" width="${Math.max(bw, 1)}" height="${H}" fill="transparent"><title>${new Date(p[0]).toISOString().slice(0, 16).replace("T", " ")} UTC · $${p[1].toFixed(4)}</title></rect>`).join("");
    return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" class="chart" style="height:${H}px">${grid}<path class="ar" d="${line}L${W} ${H}L0 ${H}Z"/><path class="ln" d="${line}"/>${hit}</svg>`;
  }

  /** Method v4: " · held since 5 Dec, 17:30 UTC" for a provider whose price is held from an earlier run, else "". */
  function heldNote(g, p, short) {
    const h = (g.held || []).find((x) => x.provider === p);
    if (!h) return "";
    const t = new Date(h.since);
    const when = t.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }) + ", " + t.toISOString().slice(11, 16) + " UTC";
    if (short) return `<a href="method-v4.html" class="mu" style="display:block;font-size:11px;line-height:1.3" title="No listing for this GPU right now. The last price stays in the index for up to 24 hours.">held · ${when.replace(",", "").replace(" UTC", "")}</a>`;
    return ` <a href="method-v4.html" class="mu" style="font-size:12px;white-space:nowrap" title="This marketplace has no listing for this GPU right now. Its last price stays in the index for up to 24 hours.">held since ${when}</a>`;
  }

  function providerBars(g) {
    const max = Math.max(...Object.values(g.byProvider), g.index);
    return `<div class="prov">${Object.entries(g.byProvider).map(([p, v]) => `
      <div class="row"><span>${esc(pname(p))}${heldNote(g, p, true)}</span><div class="track"><div class="bar" style="width:${(v / max) * 100}%"></div></div><span class="mono">${usd(v)}</span></div>`).join("")}
      <div class="row"><span class="mu">FLOPX index</span><div class="track"><div class="bar" style="width:${(g.index / max) * 100}%;background:var(--ink)"></div></div><span class="mono">${usd(g.index)}</span></div></div>`;
  }

  function header(active) {
    const el = document.getElementById("site-header");
    if (!el) return;
    el.className = "nav";
    el.innerHTML = `<div class="wrap navin">
      <a class="logo" href="index.html"><img src="logo.svg" alt="" width="26" height="26"><span>FLOPX</span></a>
      <nav>${NAV.map(([href, label]) => `<a href="${href}"${label === active ? ' class="on"' : ""}>${label}</a>`).join("")}</nav>
      <div class="cta"><button type="button" class="btn ghost themebtn" id="themebtn" aria-label="Switch theme"></button><a class="btn ghost xbtn" href="${X_URL}" target="_blank" rel="noopener" aria-label="FLOPX on X">𝕏</a><a class="btn ghost" href="token.html">$XFLOP</a><a class="btn solid" href="docs.html">Use the API</a></div></div>`;
    themeButton();
  }

  function themeButton() {
    const b = document.getElementById("themebtn");
    if (!b) return;
    const label = () => (b.textContent = document.documentElement.dataset.theme === "dark" ? "Light" : "Dark");
    label();
    b.onclick = () => {
      const dark = document.documentElement.dataset.theme !== "dark";
      if (dark) document.documentElement.dataset.theme = "dark"; else delete document.documentElement.dataset.theme;
      try { localStorage.setItem("flopxTheme", dark ? "dark" : "light"); } catch {}
      label();
      dispatchEvent(new Event("resize")); // canvases redraw in the new colors
    };
  }

  function footer() {
    const el = document.getElementById("site-footer");
    if (!el) return;
    const CA = "0x82b9519671c05e39f12b67197a6a4f14ead3116d";
    const GH_ICON = `<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.53-1.34-1.29-1.7-1.29-1.7-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5Z"/></svg>`;
    const X_ICON = `<svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M18.9 1.5h3.68l-8.04 9.19L24 22.5h-7.4l-5.8-7.58-6.63 7.58H.48l8.6-9.83L0 1.5h7.59l5.24 6.93 6.07-6.93Zm-1.29 18.8h2.04L6.48 3.6H4.29l13.32 16.7Z"/></svg>`;
    el.innerHTML = `
      <section class="fcta"><div class="wrap fcta-in">
        <div><h2 class="fcta-h">Need a GPU price?<br>Read it in one call.</h2><p>Type a GPU. Get the fair price, the range and the sources.</p></div>
        <div><form class="fcta-form" id="fcta-form"><input id="fcta-q" placeholder="h100, b200, rtx 4090" autocomplete="off" spellcheck="false" aria-label="GPU name"><button type="submit">Get price</button></form>
          <p class="fcta-note">Building an agent? <a href="docs.html">Read the API docs</a></p></div>
      </div></section>
      <div class="wrap fgrid">
        <div class="fbrand"><a class="logo" href="index.html"><img src="logo.svg" alt="" width="28" height="28"><span>FLOPX</span></a>
          <p>One verifiable price per GPU-hour from open GPU marketplaces. Built for AI agents and smart contracts.</p>
          <div class="fsoc"><a href="${GH_URL}" target="_blank" rel="noopener" aria-label="GitHub">${GH_ICON}</a><a href="${X_URL}" target="_blank" rel="noopener" aria-label="X">${X_ICON}</a></div></div>
        <div><b>Index</b><a href="overview.html#board">Board</a><a href="markets.html">Markets</a><a href="overview.html#heat">Heatmap</a><a href="availability.html">Availability</a><a href="overview.html#calc">Calculator</a><a href="fit.html">Model fit</a><a href="receipt.html">Receipt</a><a href="tokens.html">Token prices</a></div>
        <div><b>Build</b><a href="docs.html">Docs</a><a href="docs.html#api">API reference</a><a href="docs.html#x402">Pay per answer</a><a href="widget.html">Widget and badge</a><a href="account.html">API key</a><a href="ask.html">Ask AI</a></div>
        <div><b>Token</b><a href="token.html">$XFLOP</a><a href="https://dexscreener.com/robinhood/0xe03e5d6616b7533662d3337654664229bb3e50b598c0ef116dc40dbace8945da" target="_blank" rel="noopener">DexScreener</a><a href="https://ponsfamily.com/launchpad/${CA}" target="_blank" rel="noopener">Pons</a><a href="docs.html#oracle">Oracle</a></div>
        <div><b>FLOPX</b><a href="why.html">Why FLOPX</a><a href="indices.html">Indices</a><a href="providers.html">Providers</a><a href="numbers.html">Numbers</a><a href="report.html">Weekly report</a><a href="settlement.html">Settlement price</a><a href="cloud.html">Open market vs cloud</a><a href="check.html">Price check</a><a href="quantum.html">Quantum prices</a><a href="quantum-cost.html">Quantum cost guide</a><a href="quantum-gap.html">Quantum gap</a><a href="volatility.html">Volatility</a><a href="method-v4.html">Method v4</a><a href="calc.html">Calculator</a><a href="pro.html">Paid tools</a><a href="roadmap.html">Roadmap</a><a href="changelog.html">Changelog</a><a href="status.html">Status</a><a href="quality.html">Data quality</a><a href="verify.html">Verify</a><a href="oracle.html">Oracle tracking</a><a href="contracts.html">Contracts</a><a href="build.html">Build on the oracle</a><a href="${GH_URL}" target="_blank" rel="noopener">GitHub</a><a href="${X_URL}" target="_blank" rel="noopener">X</a></div>
      </div>
      <div class="fbar"><div class="wrap fbar-in">
        <div class="fca"><b>$XFLOP CA</b><code>${CA}</code><button type="button" id="fca-copy">Copy</button></div>
        <div class="fsrc">Prices come from public offers on Akash, Lium, Nosana and Spheron. Not financial advice.</div>
      </div></div>`;
    const copy = el.querySelector("#fca-copy");
    copy.onclick = () => navigator.clipboard?.writeText(CA).then(() => { copy.textContent = "Copied"; setTimeout(() => (copy.textContent = "Copy"), 1500); });
    el.querySelector("#fcta-form").onsubmit = async (e) => {
      e.preventDefault();
      const q = el.querySelector("#fcta-q").value.trim().toLowerCase().replace(/\s+/g, "");
      if (!q) return;
      try {
        const d = await fetch("/v1/index").then((r) => r.json());
        const g = d.gpus.find((g) => g.gpu.toLowerCase().replace(/_/g, "").includes(q) || g.label.toLowerCase().replace(/\s+/g, "").includes(q));
        location.href = g ? `gpu.html?id=${g.gpu}` : "overview.html#board";
      } catch { location.href = "overview.html#board"; }
    };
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

  window.FX = { load, history, movesNote, findGpu, usd, esc, pname, avail, availPct, availBar, barsSvg, providerBars, heldNote, header, footer, motif, PROVIDER_NAMES };
})();
