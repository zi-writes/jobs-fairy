// Fetching job postings and company job boards (Greenhouse, Lever, Ashby, or any page).
import { hash, load, save } from "./store.js";

const UA = { "User-Agent": "Mozilla/5.0 (Macintosh) JobsFairy/1.0", Accept: "*/*" };

async function get(url, type = "json") {
  const res = await fetch(url, { headers: UA, redirect: "follow", signal: AbortSignal.timeout(25_000) });
  if (!res.ok) { const e = new Error(`${res.status} from ${url}`); e.status = res.status; throw e; }
  return type === "json" ? res.json() : res.text();
}

// ---------- HTML -> text ----------

const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", rsquo: "’", lsquo: "‘", ldquo: "“", rdquo: "”", mdash: "—", ndash: "–", hellip: "…", bull: "•" };
export function decode(s) {
  return String(s)
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&([a-z]+);/gi, (m, n) => ENT[n.toLowerCase()] ?? m);
}

export function htmlToText(html) {
  let s = decode(decode(String(html || ""))); // Greenhouse double-escapes
  s = s.replace(/<(script|style|noscript|svg|head)[\s\S]*?<\/\1>/gi, " ");
  s = s.replace(/<h[1-6][^>]*>/gi, "\n## ").replace(/<\/h[1-6]>/gi, "\n");
  s = s.replace(/<li[^>]*>/gi, "\n• ").replace(/<(br|\/p|\/div|\/ul|\/ol|\/li|\/tr|p|div)[^>]*>/gi, "\n");
  s = s.replace(/<(strong|b)>([^<]{2,80})<\/\1>\s*\n/gi, "\n## $2\n");
  s = s.replace(/<[^>]+>/g, " ");
  s = decode(s).replace(/•[\s ]*\n[\s\n]*/g, "• "); // <li><p>…</p></li> → one bullet line
  return s
    .split("\n")
    .map((l) => l.replace(/[ \t ]+/g, " ").trim())
    .filter((l, i, a) => l && !(l === a[i - 1]))
    .join("\n");
}

