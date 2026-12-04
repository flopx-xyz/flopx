// FLOPX motion: animated dot-matrix hero, text decode, count-ups, scroll reveals.
// Everything is skipped when the visitor prefers reduced motion.
(function () {
  const reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GLYPHS = "01$#%/<>_=+*ABCDEFXYZ";

  /** Animated equalizer of GPU "cores": columns rise and fall, a few cores flash lime. */
  function matrix(el, { cols = 46, rows = 26, size = 14 } = {}) {
    if (!el) return;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("width", cols * size); svg.setAttribute("height", rows * size);
    const cells = [];
    for (let x = 0; x < cols; x++) {
      cells[x] = [];
      for (let y = 0; y < rows; y++) {
        const r = document.createElementNS(ns, "rect");
        r.setAttribute("x", x * size); r.setAttribute("y", y * size);
        r.setAttribute("width", size - 5); r.setAttribute("height", size - 5);
        r.setAttribute("fill", "transparent");
        svg.appendChild(r); cells[x][y] = r;
      }
    }
    el.innerHTML = ""; el.appendChild(svg);
    let t = 0;
    const frame = () => {
      t += 0.06;
      for (let x = 0; x < cols; x++) {
        const h = rows * (0.42 + 0.22 * Math.sin(x / 5 + t) + 0.12 * Math.sin(x / 2.3 - t * 1.7));
        for (let y = 0; y < rows; y++) {
          const on = rows - y < h;
          const top = on && rows - y > h - 1.2;
          cells[x][y].setAttribute("fill", !on ? "transparent" : top ? "#ffffff" : Math.random() > 0.995 ? "#ffffff" : "#1f1f1f");
        }
      }
    };
    frame();
    if (!reduce) setInterval(frame, 90);
  }

  /** Terminal-style decode: random glyphs settle into the real text, left to right. */
  function decode(el, speed = 28) {
    if (!el || reduce) return;
    const nodes = [];
    const walk = (n) => { for (const c of n.childNodes) c.nodeType === 3 ? nodes.push([c, c.textContent]) : walk(c); };
    walk(el);
    const total = nodes.reduce((a, [, s]) => a + s.length, 0);
    let i = 0;
    const step = () => {
      let left = i;
      for (const [node, s] of nodes) {
        node.textContent = s.split("").map((ch, k) => (ch === " " || k < left ? ch : k < left + 6 ? GLYPHS[(Math.random() * GLYPHS.length) | 0] : " ")).join("");
        left -= s.length;
      }
      if (i++ <= total) setTimeout(step, speed); else nodes.forEach(([n, s]) => (n.textContent = s));
    };
    step();
  }

  /** Count numbers up from 0, keeping prefix/suffix and decimals. */
  function countUp(el, dur = 900) {
    if (!el) return;
    const m = el.textContent.match(/^([^\d-]*)([\d,]+(?:\.\d+)?)(.*)$/s);
    if (!m || reduce) return;
    const [, pre, num, post] = m;
    const target = parseFloat(num.replace(/,/g, "")), dec = (num.split(".")[1] || "").length, comma = num.includes(",");
    const final = el.textContent;
    const run = (el._countRun = (el._countRun || 0) + 1); // a newer call cancels this one
    // Always land on the exact value, and stop late frames (background tab, slow device) from overwriting it.
    setTimeout(() => { if (el._countRun === run) { el._countRun++; el.textContent = final; } }, dur + 80);
    let t0 = null;
    const tick = (now) => {
      if (el._countRun !== run) return;
      if (t0 === null) t0 = now; // rAF time can be earlier than performance.now(): start from the first frame
      const p = Math.max(0, Math.min(1, (now - t0) / dur)), e = 1 - Math.pow(1 - p, 3);
      let v = (target * e).toFixed(dec);
      if (comma) v = Number(v).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
      el.textContent = pre + v + post;
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }

  /** Fade/slide sections in as they scroll into view; staggers children marked .stagger. */
  function reveal(root = document) {
    const els = root.querySelectorAll(".sec, .reveal, .phase, .log, .card");
    if (reduce || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); }
    }, { threshold: 0.08 });
    els.forEach((el) => { el.classList.add("rv"); io.observe(el); });
  }

  /** Stagger the rows/cells of a container in. */
  function stagger(container, selector, step = 35) {
    if (!container || reduce) return;
    container.querySelectorAll(selector).forEach((el, i) => { el.style.animationDelay = i * step + "ms"; el.classList.add("pop"); });
  }

  /** Make an element's number flicker briefly, like a ticking price. */
  function blip(el) { if (!el || reduce) return; el.classList.remove("blip"); void el.offsetWidth; el.classList.add("blip"); }

  /** Flowing line field (many offset sine waves), drawn into a canvas that fills `host`. */
  function waves(host, { lines = 36, color = "255,255,255" } = {}) {
    if (!host) return;
    const box = document.createElement("div"); box.className = "waves";
    const cv = document.createElement("canvas"); box.appendChild(cv); host.prepend(box);
    const ctx = cv.getContext("2d");
    const phone = matchMedia("(max-width: 640px)").matches;
    const n = phone ? Math.round(lines / 2) : lines, step = phone ? 12 : 8;
    let W = 0, H = 0, t = 0, seen = true, last = 0, raf = 0;
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      for (let i = 0; i < n; i++) {
        const k = i / n, amp = H * (0.12 + 0.22 * Math.sin(k * Math.PI)), ph = k * 6 + t;
        ctx.beginPath();
        for (let x = 0; x <= W; x += step) {
          const y = H * 0.55 + Math.sin(x * 0.004 + ph) * amp * Math.sin(x * 0.0013 + t * 0.4 + k * 2) + Math.sin(x * 0.011 - t + k * 9) * 6;
          x ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
        }
        ctx.strokeStyle = `rgba(${typeof color === "function" ? color() : color},${0.05 + 0.22 * Math.pow(Math.sin(k * Math.PI), 2)})`; ctx.lineWidth = 1; ctx.stroke();
      }
    };
    // phones slide the address bar in and out while scrolling, which fires resize: skip small height changes
    const size = () => {
      const w = box.clientWidth, h = box.clientHeight;
      if (cv.width && w === W && Math.abs(h - H) < 80) { draw(); return; }
      const d = Math.min(devicePixelRatio || 1, phone ? 1.5 : 2);
      W = w; H = h; cv.width = W * d; cv.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); draw();
    };
    // about 30 frames a second, only while the hero is on screen and the tab is visible
    const frame = (now) => {
      raf = 0;
      if (!seen || document.hidden) return;
      if (now - last > 33) { last = now; t += 0.012; draw(); }
      raf = requestAnimationFrame(frame);
    };
    const go = () => { if (!reduce && !raf && seen && !document.hidden) raf = requestAnimationFrame(frame); };
    size(); addEventListener("resize", size);
    if ("IntersectionObserver" in window) new IntersectionObserver((es) => { seen = es[0].isIntersecting; go(); }).observe(box);
    document.addEventListener("visibilitychange", go);
    go();
  }

  window.FXA = { matrix, decode, countUp, reveal, stagger, blip, reduce, waves };
})();
