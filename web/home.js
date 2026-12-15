// FLOPX home page: the index as a scene (marketplaces -> median -> one price), the price board and the quantum hour.
// Everything shown comes from /v1/index, /v1/stats and /v1/quantum; without the API the bundled snapshot is drawn.
(() => {
  const $ = (s) => document.getElementById(s), NS = "http://www.w3.org/2000/svg", { esc, pname } = FX;
  const calm = matchMedia("(prefers-reduced-motion:reduce)").matches || /[?&]still/.test(location.search);
  const ABOUT = { akash: "open market", lium: "GPU marketplace", spheron: "datacenter clouds", nosana: "market on Solana" };
  const usd = (v, d = 2) => "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: d, maximumFractionDigits: d });
  const short = (g) => g.label.replace(/ SXM.*$/, "");
  const io = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const anim = (ms, fn, done) => {
    if (calm) { fn(1); done?.(); return () => {}; }
    let on = true; const t0 = performance.now();
    const go = (t) => { if (!on) return; const k = Math.min(1, Math.max(0, (t - t0) / ms)); fn(k); if (k < 1) requestAnimationFrame(go); else done?.(); };
    requestAnimationFrame(go); return () => { on = false; };
  };

  // ---- coins: discs stacked in 3D with two faces; a spin dies out, the pointer tilts them a little
  const coins = [...document.querySelectorAll(".coin")].map((el) => {
    const b = document.createElement("div"), s = el.offsetWidth || 190, d = s * 0.1, N = 30;
    b.innerHTML = Array.from({ length: N }, (_, i) => `<i style="transform:translateZ(${((i / (N - 1) - 0.5) * d).toFixed(2)}px)"></i>`).join("")
      + ["", "rotateY(180deg) "].map((r) => `<div class="face" style="transform:${r}translateZ(${d / 2 + 0.5}px)"><svg><use href="#${el.dataset.i}"/></svg><u></u></div>`).join("");
    el.append(b); return { el, a: -400, v: 0, seen: false };
  });
  let mx = 0; addEventListener("pointermove", (e) => { mx = (e.clientX / innerWidth - 0.5) * 34; }, { passive: true });
  const spin = (i) => { coins[i].a -= 360; };
  const tick = (t) => {
    for (const c of coins) { if (!c.seen) continue;
      const aim = mx + Math.sin(t / 1100) * 8; c.v = (c.v + (aim - c.a) * 0.0045) * 0.925; c.a += c.v;
      c.el.style.setProperty("--a", c.a.toFixed(2) + "deg"); c.el.style.setProperty("--sx", (Math.sin((c.a * Math.PI) / 180) * 90).toFixed(1) + "%"); }
    requestAnimationFrame(tick);
  };
  if (calm || !("IntersectionObserver" in window)) coins.forEach((c) => c.el.style.setProperty("--a", "-14deg"));
  else { const ob = new IntersectionObserver((es) => es.forEach((e) => { coins.find((c) => c.el === e.target).seen = e.isIntersecting; })); coins.forEach((c) => ob.observe(c.el)); requestAnimationFrame(tick); }

  // ---- the FLOPX stack
  $("stack").querySelector("svg").innerHTML = `<ellipse cy="112" rx="130" ry="24" fill="var(--hi)" opacity=".16" filter="url(#gl)"/>` + [2, 1, 0].map((i) => {
    const iso = "matrix(.866 .5 -.866 .5 0 0)", r = `x="-62" y="-62" width="124" height="124" rx="19"`;
    return `<g class="pl"><g transform="translate(0 ${i * 35 - 40})"><g transform="translate(0 10) ${iso}"><rect ${r} fill="#07090a"/></g><g transform="${iso}"><rect ${r} fill="url(#plg)" stroke="#6b7376" stroke-width="1.6"/><rect class="on" ${r} fill="#d2f53c" fill-opacity=".08" stroke="#d2f53c" stroke-width="2.4"/>${i ? "" : `<g class="mk" transform="rotate(-90)" fill="none" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"><rect x="-34" y="-34" width="68" height="68" rx="10"/><path d="M-18 -15H18M-18 1H9M-18 17H0"/></g>`}</g></g></g>`;
  }).join("");

  // ---- wires are measured from the page, so they work in a row and in a column
  const box = (el, root) => { const a = el.getBoundingClientRect(), r = root.getBoundingClientRect(); return { l: a.left - r.left, t: a.top - r.top, w: a.width, h: a.height }; };
  const path = (svg, d, hot) => { const p = document.createElementNS(NS, "path"); p.setAttribute("d", d); p.setAttribute("fill", "none"); p.style.stroke = hot ? "var(--wl)" : "var(--wire)"; p.setAttribute("stroke-width", hot ? 3 : 1.6); svg.append(p); return p; };
  const curve = (x1, y1, x2, y2, col) => (col ? `M${x1} ${y1}C${x1} ${(y1 + y2) / 2} ${x2} ${(y1 + y2) / 2} ${x2} ${y2}` : `M${x1} ${y1}C${(x1 + x2) / 2} ${y1} ${(x1 + x2) / 2} ${y2} ${x2} ${y2}`);
  const dot = (svg, p, hot) => {
    const g = document.createElementNS(NS, "g"); g.innerHTML = hot ? `<circle r="17" fill="var(--hi)" filter="url(#gl)"/><circle r="6" fill="var(--hi)" stroke="var(--wl)" stroke-width="1.5"/>` : `<circle r="3.6" fill="var(--text)"/>`;
    svg.append(g); const L = p.getTotalLength();
    return (k) => { const q = p.getPointAtLength(L * k); g.setAttribute("transform", `translate(${q.x} ${q.y})`); g.style.opacity = Math.min(1, k * 8, (1 - k) * 8); if (k >= 1) g.remove(); };
  };
  const draw = (p) => { const L = p.getTotalLength(); p.style.strokeDasharray = L; return (k) => { p.style.strokeDashoffset = L * (1 - k); }; };
  const column = () => innerWidth <= 1060;

  function scene(gpus) {
    let cur = gpus.find((g) => g.gpu === "H100_SXM") || gpus[0], stops = [], timer = 0;
    // the marketplaces the median rests on: the middle one, or the two in the middle
    const voters = (g) => { const e = Object.entries(g.byProvider).sort((a, b) => a[1] - b[1]), m = e.length / 2; return (e.length % 2 ? [e[Math.floor(m)]] : [e[m - 1], e[m]]).map((x) => x[0]); };
    const lay = () => {
      const root = $("scene"), svg = $("wires"); svg.innerHTML = "";
      const col = column(), st = box($("stack").querySelector("svg"), root), rs = box($("res"), root), sx = col ? st.l + st.w / 2 : st.l + st.w * 0.16, sy = st.t + st.h * (col ? 0.2 : 0.5);
      const ins = [...$("src").children].map((el) => { const b = box(el, root); return { k: el.dataset.k, d: col ? curve(b.l + b.w / 2, b.t + b.h, sx, sy, 1) : curve(b.l + b.w, b.t + b.h / 2, sx, sy) }; });
      const s = box($("stack"), root), out = col ? curve(s.l + s.w / 2, s.t + s.h + 6, rs.l + rs.w / 2, rs.t, 1) : curve(st.l + st.w * 0.84, sy, rs.l, rs.t + rs.h / 2);
      ins.forEach((w) => { w.p = path(svg, w.d); }); path(svg, out); return { svg, ins, out };
    };
    const lit = (on) => [...$("src").children].forEach((e) => e.classList.toggle("lit", on.includes(e.dataset.k)));
    const run = () => {
      stops.forEach((f) => f()); stops = []; clearTimeout(timer);
      const { svg, ins, out } = lay(), vote = voters(cur); $("stack").classList.remove("lit"); $("res").classList.remove("lit"); lit([]);
      const dots = ins.map((w) => dot(svg, w.p));
      stops.push(anim(950, (k) => dots.forEach((f, i) => f(io(Math.min(1, Math.max(0, k * 1.25 - i * 0.08))))), () => {
        lit(vote);
        const hot = ins.filter((w) => vote.includes(w.k)).map((w) => { const p = path(svg, w.d, 1), a = draw(p), b = dot(svg, p, 1); return (k) => { a(k); b(k); }; });
        stops.push(anim(750, (k) => hot.forEach((f) => f(io(k))), () => {
          $("stack").classList.add("lit"); const p = path(svg, out, 1), a = draw(p), b = dot(svg, p, 1);
          stops.push(anim(650, (k) => { a(io(k)); b(io(k)); }, () => {
            $("res").classList.add("lit"); if (!calm) spin(0);
            if (!calm) timer = setTimeout(() => (document.hidden ? (timer = setTimeout(run, 9000)) : run()), 9000);
          }));
        }));
      }));
    };
    const choose = (g) => {
      cur = g; $("r-v").textContent = usd(g.index); // name and price change together: never one GPU's price under another's name
      [...$("pick").children].forEach((b) => b.classList.toggle("on", b.dataset.id === g.gpu));
      $("r-n").textContent = "NVIDIA " + short(g); $("r-s").textContent = `${g.vram} GB` + (g.available == null ? "" : `, ${g.available} free to rent now`); $("r-a").href = "gpu.html?id=" + g.gpu;
      const held = new Set((g.held || []).map((h) => h.provider));
      $("src").innerHTML = Object.entries(g.byProvider).map(([k, v]) => `<div class="gx" data-k="${esc(k)}"><div class="hl"></div><div><b>${esc(pname(k))}</b><small>${held.has(k) ? "last price seen" : esc(ABOUT[k] || "marketplace")}</small></div><span class="nm">${usd(v)}</span></div>`).join("");
      run();
    };
    const ids = ["H100_SXM", "H200", "B200", "A100_SXM", "RTX5090", "RTX4090"].map((id) => gpus.find((g) => g.gpu === id)).filter(Boolean);
    $("pick").innerHTML = ids.map((g) => `<button type="button" data-id="${esc(g.gpu)}">${esc(short(g))}</button>`).join("");
    $("pick").onclick = (e) => { const b = e.target.closest("button"); if (b) choose(gpus.find((g) => g.gpu === b.dataset.id)); };
    choose(cur); return run;
  }

  function board(gpus) {
    const tiers = [["All", () => true], ["Datacenter", (g) => g.tier === "datacenter"], ["Desktop", (g) => g.tier !== "datacenter"]];
    const show = (i) => {
      [...$("tier").children].forEach((b, k) => b.classList.toggle("on", k === i));
      $("hb-rows").innerHTML = gpus.filter(tiers[i][1]).map((g) => {
        const v = Object.values(g.byProvider), lo = Math.min(...v, g.index), hi = Math.max(...v, g.index), A = lo * 0.8, B = hi * 1.1, X = (x) => (((x - A) / (B - A)) * 100).toFixed(1) + "%", c = g.change24h;
        return `<a class="pr" href="gpu.html?id=${esc(g.gpu)}"><div><b>${esc(g.label.replace(/ \d+GB$/, ""))}</b><small>${g.vram} GB</small></div>
          <div class="rg" title="${v.length > 1 ? `${usd(lo)} to ${usd(hi)} by marketplace` : "one marketplace"}"><s style="left:${X(lo)};right:calc(100% - ${X(hi)})"></s>${v.map((x) => `<q style="left:${X(x)}"></q>`).join("")}<i style="left:${X(g.index)}"></i></div>
          <div class="avl">${g.available == null ? "–" : `<b>${g.available}</b> free now`}</div><div class="cg${c > 0.05 ? " up" : ""}">${c == null ? "–" : (c > 0 ? "+" : "") + c.toFixed(1) + "%"}</div><div class="nm">${usd(g.index)}</div></a>`;
      }).join("");
    };
    $("tier").innerHTML = tiers.map(([n]) => `<button type="button">${n}</button>`).join("");
    $("tier").onclick = (e) => { const b = e.target.closest("button"); if (b) show([...$("tier").children].indexOf(b)); }; show(0);
  }

  // hours in, the bill and the same money in H100 time out (same rule as hoursTable in src/quantum.js)
  function quantum(q) {
    const want = [["Rigetti Cepheus", "AWS Braket"], ["IonQ Forte", "AWS Braket"], ["IQM Garnet", "AWS Braket"], ["IBM Quantum (Pay-As-You-Go)", "IBM Quantum Platform"]];
    const list = want.map(([s, v]) => q.systems.find((x) => x.system === s && x.via === v && x.perHour > 0)).filter(Boolean), gpu = q.h100SxmPerHour;
    if (!list.length || !(gpu > 0)) return null;
    let m = list[0]; const name = (x) => x.system.replace(/ \(.*/, "");
    const span = (h) => { const d = h / 24, y = d / 365, f = (v, w) => { const r = v < 10 ? Math.round(v * 10) / 10 : Math.round(v); return `${r} ${w}${r === 1 ? "" : "s"}`; }; return y >= 1 ? f(y, "year") : f(d, "day"); };
    const show = () => {
      const h = Number($("q-r").value), c = m.perHour * h; $("q-h").textContent = h; $("q-l").textContent = h === 1 ? "hour" : "hours"; $("q-r").style.setProperty("--p", ((h - 1) / 23) * 100 + "%");
      $("q-n").textContent = name(m); $("q-s").textContent = "quantum computer, " + (m.via === "AWS Braket" ? "AWS" : "IBM"); $("q-v").textContent = usd(c, 0); $("q-d").textContent = span(c / gpu);
      $("q-ring").innerHTML = Array.from({ length: 48 }, (_, i) => { const a = (i / 48) * 2 * Math.PI - Math.PI / 2, l = i < h * 2; return `<line x1="${Math.cos(a) * 106}" y1="${Math.sin(a) * 106}" x2="${Math.cos(a) * 118}" y2="${Math.sin(a) * 118}" style="stroke:${l ? "var(--wl)" : "var(--wire)"}" opacity="${l ? 1 : 0.55}" stroke-width="${l ? 5 : 3}" stroke-linecap="round"/>`; }).join("");
      $("q-link").href = "quantum.html?hours=" + h + "#hours";
    };
    $("q-p").textContent = usd(gpu);
    $("qp").innerHTML = list.map((x, i) => `<button type="button" class="${i ? "" : "on"}">${esc(name(x))}</button>`).join("");
    $("qp").onclick = (e) => { const b = e.target.closest("button"); if (!b) return; const i = [...$("qp").children].indexOf(b); m = list[i]; [...$("qp").children].forEach((x, k) => x.classList.toggle("on", k === i)); if (!calm) spin(1); show(); };
    $("q-r").oninput = show; show(); $("quantum").hidden = false;
    return () => {
      const root = $("qg"), svg = $("qw"), [a, mid, b] = [root.children[1], root.children[2].firstElementChild, root.children[3]].map((e) => box(e, root)); svg.innerHTML = "";
      for (const [p, r] of [[a, mid], [mid, b]]) path(svg, column() ? `M${p.l + p.w / 2} ${p.t + p.h}V${r.t}` : `M${p.l + p.w} ${p.t + p.h / 2}H${r.l}`, 1);
    };
  }

  const redraw = []; let rz;
  const again = () => { clearTimeout(rz); rz = setTimeout(() => redraw.forEach((f) => f()), 160); };
  addEventListener("resize", again);
  if ("ResizeObserver" in window) { let w = 0; new ResizeObserver(([e]) => { const n = Math.round(e.contentRect.width); if (w && n !== w) again(); w = n; }).observe($("scene")); }
  const fonts = document.fonts?.ready ?? Promise.resolve(), get = (p) => fetch(p).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  Promise.all([FX.load(), fonts]).then(([{ data: D, live }]) => {
    if (!D?.gpus?.length) return;
    const gpus = D.gpus.filter((g) => g.index > 0); redraw.push(scene(gpus)); board(gpus);
    const t = new Date(D.updatedAt); $("hb-time").textContent = live ? `Updated ${t.toISOString().slice(11, 16)} UTC` : `Snapshot of ${t.toISOString().slice(0, 10)}, not live`;
  });
  get("/v1/stats").then((s) => {
    if (!s?.index) return; const n = s.index.offersRead;
    const f = [[n >= 1e6 ? (n / 1e6).toFixed(1) + "M" : n.toLocaleString("en-US"), "offers read since 1 December"], [s.index.prices.toLocaleString("en-US"), "prices published"], [s.index.coverage + "%", "of the last day's 5-minute runs on time"], [s.proof.anchors.toLocaleString("en-US"), "proofs written on-chain"]];
    $("fx4").innerHTML = f.map(([a, b]) => `<div><div class="nm">${a}</div><p>${b}</p></div>`).join("");
  });
  Promise.all([get("/v1/quantum"), fonts]).then(([q]) => { const f = q && quantum(q); if (f) { f(); redraw.push(f); } });
  $("cp").onclick = () => { navigator.clipboard?.writeText($("ca-home").textContent); $("cp").textContent = "Copied"; setTimeout(() => ($("cp").textContent = "Copy"), 1500); };
})();