// Split a posting into lines Jev can judge one at a time, each with its section heading.
export function postingLines(text, max = 40) {
  const out = [];
  let heading = "";
  for (const rawLine of text.split("\n")) {
    const raw = rawLine.trim();
    const bullet = /^[•\-*·▪◦–]\s/.test(raw) || /^[•·▪◦]/.test(raw);
    const l = raw.replace(/^[•\-*·▪◦–]\s*/, "").trim();
    const isHeading = !bullet && (
      raw.startsWith("## ") ||
      (l.length < 70 && /:$/.test(l)) ||
      (l.length < 50 && l === l.toUpperCase() && /[A-Z]/.test(l)) ||
      // Short title-like line, e.g. "About the role" or "What you'll bring"
      (l.length < 45 && /^[A-Z]/.test(l) && !/[.!?,;)]$/.test(l) && l.split(/\s+/).length <= 7)
    );
    if (isHeading) { heading = l.replace(/^##\s*/, "").replace(/:$/, ""); continue; }
    if (l.length < 25 || l.length > 420) continue;
    out.push({ line: l, heading, bullet });
  }
  if (out.length <= max) return out;
  // Too many: keep lines under qualification-like headings first, then bullets, in posting order.
  const qual = /(qualif|require|you have|you bring|about you|skills|experience|ideal|looking for|who you are|bonus|nice|preferred|plus|you'?ll need|you might)/i;
  const rank = (x) => (qual.test(x.heading) ? 0 : x.bullet ? 1 : 2);
  const keep = new Set(out.map((x, i) => [rank(x), i]).sort((a, b) => a[0] - b[0] || a[1] - b[1]).slice(0, max).map((x) => x[1]));
  return out.filter((_, i) => keep.has(i));
}

// ---------- Single posting from a URL ----------

export async function fetchPosting(url) {
  const u = new URL(url);
  let m;
  if (/greenhouse\.io$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)\/jobs\/(\d+)/))) {
    const j = await get(`https://boards-api.greenhouse.io/v1/boards/${m[1]}/jobs/${m[2]}`);
    return { url, title: j.title, company: j.company_name || m[1], location: j.location?.name || "", text: htmlToText(j.content) };
  }
  const ghj = u.searchParams.get("gh_jid");
  if (/jobs\.lever\.co$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{36})/))) {
    const j = await get(`https://api.lever.co/v0/postings/${m[1]}/${m[2]}`);
    return leverToPosting(j, m[1]);
  }
  if (/jobs\.ashbyhq\.com$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)\/([0-9a-f-]{36})/))) {
    const board = await get(`https://api.ashbyhq.com/posting-api/job-board/${m[1]}?includeCompensation=true`);
    const j = board.jobs.find((x) => x.id === m[2]);
    if (j) return ashbyToPosting(j, m[1]);
  }
  // Any other page: prefer schema.org JobPosting, else page text.
  const html = await get(url, "text");
  for (const block of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const items = [JSON.parse(block[1])].flat().flatMap((x) => x["@graph"] || [x]);
      const jp = items.find((x) => /JobPosting/.test(x["@type"]));
      if (jp) {
        const loc = [jp.jobLocation].flat().filter(Boolean).map((l) => [l.address?.addressLocality, l.address?.addressRegion, l.address?.addressCountry?.name || l.address?.addressCountry].filter(Boolean).join(", ")).join(" | ");
        const remote = jp.jobLocationType === "TELECOMMUTE" ? "Remote" + (jp.applicantLocationRequirements ? ` (${[jp.applicantLocationRequirements].flat().map((a) => a.name).join(", ")})` : "") : "";
        return { url, title: decode(jp.title || ""), company: decode(jp.hiringOrganization?.name || u.hostname), location: [loc, remote].filter(Boolean).join(" · "), text: htmlToText(jp.description) };
      }
    } catch {}
  }
  const title = decode((html.match(/<title>([^<]*)<\/title>/i) || [])[1] || "").trim();
  const text = htmlToText((html.match(/<body[\s\S]*<\/body>/i) || [html])[0]);
  if (text.length < 400) throw new Error("Couldn't read the posting from that page (it may load with JavaScript). Paste the job description instead.");
  return { url, title, company: ghj ? u.hostname : u.hostname.replace(/^www\./, ""), location: "", text };
}

function leverToPosting(j, board) {
  const lists = (j.lists || []).map((l) => `## ${l.text}\n${htmlToText(l.content)}`).join("\n");
  const text = [j.descriptionPlain || htmlToText(j.description), lists, j.additionalPlain || ""].join("\n");
  const loc = [j.categories?.location, ...(j.categories?.allLocations || [])].filter(Boolean);
  return {
    url: j.hostedUrl, title: j.text, company: board, department: j.categories?.team || "",
    location: [...new Set(loc)].join(" | ") + (j.workplaceType === "remote" ? " · Remote" : ""),
    text, postedAt: j.createdAt ? new Date(j.createdAt).toISOString() : null,
  };
}

function ashbyToPosting(j, board) {
  const locs = [j.location, ...(j.secondaryLocations || []).map((s) => s.location)].filter(Boolean);
  return {
    url: j.jobUrl, title: j.title, company: board, department: j.department || j.team || "",
    // Ashby sets isRemote on hybrid roles too, so only workplaceType is trusted.
    location: [...new Set(locs)].join(" | ") + (j.workplaceType ? ` · ${j.workplaceType === "OnSite" ? "On-site" : j.workplaceType}` : ""),
    // The HTML keeps section headings; the plain version loses them.
    text: j.descriptionHtml ? htmlToText(j.descriptionHtml) : (j.descriptionPlain || "").replace(/\n{2,}/g, "\n"),
    postedAt: j.publishedAt || null,
  };
}

// ---------- Company job boards ----------

function slugs(company) {
  const n = company.name.toLowerCase().replace(/[^a-z0-9 ]/g, "").trim();
  const dom = (company.domain || "").replace(/^www\./, "").split(".")[0];
  const s = new Set([n.replace(/\s+/g, ""), n.replace(/\s+/g, "-"), dom, dom && dom + "ai", n.replace(/\s+(ai|labs|inc|technologies|robotics|health|security)$/, "").replace(/\s+/g, "")]);
  return [...s].filter((x) => x && x.length > 1);
}

