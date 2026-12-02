// One live collection run from the command line: node scripts/collect-once.js
// Calls the enabled providers' public feeds once and prints the index.
import { collect } from "../src/collect.js";

const run = await collect(fetch);
for (const p of run.providers) console.log(`${p.ok ? "ok  " : "FAIL"} ${p.name}: ${p.ok ? p.observations + " offers" : p.error}`);
console.table(run.rows.map((r) => ({ gpu: r.label, index: r.index, min: r.min, max: r.max, providers: r.providers, offers: r.offers, by: JSON.stringify(r.byProvider) })));
