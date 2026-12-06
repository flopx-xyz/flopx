// Keeps web/changelog.html machine-readable and writes web/changelog.xml (RSS) from it.
// Run after adding a version to the changelog:  node scripts/changelog-feed.mjs
//
// Each version is a heading:  <h2 id="v0.29.0"><span class="ver">v0.29.0</span><time class="date" datetime="2026-12-05">…</time> <a class="cm">commit</a></h2>
// A version written in the short form  <div><span class="ver">…</span><span class="date">…</span></div>  is upgraded in place.
// The commit link comes from git: the commit whose subject starts with that version.

import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const SITE = "https://flopx.xyz", REPO = "https://github.com/flopx-xyz/flopx";
const file = join(root, "web", "changelog.html");

/** "v0.9" and "v0.9.0" are the same version. */
const norm = (v) => { const p = v.replace(/^v/, "").split("."); while (p.length < 3) p.push("0"); return "v" + p.join("."); };

function commits() {
  const out = {};
  try {
    const log = execFileSync("git", ["log", "--format=%H %s"], { cwd: root, encoding: "utf8" });
    for (const line of log.split("\n")) {
      const m = /^([0-9a-f]{40}) (v[0-9]+(?:\.[0-9]+){1,2})\b/.exec(line);
      if (m && !out[norm(m[2])]) out[norm(m[2])] = m[1];
    }
  } catch { /* no git: keep the links already in the page */ }
  return out;
}

const xml = (s) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const text = (h) => h.replace(/<[^>]+>/g, "").replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&quot;/g, '"').replace(/&amp;/g, "&").replace(/\s+/g, " ").trim();

const sha = commits();
let html = readFileSync(file, "utf8");

const head = (ver, date) => {
  const c = sha[ver];
  return `<h2 id="${ver}"><span class="ver">${ver}</span><time class="date" datetime="${date}">${date}</time>` +
    (c ? `<a class="cm" href="${REPO}/commit/${c}" target="_blank" rel="noopener">commit ${c.slice(0, 7)}</a>` : "") + `</h2>`;
};
html = html.replace(/<div><span class="ver">(v[0-9.]+)<\/span><span class="date">([0-9-]+)<\/span><\/div>/g, (_, v, d) => head(v, d));
html = html.replace(/<h2 id="(v[0-9.]+)"><span class="ver">v[0-9.]+<\/span><time class="date" datetime="([0-9-]+)">[^<]*<\/time>(?:<a class="cm"[^>]*>[^<]*<\/a>)?<\/h2>/g,
  (all, v, d) => (sha[v] ? head(v, d) : all));
writeFileSync(file, html);

const items = [];
const re = /<h2 id="(v[0-9.]+)">[\s\S]*?datetime="([0-9-]+)"[\s\S]*?<\/h2>\s*<ul>([\s\S]*?)<\/ul>/g;
for (let m; (m = re.exec(html)); ) {
  const [, ver, date, ul] = m;
  const lis = [...ul.matchAll(/<li>([\s\S]*?)<\/li>/g)].map((x) => x[1]);
  // Title: the bold lead of the first point, else its first clause.
  const bold = /^\s*<b>([\s\S]*?)<\/b>/.exec(lis[0] || "");
  let title = text(bold ? bold[1] : lis[0] || "");
  const cut = /^(.{12,90}?)(?:\. |: )/.exec(title);
  if (cut) title = cut[1];
  title = title.replace(/[.:]$/, "");
  if (title.length > 110) title = title.slice(0, 107).replace(/\s+\S*$/, "") + "…";
  items.push({ ver, date, title, body: lis.map(text), commit: sha[ver] });
}
if (!items.length) throw new Error("no versions found in changelog.html");

// Versions of one day keep their order: the newest gets the latest time.
const perDay = {};
const rfc822 = (date) => {
  const n = (perDay[date] = (perDay[date] || 0) + 1);
  return new Date(Date.parse(date + "T23:00:00Z") - (n - 1) * 3600000).toUTCString();
};
const rss = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>FLOPX changelog</title>
<link>${SITE}/changelog</link>
<atom:link href="${SITE}/changelog.xml" rel="self" type="application/rss+xml"/>
<description>Every change to the FLOPX GPU price index, its method and its API.</description>
<language>en</language>
<lastBuildDate>${new Date(Date.parse(items[0].date + "T23:00:00Z")).toUTCString()}</lastBuildDate>
${items.map((i) => `<item>
<title>${xml(i.ver + ": " + i.title)}</title>
<link>${SITE}/changelog#${i.ver}</link>
<guid isPermaLink="true">${SITE}/changelog#${i.ver}</guid>
<pubDate>${rfc822(i.date)}</pubDate>
<description>${xml(i.body.map((b) => "<p>" + xml(b) + "</p>").join("") + (i.commit ? `<p><a href="${REPO}/commit/${i.commit}">Commit ${i.commit.slice(0, 7)}</a></p>` : ""))}</description>
</item>`).join("\n")}
</channel>
</rss>
`;
writeFileSync(join(root, "web", "changelog.xml"), rss);
console.log(`${items.length} versions, ${items.filter((i) => i.commit).length} with a commit link -> web/changelog.xml`);