// A short slug like "base" can belong to a different company, so require the
// board to mention this company's name or domain before trusting it.
function mentions(jobs, company) {
  const needles = [company.name.toLowerCase(), (company.domain || "").toLowerCase()].filter((x) => x.length > 2);
  const sample = jobs.slice(0, 5).map((j) => (j.text || "").toLowerCase()).join(" ");
  return needles.some((n) => sample.includes(n));
}

export async function listBoard(board) {
  if (board.type === "greenhouse") {
    const d = await get(`https://boards-api.greenhouse.io/v1/boards/${board.slug}/jobs?content=true`);
    return d.jobs.map((j) => ({
      url: j.absolute_url, title: j.title, company: j.company_name, location: j.location?.name || "",
      department: j.departments?.[0]?.name || "", text: htmlToText(j.content), postedAt: j.first_published || j.updated_at,
    }));
  }
  if (board.type === "lever") {
    const d = await get(`https://api.lever.co/v0/postings/${board.slug}?mode=json`);
    return d.map((j) => leverToPosting(j, board.slug));
  }
  if (board.type === "ashby") {
    const d = await get(`https://api.ashbyhq.com/posting-api/job-board/${board.slug}?includeCompensation=true`);
    return d.jobs.filter((j) => j.isListed !== false).map((j) => ashbyToPosting(j, board.slug));
  }
  return [];
}

// Boards whose names can't be guessed from the company name (checked by hand).
const KNOWN_BOARDS = {
  anduril: ["greenhouse", "andurilindustries"],
  clay: ["ashby", "claylabs"],
  fal: ["ashby", "fal-ai"],
  glean: ["greenhouse", "gleanwork"],
  "sail-research": ["ashby", "sail"],
  "midstream-health": ["ashby", "midstream"],
};

const BOARD_TTL = 14 * 864e5;
export async function resolveBoard(company, { force = false } = {}) {
  const boards = load("boards", {});
  const key = company.key;
  const cached = boards[key];
  if (cached?.manual) return cached;
  if (cached && !force && Date.now() - cached.at < BOARD_TTL && (cached.type || !KNOWN_BOARDS[key])) return cached;
  let found = { type: null, at: Date.now() };
  if (KNOWN_BOARDS[key]) {
    const [type, slug] = KNOWN_BOARDS[key];
    found = { type, slug, at: Date.now(), url: boardUrl(type, slug) };
    boards[key] = found;
    save("boards", boards);
    return found;
  }
  outer: for (const slug of slugs(company)) {
    for (const type of ["greenhouse", "ashby", "lever"]) {
      try {
        const jobs = await listBoard({ type, slug });
        if (!jobs.length) continue;
        const ghName = type === "greenhouse" ? (jobs[0].company || "").toLowerCase() : "";
        if ((ghName && ghName.includes(company.name.toLowerCase().split(" ")[0])) || mentions(jobs, company)) {
          found = { type, slug, at: Date.now(), url: boardUrl(type, slug) };
          break outer;
        }
      } catch {}
    }
  }
  boards[key] = found;
  save("boards", boards);
  return found;
}

export function setBoardFromUrl(company, url) {
  const u = new URL(url);
  let type = null, slug = null, m;
  if (/greenhouse\.io$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)/))) [type, slug] = ["greenhouse", m[1]];
  else if (/lever\.co$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)/))) [type, slug] = ["lever", m[1]];
  else if (/ashbyhq\.com$/.test(u.hostname) && (m = u.pathname.match(/^\/([^/]+)/))) [type, slug] = ["ashby", m[1]];
  const boards = load("boards", {});
  boards[company.key] = type ? { type, slug, manual: true, at: Date.now(), url: boardUrl(type, slug) } : { type: "external", manual: true, url, at: Date.now() };
  save("boards", boards);
  return boards[company.key];
}

const boardUrl = (type, slug) =>
  ({ greenhouse: `https://job-boards.greenhouse.io/${slug}`, lever: `https://jobs.lever.co/${slug}`, ashby: `https://jobs.ashbyhq.com/${slug}` })[type];

export const roleId = (url) => hash(url);
