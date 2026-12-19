// Who reads the FLOPX API: totals per day and per endpoint from the api_hits table (see src/usage.js).
// Reads the production database through wrangler, so it needs the project's Cloudflare login. Nothing is written.
// Usage: node scripts/usage.mjs [days, default 14]
import { execFileSync } from "node:child_process";
import { summarize, bySource } from "../src/usage.js";

const days = Math.max(1, Math.min(365, Number(process.argv[2]) || 14));
const since = new Date(Date.now() - (days - 1) * 86_400_000).toISOString().slice(0, 10);
const win = process.platform === "win32";
const sql = `SELECT day, path, kind, n FROM api_hits WHERE day >= '${since}' ORDER BY day`;
const out = execFileSync(win ? "npx.cmd" : "npx", ["wrangler", "d1", "execute", "flopx", "--remote", "--json", "--command", win ? `"${sql}"` : sql],
  { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: win });
const s = summarize(JSON.parse(out.slice(out.indexOf("[")))[0].results);

const cols = ["total", "site", "browser", "bot", "program", "checks"];
const line = (name, v) => name.padEnd(26) + cols.map((c) => String(v[c]).padStart(9)).join("");
const head = line("", Object.fromEntries(cols.map((c) => [c, c])));

console.log(`API use since ${since} (UTC). total = site + browser + bot + program; our own checks are apart.`);
console.log("");
console.log(head);
for (const d of s.days) console.log(line(d.day, d));
console.log(line("all days", s.total));
console.log("");
console.log(head);
for (const e of s.endpoints.slice(0, 25)) console.log(line(e.path, e));
console.log("");
console.log("Outside use (browser + bot + program): " + (s.total.browser + s.total.bot + s.total.program));

// Calls that named their product with ?src=<name>. The table is new: before migration 0015 there is nothing to read.
try {
  const sql2 = `SELECT day, src, path, n FROM api_src WHERE day >= '${since}' ORDER BY day`;
  const out2 = execFileSync(win ? "npx.cmd" : "npx", ["wrangler", "d1", "execute", "flopx", "--remote", "--json", "--command", win ? `"${sql2}"` : sql2],
    { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], shell: win });
  const src = bySource(JSON.parse(out2.slice(out2.indexOf("[")))[0].results);
  console.log("");
  console.log("By product (?src=):" + (src.length ? "" : " none yet"));
  for (const p of src) console.log("  " + p.src.padEnd(12) + String(p.total).padStart(7) + "   " + Object.entries(p.paths).sort(([, a], [, b]) => b - a).map(([k, v]) => `${k} ${v}`).join(", "));
} catch { console.log("\nBy product (?src=): table api_src not there yet"); }
