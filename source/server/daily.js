// The daily feed: collect fresh roles from company boards, filter in code,
// triage with Jev, run a full fit on the best, and keep the top N.
import { CONFIG } from "./env.js";
import { load, save, roles, upsertRole } from "./store.js";
import { allCompanies, refreshLenny, lennyData } from "./companies.js";
import { resolveBoard, listBoard, roleId } from "./postings.js";
import { titleLooksRelevant, locationLooksOk } from "./decide.js";
import { triage, fullFit } from "./fit.js";
import { pool } from "./jobs.js";

export const today = () => new Date().toLocaleDateString("en-CA"); // YYYY-MM-DD, local time

const MAX_TRIAGE = 160;
const FULL_FIT = 28;
const MAX_AGE_DAYS = 45;

// Only roles whose location clearly matches yours make the list (an "unclear"
// location, like "Germany (Remote)" with a hedged US-remote answer, stays out).
const ORDER = { strong: 0, stretch: 1, weak: 2, long_shot: 3, visa: 4, location: 5 };
export function pickDaily(fitted) {
  return fitted
    .filter((r) => r.fit.loc.status === "ok")
    .sort((a, b) => ORDER[a.fit.verdict] - ORDER[b.fit.verdict] || b.fit.score - a.fit.score)
    .slice(0, CONFIG.dailyCount);
}

// Re-pick a day's list from the roles that got full fit checks that day,
// e.g. after the scoring rules change and those roles are re-checked.
export function rerankDaily(date) {
  const daily = load("daily", {});
  const day = daily[date];
  if (!day) throw new Error(`No daily list for ${date}`);
  // Older lists didn't save their pool; use every daily-pull role with a fit check.
  const poolIds = day.pool || Object.values(roles()).filter((r) => r.origin === "daily" && r.fit).map((r) => r.id);
  const pool = poolIds.map((id) => roles()[id]).filter((r) => r?.fit);
  day.pool = poolIds;
  day.ids = pickDaily(pool).map((r) => r.id);
  save("daily", daily);
  return { date, ids: day.ids.length, pool: pool.length };
}

export async function runDaily(progress = () => {}) {
  const date = today();
  if (!lennyData() || Date.now() - Date.parse(lennyData().fetchedAt) > 7 * 864e5) {
    progress("Refreshing Lenny's lists…");
    await refreshLenny().catch(() => {});
  }
  const companies = allCompanies();

  progress("Finding job boards…", 0, companies.length);
  let n = 0;
  const lists = await pool(companies, 8, async (c) => {
    const b = await resolveBoard(c);
    progress(`Reading job boards (${++n}/${companies.length})…`, n, companies.length);
    if (!b.type || b.type === "external") return [];
    return (await listBoard(b)).map((j) => ({ ...j, company: c.name, companyKey: c.key }));
  });

  const seen = roles();
  const cutoff = Date.now() - MAX_AGE_DAYS * 864e5;
  const fresh = lists.flatMap((r) => (r.ok ? r.value : []))
    .filter((j) => titleLooksRelevant(j.title) && locationLooksOk(j.location))
    .filter((j) => !j.postedAt || Date.parse(j.postedAt) > cutoff)
    .filter((j) => !seen[roleId(j.url)]?.fit && !seen[roleId(j.url)]?.triage)
    .sort((a, b) => (Date.parse(b.postedAt) || 0) - (Date.parse(a.postedAt) || 0));
  // At most 6 per company so one big board doesn't take over.
  const perCo = {};
  const candidates = fresh.filter((j) => (perCo[j.company] = (perCo[j.company] || 0) + 1) <= 6).slice(0, MAX_TRIAGE);

  progress(`Jev is triaging ${candidates.length} roles…`, 0, candidates.length);
  let t = 0;
  const triaged = await pool(candidates, 4, async (j) => {
    const tr = await triage(j);
    progress(`Jev is triaging roles (${++t}/${candidates.length})…`, t, candidates.length);
    upsertRole({ id: roleId(j.url), ...j, origin: "daily", triage: { score: tr.score, gated: tr.gated, at: new Date().toISOString() } });
    return { j, tr };
  });
  const errors = triaged.filter((r) => !r.ok);
  if (errors.length && errors.length === triaged.length) throw errors[0].error;

  const shortlist = triaged.filter((r) => r.ok && !r.value.tr.gated).map((r) => r.value)
    .sort((a, b) => b.tr.score - a.tr.score).slice(0, FULL_FIT);

  progress(`Jev is doing full fit checks on ${shortlist.length} roles…`, 0, shortlist.length);
  let f = 0;
  const fits = await pool(shortlist, 4, async ({ j }) => {
    const r = await fullFit(j, { origin: "daily" });
    progress(`Full fit checks (${++f}/${shortlist.length})…`, f, shortlist.length);
    return r;
  });
  const best = pickDaily(fits.filter((r) => r.ok).map((r) => r.value));

  const daily = load("daily", {});
  daily[date] = {
    at: new Date().toISOString(), ids: best.map((r) => r.id), pool: fits.filter((r) => r.ok).map((r) => r.value.id),
    stats: { companies: companies.length, boards: lists.filter((r) => r.ok && r.value.length).length, collected: fresh.length, triaged: triaged.filter((r) => r.ok).length, fullFits: fits.filter((r) => r.ok).length, errors: errors.length + fits.filter((r) => !r.ok).length },
  };
  save("daily", daily);
  return { message: `Picked ${best.length} roles for ${date}` };
}
