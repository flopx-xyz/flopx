// A small SVG badge with one GPU's live index price, for READMEs and other sites: /badge/H100_SXM.svg
// No scripts and no external fonts, so it renders anywhere an <img> does.

const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
/** Width of text set in 12px monospace: every glyph is 7.2px wide, so the layout needs no font metrics. */
const tw = (s) => Math.round(String(s).length * 7.2);
const PAD = 10;

/** "$2.70/h", with 3 decimals under a dollar so cheap GPUs keep their detail. */
export const badgePrice = (p) => "$" + (p < 1 ? Number(p).toFixed(3).replace(/0$/, "") : Number(p).toFixed(2)) + "/h";

/**
 * @param {{label: string, price?: number|null, change24h?: number|null}} g  price null = no fresh price
 * @param {{theme?: "light"|"dark"}} [o]
 */
export function badgeSvg(g, o = {}) {
  const dark = o.theme === "dark";
  const left = `FLOPX · ${g.label}`;
  const ok = Number.isFinite(g.price) && g.price > 0;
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
