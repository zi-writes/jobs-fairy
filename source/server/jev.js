// Jev client: POST /v1/systemone.
// Logs every request and response to data/payloads, tracks spend, and stops at the budget.
// A failed call throws; it is never read as a "no".
import { writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { CONFIG, DATA } from "./env.js";
import { load, save } from "./store.js";

const USD_PER_TOKEN = 0.042 / 1e6; // $42 per billion input tokens; output is free
const LOGS = join(DATA, "payloads");
mkdirSync(LOGS, { recursive: true });

export function usage() {
  const u = load("usage", { input_tokens: 0, requests: 0 });
  return { ...u, usd: +(u.input_tokens * USD_PER_TOKEN).toFixed(4), budgetUsd: CONFIG.budgetUsd };
}

let inflight = 0;
const waiting = [];
const MAX_CONCURRENCY = 4;
async function slot() {
  while (inflight >= MAX_CONCURRENCY) await new Promise((r) => waiting.push(r));
  inflight++;
}
function release() {
  inflight--;
  const next = waiting.shift();
  if (next) next();
}

export class JevError extends Error {}

export async function ask(state, questions, label = "request") {
  if (!CONFIG.apiKey) throw new JevError("TYPESAFE_API_KEY is not set in .env");
  if (usage().usd >= CONFIG.budgetUsd)
    throw new JevError(`Jev budget of $${CONFIG.budgetUsd} reached. Raise JEV_BUDGET_USD in .env to continue.`);
  const body = { model: CONFIG.model, state, questions };
  const payload = JSON.stringify(body);
  await slot();
  try {
    for (let attempt = 0; ; attempt++) {
      let res;
      try {
        res = await fetch("https://api.typesafe.ai/v1/systemone", {
          method: "POST",
          headers: { Authorization: `Bearer ${CONFIG.apiKey}`, "Content-Type": "application/json" },
          body: payload,
          signal: AbortSignal.timeout(120_000),
        });
      } catch (e) {
        if (attempt < 3) { await sleep(2 ** attempt * 1000); continue; }
        throw new JevError(`Could not reach Jev: ${e.message}`);
      }
      if ((res.status === 429 || res.status >= 500) && attempt < 4) {
        await sleep((Number(res.headers.get("retry-after")) || 2 ** attempt) * 1000);
        continue;
      }
      const text = await res.text();
      const file = `${new Date().toISOString().replace(/[:.]/g, "-")}-${label.replace(/[^a-z0-9-]/gi, "_").slice(0, 60)}.json`;
      writeFileSync(join(LOGS, file), JSON.stringify({ request: body, status: res.status, response: safeJson(text) }, null, 1));
      if (!res.ok) throw new JevError(`Jev returned ${res.status}: ${text.slice(0, 300)}`);
      const data = JSON.parse(text);
      const u = load("usage", { input_tokens: 0, requests: 0 });
      u.input_tokens += data.usage?.input_tokens || 0;
      u.requests += 1;
      save("usage", u);
      return { answers: data.answers, model: data.model, tokens: data.usage?.input_tokens || 0, log: file };
    }
  } finally {
    release();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function safeJson(t) { try { return JSON.parse(t); } catch { return t; } }
