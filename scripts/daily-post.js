// Daily index post: live numbers -> tweet text + a style-G card (white/grey, real site UI).
// Writes brand/posts/daily/<date>.png and <date>.txt. It does NOT post anything; a person reviews and posts.
// Usage: node scripts/daily-post.js        (needs Microsoft Edge; override with EDGE=path)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const EDGE = process.env.EDGE || "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe";
const OUT = path.join(ROOT, "brand/posts/daily");
const SHOTS = path.join(ROOT, "brand/shots");
fs.mkdirSync(OUT, { recursive: true });

const d = await (await fetch("https://flopx.xyz/v1/index")).json();
const date = d.updatedAt.slice(0, 10);
const day = new Date(d.updatedAt).toUTCString().slice(5, 16).toLowerCase(); // "02 dec 2026"
const usd = (x) => "$" + (x >= 10 ? x.toFixed(2) : x < 1 ? x.toFixed(3) : x.toFixed(2));
const chg = (g) => (g.change24h == null ? "" : ` (${g.change24h > 0 ? "+" : ""}${g.change24h.toFixed(1)}%)`);
const by = Object.fromEntries(d.gpus.map((g) => [g.gpu, g]));
const pick = ["B200", "H200", "H100_SXM", "A100_SXM", "L40S", "RTX5090", "RTX4090"].map((id) => by[id]).filter(Boolean);
const movers = d.gpus.filter((g) => g.change24h != null && Math.abs(g.change24h) >= 3).sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h)).slice(0, 2);
const free = d.gpus.reduce((a, g) => a + (g.available ?? 0), 0), listed = d.gpus.reduce((a, g) => a + g.offers, 0);
const sources = d.providers.filter((p) => p.ok).map((p) => p.name).join(", ");

const text = [
  `FLOPX GPU-hour index, ${day}`,
  "",
  ...pick.map((g) => `${g.label}  ${usd(g.index)}${chg(g)}`),
  "",
  movers.length ? `Biggest move: ${movers.map((g) => `${g.label} ${g.change24h > 0 ? "+" : ""}${g.change24h.toFixed(1)}%`).join(", ")}` : `Quiet day: no GPU moved 3% or more.`,
  `${free.toLocaleString("en-US")} GPUs rentable now out of ${listed.toLocaleString("en-US")} listed. Sources: ${sources}.`,
  "",
  "flopx.xyz",
].join("\n");
fs.writeFileSync(path.join(OUT, date + ".txt"), text + "\n");

const edge = (args) => execFileSync(EDGE, ["--headless=new", "--disable-gpu", "--hide-scrollbars", "--allow-file-access-from-files", ...args], { stdio: "ignore", timeout: 120_000 });
// Fresh screenshot of the board so the card shows today's numbers.
edge(["--window-size=1440,3600", "--force-device-scale-factor=2", "--virtual-time-budget=40000", `--screenshot=${path.join(SHOTS, "home.png")}`, "https://flopx.xyz/"]);
const h = by.H100_SXM, top = [...d.gpus].sort((a, b) => b.index - a.index)[0], low = [...d.gpus].sort((a, b) => a.index - b.index)[0];
const q = new URLSearchParams({
  k: "board", y: "2080", date: day, h: "Today's<br>GPU prices.",
  p: `Fair price per GPU-hour from ${d.providers.filter((p) => p.ok).length} open marketplaces. ${free.toLocaleString("en-US")} GPUs rentable right now.`,
  stats: JSON.stringify([[top.label, usd(top.index)], [h.label, usd(h.index)], [low.label, usd(low.index)]]),
});
const card = pathToFileURL(path.join(ROOT, "brand/card-g.html")).href + "?" + q;
edge(["--window-size=1600,900", "--virtual-time-budget=8000", `--screenshot=${path.join(OUT, date + ".png")}`, card]);

console.log(text);
console.log(`\n-> ${path.join("brand/posts/daily", date + ".png")} and .txt (review, then post by hand)`);
