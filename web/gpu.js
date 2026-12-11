// FLOPX single-GPU page: gpu.html?id=H100_SXM
(function () {
  const $ = (id) => document.getElementById(id);
  const { usd, esc, pname } = FX;
  let range = "7d";

  async function chart(g, live) {
    if (!live) { $("tabs").style.display = "none"; $("chart").innerHTML = `<div class="empty">History builds once the collector is live (every 5 minutes).<br>This page is showing the ${esc(new Date(FX._d.updatedAt).toISOString().slice(0, 10))} snapshot.</div>`; return; }
    const pts = await FX.history(g.gpu, range);
    $("chart").innerHTML = pts.length >= 2 ? FX.barsSvg(pts) + FX.movesNote(pts) : `<div class="empty">Collecting history: ${pts.length} point(s) so far.</div>`;
  }

  async function main() {
    FX.header(""); FX.footer(); $("motif")?.remove(); FXA.waves(document.querySelector(".phero"));
    const { data: D, live } = await FX.load(); FX._d = D;
    const id = new URLSearchParams(location.search).get("id") || D.headline;
    const g = D.gpus.find((x) => x.gpu === id) || FX.findGpu(D.gpus, id);
    if (!g) { $("g-title").textContent = "GPU not found"; $("g-price").innerHTML = `<a class="acc" href="overview.html#board">← back to the board</a>`; return; }

    document.title = `${g.label} GPU price · FLOPX`;
    $("g-eb").innerHTML = `&gt; gpu --id ${esc(g.gpu)}`;
    $("g-title").textContent = g.label;
    FXA.decode($("g-title"), 40);
    const ch = g.change24h == null ? "" : ` <span class="${g.change24h >= 0 ? "up" : "dn"} chg">${g.change24h >= 0 ? "+" : ""}${g.change24h.toFixed(1)}% 24h</span>`;
    $("g-price").innerHTML = `<span id="g-num">${usd(g.index)}</span><span class="mu">/GPU-hr</span>${ch}`;
    FXA.countUp($("g-num"), 1100);
    const rank = [...D.gpus].sort((a, b) => a.index - b.index).findIndex((x) => x.gpu === g.gpu) + 1;
    const stats = [["VRAM", g.vram + " GB"], ["Per GB·hr", usd(g.index / g.vram)], ["Per day", usd(g.index * 24)], ["Per month", usd(g.index * 730)], ["Available now", FX.avail(g)], ["Price rank", `#${rank} / ${D.gpus.length}`]];
    $("g-stats").innerHTML = stats.map(([k, v]) => `<div><div class="k">${k}</div><div class="v">${v}</div></div>`).join("");
    $("mode").innerHTML = live ? `<span class="badge">Live</span>` : `<span class="badge warn">Snapshot · not live</span>`;
    $("g-sub").textContent = `Index = median of provider medians · ${g.offers} offers · range ${usd(g.min)} – ${usd(g.max)}`;

    $("g-prov").innerHTML = FX.providerBars(g) + `<table style="margin-top:20px"><thead><tr><th>Provider</th><th>Median</th><th>vs index</th></tr></thead><tbody>` +
      Object.entries(g.byProvider).map(([p, v]) => { const d = (v / g.index - 1) * 100; return `<tr><td>${esc(pname(p))}${FX.heldNote(g, p)}</td><td class="mono">${usd(v)}/hr</td><td class="mono ${d <= 0 ? "up" : "dn"}">${d >= 0 ? "+" : ""}${d.toFixed(1)}%</td></tr>`; }).join("") + `</tbody></table>`;

    // GPUs listed and free at each marketplace in this run. Not every marketplace reports how many are free.
    const sup = Object.entries(g.supply || {}).sort(([, a], [, b]) => (b.free ?? -1) - (a.free ?? -1) || b.listed - a.listed);
    $("g-sup").innerHTML = sup.length ? sup.map(([p, x]) => {
      const known = x.free != null, pct = known && x.listed ? Math.min(100, (x.free / x.listed) * 100) : 0;
      return `<div class="sup-row"><div class="sup-name">${esc(pname(p))}</div>
        <div class="sup-bar${known ? "" : " na"}">${known ? `<i style="width:${pct.toFixed(1)}%"></i>` : ""}</div>
        <div class="sup-leg">${known ? `${x.free} of ${x.listed} listed` : `${x.listed} listed, free not reported`}</div>
        <div class="sup-n">${known ? x.free : "–"}<small>free now</small></div></div>`;
    }).join("") : `<div class="sup-empty">No per-marketplace counts for this run yet.</div>`;
    const heldNow = (g.held || []).map((h) => pname(h.provider));
    $("g-sup-note").textContent = sup.length ? "Counted in the latest run of the index, every 5 minutes. A marketplace that does not say how many GPUs are free shows a dash, not zero. All GPUs side by side: flopx.xyz/availability." + (heldNow.length ? ` ${heldNow.join(" and ")} listed nothing in this run; ${heldNow.length > 1 ? "their prices are" : "its price is"} held.` : "") : "";

    const origin = location.protocol.startsWith("http") ? location.origin : "https://flopx.xyz";
    $("g-code").textContent = `# latest index for ${g.label}
curl -s ${origin}/v1/index | jq '.gpus[] | select(.gpu=="${g.gpu}")'

# 7-day history
curl -s "${origin}/v1/history/${g.gpu}?range=7d"

// JavaScript
const { gpus } = await (await fetch("${origin}/v1/index")).json();
const ${g.gpu.toLowerCase()} = gpus.find((x) => x.gpu === "${g.gpu}").index; // ${g.index}`;

    const near = [...D.gpus].filter((x) => x.gpu !== g.gpu).sort((a, b) => Math.abs(a.vram - g.vram) - Math.abs(b.vram - g.vram)).slice(0, 8);
    $("g-related").innerHTML = near.map((x) => `<a href="gpu.html?id=${x.gpu}">${esc(x.label)} <span class="acc">${usd(x.index)}</span></a>`).join("");

    await chart(g, live);
    $("tabs").addEventListener("click", (e) => {
      const a = e.target.closest("a[data-r]"); if (!a) return; range = a.dataset.r;
      for (const t of $("tabs").querySelectorAll("a")) t.classList.toggle("on", t === a);
      chart(g, live);
    });
    FXA.reveal(); FXA.stagger($("g-related"), "a", 40);
  }
  main();
})();
