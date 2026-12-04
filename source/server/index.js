import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { join, extname, normalize } from "node:path";
import { CONFIG, ROOT } from "./env.js";
import { load, save, roles, upsertRole } from "./store.js";
import { usage } from "./jev.js";
import { fetchPosting, roleId, setBoardFromUrl } from "./postings.js";
import { fullFit } from "./fit.js";
import { runDaily, rerankDaily, today } from "./daily.js";
import { refreshLenny, lennyData, allCompanies, companyByKey, scanCompany } from "./companies.js";
import { startTask, listTasks, pool } from "./jobs.js";
import { PROFILE_FACTS, PROOF_POINTS, CANDIDATE } from "./profile.js";
import * as Q from "./questions.js";
import { LOC_LABEL } from "./decide.js";

const PUBLIC = join(ROOT, "public");
const MIME = { ".html": "text/html; charset=utf-8", ".css": "text/css", ".js": "text/javascript", ".svg": "image/svg+xml", ".png": "image/png" };

// Roles without their full posting text, for lists.
const slim = (r) => r && (({ text, ...rest }) => ({ ...rest, textLength: text?.length || 0 }))(r);

const routes = [
  ["GET", /^\/api\/state$/, () => ({
    profile: PROFILE_FACTS, usage: usage(), today: today(), model: CONFIG.model, hasKey: !!CONFIG.apiKey,
    daily: Object.keys(load("daily", {})).sort().reverse(), tasks: listTasks(), locLabels: LOC_LABEL,
  })],
  ["GET", /^\/api\/tasks$/, () => ({ tasks: listTasks(), usage: usage() })],

  ["GET", /^\/api\/daily\/(\d{4}-\d{2}-\d{2})$/, (_, [date]) => {
    const d = load("daily", {})[date];
    const all = roles();
    if (!d) return { date, roles: [] };
    // "Also checked": the rest of the day's full fit checks that didn't make the top 20.
    const more = (d.pool || []).filter((id) => !d.ids.includes(id)).map((id) => slim(all[id])).filter((r) => r?.fit);
    const { pool: _pool, ...rest } = d;
    return { ...rest, date, roles: d.ids.map((id) => slim(all[id])).filter(Boolean), more };
  }],
  // All picks: every role Jev has fully checked, across all days, with the day it was found.
  ["GET", /^\/api\/picks$/, () => {
    const daily = load("daily", {});
    const foundOn = {}, top20 = new Set();
    for (const date of Object.keys(daily).sort()) {
      for (const id of daily[date].pool || daily[date].ids) foundOn[id] ??= date;
      daily[date].ids.forEach((id) => top20.add(id));
    }
    const localDate = (iso) => iso && new Date(iso).toLocaleDateString("en-CA");
    return { roles: Object.values(roles()).filter((r) => r.fit).map((r) => ({
      ...slim(r), found: foundOn[r.id] || localDate(r.createdAt) || localDate(r.fit.at), top20: top20.has(r.id),
    })) };
  }],
  ["POST", /^\/api\/daily\/run$/, () => startTask("daily", today(), runDaily)],
  ["POST", /^\/api\/daily\/(\d{4}-\d{2}-\d{2})\/rerank$/, (_, [date]) => rerankDaily(date)],
  ["GET", /^\/api\/daily\/(\d{4}-\d{2}-\d{2})\/pool$/, (_, [date]) => {
    const d = load("daily", {})[date];
    return { ids: d?.pool || Object.values(roles()).filter((r) => r.origin === "daily" && r.fit).map((r) => r.id) };
  }],

  ["POST", /^\/api\/check$/, async (body) => {
    let posting;
    if (body.url && !body.text) posting = await fetchPosting(body.url.trim());
    else {
      if (!body.text || body.text.length < 200) throw httpError(400, "Paste the full job description (at least a few paragraphs).");
      posting = { url: body.url?.trim() || `manual:${Date.now()}`, title: body.title || "Untitled role", company: body.company || "Unknown company", location: body.location || "", text: body.text };
    }
    return slim(await fullFit(posting, { origin: roles()[roleId(posting.url)]?.origin || "manual" }));
  }],

  ["GET", /^\/api\/roles$/, () => ({ roles: Object.values(roles()).filter((r) => r.status !== "new" || r.origin === "manual").map(slim) })],
  ["GET", /^\/api\/roles\/([a-f0-9]+)$/, (_, [id]) => roles()[id] || throwErr(404, "Role not found")],
  ["PATCH", /^\/api\/roles\/([a-f0-9]+)$/, (body, [id]) => {
    if (!roles()[id]) throw httpError(404, "Role not found");
    const patch = {};
    if (body.status) patch.status = body.status, patch.statusAt = new Date().toISOString();
    if (body.notes != null) patch.notes = String(body.notes);
    return slim(upsertRole({ id, ...patch }));
  }],
  ["POST", /^\/api\/roles\/([a-f0-9]+)\/fit$/, async (_, [id]) => {
    const r = roles()[id];
    if (!r) throw httpError(404, "Role not found");
    const { fit, triage, status, notes, createdAt, statusAt, ...posting } = r;
    return slim(await fullFit(posting));
  }],

  ["GET", /^\/api\/companies$/, () => {
    const d = lennyData();
    const scans = load("scans", {});
    const boards = load("boards", {});
    const all = roles();
    // Attach each scanned role's fit score, when Jev has checked it.
    const withFits = (s) => s && { ...s, roles: s.roles.map((r) => (all[r.id]?.fit ? { ...r, fit: { score: all[r.id].fit.score, verdict: all[r.id].fit.verdict } } : r)) };
    return { fetchedAt: d?.fetchedAt, companies: allCompanies().map((c) => ({ ...c, scan: withFits(scans[c.key]) || null, board: boards[c.key] || null })) };
  }],
  ["POST", /^\/api\/companies\/refresh$/, async () => { const d = await refreshLenny(); return { fetchedAt: d.fetchedAt, lenny100: d.lenny100.length, next50: d.next50.length }; }],
  ["POST", /^\/api\/companies\/([a-z0-9-]+)\/scan$/, async (_, [key]) => {
    const c = companyByKey(key) || throwErr(404, "Unknown company");
    return scanCompany(c);
  }],
  ["POST", /^\/api\/companies\/([a-z0-9-]+)\/board$/, async (body, [key]) => {
    const c = companyByKey(key) || throwErr(404, "Unknown company");
    return setBoardFromUrl(c, body.url);
  }],
  ["POST", /^\/api\/companies\/scan-all$/, (body) => {
    const list = body.list || "lenny100";
    return startTask("scan", list, async (progress) => {
      const scans = load("scans", {});
      const todo = allCompanies().filter((c) => c.lists.includes(list) && (body.force || !scans[c.key]));
      let n = 0;
      const res = await pool(todo, 3, async (c) => {
        const s = await scanCompany(c);
        progress(`Scanned ${++n}/${todo.length}: ${c.name}`, n, todo.length);
        return s;
      });
      const failed = res.filter((r) => !r.ok);
      return { message: `Scanned ${todo.length - failed.length} companies${failed.length ? `, ${failed.length} failed` : ""}` };
    });
  }],

  ["GET", /^\/api\/how$/, () => ({
    model: CONFIG.model, candidate: CANDIDATE, proofPoints: PROOF_POINTS,
    roleQuestions: Q.ROLE_QUESTIONS, lineQuestions: Q.lineQuestions(0, "<a line from the posting>", "<its section heading>"),
    companyQuestions: Q.COMPANY_QUESTIONS, triageQuestions: Object.keys(Q.TRIAGE_QUESTIONS),
    tips: Q.TIPS, tipQuestions: Object.fromEntries(Object.entries(Q.tipQuestions(["<accomplishment>"], ["<one of your proof points>"])).filter(([k]) => /^tip(ex)?_built_system$/.test(k))),
  })],
];

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }
function throwErr(status, message) { throw httpError(status, message); }

