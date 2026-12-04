// Decision logic. Jev supplies judgments (questions.js); this file turns them into
// verdicts, scores and next steps. Every threshold and weight is here.
import { PREFS, PROOF_POINTS, PROOF_KEYS } from "./profile.js";
import { MY_FUNCTIONS, FUNCTIONS, LOCATION_QUESTIONS, TIPS } from "./questions.js";
import { IS_DEMO_VARIANT } from "./env.js";

export const YES = 0.7;
export const NO = 0.3;

// ---------- Cheap code-only filters (before Jev sees anything) ----------

export const TITLE_INCLUDE = /(partner|alliance|ecosystem|customer success|customer experience|account manag|client|go[- ]to[- ]market|\bgtm\b|business development|\bbiz ?dev|strateg|operations|\bops\b|chief of staff|founder|program|community|enablement|education|learning|training|expansion|country|general manager|\bgm\b|launch|head of|director|\bvp\b|vice president|growth|revenue|sales|commercial|public sector|government|international|apac|asia|singapore|onboarding|implementation|deployment strategist|business lead|market)/i;
export const TITLE_EXCLUDE = /(engineer|developer(?! relations)|scientist|researcher|research (lead|scientist)|designer|\bintern|new grad|junior|recruit|talent|counsel|legal|attorney|paralegal|accountant|accounting|\btax\b|payroll|nurse|physician|clinical|technician|mechanic|machinist|welder|electrician|security analyst|it support|help ?desk|\bsdr\b|\bbdr\b|development representative|data analyst|analytics engineer|financial analyst|controller|machine learning|software|hardware|firmware|test pilot|manufactur|supply chain|procurement|facilities|assistant|copywriter|video|photograph|people partner|hr business partner|benefits|fellow|architect|data cent(er|re)|security operations|\bav\b)/i;
// Places that match your locations, and places that don't.
let TARGET_PLACES = "san francisco|\\bsf\\b|bay area|palo alto|mountain view|menlo|san mateo|oakland|new york|\\bnyc\\b|brooklyn|singapore|united states|\\busa?\\b|north america|americas|anywhere|distributed|global|worldwide";
const TARGET = new RegExp(`(${TARGET_PLACES})`, "i");
const ELSEWHERE = /(germany|berlin|munich|united kingdom|\buk\b|london|ireland|dublin|france|paris|spain|madrid|portugal|lisbon|netherlands|amsterdam|belgium|antwerp|italy|poland|sweden|stockholm|switzerland|zurich|israel|tel aviv|india|bangalore|bengaluru|japan|tokyo|korea|seoul|china|australia|sydney|melbourne|canada|toronto|vancouver|brazil|são paulo|sao paulo|argentina|colombia|mexico|uae|dubai|emea|cemea)/i;
const REMOTE = /remote/i;

// "Remote" alone counts; "Germany (Remote)" doesn't, because it names another country.
export const locationLooksOk = (l) => !l || TARGET.test(l) || (REMOTE.test(l) && !ELSEWHERE.test(l));
export const LOCATION_HINT = TARGET;

export const titleLooksRelevant = (t) => TITLE_INCLUDE.test(t) && !TITLE_EXCLUDE.test(t);

// ---------- Helpers ----------

const band = (p) => (p >= YES ? "yes" : p < NO ? "no" : "unsure");
const LOC_KEYS = Object.keys(LOCATION_QUESTIONS);
const LOC_NAME = { loc_sf: "sf", loc_nyc: "nyc", loc_singapore: "singapore", us_remote: "us_remote", global_remote: "global_remote" };
export const LOC_LABEL = { sf: "SF Bay Area", nyc: "New York", singapore: "Singapore", us_remote: "US remote", global_remote: "Remote anywhere" };

export function locationVerdict(a) {
  const probs = Object.fromEntries(LOC_KEYS.map((k) => [LOC_NAME[k], a[k].noul]));
  const allowed = PREFS.acceptableLocations;
  const ok = allowed.filter((k) => probs[k] >= YES);
  const unsure = allowed.filter((k) => probs[k] >= NO && probs[k] < YES);
  const status = ok.length ? "ok" : unsure.length ? "unsure" : "mismatch";
  const usOnly = ok.length > 0 && ok.every((k) => PREFS.usOnlyLocations.includes(k));
  const noSponsor = a.no_sponsorship.noul;
  let visa = "none";
  if (usOnly) visa = noSponsor >= YES ? "blocked" : noSponsor >= NO ? "ask" : "sponsor_needed";
  return { probs, ok, unsure, status, usOnly, visa, noSponsorship: noSponsor };
}

