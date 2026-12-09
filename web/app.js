// FLOPX homepage: stats, terminal, headline index, board, heatmap, calculator.
(function () {
  const $ = (id) => document.getElementById(id);
  const { usd, esc, pname } = FX;
  const perGb = (g) => (g.vram ? g.index / g.vram : null);
  let D = null, LIVE = false, range = "7d";

  // ---------- stats + strip ----------
  function renderStats() {
    const okP = D.providers.filter((p) => p.ok).length;
    const offers = D.gpus.reduce((a, g) => a + g.offers, 0);
    const t = new Date(D.updatedAt);
    const stats = [["Providers " + (LIVE ? "live" : "sampled"), `${okP} / ${D.providers.length}`], ["GPU models", D.gpus.length], ["Offers sampled", offers.toLocaleString("en-US")], ["Method", "v" + D.method], [LIVE ? "Last update" : "Snapshot", LIVE ? t.toISOString().slice(11, 19) + " UTC" : t.toISOString().slice(0, 10)]];
    $("stats").innerHTML = stats.map(([k, v]) => `<div><div class="k">${k}</div><div class="v mono">${v}</div></div>`).join("");
    const strip = D.gpus.map((g) => `${g.label} ${g.index.toFixed(2)}${g.change24h == null ? "" : (g.change24h >= 0 ? " ▲" : " ▼") + Math.abs(g.change24h).toFixed(1) + "%"}`).join(" · ");
    $("strip").textContent = (strip + " · ").repeat(3);
    $("mode").innerHTML = LIVE ? `<span class="badge">Live</span>` : `<span class="badge warn">Snapshot · not live</span>`;
  }

  // ---------- terminal ----------
  const out = () => $("term-out");
  const hist = []; let hi = 0;
  function print(html, cls = "") { const d = document.createElement("div"); d.className = "tl " + cls; d.innerHTML = html; out().appendChild(d); out().scrollTop = out().scrollHeight; }
  const pad = (s, n) => String(s).padEnd(n, " ");
  const notFound = (q) => print(`<span class="dn">gpu not found: ${esc(q)}</span> · try <b>ls</b>`);

  const COMMANDS = {
    help: () => print(
`<b>commands</b>
  ls                     all GPUs with index price
  price &lt;gpu&gt;            index, per-provider medians, range
  cheapest [vram]        cheapest GPU with at least [vram] GB, e.g. cheapest 80
  compare &lt;gpu&gt; &lt;gpu&gt;    side by side
  cost &lt;gpu&gt; &lt;hours&gt; [n] cost for n GPUs over hours
  available              GPUs rentable right now vs listed
  providers              data sources and status
  method                 how the index is computed
  open &lt;gpu&gt;             open the GPU page
  clear                  clear the screen`),
    ls: () => print(`<b>${pad("GPU", 16)}${pad("VRAM", 8)}${pad("INDEX/HR", 11)}PROVIDERS</b>\n` +
      D.gpus.map((g) => `${pad(g.label, 16)}${pad(g.vram + "GB", 8)}<span class="acc">${pad(usd(g.index), 11)}</span>${Object.keys(g.byProvider).map(pname).join(", ")}`).join("\n")),
    price: (a) => {
      const g = FX.findGpu(D.gpus, a.join(" ")); if (!g) return notFound(a.join(" "));
      print(`<b>${esc(g.label)}</b> · ${g.vram} GB\n  index     <span class="acc">${usd(g.index)}/hr</span>${g.change24h == null ? "" : `  (${g.change24h >= 0 ? "+" : ""}${g.change24h.toFixed(1)}% 24h)`}\n  per GB    ${usd(perGb(g))}/hr\n  range     ${usd(g.min)} – ${usd(g.max)}\n  offers    ${g.offers} GPUs listed, ${g.providers} provider(s)\n  available ${g.available == null ? "n/a" : `${g.available} rentable now (${FX.availPct(g)}%)`}\n` +
        Object.entries(g.byProvider).map(([p, v]) => `  ${pad(pname(p), 10)}${usd(v)}`).join("\n"));
    },
    cheapest: (a) => {
      const v = parseInt(a[0], 10) || 0;
      const c = D.gpus.filter((g) => g.vram >= v).sort((x, y) => x.index - y.index).slice(0, 5);
      if (!c.length) return print(`<span class="dn">no GPU with ≥ ${v} GB</span>`);
      print(`<b>cheapest${v ? ` with ≥ ${v} GB` : ""}</b>\n` + c.map((g, i) => `  ${i + 1}. ${pad(g.label, 16)}<span class="acc">${pad(usd(g.index) + "/hr", 12)}</span>${g.vram} GB`).join("\n"));
    },
    compare: (a) => {
      const [x, y] = [FX.findGpu(D.gpus, a[0] || ""), FX.findGpu(D.gpus, a[1] || "")];
      if (!x || !y) return notFound(a.join(" "));
      const row = (k, f) => `  ${pad(k, 10)}${pad(f(x), 16)}${f(y)}`;
      const cheaper = x.index <= y.index ? x : y, other = cheaper === x ? y : x;
      print(`${pad("", 12)}<b>${pad(x.label, 16)}${y.label}</b>\n` + [row("index", (g) => usd(g.index) + "/hr"), row("vram", (g) => g.vram + " GB"), row("per GB", (g) => usd(perGb(g))), row("providers", (g) => String(g.providers))].join("\n") +
        `\n  → <span class="acc">${esc(cheaper.label)}</span> is ${((1 - cheaper.index / other.index) * 100).toFixed(0)}% cheaper per hour`);
    },
    cost: (a) => {
      const n = a.length >= 3 && /^\d+$/.test(a[a.length - 1]) && /^\d+$/.test(a[a.length - 2]) ? parseInt(a.pop(), 10) : 1;
      const h = parseFloat(a.pop()); const g = FX.findGpu(D.gpus, a.join(" "));
      if (!g || !(h > 0)) return print(`usage: cost &lt;gpu&gt; &lt;hours&gt; [gpus]   e.g. cost h100 720 8`);
      print(`${n} × ${esc(g.label)} × ${h} h = <span class="acc">${usd(g.index * h * n)}</span>  (at ${usd(g.index)}/GPU-hr)`);
    },
    available: () => {
      const rows = D.gpus.filter((g) => g.available != null).sort((a, b) => FX.availPct(a) - FX.availPct(b));
      if (!rows.length) return print(`<span class="mu">availability not reported yet</span>`);
      print(`<b>${pad("GPU", 16)}${pad("LISTED", 9)}${pad("FREE NOW", 10)}%</b>\n` + rows.map((g) => `${pad(g.label, 16)}${pad(g.offers, 9)}<span class="acc">${pad(g.available, 10)}</span>${FX.availPct(g)}%`).join("\n") + `\n<span class="mu">listed is not available: scarcest first</span>`);
    },
    providers: () => print(D.providers.map((p) => `  ${p.ok ? '<span class="acc">●</span>' : '<span class="dn">●</span>'} ${pad(p.name, 16)}${p.ok ? p.observations + " offers" : esc(p.error || "error")}`).join("\n") + `\n  <span class="mu">${LIVE ? "live" : "snapshot " + D.updatedAt.slice(0, 10)}</span>`),
    method: () => print(`method v${D.method}: per GPU, each provider's offers → their median;\neach provider's price = median of its medians over the last hour;
index = median of provider prices (one vote per provider);\noffers outside 0.25×–4× of a provider's median are dropped; spot and MIG slices excluded.`),
    open: (a) => { const g = FX.findGpu(D.gpus, a.join(" ")); if (!g) return notFound(a.join(" ")); location.href = `gpu.html?id=${g.gpu}`; },
    clear: () => { out().innerHTML = ""; },
  };
  COMMANDS.list = COMMANDS.ls; COMMANDS["?"] = COMMANDS.help;

  function run(line) {
    const t = line.trim(); if (!t) return;
    print(`<span class="ps">flopx&gt;</span> ${esc(t)}`, "cmd");
    const [c, ...a] = t.split(/\s+/);
    const fn = COMMANDS[c.toLowerCase()];
    if (fn) fn(a); else if (FX.findGpu(D.gpus, t)) COMMANDS.price([t]); else print(`<span class="dn">unknown command: ${esc(c)}</span> · type <b>help</b>`);
  }

  function initTerminal() {
    const input = $("term-input");
    print(`FLOPX index terminal · ${D.gpus.length} GPUs · ${LIVE ? "live data" : "snapshot " + D.updatedAt.slice(0, 10)}\ntype <b>help</b> for commands`, "mu");
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { hist.push(input.value); hi = hist.length; run(input.value); input.value = ""; }
      else if (e.key === "ArrowUp" && hi > 0) { input.value = hist[--hi]; e.preventDefault(); }
      else if (e.key === "ArrowDown") { input.value = hi < hist.length - 1 ? hist[++hi] : ((hi = hist.length), ""); e.preventDefault(); }
    });
    $("term").addEventListener("click", () => input.focus({ preventScroll: true }));
    const chips = ["price h100", "available", "cheapest 80", "compare 4090 5090", "cost h200 720 8", "ls"];
    $("chips").innerHTML = chips.map((c) => `<button type="button" data-c="${c}">${c}</button>`).join("");
    $("chips").addEventListener("click", (e) => { const b = e.target.closest("button[data-c]"); if (b) run(b.dataset.c); });
    // Typed demo on first load
    const demo = "price h100"; let i = 0;
    const tick = () => { if (i <= demo.length) { input.value = demo.slice(0, i++); setTimeout(tick, 70); } else { setTimeout(() => { run(demo); input.value = ""; }, 250); } };
    setTimeout(tick, 600);
  }

  // ---------- hero live card ----------
  async function renderLiveCard(id) {
    const g = D.gpus.find((x) => x.gpu === id) || D.gpus[0];
    $("lc-name").textContent = `${g.label} · ${g.vram} GB`;
    $("lc-price").innerHTML = `<span id="lc-num">${usd(g.index)}</span><small>/GPU-hr</small>`;
    FXA.countUp($("lc-num"), 700);
    $("lc-time").textContent = LIVE ? new Date(D.updatedAt).toISOString().slice(11, 16) + " UTC" : "snapshot";
    // Sparkline: live history when available, otherwise the per-provider medians as steps.
    const vals = LIVE ? (await FX.history(g.gpu, "24h")).map((p) => p[1]) : [];
    const W = 300, H = 70;
    if (vals.length < 2) {
      // No history yet: an honest range bar (min – max), index marker and provider dots, not a fake time series.
      const lo = g.min * 0.97, hi = g.max * 1.03 || g.index * 1.1, x = (v) => 8 + ((v - lo) / (hi - lo || 1)) * (W - 16);
      const dots = Object.entries(g.byProvider).map(([p, v]) => `<circle cx="${x(v)}" cy="38" r="4" fill="var(--paper)" stroke="currentColor" style="fill:var(--paper)" stroke-width="2"><title>${esc(pname(p))} ${usd(v)}</title></circle>`).join("");
      $("lc-spark").innerHTML = `<svg viewBox="0 0 ${W} ${H}"><rect x="${x(g.min)}" y="34" width="${Math.max(x(g.max) - x(g.min), 2)}" height="8" rx="4" fill="currentColor" fill-opacity=".15"/>
        <line x1="${x(g.index)}" x2="${x(g.index)}" y1="22" y2="54" stroke="currentColor" stroke-width="2"/>${dots}
        <text x="${x(g.index)}" y="15" text-anchor="middle" fill="currentColor" font-size="10" font-family="IBM Plex Mono,monospace">index</text>
        <text x="8" y="68" fill="#8b8b92" font-size="10" font-family="IBM Plex Mono,monospace">${usd(g.min)}</text><text x="${W - 8}" y="68" text-anchor="end" fill="#8b8b92" font-size="10" font-family="IBM Plex Mono,monospace">${usd(g.max)}</text></svg>`;
    } else {
    const mn = Math.min(...vals), mx = Math.max(...vals);
    const pts = vals.map((v, i) => `${(i / Math.max(vals.length - 1, 1)) * W},${H - 6 - ((v - mn) / (mx - mn || 1)) * (H - 12)}`).join(" ");
    $("lc-spark").innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><defs><linearGradient id="lcg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="currentColor" stop-opacity=".35"/><stop offset="1" stop-color="currentColor" stop-opacity="0"/></linearGradient></defs>
      <polygon points="0,${H} ${pts} ${W},${H}" fill="url(#lcg)"/><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke" class="lc-line"/></svg>`;
    }
    $("lc-rows").innerHTML = Object.entries(g.byProvider).map(([p, v]) => `<div><span>${esc(pname(p))}</span><b>${usd(v)}</b></div>`).join("") +
      `<div><span>Range</span><b>${usd(g.min)} – ${usd(g.max)}</b></div><div><span>Available now</span><b>${FX.avail(g)}</b></div>`;
  }
  function initLiveCard() {
    const picks = ["H100_SXM", "H200", "B300", "RTX5090"].filter((id) => D.gpus.some((g) => g.gpu === id));
    let cur = D.gpus.some((g) => g.gpu === D.headline) ? D.headline : picks[0];
    $("lc-switch").innerHTML = picks.map((id) => `<button type="button" data-id="${id}">${esc(D.gpus.find((g) => g.gpu === id).label.replace(" SXM", ""))}</button>`).join("");
    const set = (id) => { cur = id; for (const b of $("lc-switch").children) b.classList.toggle("on", b.dataset.id === id); renderLiveCard(id); };
    $("lc-switch").addEventListener("click", (e) => { const b = e.target.closest("button[data-id]"); if (b) { set(b.dataset.id); clearInterval(timer); } });
    set(cur);
    // Auto-rotate until the visitor picks one.
    const timer = FXA.reduce ? 0 : setInterval(() => set(picks[(picks.indexOf(cur) + 1) % picks.length]), 5000);
    $("hero-live").textContent = LIVE ? "Live" : "Snapshot";
    if (!LIVE) $("hero-live").classList.add("warn");
  }

  // ---------- headline + chart ----------
  function renderHeadline() {
    const h = D.gpus.find((g) => g.gpu === D.headline) || D.gpus[0];
    $("hl-name").textContent = h.label;
    $("hl-sub").innerHTML = `${esc(h.label)} · ${h.vram} GB · median of ${h.providers} provider median${h.providers > 1 ? "s" : ""} · ${h.offers} offers · <a class="acc" href="gpu.html?id=${h.gpu}">details →</a>`;
    const ch = h.change24h == null ? "" : ` <span class="${h.change24h >= 0 ? "up" : "dn"} chg">${h.change24h >= 0 ? "+" : ""}${h.change24h.toFixed(1)}% 24h</span>`;
    $("hl-price").innerHTML = `<span id="hl-num">${usd(h.index)}</span><span class="mu">/GPU-hr</span>${ch}`;
    FXA.countUp($("hl-num"), 1200);
    return h;
  }
  async function renderChart(h) {
    const el = $("chart");
    if (!LIVE) { $("tabs").style.display = "none"; el.innerHTML = FX.providerBars(h) + `<p class="mu small" style="margin-top:18px">History builds once the collector is live (every 5 minutes). Shown: per-provider medians from the snapshot.</p>`; return; }
    const pts = await FX.history(h.gpu, range);
    el.innerHTML = pts.length >= 2 ? FX.barsSvg(pts) + FX.movesNote(pts) : `<div class="empty">Collecting history: ${pts.length} point(s) so far. The chart fills in every 5 minutes.</div>` + FX.providerBars(h);
  }

  // ---------- board ----------
  function renderRows() {
    $("rows").innerHTML = D.gpus.map((g) => {
      const ch = g.change24h == null ? `<span class="mu">—</span>` : `<span class="${g.change24h >= 0 ? "up" : "dn"}">${g.change24h >= 0 ? "+" : ""}${g.change24h.toFixed(1)}%</span>`;
      return `<tr class="${g.gpu === D.headline ? "head" : ""}" onclick="location.href='gpu.html?id=${g.gpu}'"><td><a href="gpu.html?id=${g.gpu}"><b>${esc(g.label)}</b></a></td><td class="mono mu">${g.vram} GB</td>
        <td class="mono num">${usd(g.index)}<span class="mu">/hr</span></td><td class="mono mu">${usd(perGb(g))}</td><td class="mono">${ch}</td>
        <td class="mono">${g.providers} <span class="pv">${esc(Object.keys(g.byProvider).map(pname).join(", "))}</span></td>
        <td class="mono mu">${usd(g.min)} – ${usd(g.max)}</td><td class="avcell">${FX.availBar(g)}</td></tr>`;
    }).join("");
  }

  // ---------- heatmap ----------
  function renderHeat() {
    const provs = D.providers.map((p) => p.id);
    const cell = (g, p) => {
      const v = g.byProvider[p];
      if (v == null) return `<td class="hm-empty">—</td>`;
      const r = v / g.index; // <1 cheaper than index
      const a = Math.max(0.12, Math.min(1, 1.15 - (r - 0.7) * 1.4));
      return `<td style="background:rgba(var(--ink-rgb),${a.toFixed(2)});color:${a > 0.55 ? "var(--paper)" : "var(--ink)"}" title="${esc(pname(p))} · ${esc(g.label)}: ${usd(v)}/hr (${((r - 1) * 100).toFixed(0)}% vs index)">${usd(v)}</td>`;
    };
    $("heatmap").innerHTML = `<table class="hm"><thead><tr><th>GPU</th>${provs.map((p) => `<th>${esc(pname(p))}</th>`).join("")}<th>Index</th></tr></thead><tbody>` +
      D.gpus.map((g) => `<tr><td><a href="gpu.html?id=${g.gpu}"><b>${esc(g.label)}</b></a></td>${provs.map((p) => cell(g, p)).join("")}<td class="mono">${usd(g.index)}</td></tr>`).join("") + `</tbody></table>`;
  }

  // ---------- calculator ----------
  function renderCalc() {
    const v = +$("c-vram").value, n = Math.max(1, +$("c-n").value || 1), h = Math.min(24, Math.max(1, +$("c-h").value || 1)), d = Math.max(1, +$("c-d").value || 1);
    const list = D.gpus.filter((g) => g.vram >= v).map((g) => ({ g, hr: g.index * n, day: g.index * n * h, total: g.index * n * h * d })).sort((a, b) => a.total - b.total).slice(0, 6);
    if (!list.length) { $("calc-out").innerHTML = `<p class="mu">No tracked GPU has ${v} GB or more.</p>`; return; }
    const best = list[0];
    $("calc-out").innerHTML = `<div class="calc-best"><div class="k">Cheapest fit</div><div class="v"><a href="gpu.html?id=${best.g.gpu}">${esc(best.g.label)}</a> <span class="acc">${usd(best.total)}</span></div>
      <div class="mu small">${n} GPU × ${h} h/day × ${d} days at ${usd(best.g.index)}/GPU-hr</div></div>
      <table><thead><tr><th>GPU</th><th>VRAM</th><th>Per hour</th><th>Per day</th><th>Total</th></tr></thead><tbody>${list.map((x, i) => `<tr${i === 0 ? ' class="head"' : ""}><td><b>${esc(x.g.label)}</b></td><td class="mono mu">${x.g.vram} GB</td><td class="mono">${usd(x.hr)}</td><td class="mono">${usd(x.day)}</td><td class="mono acc">${usd(x.total)}</td></tr>`).join("")}</tbody></table>`;
  }

  async function main() {
    FX.header("Index"); FX.footer(); FXA.matrix($("motif"));
    FXA.decode(document.querySelector(".hero h1"));
    const r = await FX.load(); D = r.data; LIVE = r.live;
    if (!D) { $("rows").innerHTML = `<tr><td colspan="8" class="dn">No data available.</td></tr>`; return; }
    renderStats(); initLiveCard(); renderRows(); renderHeat(); renderCalc(); initTerminal();
    document.querySelectorAll("#stats > div:not(:last-child) .v").forEach((el) => FXA.countUp(el));
    const h100 = D.gpus.find((g) => g.gpu === D.headline);
    $("tk-gpus").textContent = D.gpus.length; $("tk-offers").textContent = D.gpus.reduce((a, g) => a + g.offers, 0).toLocaleString("en-US");
    $("tk-h100").textContent = h100 ? usd(h100.index) : "—"; $("tk-src").textContent = D.providers.filter((p) => p.ok).length;
    ["tk-gpus", "tk-offers", "tk-h100", "tk-src"].forEach((id) => FXA.countUp($(id), 1200));
    FXA.reveal();
    FXA.stagger($("rows"), "tr", 40);
    FXA.stagger($("heatmap"), "tbody tr", 50);
    // Ticker feel: every few seconds one board price blips.
    if (!FXA.reduce) setInterval(() => { const c = document.querySelectorAll("#rows td.num"); FXA.blip(c[(Math.random() * c.length) | 0]); }, 2200);
    for (const id of ["c-vram", "c-n", "c-h", "c-d"]) $(id).addEventListener("input", renderCalc);
    const h = renderHeadline(); await renderChart(h);
    $("tabs").addEventListener("click", (e) => {
      const a = e.target.closest("a[data-r]"); if (!a) return; range = a.dataset.r;
      for (const t of $("tabs").querySelectorAll("a")) t.classList.toggle("on", t === a);
      renderChart(h);
    });
  }
  main();
})();
