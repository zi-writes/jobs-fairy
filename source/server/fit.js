// Builds the state for each kind of Jev request and stores the results.
import { ask } from "./jev.js";
import { CANDIDATE, PROOF_POINTS, PROOF_KEYS } from "./profile.js";
import { ROLE_QUESTIONS, TRIAGE_QUESTIONS, lineQuestions, proofPointQuestions, tipQuestions } from "./questions.js";
import { decideFit, decideTriage } from "./decide.js";
import { postingLines, roleId } from "./postings.js";
import { upsertRole, load } from "./store.js";
import { allCompanies } from "./companies.js";

const roleState = (p, maxChars) => ({
  candidate: CANDIDATE,
  role: { title: p.title, company: p.company, location: p.location || "Not stated", posting: p.text.slice(0, maxChars) },
});

// Job-board APIs name the company by board slug (e.g. "typesafe-ai"); show the real name.
function companyName(name) {
  const boards = load("boards", {});
  const key = Object.keys(boards).find((k) => boards[k]?.slug && boards[k].slug.toLowerCase() === String(name).toLowerCase());
  return (key && allCompanies().find((c) => c.key === key)?.name) || name;
}

export async function fullFit(posting, extra = {}) {
  posting = { ...posting, company: companyName(posting.company) };
  const lines = postingLines(posting.text);
  const questions = { ...ROLE_QUESTIONS, ...proofPointQuestions(PROOF_POINTS), ...tipQuestions(PROOF_KEYS, PROOF_POINTS) };
  lines.forEach((l, i) => Object.assign(questions, lineQuestions(i, l.line, l.heading)));
  const res = await ask(roleState(posting, 16000), questions, `fit-${posting.company}-${posting.title}`);
  const fit = { ...decideFit(res.answers, lines), model: res.model, tokens: res.tokens, log: res.log, at: new Date().toISOString() };
  return upsertRole({ id: roleId(posting.url), ...posting, ...extra, fit });
}

export async function triage(posting) {
  const res = await ask(roleState(posting, 4000), TRIAGE_QUESTIONS, `triage-${posting.company}-${posting.title}`);
  return { ...decideTriage(res.answers), tokens: res.tokens, log: res.log };
}
