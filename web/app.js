// FLOPX homepage: terminal, headline index and chart, heatmap, calculator. The scene, the board and the quantum hour are in home.js.
(function () {
  const $ = (id) => document.getElementById(id);
  const { usd, esc, pname } = FX;
  const perGb = (g) => (g.vram ? g.index / g.vram : null);
  let D = null, LIVE = false, range = "7d";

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

  // ---------- heatmap ----------
  function renderHeat() {
    const provs = D.providers.map((p) => p.id);
    const cell = (g, p) => {
      const v = g.byProvider[p];
      if (v == null) return `<td class="hm-empty">—</td>`;
      const r = v / g.index; // <1 cheaper than index
      const a = Math.max(0.12, Math.min(1, 1.15 - (r - 0.7) * 1.4));
      return `<td style="background:rgba(var(--hi-a),${a.toFixed(2)});color:${a > 0.45 ? "var(--hi-ink)" : "var(--ink)"}" title="${esc(pname(p))} · ${esc(g.label)}: ${usd(v)}/hr (${((r - 1) * 100).toFixed(0)}% vs index)">${usd(v)}</td>`;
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
    FX.header("Index"); FX.footer();
    const r = await FX.load(); D = r.data; LIVE = r.live;
    if (!D) return;
    $("mode").innerHTML = LIVE ? `<span class="badge">Live</span>` : `<span class="badge warn">Snapshot, not live</span>`;
    renderHeat(); renderCalc(); initTerminal();
    FXA.reveal();
    FXA.stagger($("heatmap"), "tbody tr", 50);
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
