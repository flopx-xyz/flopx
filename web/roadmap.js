// FLOPX roadmap: data-driven phases, progress ring, live stats.
(function () {
  const $ = (id) => document.getElementById(id);
  const esc = FX.esc;
  // status: done | building | next | later
  const PHASES = [
    { n: "01", name: "Index", when: "Shipped · Dec 2026", status: "done",
      lead: "A live, open price for every GPU-hour.",
      items: [
        ["done", "Open-market collectors", "Akash, Lium, Nosana and Spheron, every 5 minutes, only sources whose terms allow it"],
        ["done", "Index method v1", "Median of provider medians, outliers, spot and MIG out", "docs.html#method"],
        ["done", "Index method v2", "Each provider smoothed over one hour, so one run cannot jump the index", "docs.html#method"],
        ["done", "19-GPU catalog", "RTX 3090 to B300, one id per chip across providers"],
        ["done", "Public API", "Index, history and OHLC candles. No key, CORS open", "docs.html#api"],
        ["done", "Live availability", "Listed vs rentable right now, for every GPU", "index.html#board"],
        ["done", "Markets terminal", "Candles, provider depth, index tape, movers", "markets.html"],
        ["done", "Built for agents", "OpenAPI 3.1 spec and llms.txt", "llms.txt"],
        ["done", "$XFLOP on Pons", "Token live on Robinhood Chain, dev supply burned", "token.html"],
      ] },
    { n: "02", name: "On-chain", when: "Live · SDK on npm next", status: "building",
      lead: "The same price, readable by any smart contract on Robinhood Chain.",
      items: [
        ["done", "FLOPX Oracle", "Live on Robinhood Chain at 0xc2d1…50d5; pushes on 2% moves and hourly", "docs.html#oracle"],
        ["done", "MCP server", "Prices, history and model sizing inside Claude, Cursor and any MCP agent", "docs.html#agents"],
        ["done", "Model fit", "Pick a model, get the cheapest GPU setup you can rent now", "fit.html"],
        ["done", "Embeddable widget", "Live index on any site with two lines of HTML", "docs.html#widget"],
        ["building", "TypeScript SDK", "Typed client in the repo (sdk/): index, history, baskets, model fit, alerts; npm release next", "https://github.com/flopx-xyz/flopx/tree/main/sdk"],
        ["done", "Status page", "Public health of every collector and oracle round", "status.html"],
        ["done", "$XFLOP holder tiers", "Wallet sign-in; 100k / 1M / 5M XFLOP unlock more requests, AI questions and alerts", "account.html"],
        ["done", "Partner tokens", "A partner's holders get the holder tier here, read on-chain; first partner: Paparazzi ($PAPA)", "docs.html#partners"],
      ] },
    { n: "03", name: "Signals", when: "Building now", status: "building",
      lead: "From a number to something that tells you when to act.",
      items: [
        ["building", "Daily index post", "Daily card and text from live data; auto-posting to X and Telegram next"],
        ["done", "Verifiable index", "Raw offers hashed every run, root anchored in each oracle transaction, verify script", "verify.html"],
        ["done", "Price of 1M tokens", "GPU price ÷ MLPerf throughput, Llama 2 70B and Llama 3.1 8B, every number sourced", "tokens.html"],
        ["done", "Data quality page", "Sources, dropped outliers, range and jumps per GPU, in public", "quality.html"],
        ["done", "Pay in $XFLOP, it burns", "AI answers paid by sending XFLOP to 0x…dEaD: usage burns supply, FLOPX never holds it", "docs.html#burn"],
        ["done", "Paid tools, 25% off in $XFLOP", "Your own basket index and CSV history exports, pay per use; burning XFLOP is a quarter cheaper", "pro.html"],
        ["done", "Price alerts", "Webhook when a GPU crosses a price: \"H100 under $2.50\", signed with HMAC", "docs.html#alerts"],
        ["done", "Availability alerts & Telegram", "\"8 B200 free again\": alerts in Telegram, Discord or Slack, set up without code", "account.html#alerts"],
        ["next", "More providers", "New sources added through data partnerships, with permission"],
        ["done", "Sub-indices by provider", "Every GPU priced on each marketplace next to the index: who is cheapest, how wide the gap is; regions later", "providers.html"],
      ] },
    { n: "04", name: "Compute markets", when: "Next · research", status: "next",
      lead: "The index as a reference price for compute deals.",
      items: [
        ["done", "Basket indices", "FLOPX Compute, Datacenter and Consumer: the GPU market in one number, base 100", "indices.html"],
        ["done", "Historical data", "CSV exports of the index history: one GPU at 5 minutes, all GPUs hourly, free sample", "pro.html"],
        ["building", "Settlement reference", "Oracle v2 keeps a final fixing per GPU per hour, so a contract can settle against a past price; contract written and simulated, deployment next", "https://github.com/flopx-xyz/flopx/blob/main/contracts/FlopxOracleV2.sol"],
        ["later", "Agent procurement", "Agents pick a GPU, price it against the index and hand off to the provider"],
      ] },
    { n: "05", name: "Quantum prices", when: "Live · growing", status: "building",
      lead: "What a quantum computer costs, from the official price lists. Next to the GPU index, not part of it.",
      items: [
        ["done", "Quantum price lists", "15 systems on AWS Braket, IBM Quantum and Azure Quantum; AWS read twice a day, every row with its source", "quantum.html"],
        ["done", "Cost and budget calculators", "Tasks, shots and gates in, the bill on every machine out; or a budget in, shots out", "quantum.html#cost"],
        ["done", "Price of a clean shot", "An estimate from the gate fidelities each maker states: what a shot with no gate error costs", "quantum.html#clean"],
        ["done", "Paste a circuit", "OpenQASM 2 or 3 text, counted in your browser and priced; the same for agents by API", "quantum.html#cost"],
        ["done", "Machines that cannot run it, left out", "Retired, analog or too few qubits: left out of every bill, and the page says why", "quantum.html#cost"],
        ["done", "Price record since 2020", "All 35 versions of the AWS price list: 25 machines, 61 prices, not one changed", "quantum.html"],
        ["done", "Book the machine, or pay per shot", "A run set against one reserved hour of the same machine", "quantum.html#reserve"],
        ["done", "A page for every machine", "Price, where it is sold, a typical run and every source, one address per machine", "quantum/ionq-forte"],
        ["done", "Plain guide to quantum prices", "The four ways you are billed, one experiment on six machines", "quantum-cost.html"],
        ["next", "Circuit and price record in MCP", "The newest quantum tools inside Claude, Cursor and any MCP agent"],
        ["next", "More quantum clouds", "Price lists of other clouds, where their terms allow it"],
      ] },
  ];
  const TOKEN = [
    ["Holder access", "Phase 02", "Hold $XFLOP, sign in with your wallet, get higher API limits for apps and agents.", "account.html"],
    ["Early signals", "Phase 03", "Holders get price and availability alerts before they hit the public feed."],
    ["A say in the index", "Phase 03", "Holders vote on the next GPUs and data sources to add."],
    ["Partner perks", "Phase 02", "Hold 1,000,000 $XFLOP and get partner perks on Paparazzi; their holders get the holder tier here.", "docs.html#partners"],
  ];
  const LABEL = { done: "Shipped", building: "Building", next: "Next", later: "Later" };

  const all = PHASES.flatMap((p) => p.items);
  const doneN = all.filter((i) => i[0] === "done").length;
  const pct = Math.round((doneN / all.length) * 100);

  // stepper
  $("rm-stepper").innerHTML = PHASES.map((p) => {
    const d = p.items.filter((i) => i[0] === "done").length;
    return `<a class="st-step ${p.status}" href="#phase-${p.n}"><span class="st-node"></span><span class="st-n">PHASE ${p.n}</span><b>${esc(p.name)}</b><span class="st-w">${esc(p.when)}</span><span class="st-p"><i style="--w:${Math.round((d / p.items.length) * 100)}%"></i></span></a>`;
  }).join("");

  // phases
  $("rm-phases").innerHTML = PHASES.map((p) => {
    const d = p.items.filter((i) => i[0] === "done").length;
    return `<article class="rm-phase ${p.status}" id="phase-${p.n}">
      <div class="rm-phead"><div><span class="rm-n">PHASE ${p.n}</span><h3>${esc(p.name)}</h3><p class="mu">${esc(p.lead)}</p></div>
        <div class="rm-meta"><em class="rm-chip ${p.status}">${LABEL[p.status]}</em><span class="mono mu">${d} / ${p.items.length} shipped</span><span class="mono mu">${esc(p.when)}</span></div></div>
      <ol class="rm-items">${p.items.map(([s, t, sub, href], i) => `
        <li class="rm-item ${s}" style="--i:${i}"><span class="rm-ic"></span><div><b>${href ? `<a href="${href}">${esc(t)} ↗</a>` : esc(t)}</b><span>${esc(sub)}</span></div><em class="rm-chip ${s}">${LABEL[s]}</em></li>`).join("")}
      </ol></article>`;
  }).join("");

  $("rm-token").innerHTML = TOKEN.map(([t, ph, d, live]) => `<div class="panel card"><div class="ph"><span>${esc(ph)}</span><em class="st">${live ? "Live" : "Planned"}</em></div><div class="ct">${esc(t)}</div><p>${esc(d)}${live ? ` <a class="acc" href="${live}">Sign in →</a>` : ""}</p></div>`).join("");

  // progress ring
  const ring = $("ring"), C = 2 * Math.PI * 52;
  ring.style.strokeDasharray = `${C}`; ring.style.strokeDashoffset = `${C}`;
  requestAnimationFrame(() => setTimeout(() => { ring.style.strokeDashoffset = `${C * (1 - pct / 100)}`; }, 200));
  $("ring-pct").textContent = pct + "%"; FXA.countUp($("ring-pct"), 1400);

  // live stats
  const daysLive = Math.max(1, Math.ceil((Date.now() - Date.UTC(2026, 11, 1)) / 86400000));
  FX.load().then(({ data: D }) => {
    const gpus = D ? D.gpus.length : "—", offers = D ? D.gpus.reduce((a, g) => a + g.offers, 0) : "—";
    const stats = [["Items shipped", `${doneN} / ${all.length}`], ["GPUs indexed", gpus], ["GPUs tracked", offers.toLocaleString ? offers.toLocaleString("en-US") : offers], ["Releases", "11"], ["Days live", daysLive]];
    $("rm-stats").innerHTML = stats.map(([k, v]) => `<div><div class="k">${k}</div><div class="v mono">${v}</div></div>`).join("");
    document.querySelectorAll("#rm-stats .v").forEach((el) => FXA.countUp(el));
  });

  // reveal items as they scroll in
  if (!FXA.reduce && "IntersectionObserver" in window) {
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("on"); io.unobserve(e.target); } }), { threshold: 0.2 });
    document.querySelectorAll(".rm-phase").forEach((el) => io.observe(el));
  } else document.querySelectorAll(".rm-phase").forEach((el) => el.classList.add("on"));
})();
