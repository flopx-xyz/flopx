// One post a day with the main GPU prices, sent to the project's public Telegram channel.
// Does nothing until TG_BOT_TOKEN and TG_CHANNEL (secrets) are set. The token is never logged.
const MAIN = ["B300", "B200", "H200", "H100_SXM", "A100_SXM", "RTX5090", "RTX4090"];
export const POST_HOUR = 8, LAST_HOUR = 20; // UTC: first try at 08:00, no new tries from 20:00
const STALE = 20 * 60_000, TRIES = 3;

const usd = (x) => "$" + x.toFixed(2);
/** 24h change in words, or null when it is unknown or a marketplace joined or left (then it is not a price move). */
const move = (g) => (g.change24h == null || g.sourcesChanged24h ? null : Math.abs(g.change24h) < 0.5 ? "no change" : `${g.change24h > 0 ? "up" : "down"} ${Math.abs(g.change24h).toFixed(1)}%`);

/** The text of the day's post, or null when fewer than three main prices are there. @param {any} idx  the /v1/index answer */
export function dailyText(idx) {
  const gpus = (idx?.gpus ?? []).filter((g) => g.index > 0), by = new Map(gpus.map((g) => [g.gpu, g]));
  const rows = MAIN.map((id) => by.get(id)).filter(Boolean);
  if (rows.length < 3) return null;
  const at = new Date(idx.updatedAt), day = at.toLocaleDateString("en-GB", { day: "numeric", month: "long", timeZone: "UTC" });
  // The biggest move is named only for a GPU with enough listings for a move to mean something.
  const top = gpus.filter((g) => g.offers >= 10 && g.providers >= 2 && move(g) && Math.abs(g.change24h) >= 3).sort((a, b) => Math.abs(b.change24h) - Math.abs(a.change24h))[0];
  const free = rows.filter((g) => g.available > 0).map((g) => g.available).reduce((a, b) => a + b, 0);
  return [
    `GPU prices, ${day}`, "One GPU, one hour, change over 24 hours", "",
    ...rows.map((g) => `${g.label}: ${usd(g.index)}${move(g) ? ", " + move(g) : ""}`), "",
    top ? `Biggest move: ${top.label}, ${move(top)} to ${usd(top.index)}` : "No big moves in 24 hours",
    free ? `Free to rent now, these ${rows.length} models: ${free.toLocaleString("en-US")} GPUs` : null, "",
    `Asking prices on open marketplaces, ${at.toISOString().slice(11, 16)} UTC`, "flopx.xyz",
  ].filter((l) => l !== null).join("\n");
}

/** Send today's post once. Returns what happened, for the log. @param {any} env @param {any} idx @param {typeof fetch} send */
export async function dailyPost(env, idx, send = fetch, now = Date.now()) {
  if (!env.TG_BOT_TOKEN || !env.TG_CHANNEL) return "off";
  const d = new Date(now), day = d.toISOString().slice(0, 10), h = d.getUTCHours();
  if (h < POST_HOUR || h >= LAST_HOUR) return "not time";
  const row = await env.DB.prepare("SELECT v FROM kv WHERE k = 'tg_daily'").first();
  const st = row ? JSON.parse(String(row.v)) : {}, tries = st.day === day ? st.tries : 0;
  if (st.day === day && (st.done || tries >= TRIES)) return "done";
  if (!(now - Date.parse(idx?.updatedAt) < STALE)) return "old prices";
  const text = dailyText(idx);
  if (!text) return "too few prices";
  const save = (done) => env.DB.prepare("INSERT INTO kv (k, v, ts) VALUES ('tg_daily', ?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v, ts = excluded.ts").bind(JSON.stringify({ day, tries: tries + 1, done }), now).run();
  // Marked as done before sending: if the answer gets lost, the channel misses a day instead of getting the post twice.
  await save(true);
  let r;
  try {
    r = await send(`https://api.telegram.org/bot${String(env.TG_BOT_TOKEN).trim()}/sendMessage`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chat_id: String(env.TG_CHANNEL).trim(), text, disable_web_page_preview: true }) });
  } catch { return "no answer"; }
  if (r.ok) return "sent";
  await save(false); // Telegram refused it, so nothing was posted: safe to try again
  return `refused ${r.status}`;
}
