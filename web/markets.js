// FLOPX Markets: list, candlestick chart, provider depth, tape, movers. Refreshes every 60s.
(function () {
  const $ = (id) => document.getElementById(id);
  const { usd, esc, pname } = FX;
  const HTTP = location.protocol.startsWith("http");
  let D = null, LIVE = false, sel = null, interval = "1h", candles = [], hover = -1, autoPick = true;

  const chg = (v) => (v == null ? `<span class="mu">—</span>` : `<span class="${v >= 0 ? "up" : "dn"}">${v >= 0 ? "+" : ""}${v.toFixed(1)}%</span>`);

  async function fetchIndex() {
    if (HTTP) { try { const r = await fetch("/v1/index", { cache: "no-store" }); if (r.ok) return { data: await r.json(), live: true }; } catch (_) {} }
    return { data: window.FLOPX_SNAPSHOT, live: false };
  }
  async function fetchJson(url) { if (!HTTP) return null; try { const r = await fetch(url); return r.ok ? r.json() : null; } catch (_) { return null; } }

  // ---------- list ----------
  function renderList() {
    const q = $("mk-q").value.toLowerCase().replace(/\s+/g, "");
    $("mk-rows").innerHTML = D.gpus.filter((g) => !q || (g.label + g.gpu).toLowerCase().replace(/\s+/g, "").includes(q)).map((g) =>
      `<div class="mk-row${g.gpu === sel ? " on" : ""}" data-id="${g.gpu}"><span><b>${esc(g.label)}</b><small>${g.vram} GB · ${g.providers} src</small></span><span class="r">${usd(g.index)}</span><span class="r">${chg(g.change24h)}</span></div>`).join("");
  }

  // ---------- header + panels ----------
  function renderTop() {
    const g = D.gpus.find((x) => x.gpu === sel);
    document.title = `${g.label} · Markets · FLOPX`;
    $("mk-name").textContent = g.label;
    $("mk-live").textContent = LIVE ? "Live" : "Snapshot"; $("mk-live").classList.toggle("warn", !LIVE);
    $("mk-price").textContent = usd(g.index); FXA.blip($("mk-price"));
    $("mk-chg").innerHTML = g.change24h == null ? `<span class="mu">24h: building</span>` : chg(g.change24h) + `<span class="mu"> 24h</span>`;
    const hi = candles.length ? Math.max(...candles.map((c) => c[2])) : g.max, lo = candles.length ? Math.min(...candles.map((c) => c[3])) : g.min;
    $("mk-kpis").innerHTML = [["Period high", usd(hi)], ["Period low", usd(lo)], ["Available now", FX.avail(g)], ["Providers", g.providers]].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join("");
    const max = Math.max(...Object.values(g.byProvider), g.index);
    $("mk-depth").innerHTML = `<div class="prov">${Object.entries(g.byProvider).sort((a, b) => a[1] - b[1]).map(([p, v]) =>
      `<div class="row"><span>${esc(pname(p))}${FX.heldNote(g, p, true)}</span><div class="track"><div class="bar" style="width:${(v / max) * 100}%"></div></div><span class="mono">${usd(v)}</span></div>`).join("")}
      <div class="row"><span class="mu">Range</span><div class="track" style="position:relative"><div class="bar" style="position:absolute;left:${(g.min / max) * 100}%;width:${Math.max(((g.max - g.min) / max) * 100, 1)}%;background:rgba(var(--ink-rgb),.5);box-shadow:none"></div></div><span class="mono">${usd(g.min)}–${usd(g.max)}</span></div></div>`;
    $("mk-spec").innerHTML = [["VRAM", g.vram + " GB"], ["Tier", g.tier], ["Per GB·hr", usd(g.index / g.vram)], ["Per day", usd(g.index * 24)], ["Per month", usd(g.index * 730)], ["8× per month", usd(g.index * 730 * 8)]].map(([k, v]) => `<div>${k}<b>${v}</b></div>`).join("");
  }

  async function renderTape() {
    const h = await fetchJson(`/v1/history/${sel}?range=24h`);
    const pts = h?.points || [];
    if (pts.length < 2) { $("mk-tape").innerHTML = `<div><span>${LIVE ? "collecting, every 5 min" : "snapshot mode"}</span><span>${pts.length} pts</span></div>`; return; }
    $("mk-tape").innerHTML = pts.slice(-30).reverse().map(([t, v], i, a) => {
      const prev = a[i + 1]?.[1]; const d = prev ? ((v - prev) / prev) * 100 : 0;
      return `<div${i === 0 ? ' class="new"' : ""}><span>${new Date(t).toISOString().slice(11, 16)}</span><span>${usd(v)}</span><span class="${d > 0 ? "up" : d < 0 ? "dn" : "mu"}">${d === 0 ? "·" : (d > 0 ? "+" : "") + d.toFixed(2) + "%"}</span></div>`;
    }).join("");
  }

  function renderSide() {
    const movers = D.gpus.filter((g) => g.change24h != null).sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)).slice(0, 8);
    $("mk-movers").innerHTML = movers.length ? movers.map((g) => `<div><span>${esc(g.label)}</span><span>${chg(g.change24h)}</span></div>`).join("") : `<div><span>needs 24h of history</span><span>soon</span></div>`;
    $("mk-src").innerHTML = D.providers.map((p) => `<div><span>${p.ok ? '<span class="up">●</span>' : '<span class="dn">●</span>'} ${esc(p.name)}</span><span>${p.ok ? p.observations + " offers" : "error"}</span></div>`).join("") +
      `<div><span>updated</span><span>${LIVE ? new Date(D.updatedAt).toISOString().slice(11, 19) + " UTC" : "snapshot"}</span></div>`;
  }

  // ---------- candles ----------
  let srcCh = new Map();
  /** Text for a candle in which the set of marketplaces changed, or for the chart as a whole. */
  function srcNote(t) {
    const s = srcCh.get(t);
    if (s) return ` · sources changed${s.joined.length ? ": " + esc(s.joined.join(", ")) + " joined" : ""}${s.left.length ? (s.joined.length ? "," : ":") + " " + esc(s.left.join(", ")) + " left" : ""}`;
    return hover < 0 && srcCh.size ? ` · ○ marks ${srcCh.size} candle${srcCh.size === 1 ? "" : "s"} where a marketplace joined or left` : "";
  }
  async function loadCandles() {
    let r = await fetchJson(`/v1/candles/${sel}?interval=${interval}`);
    candles = r?.candles || []; srcCh = new Map((r?.sourceChanges || []).map((s) => [s.t, s]));
    // While history is young, show the finest interval that has a real shape.
    if (autoPick && LIVE && interval === "1h" && candles.length < 12) {
      interval = "5m"; for (const t of $("mk-int").children) t.classList.toggle("on", t.dataset.i === "5m");
      r = await fetchJson(`/v1/candles/${sel}?interval=5m`); candles = r?.candles || []; srcCh = new Map((r?.sourceChanges || []).map((s) => [s.t, s]));
    }
    autoPick = false;
    const empty = $("mk-empty");
    if (candles.length < 2) { empty.hidden = false; empty.innerHTML = LIVE ? `Building ${interval} candles · ${candles.length} so far.<br>New points arrive every 5 minutes; the 5m view fills first.` : `Candles appear once the live collector has history.<br>Open this page on flopx.xyz.`; }
    else empty.hidden = true;
    draw(); renderTop();
  }

  function draw() {
    const cv = $("mk-canvas"), dpr = window.devicePixelRatio || 1;
    const W = cv.clientWidth, H = cv.clientHeight;
    cv.width = W * dpr; cv.height = H * dpr;
    const ctx = cv.getContext("2d"); ctx.scale(dpr, dpr); ctx.clearRect(0, 0, W, H);
    const padR = 64, padB = 24, padT = 16, cw = W - padR, ch = H - padB - padT;
    if (!candles.length) return;
    let lo = Math.min(...candles.map((c) => c[3])), hi = Math.max(...candles.map((c) => c[2]));
    if (hi - lo < hi * 0.02) { const m = (hi + lo) / 2; lo = m * 0.98; hi = m * 1.02; }
    const y = (v) => padT + (1 - (v - lo) / (hi - lo)) * ch;
    const n = Math.max(candles.length, 16), step = cw / n, bw = Math.max(step * 0.62, 1.5);
    ctx.font = "11px 'IBM Plex Mono', monospace"; ctx.textAlign = "left";
    for (let i = 0; i <= 4; i++) {
      const v = lo + ((hi - lo) * i) / 4, yy = y(v);
      ctx.strokeStyle = `rgba(${FXT.rgb()},.06)`; ctx.beginPath(); ctx.moveTo(0, yy); ctx.lineTo(cw, yy); ctx.stroke();
      ctx.fillStyle = "#6f6f76"; ctx.fillText("$" + v.toFixed(v < 1 ? 3 : 2), cw + 8, yy + 4);
    }
    const x0 = cw - candles.length * step;
    candles.forEach((c, i) => {
      const [t, o, h, l, cl] = c, x = x0 + i * step + step / 2, up = cl >= o;
      const col = up ? FXT.ink() : "#8c8c8c";
      ctx.strokeStyle = col; ctx.fillStyle = up ? `rgba(${FXT.rgb()},.85)` : "rgba(140,140,140,.85)";
      ctx.beginPath(); ctx.moveTo(x, y(h)); ctx.lineTo(x, y(l)); ctx.stroke();
      const top = y(Math.max(o, cl)), bot = y(Math.min(o, cl));
      ctx.fillRect(x - bw / 2, top, bw, Math.max(bot - top, 1.5));
      // a marketplace joined or left the index inside this candle: a hollow dot under it
      if (srcCh.has(t)) { ctx.beginPath(); ctx.arc(x, padT + ch - 5, 3.5, 0, Math.PI * 2); ctx.fillStyle = FXT.paper(); ctx.fill(); ctx.strokeStyle = FXT.ink(); ctx.stroke(); }
      if (i % Math.ceil(candles.length / 6) === 0) { ctx.fillStyle = "#6f6f76"; ctx.fillText(new Date(t).toISOString().slice(interval === "1d" ? 5 : 11, interval === "1d" ? 10 : 16), x - 14, H - 6); }
    });
    const last = candles[candles.length - 1], ly = y(last[4]);
    ctx.setLineDash([3, 4]); ctx.strokeStyle = `rgba(${FXT.rgb()},.5)`; ctx.beginPath(); ctx.moveTo(0, ly); ctx.lineTo(cw, ly); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = FXT.ink(); ctx.fillRect(cw, ly - 9, padR, 18); ctx.fillStyle = FXT.paper(); ctx.fillText("$" + last[4].toFixed(last[4] < 1 ? 3 : 2), cw + 6, ly + 4);
    if (hover >= 0 && candles[hover]) {
      const x = x0 + hover * step + step / 2;
      ctx.strokeStyle = `rgba(${FXT.rgb()},.25)`; ctx.beginPath(); ctx.moveTo(x, padT); ctx.lineTo(x, padT + ch); ctx.stroke();
    }
    const c = candles[hover >= 0 ? hover : candles.length - 1];
    $("mk-ohlc").innerHTML = `${new Date(c[0]).toISOString().slice(0, 16).replace("T", " ")} O<b>${usd(c[1])}</b>H<b>${usd(c[2])}</b>L<b>${usd(c[3])}</b>C<b>${usd(c[4])}</b>n<b>${c[5]}</b>${srcNote(c[0])}`;
    draw.geom = { x0, step };
  }

  async function select(id) {
    sel = id; history.replaceState(null, "", `?id=${id}`);
    renderList(); renderTop(); await Promise.all([loadCandles(), renderTape()]);
  }

  async function refresh() {
    const r = await fetchIndex(); D = r.data; LIVE = r.live;
    renderList(); renderSide(); await Promise.all([loadCandles(), renderTape()]);
  }

  async function main() {
    FX.header("Markets"); FX.footer();
    const r = await fetchIndex(); D = r.data; LIVE = r.live;
    if (!D) return;
    const want = new URLSearchParams(location.search).get("id");
    sel = (D.gpus.find((g) => g.gpu === want) || D.gpus.find((g) => g.gpu === D.headline) || D.gpus[0]).gpu;
    renderSide(); await select(sel);
    $("mk-rows").addEventListener("click", (e) => { const row = e.target.closest(".mk-row"); if (row) select(row.dataset.id); });
    $("mk-q").addEventListener("input", renderList);
    $("mk-int").addEventListener("click", (e) => { const a = e.target.closest("a[data-i]"); if (!a) return; interval = a.dataset.i; for (const t of $("mk-int").children) t.classList.toggle("on", t === a); hover = -1; loadCandles(); });
    const cv = $("mk-canvas");
    cv.addEventListener("mousemove", (e) => { const g = draw.geom; if (!g) return; const i = Math.floor((e.offsetX - g.x0) / g.step); hover = i >= 0 && i < candles.length ? i : -1; draw(); });
    cv.addEventListener("mouseleave", () => { hover = -1; draw(); });
    window.addEventListener("resize", draw);
    document.addEventListener("keydown", (e) => {
      if (e.target.tagName === "INPUT" || !["ArrowUp", "ArrowDown"].includes(e.key)) return;
      const ids = D.gpus.map((g) => g.gpu), i = ids.indexOf(sel); e.preventDefault();
      select(ids[(i + (e.key === "ArrowDown" ? 1 : ids.length - 1)) % ids.length]);
    });
    if (LIVE) setInterval(refresh, 60_000);
  }
  main();
})();
