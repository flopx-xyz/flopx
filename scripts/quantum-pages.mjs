// One page per quantum computer: web/quantum/<slug>.html, plus web/sitemap.xml and web/robots.txt.
// Built from the same data as /v1/quantum (src/quantum.js), so a page never says more than the price lists do.
// Run after the data changes:  node scripts/quantum-pages.mjs      (the test suite fails if the files are stale)
import { readdirSync, readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { quantumTable, withMitigation, gateCost, reserveTable, tasksFor, shotBill, machineKey, machineSlug, AWS_HISTORY, AWS_DEVICES, CHECKED, FIDELITY_CHECKED, HISTORY_CHECKED, HISTORY_LISTS } from "../src/quantum.js";

const SITE = "https://flopx.xyz";
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
const n = (x) => Number(x).toLocaleString("en-US");
const usd = (v, d) => "$" + Number(v).toLocaleString("en-US", { minimumFractionDigits: d ?? (v >= 100 ? 0 : 2), maximumFractionDigits: d ?? (v >= 100 ? 0 : 2) });
const shot = (v) => "$" + (v >= 0.01 ? v.toFixed(4).replace(/0+$/, "").replace(/\.$/, "") : String(v));
const host = (u) => new URL(u).hostname.replace(/^www\./, "");
const link = (u, text) => `<a class="acc" href="${esc(u)}" target="_blank" rel="noopener">${esc(text ?? host(u))}</a>`;
const GATES = [40, 20]; // the example circuit used for clouds that bill per gate, the same as the calculator's default

/** Machines: rows of /v1/quantum that are the same computer (or the same service sold in several plans). */
export function machines() {
  const t = quantumTable(null, null), by = new Map();
  for (const s of t.systems) { const k = machineKey(s.system); if (!by.has(k)) by.set(k, []); by.get(k).push(s); }
  return [...by].map(([name, rows]) => ({ name, slug: machineSlug(name), provider: rows[0].provider, rows }));
}

function tiles(m) {
  const out = [], aws = m.rows.find((r) => r.perShot > 0), q = m.rows.find((r) => r.qubits > 0);
  if (aws) out.push(["One shot", shot(aws.perShot), `${aws.via}, plus ${usd(aws.perTask)} for every task.`]);
  if (aws?.perHour > 0) out.push(["Reserved hour", usd(aws.perHour), `The whole machine for an hour, on ${aws.via}.`]);
  for (const r of m.rows) {
    if (r.perProgramMin > 0) out.push(["Minimum per program", usd(r.perProgramMinEm ?? r.perProgramMin, 2), `${r.via}, billed per gate${r.perProgramMinEm ? ", error mitigation on" : ""}.`]);
    else if (r.hourKind === "runtime") out.push([r.system === m.name ? "Hour of runtime" : r.system.replace(/^.*\((.*)\)$/, "$1"), usd(r.perHour), `${r.via}: ${r.note}.`]);
    else if (r.perMonth > 0) out.push([r.system.replace(/^.*\((.*)\)$/, "$1"), usd(r.perMonth), `A month, on ${r.via}: ${r.note}.`]);
    else if (r.perHourEur > 0) out.push(["QPU hour", "€" + n(r.perHourEur), `${r.via}. Priced in euros and not converted here.`]);
  }
  if (q) out.push(["Qubits", String(q.qubits), `Physical qubits, as stated on ${host(q.qubitsSource)}.`]);
  if (aws) out.push(["1,000 shots", usd(aws.cost1kShots, 2), `One task of 1,000 shots on ${aws.via}.`]);
  return out.slice(0, 4);
}

/** A sentence for the page head and the description: the plainest price the machine has. */
function headline(m) {
  const aws = m.rows.find((r) => r.perShot > 0), g = m.rows.find((r) => r.perProgramMin > 0), rt = m.rows.find((r) => r.hourKind === "runtime"), mo = m.rows.find((r) => r.perMonth > 0), eu = m.rows.find((r) => r.perHourEur > 0);
  if (aws) return `${shot(aws.perShot)} a shot plus ${usd(aws.perTask)} a task on ${aws.via}${aws.perHour > 0 ? `, or ${usd(aws.perHour)} for a reserved hour` : ""}`;
  if (g) return `billed per gate on ${g.via}, at least ${usd(g.perProgramMinEm ?? g.perProgramMin, 2)} per program`;
  if (rt) return `${usd(rt.perHour / 60, 2)} a minute of QPU runtime on ${rt.via}`;
  if (mo) return `from ${usd(mo.perMonth)} a month on ${mo.via}`;
  if (eu) return `€${n(eu.perHourEur)} per QPU hour on ${eu.via}`;
  return "list prices";
}

function page(m, all) {
  const aws = m.rows.find((r) => r.perShot > 0), gated = m.rows.filter((r) => r.perProgramMin > 0), fid = m.rows.find((r) => r.fidelity)?.fidelity;
  const retired = m.rows.find((r) => r.retired), analog = m.rows.find((r) => r.analog), q = m.rows.find((r) => r.qubits > 0);
  const hist = AWS_HISTORY.filter((d) => d.provider === m.provider), dev = AWS_DEVICES.find((d) => d.system === m.name)?.device;
  const title = `${m.name} price: what it costs to run · FLOPX`;
  const desc = `${m.name} at list prices: ${headline(m)}.${q ? ` ${q.qubits} qubits.` : ""} Where it is sold, what a typical run costs, and the source of every number.`;
  const url = `${SITE}/quantum/${m.slug}`;
  const sec = []; let k = 0;
  const head = (t) => `<div class="num-eb">${String(++k).padStart(2, "0")} / ${t}</div>`;

  sec.push(`<section class="sec">${head("In numbers")}
    <div class="rp-k" style="grid-template-columns:repeat(${Math.max(2, tiles(m).length)},1fr)">${tiles(m).map(([a, b, p]) => `<div><span>${esc(a)}</span><b>${esc(b)}</b><p>${esc(p)}</p></div>`).join("")}</div>
    ${retired ? `<p class="qm-flag"><b>Retired.</b> Its maker marks ${esc(m.name)} as retired in ${esc(retired.retired)} (${link(retired.retiredSource)}), though ${esc(retired.via)} still lists a price. The price stays here; the machine is left out of our calculators.</p>` : ""}
    ${analog ? `<p class="qm-flag"><b>An analog machine.</b> ${esc(m.name)} runs analog programs, not circuits made of gates (${link(analog.analogSource, "AWS Braket devices")}). A gate circuit cannot run on it, so it is left out wherever gates are counted.</p>` : ""}
  </section>`);

  sec.push(`<section class="sec">${head("Where it is sold")}
    <div class="panel qc-list">${m.rows.map((r) => `<div class="qc-row qm-sold"><div class="qc-name">${esc(r.via)}<small>${esc(r.system === m.name ? r.provider : r.system.replace(/^.*\((.*)\)$/, "$1"))}</small></div>
      <div class="qc-how">${esc(r.note)}<br>Source: ${link(r.source)}</div>
      <div class="qc-n">${r.perShot > 0 ? shot(r.perShot) : r.perProgramMin > 0 ? usd(r.perProgramMinEm ?? r.perProgramMin, 2) : r.perHour > 0 ? usd(r.perHour) : r.perMonth > 0 ? usd(r.perMonth) : r.perHourEur > 0 ? "€" + n(r.perHourEur) : "–"}<small>${r.perShot > 0 ? "a shot" : r.perProgramMin > 0 ? "least per program" : r.perHour > 0 ? "an hour" : r.perMonth > 0 ? "a month" : r.perHourEur > 0 ? "an hour" : ""}</small></div></div>`).join("")}</div>
  </section>`);

  if (aws || gated.length) {
    const runs = [];
    if (aws) for (const sh of [100, 1000, 10000]) runs.push([`${n(sh)} shots`, `${tasksFor(aws, sh) > 1 ? `${tasksFor(aws, sh)} tasks, ${n(aws.maxShots)} shots at most in one,` : "One task"} on ${aws.via}: ${tasksFor(aws, sh) > 1 ? `${tasksFor(aws, sh)} × ` : ""}${usd(aws.perTask)} + ${n(sh)} × ${shot(aws.perShot)}`, usd(shotBill(aws, 1, sh), 2)]);
    for (const g of withMitigation(gated)) { const c = gateCost(g, GATES[0], GATES[1], 1000);
      runs.push(["1,000 shots", `One program on ${g.via}, a circuit of ${GATES[0]} one-qubit and ${GATES[1]} two-qubit gates${g.mitigation ? ", error mitigation on" : ""}${c.atMinimum ? ": the minimum per program" : ""}`, usd(c.cost, 2)]); }
    sec.push(`<section class="sec">${head("What a run costs")}
    <div class="panel qc-list">${runs.map(([a, b, c]) => `<div class="qc-row qm-run"><div class="qc-name">${esc(a)}</div><div class="qc-how">${esc(b)}</div><div class="qc-n">${esc(c)}</div></div>`).join("")}</div>
    <p class="small" style="margin-top:16px">List prices. ${retired ? "" : `Your own numbers: <a class="acc" href="/quantum#cost">the calculator</a> takes tasks, shots and gates, or a circuit as text.`}</p>
  </section>`);
  }

  const book = reserveTable(m.rows, 1, 1)[0];
  if (book) sec.push(`<section class="sec">${head("Book the machine, or pay per shot?")}
    <p>${esc(aws.via)} sells ${esc(m.name)} two ways: per task and shot, or the whole machine for ${usd(book.reservedHour)} an hour. A run of <b>${n(book.breakEvenShots)} shots</b> costs as much as that hour${book.breakEvenTasks > 1 ? `, sent as ${n(book.breakEvenTasks)} tasks, because AWS takes at most ${n(aws.maxShots)} shots in one` : ""}. Below it, paying per shot is cheaper. Above it, a booking wins only if the whole run fits in the hour, and no price list says how many shots the machine takes in an hour.</p>
    <p class="small"><a class="acc" href="/quantum#reserve">Set your own run against the hour</a>.</p>
  </section>`);

  if (fid) sec.push(`<section class="sec">${head("What its maker states about errors")}
    <div class="rp-k" style="grid-template-columns:repeat(3,1fr)">
      <div><span>One-qubit gate</span><b>${(fid.f1 * 100).toFixed(2)}%</b><p>Stated fidelity.</p></div>
      <div><span>Two-qubit gate</span><b>${(fid.f2 * 100).toFixed(2)}%</b><p>Stated fidelity.</p></div>
      <div><span>Clean after 100 two-qubit gates</span><b>${Math.round(Math.pow(fid.f2, 100) * 100)}%</b><p>Share of shots in which no gate failed, if errors are independent.</p></div>
    </div>
    <p class="small" style="margin-top:16px">Fidelities as stated on ${link(fid.source)}, read ${esc(FIDELITY_CHECKED)}. Each maker measures in its own way, so compare only roughly. The last number is our estimate, not a measurement: readout errors, idle errors and routing gates are not counted.</p>
  </section>`);

  if (hist.length) sec.push(`<section class="sec">${head(`${esc(m.provider)} in the AWS price list since ${hist.map((d) => d.listed).sort()[0].slice(0, 4)}`)}
    <div class="panel" style="overflow-x:auto"><table><thead><tr><th>Machine, as AWS names it</th><th class="mono">In a list from</th><th class="mono">Out of the list from</th><th class="mono">Per shot</th><th class="mono">Reserved hour</th></tr></thead><tbody>
    ${hist.map((d) => `<tr${d.device === dev ? ' class="qm-me"' : ""}><td>${esc(d.device)}${d.device === dev ? " · this machine" : ""}</td><td class="mono">${d.listed}</td><td class="mono">${d.gone ?? "–"}</td><td class="mono">${shot(d.perShot)}</td><td class="mono">${d.perHour ? usd(d.perHour) : "–"}</td></tr>`).join("")}
    </tbody></table></div>
    <p class="small" style="margin-top:16px">From all ${HISTORY_LISTS.count} versions of the AWS Braket price list, read ${esc(HISTORY_CHECKED)}. The dates are days a list was published, not launch or retirement days, and AWS keeps retired machines in the list. No price of any machine was changed from one list to the next. <a class="acc" href="/quantum">The chart</a>.</p>
  </section>`);

  sec.push(`<section class="sec">${head("Other machines")}
    <p class="qm-links">${all.filter((o) => o.slug !== m.slug).map((o) => `<a class="acc" href="/quantum/${o.slug}">${esc(o.name)}</a>`).join(" · ")}</p>
    <p class="small">All of them on one page, with calculators: <a class="acc" href="/quantum">Quantum prices</a>. New to this? <a class="acc" href="/quantum-cost">What it costs to use a quantum computer</a>. The same data as JSON: <a class="acc" href="/v1/quantum">/v1/quantum</a>.</p>
    <p class="small">List prices, not a market: they change rarely. AWS Braket prices are read from the official AWS price list; the others were read on the official price pages on ${esc(CHECKED)}. FLOPX sells no quantum time and takes no commission.</p>
  </section>`);

  const ld = { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
    { "@type": "ListItem", position: 1, name: "FLOPX", item: SITE + "/" },
    { "@type": "ListItem", position: 2, name: "Quantum prices", item: SITE + "/quantum" },
    { "@type": "ListItem", position: 3, name: m.name, item: url }] };
  // prices baked into this page, for the check against the live list
  const baked = aws ? { system: m.name, via: aws.via, perTask: aws.perTask, perShot: aws.perShot, perHour: aws.perHour } : null;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<base href="/">
<title>${esc(title)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${url}">
<meta property="og:title" content="${esc(m.name)}: what it costs to run">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${url}">
<meta property="og:type" content="article">
<link rel="icon" type="image/svg+xml" href="favicon.svg?v=4">
<link rel="stylesheet" href="style.css">
<link rel="stylesheet" href="theme.css">
<link rel="stylesheet" href="premium.css">
<link rel="stylesheet" href="extras.css">
<link rel="stylesheet" href="lux.css?v=11">
<link rel="stylesheet" href="glass.css?v=2">
<script>try{if(localStorage.getItem("flopxTheme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}</script>
<script type="application/ld+json">${JSON.stringify(ld)}</script>
<style>
.rp-k{display:grid;gap:1px;background:var(--border);border:1px solid var(--border);border-radius:12px;overflow:hidden}
.rp-k div{background:var(--bg);padding:20px}
.rp-k span{font:500 14px var(--mono);letter-spacing:.06em;color:var(--muted);text-transform:uppercase}
.rp-k b{display:block;margin-top:8px;font:600 28px var(--mono);letter-spacing:-.02em;color:var(--text)}
.rp-k p{margin:8px 0 0;font-size:15px;color:var(--muted);line-height:1.45}
.qp p{max-width:760px;line-height:1.65;color:var(--muted)}
.qp p b{color:var(--text);font-weight:600}
.qp td.mono,.qp th.mono{font-family:var(--mono)}
.qc-list{padding:6px 28px}
.qc-row{display:grid;grid-template-columns:230px minmax(140px,1fr) 240px;gap:28px;align-items:center;padding:20px 0;border-bottom:1px solid var(--border)}
.qc-row:last-child{border-bottom:0}
.qc-name{font:700 26px/1 var(--head);text-transform:uppercase;color:var(--text)}
.qc-name small{display:block;margin-top:7px;font:500 14px var(--mono);letter-spacing:.12em;color:var(--muted)}
.qc-how{font:15px/1.5 var(--mono);color:var(--muted)}
.qc-how a{color:var(--text)}
.qc-n{font:700 40px/1 var(--head);text-align:right;color:var(--text);font-variant-numeric:tabular-nums}
.qc-n small{display:block;margin-top:7px;font:500 14px var(--mono);letter-spacing:.12em;text-transform:uppercase;color:var(--muted)}
.qm-flag{margin-top:18px!important;padding:16px 20px;border:1px solid var(--text);border-radius:12px;color:var(--text)!important}
.qm-links{font:15px/2 var(--mono);max-width:none!important}
.qm-me td{color:var(--text);font-weight:600}
.qm-live{margin:0 0 26px;padding:14px 18px;border:1px solid var(--text);border-radius:12px;font:15px/1.5 var(--mono);color:var(--text)}
@media (max-width:900px){.rp-k{grid-template-columns:1fr 1fr!important}.qc-row{grid-template-columns:1fr auto;gap:12px 16px}.qc-n{grid-column:2;grid-row:1;font-size:32px}.qc-how{grid-column:1/-1}.qc-list{padding:6px 20px}}
</style>
</head>
<body data-page="Quantum">
<header id="site-header"></header>
<section class="phero hero"><div class="motif" id="motif"></div><div class="wrap heroin">
  <div class="eyebrow">&gt; flopx quantum ${esc(m.slug)}</div>
  <h1>${esc(m.name)}</h1>
  <p class="lede">What ${esc(m.name)} costs to run, at list prices: ${esc(headline(m))}. Every number below has its source next to it.</p>
</div></section>

<main class="wrap qp">
  <p class="qm-live" id="qm-live" hidden></p>
  ${sec.join("\n  ")}
</main>

<footer id="site-footer"></footer>
<script src="snapshot.js"></script><script src="common.js"></script><script src="fx.js?v=4"></script>
<script src="lux.js?v=6"></script><script src="page.js"></script>
${baked ? `<script>
// This page is written from the price list as it stood when the site was built. If the live list has moved since, say so.
(function () { const b = ${JSON.stringify(baked)};
  fetch("/v1/quantum").then((r) => r.json()).then((q) => { const s = q.systems.find((x) => x.system === b.system && x.via === b.via);
    if (!s || ["perTask", "perShot", "perHour"].every((f) => s[f] === b[f])) return;
    const el = document.getElementById("qm-live"); el.hidden = false;
    el.innerHTML = "The live price list differs from this page. Current " + b.via + " prices: $" + s.perShot + " a shot, $" + s.perTask + " a task, $" + Number(s.perHour).toLocaleString("en-US") + " a reserved hour. See <a class=\\"acc\\" href=\\"/quantum\\">Quantum prices</a>.";
  }).catch(function () {}); })();
</script>` : ""}
</body>
</html>
`;
}

/** Every generated file: path under web/ → content. */
export function buildPages(webDir) {
  const all = machines(), out = {};
  for (const m of all) out[`quantum/${m.slug}.html`] = page(m, all);
  // sitemap: every page of the site that is meant to be found, plus the machine pages
  const skip = new Set(["embed.html", "daily.html"]);
  const pages = readdirSync(webDir).filter((f) => f.endsWith(".html") && !skip.has(f) && !/noindex/.test(readFileSync(join(webDir, f), "utf8").slice(0, 3000))).sort();
  const urls = [...pages.map((f) => (f === "index.html" ? "/" : "/" + f.replace(/\.html$/, ""))), ...all.map((m) => `/quantum/${m.slug}`)];
  out["sitemap.xml"] = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map((u) => `  <url><loc>${SITE}${u}</loc></url>`).join("\n")}\n</urlset>\n`;
  out["robots.txt"] = `User-agent: *\nAllow: /\n\nSitemap: ${SITE}/sitemap.xml\n`;
  return out;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const web = join(dirname(fileURLToPath(import.meta.url)), "..", "web");
  const out = buildPages(web);
  if (!existsSync(join(web, "quantum"))) mkdirSync(join(web, "quantum"));
  for (const [f, s] of Object.entries(out)) writeFileSync(join(web, f), s);
  console.log(`${Object.keys(out).length} files: ${machines().map((m) => m.slug).join(", ")}, sitemap.xml, robots.txt`);
}
