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
