// Background tasks with progress the UI can poll.
const tasks = new Map();
let seq = 0;

export function startTask(kind, label, fn) {
  const running = [...tasks.values()].find((t) => t.kind === kind && t.status === "running" && t.label === label);
  if (running) return running;
  const t = { id: String(++seq), kind, label, status: "running", done: 0, total: 0, message: "Starting…", startedAt: Date.now(), error: null };
  tasks.set(t.id, t);
  const progress = (message, done, total) => Object.assign(t, { message, ...(done != null ? { done } : {}), ...(total != null ? { total } : {}) });
  fn(progress)
    .then((r) => Object.assign(t, { status: "done", message: r?.message || "Done", finishedAt: Date.now() }))
    .catch((e) => Object.assign(t, { status: "error", error: e.message, message: e.message, finishedAt: Date.now() }));
  return t;
}

export const listTasks = () => [...tasks.values()].filter((t) => t.status === "running" || Date.now() - (t.finishedAt || 0) < 10 * 60e3);

// Run fn over items with limited concurrency, collecting results and errors.
export async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) {
      const k = i++;
      try { out[k] = { ok: true, value: await fn(items[k], k) }; } catch (e) { out[k] = { ok: false, error: e }; }
    }
  }));
  return out;
}
