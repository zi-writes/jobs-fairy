// Lenny 100 + Next 50 (refreshed from lennysjobs.com) and your own watchlist.
import { load, save } from "./store.js";
import { ask, JevError } from "./jev.js";
import { CANDIDATE } from "./profile.js";
import { COMPANY_QUESTIONS, companyRoleQuestions } from "./questions.js";
import { decideCompany, titleLooksRelevant, locationLooksOk } from "./decide.js";
import { resolveBoard, listBoard, roleId } from "./postings.js";
import { upsertRole, roles } from "./store.js";

const keyOf = (name) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

// Extra companies for the daily feed. Edit freely; boards are found automatically.
export const WATCHLIST = [
  ["Perplexity", "perplexity.ai", "AI answer engine"],
  ["Cursor", "cursor.com", "AI code editor (Anysphere)"],
  ["Canva", "canva.com", "Visual communication platform"],
  ["Zapier", "zapier.com", "Workflow automation, fully remote"],
  ["GitLab", "gitlab.com", "DevSecOps platform, all-remote"],
  ["Hugging Face", "huggingface.co", "Open-source AI platform"],
  ["Scale AI", "scale.com", "AI data and evaluation"],
  ["Retool", "retool.com", "Internal tools platform"],
  ["Airtable", "airtable.com", "App-building platform"],
  ["Intercom", "intercom.com", "AI customer service"],
  ["Coursera", "coursera.org", "Online learning"],
  ["Multiverse", "multiverse.io", "Apprenticeships and AI skills"],
  ["Maven", "maven.com", "Cohort-based courses"],
  ["Superhuman", "superhuman.com", "AI email"],
  ["n8n", "n8n.io", "Workflow automation"],
].map(([name, domain, description]) => ({ key: keyOf(name), name, domain, description, lists: ["watchlist"] }));

async function nextData(url) {
  const html = await (await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(30_000) })).text();
  const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/);
  if (!m) throw new Error(`No data found on ${url}`);
  return JSON.parse(m[1]).props.pageProps;
}

const money = (n) => (n >= 1e9 ? `$${+(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${Math.round(n / 1e6)}M` : n ? `$${n}` : null);

export async function refreshLenny() {
  const [l100, n50] = await Promise.all([nextData("https://www.lennysjobs.com/lenny100"), nextData("https://www.lennysjobs.com/next50")]);
  const lenny100 = l100.tagData.companies.map((c) => ({
    key: keyOf(c.name), name: c.name, domain: c.normalized_domain || c.url_clean, description: c.business_description_short,
    facts: {
      valuation: c.valuation ? (c.valuation >= 1000 ? `$${(c.valuation / 1000).toFixed(2)}T` : `$${c.valuation}B`) : null,
      headcount_growth_12mo: c.headcount_growth_12mo_pct != null ? `${c.headcount_growth_12mo_pct > 0 ? "+" : ""}${Math.round(c.headcount_growth_12mo_pct)}%` : null,
      ownership: c.ownership_type === "public" || c.stock_symbol ? "Public" : "Private",
    },
    lists: ["lenny100"],
  }));
  const next50 = n50.list.companies.map((c) => ({
    key: keyOf(c.name), name: c.name, domain: (c.website || "").replace(/^https?:\/\/(www\.)?/, "").replace(/\/.*$/, ""), website: c.website,
    description: (c.description || "").replace(/\.$/, ""),
    facts: { stage: c.Stage, last_round: money(c["Last funding round total"]), investors: c.investors, headcount: c.headcount, headcount_90d: c.headcountChange90d != null ? `+${c.headcountChange90d}` : null, new_on_list: !!c.isNew },
    lists: ["next50"],
  }));
  const data = { fetchedAt: new Date().toISOString(), lenny100, next50 };
  save("lenny", data);
  return data;
}

export function lennyData() { return load("lenny", null); }

export function allCompanies() {
  const d = lennyData();
  const map = new Map();
  for (const c of [...(d?.lenny100 || []), ...(d?.next50 || []), ...WATCHLIST]) {
    if (map.has(c.key)) map.get(c.key).lists.push(...c.lists);
    else map.set(c.key, { ...c, lists: [...c.lists] });
  }
  return [...map.values()];
}

export const companyByKey = (key) => allCompanies().find((c) => c.key === key);

// Scan one company: find its board, list jobs, and ask Jev about the company and each relevant job.
export async function scanCompany(company) {
  const board = await resolveBoard(company);
  let jobs = [];
  if (board.type && board.type !== "external") jobs = await listBoard(board);
  const relevant = jobs.filter((j) => titleLooksRelevant(j.title)).map((j) => ({ ...j, locOk: locationLooksOk(j.location) }));
  relevant.sort((a, b) => b.locOk - a.locOk);
  const asked = relevant.slice(0, 30);
  for (const j of asked) upsertRole({ id: roleId(j.url), ...j, company: company.name, origin: roles()[roleId(j.url)]?.origin || "lenny" });

  const state = {
    candidate: CANDIDATE,
    company: {
      name: company.name, what_they_do: company.description, ...stripNulls(company.facts || {}),
      ...(asked.length ? { open_business_roles: asked.map((j) => j.title) } : {}),
    },
  };
  const res = await ask(state, { ...COMPANY_QUESTIONS, ...companyRoleQuestions(asked) }, `company-${company.name}`);
  const decision = decideCompany(res.answers, asked);
  const scan = {
    at: new Date().toISOString(), board, totalJobs: jobs.length, relevantCount: relevant.length,
    roles: asked.map((j) => ({ id: roleId(j.url), url: j.url, title: j.title, location: j.location, locOk: j.locOk, p: +(decision.myRoleProbs[j.url] || 0).toFixed(2) })),
    ...decision, log: res.log,
  };
  delete scan.myRoleProbs;
  const scans = load("scans", {});
  scans[company.key] = scan;
  save("scans", scans);
  return scan;
}

function stripNulls(o) { return Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== "")); }
export { JevError };
