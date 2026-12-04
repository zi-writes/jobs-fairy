// Tiny JSON-file store in ./data.
import { readFileSync, writeFileSync, mkdirSync, renameSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DATA } from "./env.js";

mkdirSync(DATA, { recursive: true });
const cache = new Map();

export function load(name, fallback) {
  if (cache.has(name)) return cache.get(name);
  let v = fallback;
  try { v = JSON.parse(readFileSync(join(DATA, name + ".json"), "utf8")); } catch {}
  cache.set(name, v);
  return v;
}

export function save(name, value) {
  cache.set(name, value);
  const p = join(DATA, name + ".json");
  writeFileSync(p + ".tmp", JSON.stringify(value));
  renameSync(p + ".tmp", p);
}

export const hash = (s) => createHash("sha1").update(String(s)).digest("hex").slice(0, 12);

// Roles: id -> record
export const roles = () => load("roles", {});

export function upsertRole(r) {
  const all = roles();
  all[r.id] = { ...(all[r.id] || { status: "new", createdAt: new Date().toISOString() }), ...r };
  save("roles", all);
  return all[r.id];
}
