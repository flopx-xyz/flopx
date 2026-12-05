// FLOPX "mono luxury" motion: fine line field behind the hero, headings rise in line by line,
// hairlines draw across, the live price breathes. Skipped when the visitor prefers reduced motion.
(function () {
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  // Headings rise instead of the old glyph decode.
  if (window.FXA) { FXA.decode = () => {}; FXA.matrix = () => {}; } // old effects are hidden in this look, so never run them
  // ?dark previews the dark theme without saving it
  if (/[?&]dark/.test(location.search)) document.documentElement.dataset.theme = "dark";
  // ?bg=1c1c1c previews another background shade
  const bgq = /[?&]bg=([0-9a-f]{6})/i.exec(location.search);
  if (bgq) document.documentElement.style.setProperty("--bg", "#" + bgq[1]);
  // ?still: no motion, for screenshots and video capture
  if (/[?&]still/.test(location.search)) { const st = document.createElement("style"); st.textContent = "*,*::before,*::after{animation:none!important;transition:none!important}.rv{opacity:1!important;transform:none!important}"; document.head.appendChild(st); return; }
  if (reduce) return;
  const ready = (fn) => (document.readyState === "loading" ? addEventListener("DOMContentLoaded", fn) : fn());

  /** Split a heading into lines (by <br>) and words, each word rising from a mask. */
  function rise(el, delay = 0) {
    if (!el || el.dataset.rise) return;
    el.dataset.rise = "1";
    let i = 0;
    const wrap = (node) => {
      for (const c of [...node.childNodes]) {
        if (c.nodeType === 3) {
          const frag = document.createDocumentFragment();
          for (const part of c.textContent.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(part)); continue; }
            const o = document.createElement("span"); o.className = "lx-w";
            const n = document.createElement("span"); n.textContent = part; n.style.animationDelay = delay + i++ * 55 + "ms";
            o.appendChild(n); frag.appendChild(o);
          }
          c.replaceWith(frag);
        } else if (c.nodeType === 1 && c.tagName !== "BR") wrap(c);
      }
    };
    wrap(el);
    el.classList.add("lx-rise");
  }

  ready(() => {
    // hero: line field + heading rise
    const hero = document.querySelector(".hero, .phero");
    if (hero && window.FXA && !hero.querySelector(".waves")) FXA.waves(hero, { lines: 42, color: () => (window.FXT ? FXT.rgb() : "17,17,17") });
    document.querySelectorAll(".hero h1, .phero h1").forEach((h) => rise(h, 150));

    // section headings rise when they scroll in; hairlines draw
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      const t = e.target;
      if (t.tagName === "H2") rise(t); else t.classList.add("lx-on");
      io.unobserve(t);
    }), { threshold: 0.2 });
    document.querySelectorAll("main h2, .lx-line, .stats, .gstats, table").forEach((el) => {
      if (el.tagName !== "H2") el.classList.add("lx-line");
      io.observe(el);
    });

    // the live price breathes a little each time it updates
    const px = document.getElementById("lc-price");
    if (px) new MutationObserver(() => { px.classList.remove("lx-tick"); void px.offsetWidth; px.classList.add("lx-tick"); })
      .observe(px, { childList: true, characterData: true, subtree: true });
  });
})();

