// Daily post: "GPU price of the day". Live numbers -> tweet text + a 1600x900 card (web/daily.html, site light style).
// Writes brand/posts/daily/<date>.png and <date>.txt. It does NOT post anything; a person reviews and posts.
// Usage: node scripts/daily-post.js [GPU_ID]   (needs Microsoft Edge; override with EDGE=path)
// Without GPU_ID the GPU rotates daily, the same way web/daily.html does.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const OUT = path.join(ROOT, "brand/posts/daily");
fs.mkdirSync(OUT, { recursive: true });

const ROTATE = ["H100_SXM", "B200", "H200", "RTX4090", "A100_SXM", "RTX5090", "B300", "L40S", "RTX_PRO_6000"];
const d = await (await fetch("https://flopx.xyz/v1/index")).json();
const gpus = d.gpus.filter((g) => g.index > 0);
const by = Object.fromEntries(gpus.map((g) => [g.gpu, g]));
const g = by[process.argv[2]] || by[ROTATE[Math.floor(Date.now() / 86_400_000) % ROTATE.length]] || by.H100_SXM;
const date = d.updatedAt.slice(0, 10);
const day = new Date(d.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const usd = (x) => "$" + (x >= 1 ? x.toFixed(2) : x.toFixed(3));
const chg = g.change24h == null ? "" : `, ${g.change24h > 0 ? "+" : ""}${g.change24h.toFixed(1)}% in 24h`;
const share = g.available != null && g.offers ? Math.round((g.available / g.offers) * 100) : null;
const big = gpus.filter((x) => x.offers >= 10 && x.available != null);
const scarce = [...big].sort((a, b) => a.available / a.offers - b.available / b.offers)[0];
const perGb = gpus.filter((x) => x.vram >= 24).sort((a, b) => a.index / a.vram - b.index / b.vram)[0];

const text = [
  `GPU price of the day, ${day}: ${g.label}`,
  "",
  `${usd(g.index)} per GPU-hour${chg}`,
  `Range across offers: ${usd(g.min)} to ${usd(g.max)}`,
  share != null ? `Rentable now: ${g.available} of ${g.offers} (${share}%)` : null,
  "",
  scarce ? `Scarcest today: ${scarce.label}, ${Math.round((scarce.available / scarce.offers) * 100)}% free.` : null,
  perGb ? `Cheapest per GB of VRAM: ${perGb.label}, $${(perGb.index / perGb.vram).toFixed(4)}/GB-hour.` : null,
  "",
  `Open index, method and raw data: flopx.xyz/gpu?id=${g.gpu}`,
].filter((l) => l !== null).join("\n").replace(/\n{3,}/g, "\n\n");
fs.writeFileSync(path.join(OUT, date + ".txt"), text + "\n");

const card = pathToFileURL(path.join(ROOT, "web/daily.html")).href + "?gpu=" + g.gpu;
execFileSync(EDGE, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--window-size=1600,900", "--force-device-scale-factor=2",
  "--virtual-time-budget=15000", `--screenshot=${path.join(OUT, date + ".png")}`, card], { stdio: "ignore", timeout: 120_000 });

console.log(text);
console.log(`\n-> ${path.join("brand/posts/daily", date + ".png")} and .txt (review, then post by hand)`);
