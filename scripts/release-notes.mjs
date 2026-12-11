// Prints the changelog entry of one version as Markdown, for a GitHub release:  node scripts/release-notes.mjs v0.55.0
// With --list it prints every version that has an entry, one per line, oldest first.
// The text is the entry in web/changelog.html and nothing else.

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://flopx.xyz";
const norm = (v) => { const p = v.replace(/^v/, "").split("."); while (p.length < 3) p.push("0"); return "v" + p.join("."); };

/** HTML of one list item to one line of Markdown. */
export function md(h) {
  return h.replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g, (_, u, t) => `[${t}](${u.startsWith("/") ? SITE + u : u})`)
    .replace(/<\/?(b|strong)>/g, "**").replace(/<\/?(i|em)>/g, "*").replace(/<code>([\s\S]*?)<\/code>/g, "`$1`").replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
}

/** Every version in the page: {ver, date, items[]}, newest first as in the page. */
export function entries(html) {
  const out = [], re = /<h2 id="(v[0-9.]+)">[\s\S]*?datetime="([0-9-]+)"[\s\S]*?<\/h2>\s*<ul>([\s\S]*?)<\/ul>/g;
  for (let m; (m = re.exec(html)); ) out.push({ ver: norm(m[1]), date: m[2], items: [...m[3].matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => md(x[1])) });
  return out;
}

export function notes(e) {
  return e.items.map((t) => "- " + t).join("\n") + `\n\n${e.date} · [Changelog](${SITE}/changelog#${e.ver})\n`;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const all = entries(readFileSync(join(root, "web", "changelog.html"), "utf8")), arg = process.argv[2];
  if (arg === "--list") console.log(all.map((e) => e.ver).reverse().join("\n"));
  else {
    const e = all.find((x) => x.ver === norm(arg || ""));
    if (!e) { console.error("no changelog entry for " + arg); process.exit(1); }
    process.stdout.write(notes(e));
  }
}
