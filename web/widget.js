/* FLOPX embeddable price widget. MIT. https://flopx.xyz/docs.html#widget
 *
 *   <div data-flopx="H100_SXM"></div>
 *   <script src="https://flopx.xyz/widget.js" async></script>
 *
 * data-flopx: one GPU id, several ids separated by commas, or "all".
 * data-theme: "dark" (default) or "light". Refreshes every 5 minutes. No cookies, no tracking.
 */
(function () {
  const API = "https://flopx.xyz";
  const css = (light) => `
    :host{all:initial;display:block}
    .w{font:13px/1.4 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:${light ? "#111" : "#f2f2f2"};background:${light ? "#fff" : "#0b0b0c"};
      border:1px solid ${light ? "#ddd" : "#2a2a2d"};border-radius:12px;padding:12px 14px;min-width:220px;max-width:100%;box-sizing:border-box}
    .r{display:flex;align-items:baseline;gap:10px;padding:5px 0}
    .r+.r{border-top:1px solid ${light ? "#eee" : "#1c1c1f"}}
    .n{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .p{font-weight:700;font-size:15px}
    .c{min-width:52px;text-align:right;color:${light ? "#777" : "#8a8a90"}}
    .f{display:flex;justify-content:space-between;gap:10px;margin-top:8px;font-size:11px;color:${light ? "#888" : "#77777d"}}
    a{color:inherit;text-decoration:none} a:hover{text-decoration:underline}`;
  const usd = (x) => "$" + (x >= 10 ? x.toFixed(2) : x.toFixed(x < 1 ? 3 : 2));
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  let pending = null;
  const load = () => (pending ||= fetch(API + "/v1/index").then((r) => r.json()).finally(() => setTimeout(() => (pending = null), 60_000)));

  async function render(host) {
    const root = host.shadowRoot || host.attachShadow({ mode: "open" });
    const want = (host.dataset.flopx || "H100_SXM").toUpperCase().split(",").map((s) => s.trim()).filter(Boolean);
    let d;
    try { d = await load(); } catch { root.innerHTML = ""; return; }
    const rows = want.includes("ALL") ? d.gpus : want.map((id) => d.gpus.find((g) => g.gpu === id)).filter(Boolean);
    const chg = (g) => (g.change24h == null ? "" : (g.change24h > 0 ? "+" : "") + g.change24h.toFixed(1) + "%");
    root.innerHTML = `<style>${css(host.dataset.theme === "light")}</style><div class="w">
      ${rows.map((g) => `<div class="r"><a class="n" href="${API}/gpu.html?id=${g.gpu}" target="_blank" rel="noopener">${esc(g.label)}</a><span class="p">${usd(g.index)}</span><span class="c">${chg(g)}</span></div>`).join("") || `<div class="r">Unknown GPU id</div>`}
      <div class="f"><span>per GPU-hour &middot; ${esc(d.updatedAt.slice(11, 16))} UTC</span><a href="${API}" target="_blank" rel="noopener">FLOPX index</a></div></div>`;
  }

  function scan() { document.querySelectorAll("[data-flopx]").forEach(render); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
  setInterval(scan, 300_000);
  window.FLOPXWidget = { refresh: scan };
})();
