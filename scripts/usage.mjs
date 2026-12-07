// Who reads the FLOPX API: totals per day and per endpoint from the api_hits table (see src/usage.js).
// Reads the production database through wrangler, so it needs the project's Cloudflare login. Nothing is written.
// Usage: node scripts/usage.mjs [days, default 14]
import { execFileSync } from "node:child_process";
import { summarize } from "../src/usage.js";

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
