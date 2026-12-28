// Opens every rent page the site links to and prints the ones that do not answer 200 or that land somewhere else.
import "../web/rent-links.js";
const { PAGES, rentUrl } = globalThis.FlopxRent;
const urls = new Map();
for (const [m, p] of Object.entries(PAGES)) { urls.set(p[2], `${m} general`); for (const g of Object.keys(p[3])) urls.set(rentUrl(m, g), `${m} ${g}`); }
let bad = 0;
await Promise.all([...urls].map(async ([u, name]) => {
  try { const r = await fetch(u, { signal: AbortSignal.timeout(25_000) }), t = (await r.text()).match(/<title[^>]*>([^<]*)/i)?.[1]?.trim(); const ok = r.status === 200 && r.url.replace(/\/$/, "") === u.replace(/\/$/, ""); if (!ok) bad++; console.log(ok ? "ok " : "BAD", name.padEnd(24), r.status, r.url === u ? "" : r.url, "|", t); }
  catch (e) { bad++; console.log("BAD", name, String(e)); }
}));
console.log(`${urls.size} pages, ${bad} to fix`); process.exitCode = bad ? 1 : 0;
