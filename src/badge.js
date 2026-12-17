// A small SVG badge with one GPU's live index price, for READMEs and other sites: /badge/H100_SXM.svg
// With ?price= it shows that price next to the index instead: "$3.70/h, 24% below the index".
// No scripts and no external fonts, so it renders anywhere an <img> does.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** Width of text set in 12px monospace: every glyph is 7.2px wide, so the layout needs no font metrics. */
const tw = (s) => Math.round(String(s).length * 7.2);
const PAD = 10;

/** "$2.70/h", with 3 decimals under a dollar so cheap GPUs keep their detail. */
export const badgePrice = (p) => "$" + (p < 1 ? Number(p).toFixed(3).replace(/0$/, "") : Number(p).toFixed(2)) + "/h";

/** A price next to the index, in whole percent: "24% below index", "at the index", "3x the index". Null without an index. */
export function againstIndex(price, index) {
  if (!(price > 0) || !(index > 0)) return null;
  const r = price / index, pct = Math.round((r - 1) * 100);
  if (pct === 0) return { text: "at the index", above: false };
  if (pct < 0) return { text: `${Math.max(1, Math.min(99, -pct))}% below index`, above: false };
  return { text: r >= 3 ? `${Math.floor(r)}x the index` : `${pct}% above index`, above: true };
}

/** ?price= of a badge: undefined when absent, null when it is not a usable price, else USD per GPU-hour. */
export function quotedPrice(raw) {
  if (raw == null) return undefined;
  const n = /^\d{1,5}(\.\d{1,6})?$/.test(raw.trim()) ? Number(raw) : NaN;
  return n >= 0.001 && n <= 10_000 ? n : null;
}

/**
 * @param {{label: string, price?: number|null, change24h?: number|null}} g  price null = no fresh price
 * @param {{theme?: "light"|"dark", quote?: number|null}} [o]  quote: somebody's own price, shown next to the index
 */
export function badgeSvg(g, o = {}) {
  const dark = o.theme === "dark";
  const left = `FLOPX · ${g.label}`;
  const ok = Number.isFinite(g.price) && g.price > 0;
  const quoted = o.quote !== undefined, vs = quoted && ok ? againstIndex(Number(o.quote), Number(g.price)) : null;
  if (quoted) return quoteSvg(left, o.quote, vs, dark);
  const right = ok ? badgePrice(g.price) : "no price";
  const ch = ok && Number.isFinite(g.change24h) && Math.abs(g.change24h) >= 0.05 ? `${g.change24h > 0 ? "▲" : "▼"} ${Math.abs(g.change24h).toFixed(1)}%` : "";
  const wl = tw(left) + PAD * 2, wr = tw(right) + PAD * 2, wc = ch ? tw(ch) + PAD * 2 : 0, w = wl + wr + wc, h = 24;
  const ink = "#111111", hi = "#d2f53c", paper = dark ? "#1c1c1a" : "#f4f3ef", text = dark ? "#f4f3ef" : ink;
  const title = `${left}: ${right}${ch ? ", " + ch + " in 24h" : ""}`;
  const t = (x, s, fill) => `<text x="${x}" y="16" fill="${fill}">${esc(s)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title><clipPath id="r"><rect width="${w}" height="${h}" rx="5"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${wl}" height="${h}" fill="${ink}"/><rect x="${wl}" width="${wr}" height="${h}" fill="${ok ? hi : "#bdbdb6"}"/>` +
    (wc ? `<rect x="${wl + wr}" width="${wc}" height="${h}" fill="${paper}"/>` : "") + `</g>` +
    `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="4.5" fill="none" stroke="${dark ? "#ffffff" : "#111111"}" stroke-opacity=".22"/>` +
    `<g font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" font-weight="600">` +
    t(PAD, left, "#ffffff") + t(wl + PAD, right, ink) + (wc ? t(wl + wr + PAD, ch, text) : "") + `</g></svg>`;
}

/** /badge/H100_SXM.svg -> "H100_SXM"; null when the path is not a badge. */
export function badgeGpu(pathname) {
  const m = /^\/badge\/([A-Za-z0-9_]{1,24})\.svg$/.exec(pathname);
  return m ? m[1].toUpperCase() : null;
}

/** Three cells: the GPU, the quoted price, and where it sits. Lime only at or below the index; above it stays plain. */
function quoteSvg(left, quote, vs, dark) {
  const bad = !(Number(quote) > 0), mid = bad ? "price not valid" : badgePrice(Number(quote)), right = bad ? "" : vs ? vs.text : "no index now";
  const wl = tw(left) + PAD * 2, wm = tw(mid) + PAD * 2, wr = right ? tw(right) + PAD * 2 : 0, w = wl + wm + wr, h = 24;
  const ink = "#111111", paper = dark ? "#1c1c1a" : "#f4f3ef", text = dark ? "#f4f3ef" : ink, good = vs && !vs.above;
  const title = `${left}: ${mid}${right ? ", " + right : ""}`;
  const t = (x, s, fill) => `<text x="${x}" y="16" fill="${fill}">${esc(s)}</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" role="img" aria-label="${esc(title)}">` +
    `<title>${esc(title)}</title><clipPath id="r"><rect width="${w}" height="${h}" rx="5"/></clipPath>` +
    `<g clip-path="url(#r)"><rect width="${wl}" height="${h}" fill="${ink}"/><rect x="${wl}" width="${wm}" height="${h}" fill="${paper}"/>` +
    (wr ? `<rect x="${wl + wm}" width="${wr}" height="${h}" fill="${good ? "#d2f53c" : "#bdbdb6"}"/>` : "") + `</g>` +
    `<rect x=".5" y=".5" width="${w - 1}" height="${h - 1}" rx="4.5" fill="none" stroke="${dark ? "#ffffff" : "#111111"}" stroke-opacity=".22"/>` +
    `<g font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="12" font-weight="600">` +
    t(PAD, left, "#ffffff") + t(wl + PAD, mid, text) + (wr ? t(wl + wm + PAD, right, ink) : "") + `</g></svg>`;
}