const server = createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  try {
    if (url.pathname.startsWith("/api/")) {
      const route = routes.find(([m, re]) => m === req.method && re.test(url.pathname));
      if (!route) throw httpError(404, "Not found");
      let body = {};
      if (req.method !== "GET") {
        let raw = "";
        for await (const chunk of req) raw += chunk;
        body = raw ? JSON.parse(raw) : {};
      }
      const out = await route[2](body, url.pathname.match(route[1]).slice(1), url);
      res.writeHead(200, { "Content-Type": "application/json" });
      return res.end(JSON.stringify(out));
    }
    const path = normalize(url.pathname === "/" ? "/index.html" : url.pathname).replace(/^(\.\.[/\\])+/, "");
    const file = join(PUBLIC, path);
    if (!file.startsWith(PUBLIC)) throw httpError(403, "Forbidden");
    const data = await readFile(file).catch(() => readFile(join(PUBLIC, "index.html")));
    res.writeHead(200, { "Content-Type": MIME[extname(file)] || "text/html; charset=utf-8" });
    res.end(data);
  } catch (e) {
    const status = e.status || 500;
    if (status === 500) console.error(e);
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: e.message }));
  }
});

server.listen(CONFIG.port, "127.0.0.1", () => console.log(`Jobs Fairy running at http://localhost:${CONFIG.port}`));

// Daily schedule: once a day after DAILY_HOUR (local time), if today's batch isn't there yet.
function maybeRunDaily() {
  if (process.env.NO_SCHEDULE) return;
  const d = load("daily", {});
  if (!d[today()] && new Date().getHours() >= CONFIG.dailyHour && CONFIG.apiKey) {
    const t = startTask("daily", today(), runDaily);
    console.log(`Daily run started (task ${t.id})`);
  }
}
setTimeout(maybeRunDaily, 500);
setInterval(maybeRunDaily, 20 * 60e3);