function functionMatch(a) {
  const p = a.function.probabilities;
  return { top: a.function.choice, label: FUNCTIONS[a.function.choice], mine: MY_FUNCTIONS.reduce((s, k) => s + (p[k] || 0), 0) };
}

const norm = (ans, top) => Math.max(0, Math.min(1, ans.score / top));
const seniorityFit = (s) => (s >= PREFS.minSeniority ? 1 : s >= 1.8 ? 0.6 : 0.2);
const techFit = (t) => (t <= 1.5 ? 1 : t <= 2.2 ? 0.6 : 0.15);

// ---------- Triage (daily pass over many roles) ----------

export function decideTriage(a) {
  const loc = locationVerdict(a);
  const fn = functionMatch(a);
  const s = a.seniority.score, t = a.technical_depth.score;
  const score = Math.round(100 * (0.45 * norm(a.core_match, 3) + 0.25 * fn.mine + 0.1 * seniorityFit(s) + 0.2 * techFit(t)));
  const gated = loc.status === "mismatch" || loc.visa === "blocked";
  return { score, gated, loc, fn, seniority: s, technical: t };
}

// ---------- Full fit ----------

const GAP_CREDIT = { learn_in_weeks: 0.4, learn_in_months: 0.15, needs_years_or_credential: 0, explore_in_interviews: 0.6 };
const GAP_LABEL = { learn_in_weeks: "Learnable in weeks", learn_in_months: "Takes months", needs_years_or_credential: "Years or a credential", explore_in_interviews: "To explore in interviews" };

export function decideFit(a, lines) {
  const loc = locationVerdict(a);
  const fn = functionMatch(a);
  const sen = a.seniority.score, tech = a.technical_depth.score;

  // Requirements, one row per line Jev judged to be a requirement.
  const reqs = [];
  lines.forEach((l, i) => {
    const isReq = a[`req_${i}`].noul;
    if (isReq < YES) return;
    const must = a[`must_${i}`].noul >= 0.5;
    const meets = a[`meets_${i}`].noul;
    const gap = a[`gap_${i}`];
    let status = meets >= YES ? "met" : meets >= NO ? "partial" : "gap";
    // Motivation and values lines aren't gaps to close; they're for the interview.
    if (status !== "met" && gap.choice === "explore_in_interviews") status = "explore";
    reqs.push({
      line: l.line, heading: l.heading, must, meets: +meets.toFixed(2), status,
      gapClass: status === "met" ? null : gap.choice,
      gapLabel: status === "met" ? null : GAP_LABEL[gap.choice],
      gapProbs: gap.probabilities,
    });
  });
  let num = 0, den = 0;
  for (const r of reqs) {
    const w = r.must ? 2 : 1;
    const credit = r.status === "met" ? 1 : r.status === "partial" ? 0.6 : GAP_CREDIT[r.gapClass] ?? 0;
    num += w * credit; den += w;
  }
  const coverage = den ? num / den : null;
  const hardGaps = reqs.filter((r) => r.must && r.status === "gap" && r.gapClass === "needs_years_or_credential");
  const rampUp = reqs.filter((r) => r.status !== "met" && r.gapClass === "learn_in_weeks");

  const core = norm(a.core_match, 3), domain = norm(a.domain_match, 2);
  // A role that owns a whole area is a level match even with a modest title.
  const ownsArea = a.owns_area?.noul ?? 0;
  const parts = {
    requirements: coverage ?? core,
    core_match: core,
    function_match: fn.mine,
    domain_match: domain,
    seniority: ownsArea >= YES ? Math.max(0.8, seniorityFit(sen)) : seniorityFit(sen),
    technical: techFit(tech),
  };
  // Market familiarity only counts fully for customer-facing roles; for internal
  // roles its weight moves to core work match.
  const cf = a.customer_facing?.noul ?? 1;
  const domainShare = cf >= YES ? 1 : cf < NO ? 0 : 0.5;
  const W = {
    requirements: 0.4, core_match: 0.25 + 0.1 * (1 - domainShare), function_match: 0.1,
    domain_match: 0.1 * domainShare, seniority: 0.05, technical: 0.1,
  };
  const score = Math.round(100 * Object.entries(W).reduce((s, [k, w]) => s + w * parts[k], 0));

  // Truth table: gates first, then score bands.
  let verdict, why;
  if (loc.status === "mismatch") [verdict, why] = ["location", "None of the role's locations match yours"];
  else if (loc.visa === "blocked") [verdict, why] = ["visa", "US-based role and the posting says no visa sponsorship"];
  else if (hardGaps.length >= 2 || tech >= 2.5) [verdict, why] = ["long_shot", tech >= 2.5 ? "Hands-on technical role" : `${hardGaps.length} must-haves need years or a credential`];
  else if (score >= 75) [verdict, why] = ["strong", "Your experience covers the core of this role"];
  else if (score >= 60) [verdict, why] = ["stretch", "A real fit with gaps you can close or explain"];
  else [verdict, why] = ["weak", "Your strongest experience isn't what this role needs"];

  const next =
    verdict === "strong" ? ["apply", "reach_out"] :
    verdict === "stretch" ? ["reach_out", "study", "apply"] :
    verdict === "long_shot" ? ["save"] : ["skip"];

  const angles = PROOF_POINTS.map((p, i) => ({ text: p, p: a[`angle_${i}`].noul }))
    .filter((x) => x.p >= YES).sort((x, y) => y.p - x.p);

  const apply = decideTips(a);

  const flags = [];
  if (loc.status === "unsure") flags.push("Location isn't clear from the posting");
  if (sen < 1.8) flags.push("Role looks junior for your level");
  if (!reqs.length) flags.push("Couldn't find a requirements list; score leans on the overall match");

  return {
    score, verdict, why, next, flags, parts, weights: W,
    signals: {
      function: fn, seniority: sen, technical: tech,
      core_match: a.core_match, domain_match: a.domain_match,
      manages_people: band(a.manages_people.noul),
      owns_area: a.owns_area ? +a.owns_area.noul.toFixed(2) : null,
      customer_facing: a.customer_facing ? +a.customer_facing.noul.toFixed(2) : null,
      hiring_manager: a.hiring_manager.choice,
    },
    loc, requirements: reqs, hardGaps: hardGaps.length, rampUp: rampUp.map((r) => r.line), angles, apply,
  };
}

