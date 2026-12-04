import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
// DATA_DIR lets the public-demo build run on its own copy of the data.
export const DATA = process.env.DATA_DIR ? join(ROOT, process.env.DATA_DIR) : join(ROOT, "data");
// JF_VARIANT=demo turns on the public demo's profile and question changes.
export const IS_DEMO_VARIANT = process.env.JF_VARIANT !== "private";

try {
  for (const line of readFileSync(join(ROOT, ".env"), "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
} catch {}

export const CONFIG = {
  apiKey: process.env.TYPESAFE_API_KEY || "",
  model: process.env.JEV_MODEL || "jev-1.14.0",
  port: Number(process.env.PORT || 4242),
  budgetUsd: Number(process.env.JEV_BUDGET_USD || 5),
  dailyCount: Number(process.env.DAILY_COUNT || 20),
  dailyHour: Number(process.env.DAILY_HOUR || 7),
};