// "Life" layer, on every page: a ticker of live prices under the header, a live market panel in the hero of
// sub-pages, big numbers that count up, charts that wipe in, table rows that arrive one by one.
// The ticker and the panel also show without motion; the animations are skipped with ?still or reduced motion.
(function () {
  if (!window.FX) return;
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const still = /[?&]still/.test(location.search), motion = !reduce && !still;
  const BASE = location.protocol.startsWith("http") ? "" : "https://flopx.xyz";
  const esc = FX.esc, usd = FX.usd;
  const ready = (fn) => (document.readyState === "loading" ? addEventListener("DOMContentLoaded", fn) : fn());

  ready(() => {
    FX.load().then(({ data: D }) => {
      if (!D || !D.gpus) return;
      const gpus = D.gpus.filter((g) => g.index > 0);

      // 1. ticker
      const head = document.getElementById("site-header");
      if (head && !document.querySelector(".lx-tk")) {
        const item = (g) => {
          const c = g.change24h, cls = c == null || Math.abs(c) < 0.05 ? "fl" : c > 0 ? "up" : "dn";
          return `<a href="gpu.html?id=${g.gpu}"><b>${esc(g.label)}</b><span>${usd(g.index)}</span><i class="${cls}">${cls === "fl" ? "·" : (c > 0 ? "▲ " : "▼ ") + Math.abs(c).toFixed(1) + "%"}</i></a>`;
        };
        const row = gpus.map(item).join("");
        const tk = document.createElement("div");
        tk.className = "lx-tk" + (motion ? " run" : "");
        tk.innerHTML = `<span class="lx-tk-l"><em></em>Live</span><div class="lx-tk-w"><div class="lx-tk-in" style="--n:${gpus.length}">${row}${motion ? row : ""}</div></div>`;
        head.after(tk);
      }

      // 2. hero panel on sub-pages
      const hero = document.querySelector(".phero .heroin");
      if (hero && !hero.querySelector(".lx-hl, .gstats, .stats, .price, .rm-ring") && !document.body.hasAttribute("data-nolive")) {
        const free = gpus.reduce((a, g) => a + (g.available ?? 0), 0), h = gpus.find((g) => g.gpu === "H100_SXM") || gpus[0];
        const el = document.createElement("aside");
        el.className = "lx-hl";
        el.innerHTML = `<div class="lx-hl-t"><em></em>FLOPX Compute index · live</div><div class="lx-hl-n" id="lx-hl-n">–</div><div class="lx-hl-c" id="lx-hl-c">&nbsp;</div>
          <svg class="lx-hl-s" id="lx-hl-s" viewBox="0 0 400 90" preserveAspectRatio="none"></svg>
          <div class="lx-hl-r"><div><span>${esc(h.label)}</span><b>${usd(h.index)}</b></div><div><span>Rentable now</span><b>${free.toLocaleString("en-US")}</b></div><div><span>Sources</span><b>${D.providers.filter((p) => p.ok).length}/${D.providers.length}</b></div></div>`;
        hero.appendChild(el);
        hero.classList.add("lx-has-hl");
        fetch(BASE + "/v1/baskets").then((r) => r.json()).then((b) => {
          const c = b.baskets.find((x) => x.id === "COMPUTE"); if (!c || c.level == null) return;
          const n = document.getElementById("lx-hl-n"); n.textContent = c.level.toFixed(2);
          if (motion && window.FXA) FXA.countUp(n, 1200);
          const d = c.level - 100;
          document.getElementById("lx-hl-c").textContent = `${d >= 0 ? "+" : ""}${d.toFixed(2)}% since 4 Dec${c.change24h != null ? ` · ${c.change24h >= 0 ? "+" : ""}${c.change24h.toFixed(2)}% 24h` : ""} · base 100`;
          const s = c.series.slice(-72), vs = s.map((p) => p[1]), lo = Math.min(...vs, 100), hi = Math.max(...vs, 100);
          const x = (i) => (i / Math.max(1, s.length - 1)) * 400, y = (v) => 82 - ((v - lo) / (hi - lo || 1)) * 74;
          const line = s.map((p, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(p[1]).toFixed(1)).join("");
          const svg = document.getElementById("lx-hl-s");
          svg.innerHTML = `<line x1="0" x2="400" y1="${y(100)}" y2="${y(100)}" stroke="currentColor" stroke-opacity=".35" stroke-dasharray="2 4" vector-effect="non-scaling-stroke"/><path d="${line}L400 90L0 90Z" fill="currentColor" fill-opacity=".06"/><path d="${line}" fill="none" stroke="currentColor" stroke-width="2" vector-effect="non-scaling-stroke"/>`;
          if (motion) { svg.classList.add("lx-wipe"); requestAnimationFrame(() => requestAnimationFrame(() => svg.classList.add("lx-on"))); }
        }).catch(() => {});
      }
    }).catch(() => {});

    if (!motion || !("IntersectionObserver" in window)) return;

    // 3. numbers count up, charts wipe in, rows arrive: for content that pages render after their data loads
    const NUM = ".nb b, .bx .l, .pv b, .big b, .w-live b, .lvl, .tiers b";
    const io = new IntersectionObserver((es) => es.forEach((e) => {
      if (!e.isIntersecting) return;
      io.unobserve(e.target);
      const t = e.target;
      if (t.tagName === "svg" || t.tagName === "SVG") t.classList.add("lx-on");
      else if (window.FXA && /\d/.test(t.textContent)) FXA.countUp(t, 1100);
    }), { threshold: 0.15 });
    const arm = (root) => {
      if (!root.querySelectorAll) return;
      root.querySelectorAll(NUM).forEach((el) => { if (el.dataset.cu) return; el.dataset.cu = "1"; io.observe(el); });
      root.querySelectorAll(".ch svg").forEach((el) => { if (el.dataset.wp) return; el.dataset.wp = "1"; el.classList.add("lx-wipe"); io.observe(el); });
      root.querySelectorAll("tbody").forEach((tb) => {
        if (tb.dataset.rw === String(tb.children.length)) return;
        tb.dataset.rw = String(tb.children.length);
        [...tb.children].forEach((tr, i) => { tr.classList.add("lx-row"); tr.style.animationDelay = Math.min(i, 24) * 28 + "ms"; });
      });
    };
    const main = document.querySelector("main") || document.body;
    arm(main);
    let pend = false;
    new MutationObserver(() => { if (pend) return; pend = true; requestAnimationFrame(() => { pend = false; arm(main); }); }).observe(main, { childList: true, subtree: true });
  });
})();