// ---------- How to apply ----------
// Show the prep tips Jev rates 70%+ (at most four), each with the accomplishment
// Jev picked as the best example. No example is used twice: tips are filled in
// order of how sure Jev is, and a tip falls back to its next-best example.
const MAX_TIPS = 4;
function decideTips(a) {
  if (!a.tip_built_system) return null; // older checks didn't ask about tips
  const rated = Object.entries(TIPS).map(([k, t]) => ({ key: k, text: t.text, outreach: !!t.outreach, p: +a[`tip_${k}`].noul.toFixed(2) }));
  const prep = rated.filter((t) => !t.outreach && t.p >= YES).sort((x, y) => y.p - x.p).slice(0, MAX_TIPS);
  const used = new Set();
  const candidates = prep.flatMap((t) => Object.entries(a[`tipex_${t.key}`].probabilities).map(([k, p]) => ({ tip: t, k, p })))
    .sort((x, y) => y.p - x.p);
  for (const c of candidates) {
    if (c.tip.example || used.has(c.k)) continue;
    c.tip.example = PROOF_POINTS[PROOF_KEYS.indexOf(c.k)];
    used.add(c.k);
  }
  return {
    librarySize: rated.length,
    prepare: prep.map(({ key, text, p, example }) => ({ key, text, p, example })),
    outreach: rated.filter((t) => t.outreach && t.p >= YES).sort((x, y) => y.p - x.p).map(({ key, text, p }) => ({ key, text, p })),
    notPicked: rated.filter((t) => !t.outreach && t.p < 0.6).sort((x, y) => x.p - y.p).slice(0, 3).map(({ key, text, p }) => ({ key, text, p })),
  };
}

// ---------- Company (Lenny lists) ----------

export function decideCompany(a, roles) {
  const myRoles = roles.map((r, i) => ({ ...r, p: a[`role_${i}`]?.noul ?? 0 })).filter((r) => r.p >= YES);
  const inMyLocations = myRoles.filter((r) => r.locOk);
  const score = Math.round(100 * (
    0.2 * norm(a.market_familiarity, 2) + 0.1 * a.needs_partnerships.noul + 0.15 * a.needs_expansion.noul +
    0.1 * a.needs_customer_success.noul + 0.1 * (a.needs_operations?.noul ?? 0) + 0.1 * a.apac_relevant.noul +
    0.25 * Math.min(1, inMyLocations.length / 3)
  ));
  const verdict = inMyLocations.length ? "hiring" : myRoles.length ? "hiring_elsewhere" : score >= 50 ? "watch" : "not_now";
  return {
    score, verdict,
    signals: {
      market_familiarity: +a.market_familiarity.score.toFixed(2),
      needs_partnerships: a.needs_partnerships.noul, needs_expansion: a.needs_expansion.noul,
      needs_customer_success: a.needs_customer_success.noul, needs_operations: a.needs_operations?.noul ?? null, apac_relevant: a.apac_relevant.noul,
    },
    myRoleUrls: myRoles.map((r) => r.url),
    myRoleProbs: Object.fromEntries(roles.map((r, i) => [r.url, a[`role_${i}`]?.noul ?? 0])),
  };
}
