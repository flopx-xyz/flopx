// $XFLOP chart in the site's black-and-white style. Candles from /v1/token/ohlcv (our on-chain swap log), stats from /v1/token/stats (DexScreener).
(function () {
  const $ = (id) => document.getElementById(id);
  const cv = $("tk-canvas");
  if (!cv) return;
  let tf = "15m", mode = "mcap", candles = [], stats = null, hover = -1, geom = null;

  // $0.0₅8164 style for tiny prices
  const SUB = "₀₁₂₃₄₅₆₇₈₉";
  function tiny(x) {
    if (x == null || !Number.isFinite(x)) return "—";
    if (x >= 0.01) return "$" + x.toFixed(4);
    const s = x.toFixed(20).split(".")[1];
    const z = s.match(/^0*/)[0].length;
    const sig = s.slice(z, z + 4).replace(/0+$/, "") || "0";
    return "$0.0" + String(z).split("").map((d) => SUB[d]).join("") + sig;
  }
  const big = (x) => (x == null || !Number.isFinite(x) ? "—" : x >= 1e6 ? "$" + (x / 1e6).toFixed(2) + "M" : x >= 1e3 ? "$" + (x / 1e3).toFixed(2) + "K" : "$" + x.toFixed(0));
  const pct = (x) => (x == null ? `<span class="mu">—</span>` : `<span class="${x >= 0 ? "up" : "dn"}">${x >= 0 ? "+" : ""}${x.toFixed(2)}%</span>`);
  const factor = () => (stats && stats.marketCap && stats.priceUsd ? stats.marketCap / stats.priceUsd : 1e9);
  const val = (v) => (mode === "mcap" ? v * factor() : v);
  const fmt = (v) => (mode === "mcap" ? big(v) : tiny(v));

  async function get(path) { try { const r = await fetch(path, { cache: "no-store" }); return r.ok ? r.json() : null; } catch { return null; } }

  function renderStats() {
    const s = stats;
    if (!s) { $("tk-live").textContent = "Offline"; $("tk-live").classList.add("warn"); return; }
    $("tk-px").textContent = tiny(s.priceUsd);
    const src = { dexscreener: "DexScreener", geckoterminal: "GeckoTerminal", "flopx-chain": "our own swap log (no liquidity figure; 24h change is of the price in ETH)" }[s.source];
    if (src && $("tk-src")) $("tk-src").textContent = src + (s.stale ? ", last good copy" : "");
    $("tk-chg").innerHTML = s.change.h24 == null ? "" : pct(s.change.h24) + `<span class="mu"> 24h</span>`;
    $("tk-chips").innerHTML = [["5m", s.change.m5], ["1h", s.change.h1], ["6h", s.change.h6], ["24h", s.change.h24]].map(([k, v]) => `<div><span>${k}</span>${pct(v)}</div>`).join("");
    const b = s.txns24h.buys ?? 0, se = s.txns24h.sells ?? 0, share = b + se ? Math.round((b / (b + se)) * 100) : 50;
    $("tk-stats").innerHTML = [["Market cap", big(s.marketCap)], ["Liquidity", big(s.liquidityUsd)], ["Volume 24h", big(s.volume24h)],
      ["Txns 24h", `${b + se}<small> <span class="up">${b}</span> / <span class="dn">${se}</span></small>`], ["Buy share", `${share}%<span class="tkm"><i style="width:${share}%"></i></span>`]]
      .map(([k, v]) => `<div><div class="k">${k}</div><div class="v">${v}</div></div>`).join("");
  }

  function draw() {
    const dpr = devicePixelRatio || 1, W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
    ctx.font = "11px 'IBM Plex Mono', monospace";
    if (candles.length < 2) { ctx.fillStyle = "#8b8b92"; ctx.textAlign = "center"; ctx.fillText("Loading market data…", W / 2, H / 2); return; }
    const padR = 74, padB = 26, padT = 14, volH = Math.round(H * 0.18), cw = W - padR, ch = H - padB - padT - volH - 8;
    const cs = candles.map(([t, o, h, l, c, v]) => [t, val(o), val(h), val(l), val(c), v]);
    let lo = Math.min(...cs.map((c) => c[3])), hi = Math.max(...cs.map((c) => c[2]));
    const pad = (hi - lo) * 0.08 || hi * 0.05; lo -= pad; hi += pad;
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * ch;
    const n = Math.max(cs.length, 40), step = cw / n, bw = Math.max(step * 0.64, 1.5), x0 = cw - cs.length * step;
    const vmax = Math.max(...cs.map((c) => c[5]), 1);
    // grid + axis
    ctx.textAlign = "left";
    for (let i = 0; i <= 4; i++) { const v = lo + ((hi - lo) * i) / 4, yy = y(v);
      ctx.strokeStyle = `rgba(${FXT.rgb()},.06)`; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(cw, yy); ctx.stroke();
      ctx.fillStyle = "#6f6f76"; ctx.fillText(fmt(v), cw + 8, yy + 4); }
    // candles: up = solid white, down = hollow grey
    cs.forEach(([t, o, h, l, c, v], i) => {
      const x = x0 + i * step + step / 2, up = c >= o;
      ctx.strokeStyle = up ? FXT.ink() : "#8c8c8c"; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(x, y(h)); ctx.lineTo(x, y(l)); ctx.stroke();
      const top = y(Math.max(o, c)), bh = Math.max(Math.abs(y(o) - y(c)), 1.5);
      if (up) { ctx.fillStyle = FXT.ink(); ctx.fillRect(x - bw / 2, top, bw, bh); }
      else { ctx.fillStyle = FXT.paper(); ctx.fillRect(x - bw / 2, top, bw, bh); ctx.strokeRect(x - bw / 2 + 0.5, top + 0.5, bw - 1, bh - 1); }
      const vh = (v / vmax) * volH; ctx.fillStyle = up ? `rgba(${FXT.rgb()},.35)` : "rgba(140,140,140,.25)";
      ctx.fillRect(x - bw / 2, H - padB - vh, bw, vh);
      if (i % Math.ceil(cs.length / 6) === 0) { ctx.fillStyle = "#6f6f76"; const d = new Date(t).toISOString(); ctx.fillText(tf === "1d" ? d.slice(5, 10) : d.slice(11, 16), x - 16, H - 8); }
    });
    // last price line
    const last = cs[cs.length - 1], ly = y(last[4]);
    ctx.setLineDash([3, 4]); ctx.strokeStyle = `rgba(${FXT.rgb()},.45)`; ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(cw, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = FXT.ink(); ctx.fillRect(cw + 2, ly - 10, padR - 4, 20); ctx.fillStyle = FXT.paper(); ctx.fillText(fmt(last[4]), cw + 7, ly + 4);
    if (hover >= 0) { const x = x0 + hover * step + step / 2; ctx.strokeStyle = `rgba(${FXT.rgb()},.25)`; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, H - padB); ctx.stroke(); }
    const h = cs[hover >= 0 ? hover : cs.length - 1];
    $("tk-ohlc").innerHTML = `${new Date(h[0]).toISOString().slice(0, 16).replace("T", " ")} O<b>${fmt(h[1])}</b>H<b>${fmt(h[2])}</b>L<b>${fmt(h[3])}</b>C<b>${fmt(h[4])}</b>V<b>${big(h[5])}</b>`;
    geom = { x0, step };
  }

  async function load() {
    const [s, o] = await Promise.all([get("/v1/token/stats"), get(`/v1/token/ohlcv?tf=${tf}`)]);
    if (s) stats = s; if (o && o.candles) candles = o.candles;
    renderStats(); draw();
  }

  $("tk-tf").addEventListener("click", (e) => { const a = e.target.closest("a[data-tf]"); if (!a) return; tf = a.dataset.tf; for (const t of $("tk-tf").children) t.classList.toggle("on", t === a); hover = -1; load(); });
  $("tk-mode").addEventListener("click", (e) => { const a = e.target.closest("a[data-m]"); if (!a) return; mode = a.dataset.m; for (const t of $("tk-mode").children) t.classList.toggle("on", t === a); draw(); });
  cv.addEventListener("mousemove", (e) => { if (!geom) return; const i = Math.floor((e.offsetX - geom.x0) / geom.step); hover = i >= 0 && i < candles.length ? i : -1; draw(); });
  cv.addEventListener("mouseleave", () => { hover = -1; draw(); });
  addEventListener("resize", draw);
  load(); setInterval(load, 60_000);
})();
