// Jobs Fairy front end. Plain JS, no build step.
const $ = (s, el = document) => el.querySelector(s);
const main = $("#main");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const pct = (p) => `${Math.round(p * 100)}%`;

let STATE = { locLabels: {} };
let pollTimer = null;

// Demo mode: a read-only snapshot (window.JOBS_DEMO, from demo/snapshot.js) instead of the server.
const DEMO = window.JOBS_DEMO || null;
if (DEMO) document.body.classList.add("demo");
const demoLocal = () => JSON.parse(localStorage.getItem("jf-demo-pipeline") || "{}");
function demoApi(path, opts = {}) {
  const method = opts.method || "GET";
  const local = demoLocal();
  const withLocal = (r) => r && { ...r, ...(local[r.id] || {}) };
  let m;
  if (method === "PATCH" && (m = path.match(/^\/api\/roles\/(\w+)$/))) {
    local[m[1]] = { ...(local[m[1]] || {}), ...opts.body, ...(opts.body.status ? { statusAt: new Date().toISOString() } : {}) };
    localStorage.setItem("jf-demo-pipeline", JSON.stringify(local));
    return withLocal(DEMO.roles[m[1]]);
  }
  if (method !== "GET") throw new Error("This is a read-only demo, so live Jev calls are off.");
  if (path === "/api/state") return DEMO.state;
  if (path === "/api/tasks") return { tasks: [], usage: DEMO.state.usage };
  if ((m = path.match(/^\/api\/daily\/(.+)$/))) return { ...DEMO.daily, roles: DEMO.daily.ids.map((id) => withLocal(DEMO.roles[id])).filter(Boolean), more: (DEMO.daily.more || []).map((id) => withLocal(DEMO.roles[id])).filter((r) => r?.fit) };
  if (path === "/api/roles") return { roles: Object.values(DEMO.roles).map(withLocal).filter((r) => r.status && r.status !== "new") };
  if ((m = path.match(/^\/api\/roles\/(\w+)$/))) return withLocal(DEMO.roles[m[1]]);
  if (path === "/api/picks") return { roles: Object.values(DEMO.roles).filter((r) => r.fit).map(withLocal).map((r) => ({ ...r, found: DEMO.daily.date, top20: DEMO.daily.ids.includes(r.id) })) };
  if (path === "/api/companies") return DEMO.companies;
  if (path === "/api/how") return DEMO.how;
  throw new Error("Not in the demo snapshot");
}

async function api(path, opts = {}) {
  if (DEMO) return demoApi(path, opts);
  const res = await fetch(path, { ...opts, headers: { "Content-Type": "application/json" }, body: opts.body ? JSON.stringify(opts.body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

function toast(msg, err = false) {
  const t = $("#toast");
  t.textContent = msg;
  t.className = `toast show${err ? " err" : ""}`;
  clearTimeout(t._h);
  t._h = setTimeout(() => (t.className = "toast"), 3200);
}

// ---------- Labels ----------
const VERDICT = {
  strong: "Strong fit", stretch: "Worth a shot", weak: "Weak fit", long_shot: "Long shot", visa: "Needs sponsorship", location: "Not in your locations",
  hiring: "Hiring in your lane", hiring_elsewhere: "Your roles, other cities", watch: "Worth watching", not_now: "Not a fit now",
};
const STATUS = { saved: "Saved", reach_out: "Reach out", applied: "Applied", dismissed: "Dismissed" };
const NEXT = {
  apply: ["Apply", "applied"], reach_out: ["Reach out first", "reach_out"], study: ["Make a ramp-up plan", null], save: ["Save for later", "saved"], skip: ["Skip", "dismissed"],
};
const HM = {
  founder_or_ceo: "Founder / CEO", head_of_partnerships: "Head of Partnerships", head_of_sales_or_cro: "Head of Sales / CRO",
  head_of_customer_success: "Head of Customer Success", coo_or_head_of_operations: "COO / Head of Operations", head_of_marketing: "Head of Marketing",
  country_or_regional_gm: "Country / Regional GM", cfo_or_head_of_finance: "CFO / Head of Finance", head_of_people: "Head of People", head_of_product_or_engineering: "Product / Engineering lead",
};
const FN = (k) => (k || "").replace(/_/g, " ").replace(/\band\b/g, "&");

const ring = (score, muted = false, lg = false) =>
  `<div class="ring${lg ? " lg" : ""}${muted ? " muted" : ""}" style="--p:${score ?? 0}"><span>${score ?? "–"}</span></div>`;
const pill = (v) => `<span class="pill ${v}">${esc(VERDICT[v] || v)}</span>`;
const isMuted = (v) => ["weak", "long_shot", "location", "visa", "not_now"].includes(v);

// ---------- Shell ----------
async function refreshState() {
  STATE = await api("/api/state");
  const p = STATE.profile;
  const nameLink = (txt) => (p.link ? `<a href="${esc(p.link)}" target="_blank" rel="noopener">${txt}</a>` : txt);
  $("#me").innerHTML = `<b>${nameLink(esc(p.name))}</b>${p.tagline ? p.tagline.split("\n").map(esc).join("<br>") : `${esc(p.locations.slice(0, 3).join(" · "))}${p.locations.length > 3 ? "…" : ""}`}`;
  const u = STATE.usage;
  $("#spend").innerHTML = `Jev spend <b style="color:var(--text)">$${u.usd.toFixed(3)}</b> of $${u.budgetUsd} · ${u.requests} calls<div class="bar"><i style="width:${Math.min(100, (u.usd / u.budgetUsd) * 100)}%"></i></div>`;
  const roles = await api("/api/roles");
  const n = roles.roles.filter((r) => ["saved", "reach_out", "applied"].includes(r.status)).length;
  $("#pipeline-count").textContent = n || "";
  if (DEMO && !$(".demo-note")) {
    $(".sidebar-foot").insertAdjacentHTML("afterbegin", `<div class="demo-note">Demo snapshot from ${esc(DEMO.snapshotDate)}. These are real Jev results; live calls are off.</div>`);
    $(".sidebar-foot").insertAdjacentHTML("beforeend", `<div class="credit">Built as a demo.</div>`);
  }
}

function route() {
  const [view, arg] = location.hash.replace(/^#\//, "").split("/");
  const v = view || "today";
  document.querySelectorAll("nav a").forEach((a) => a.classList.toggle("active", a.dataset.view === v));
  clearInterval(pollTimer);
  ({ today: viewToday, check: viewCheck, lenny100: () => viewCompanies("lenny100"), next50: () => viewCompanies("next50"), picks: viewPicks, pipeline: viewPipeline, how: viewHow }[v] || viewToday)(arg);
}
window.addEventListener("hashchange", route);

// ---------- Tasks (background runs) ----------
function taskBanner(t) {
  if (!t) return "";
  if (t.status === "error") return `<div class="task err"><div class="msg"><b>Run stopped.</b> ${esc(t.error)}</div></div>`;
  if (t.status !== "running") return "";
  const w = t.total ? (t.done / t.total) * 100 : 5;
  return `<div class="task"><div class="spinner"></div><div class="msg">${esc(t.message)}<div class="bar"><i style="width:${w}%"></i></div></div></div>`;
}
function watchTask(kind, label, slot, onDone) {
  const tick = async () => {
    const { tasks, usage } = await api("/api/tasks");
    const t = tasks.filter((x) => x.kind === kind && (!label || x.label === label)).pop();
    slot.innerHTML = taskBanner(t);
    // With no task yet, keep watching: the scheduler may start one at any time.
    if (t && t.status !== "running") {
      clearInterval(pollTimer);
      if (t.status === "done" && seenRunning) { toast(t.message); refreshState(); onDone?.(); }
    }
    if (t?.status === "running") seenRunning = true;
  };
  let seenRunning = false;
  clearInterval(pollTimer);
  pollTimer = setInterval(tick, 1500);
  tick();
}

// ---------- Role card ----------
function roleCard(r, { compact = false, meta = "" } = {}) {
  const f = r.fit;
  const angle = f?.angles?.[0]?.text;
  const reqs = f?.requirements || [];
  const met = reqs.filter((x) => x.status === "met").length;
  const weeks = reqs.filter((x) => x.status !== "met" && x.gapClass === "learn_in_weeks").length;
  const hard = reqs.filter((x) => x.status === "gap" && x.gapClass === "needs_years_or_credential").length;
  const explore = reqs.filter((x) => x.status === "explore").length;
  const st = r.status;
  return `<div class="card clickable" data-role="${r.id}">
    <div class="role-top">
      ${f ? ring(f.score, isMuted(f.verdict)) : ring(null, true)}
      <div style="min-width:0;flex:1">
        ${f ? pill(f.verdict) : `<span class="pill">Not checked yet</span>`}
        <div class="role-title">${esc(r.title)}</div>
        <div class="role-co">${esc(r.company)}</div>
        <div class="role-loc">${esc(r.location || "Location not stated")}</div>
        ${meta ? `<div class="role-meta">${meta}</div>` : ""}
      </div>
    </div>
    ${compact ? (r.notes ? `<div class="note-preview">${esc(r.notes.slice(0, 120))}</div>` : "") : `<div class="role-mid">
      ${angle ? `<div class="line"><i>✦</i><span>${esc(angle)}</span></div>` : f ? `<div class="line"><i>✦</i><span>${esc(f.why)}</span></div>` : ""}
      ${reqs.length ? `<div class="line"><i>◎</i><span>Meets ${met}/${reqs.length} asks${weeks ? ` · ${weeks} learnable in weeks` : ""}${hard ? ` · ${hard} need years` : ""}${explore ? ` · ${explore} to explore in interviews` : ""}</span></div>` : ""}
      ${f?.flags?.[0] ? `<div class="line"><i style="color:var(--amber)">!</i><span>${esc(f.flags[0])}</span></div>` : ""}
    </div>`}
    <div class="role-foot" ${compact ? 'style="margin-top:12px"' : ""}>
      <span class="small">${compact ? "" : esc(f ? FN(f.signals.function.top) : r.origin || "")}</span>
      <div class="icon-btns">
        <button class="icon-btn ${st === "saved" ? "on" : ""}" data-act="saved" title="Save">♡</button>
        <button class="icon-btn ${st === "reach_out" ? "on" : ""}" data-act="reach_out" title="Reach out">✉</button>
        <button class="icon-btn ${st === "applied" ? "on" : ""}" data-act="applied" title="Mark applied">✓</button>
        <button class="icon-btn ${st === "dismissed" ? "on" : ""}" data-act="dismissed" title="Dismiss">✕</button>
      </div>
    </div>
  </div>`;
}

function bindCards(root, reload) {
  root.querySelectorAll("[data-role]").forEach((el) => {
    el.addEventListener("click", async (e) => {
      const act = e.target.closest("[data-act]")?.dataset.act;
      const id = el.dataset.role;
      if (act) {
        e.stopPropagation();
        const cur = e.target.closest("[data-act]").classList.contains("on");
        await setStatus(id, cur ? "new" : act);
        reload?.();
        return;
      }
      openRole(id, reload);
    });
  });
}

async function setStatus(id, status) {
  await api(`/api/roles/${id}`, { method: "PATCH", body: { status } });
  toast(status === "new" ? "Cleared" : `Moved to ${STATUS[status]}`);
  refreshState();
}

// ---------- Today ----------
let todayFilter = "all";
async function viewToday(date) {
  const d = date || STATE.today;
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Daily picks · ${esc(d)}</div><h1>Today's <em>20</em></h1>
    <div class="sub">${DEMO ? "Each morning the app reads the job boards of every Lenny 100, Next 50 and watchlist company. Jev triages the matches against Aziza's background and runs a full fit check on the best. For this demo, Aziza chose 20 of the roles Jev rated highly; the rest are under Also checked." : "Fresh roles from Lenny's lists and your watchlist. Jev triages every match, runs a full fit check on the best, and ranks what's left."}</div></div>
    <div class="actions">${STATE.daily.length > 1 ? `<select id="day" style="width:auto;border-radius:99px;padding:8px 14px">${STATE.daily.map((x) => `<option ${x === d ? "selected" : ""}>${x}</option>`).join("")}</select>` : ""}
    <button class="btn primary live-only" id="run">✦ Run today's pull</button></div></div>
    <div id="task"></div><div id="body"><div class="grid">${'<div class="skeleton"></div>'.repeat(6)}</div></div>`;
  $("#day")?.addEventListener("change", (e) => (location.hash = `#/today/${e.target.value}`));
  $("#run").onclick = async () => {
    await api("/api/daily/run", { method: "POST" });
    watchTask("daily", STATE.today, $("#task"), () => viewToday());
  };
  watchTask("daily", d, $("#task"), () => viewToday(d));
  const data = await api(`/api/daily/${d}`);
  const body = $("#body");
  if (!body || !location.hash.startsWith("#/today") && location.hash) return; // navigated away meanwhile
  if (!data.roles.length) {
    body.innerHTML = `<div class="empty"><h2>No picks for ${esc(d)} yet</h2><p>The pull runs by itself each morning while the app is open. You can also start it now; it takes a few minutes.</p></div>`;
    return;
  }
  // Re-checked roles may change verdict, so sort here: clear location first, then verdict, then score.
  const ORDER = { strong: 0, stretch: 1, weak: 2, long_shot: 3, visa: 4, location: 5 };
  const byFit = (a, b) => (a.fit?.loc?.status !== "ok") - (b.fit?.loc?.status !== "ok") || (ORDER[a.fit?.verdict] ?? 9) - (ORDER[b.fit?.verdict] ?? 9) || (b.fit?.score ?? 0) - (a.fit?.score ?? 0);
  data.roles.sort(byFit);
  const more = (data.more || []).sort(byFit);
  const counts = data.roles.reduce((m, r) => ((m[r.fit?.verdict] = (m[r.fit?.verdict] || 0) + 1), m), {});
  const s = data.stats || {};
  const filters = [["all", "All", data.roles.length], ["strong", "Strong", counts.strong || 0], ["stretch", "Worth a shot", counts.stretch || 0], ["other", "Everything else", data.roles.length - (counts.strong || 0) - (counts.stretch || 0)], ...(more.length ? [["more", "Also checked", more.length]] : [])];
  const shown = todayFilter === "more" ? more : data.roles.filter((r) => todayFilter === "all" || (todayFilter === "other" ? !["strong", "stretch"].includes(r.fit?.verdict) : r.fit?.verdict === todayFilter));
  const featured = STATE.featuredId ? await api(`/api/roles/${STATE.featuredId}`).catch(() => null) : null;
  body.innerHTML = `${featured?.fit ? `<div class="featured"><div class="eyebrow">✦ The role I'm applying for</div><div class="grid" style="grid-template-columns:1fr">${roleCard(featured)}</div></div>` : ""}
    <div class="stats"><span><b>${s.companies ?? "–"}</b>companies</span><span><b>${s.boards ?? "–"}</b>job boards read</span><span><b>${s.collected ?? "–"}</b>matching roles</span><span><b>${s.triaged ?? "–"}</b>triaged by Jev</span><span><b>${s.fullFits ?? "–"}</b>full fit checks</span></div>
    <div class="toolbar"><div class="chips">${filters.filter(([k, , n]) => n || k === "all" || k === todayFilter).map(([k, l, n]) => `<button class="chip ${todayFilter === k ? "on" : ""}" data-f="${k}">${l}<b>${n}</b></button>`).join("")}</div></div>
    ${todayFilter === "more" ? `<p class="also-note">Jev ran a full fit check on these the same day, but they didn't make the 20.</p>` : ""}
    <div class="grid">${shown.map((r) => roleCard(r)).join("")}</div>`;
  body.querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { todayFilter = b.dataset.f; viewToday(d); }));
  bindCards(body, () => viewToday(d));
}

// ---------- Check a role ----------
async function viewCheck() {
  if (DEMO) {
    const ids = [STATE.featuredId, ...DEMO.checkedIds].filter((x, i, a) => x && a.indexOf(x) === i);
    const rs = (await Promise.all(ids.map((id) => api(`/api/roles/${id}`)))).filter((r) => r?.fit);
    main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Ask Jev</div><h1>Am I a fit for <em>this</em> role?</h1>
      <div class="sub">In the live app you paste any job link. Jev reads every line of the posting, sorts requirements from duties, checks each one against your background, and says how fast you could close each gap. Below are checks from the snapshot; open one to see Jev's line-by-line read.</div></div></div>
      <div class="check-box" style="opacity:.6;pointer-events:none"><div class="url-row"><input type="url" placeholder="https://jobs.ashbyhq.com/… or any job posting link" /><button class="btn primary">Check fit</button></div></div>
      <h3>Roles checked by Jev</h3><div class="grid">${rs.map((r) => roleCard(r)).join("")}</div>`;
    bindCards(main, viewCheck);
    return;
  }
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Ask Jev</div><h1>Am I a fit for <em>this</em> role?</h1>
    <div class="sub">Paste a job link. Jev reads every line of the posting, sorts requirements from duties, checks each one against your background, and says how fast you could close each gap.</div></div></div>
    <div class="check-box">
      <div class="url-row"><input type="url" id="url" placeholder="https://jobs.ashbyhq.com/… or any job posting link" autofocus /><button class="btn primary" id="go">Check fit</button></div>
      <div class="small">Works best with Greenhouse, Lever and Ashby links, and pages that publish job data. <button class="link" id="toggle">Paste the description instead</button></div>
      <div id="manual" style="display:none;gap:10px" class="manual">
        <div class="row3"><input type="text" id="title" placeholder="Role title" /><input type="text" id="company" placeholder="Company" /><input type="text" id="loc" placeholder="Location (e.g. Remote US)" /></div>
        <textarea id="text" placeholder="Paste the full job description"></textarea>
      </div>
    </div>
    <div id="result" style="margin-top:24px;max-width:860px"></div>`;
  let manual = false;
  $("#toggle").onclick = () => { manual = !manual; $("#manual").style.display = manual ? "grid" : "none"; $("#toggle").textContent = manual ? "Use a link instead" : "Paste the description instead"; };
  const go = async () => {
    const body = manual ? { text: $("#text").value, title: $("#title").value, company: $("#company").value, location: $("#loc").value, url: $("#url").value || undefined } : { url: $("#url").value };
    if (!manual && !body.url) return toast("Paste a job link first", true);
    $("#go").disabled = true;
    $("#result").innerHTML = `<div class="task"><div class="spinner"></div><div class="msg">Reading the posting and asking Jev…</div></div>`;
    try {
      const r = await api("/api/check", { method: "POST", body });
      $("#result").innerHTML = `<div class="grid" style="grid-template-columns:1fr">${roleCard(r)}</div>`;
      bindCards($("#result"), () => {});
      openRole(r.id);
      refreshState();
    } catch (e) {
      $("#result").innerHTML = `<div class="task err"><div class="msg">${esc(e.message)}</div></div>`;
      if (/paste/i.test(e.message) && !manual) $("#toggle").click();
    } finally { $("#go").disabled = false; }
  };
  $("#go").onclick = go;
  $("#url").addEventListener("keydown", (e) => e.key === "Enter" && go());
}

// ---------- Companies (Lenny 100 / Next 50) ----------
const coUi = { lenny100: { sort: "score", filter: "all", q: "" }, next50: { sort: "score", filter: "all", q: "" } };
async function viewCompanies(list) {
  const ui = coUi[list];
  const isL = list === "lenny100";
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">${isL ? "Lenny's top 100 companies to join" : "Early-stage startups to watch"}</div>
    <h1>${isL ? "The Lenny <em>100</em>" : "The Next <em>50</em>"}</h1>
    <div class="sub">${isL ? "Companies with the highest talent density and upside." : "Seed and Series A companies with the most momentum: headcount growth, investors and funding."} Jev reads each company's job board and judges where you fit.</div></div>
    <div class="actions"><button class="btn live-only" id="refresh">↻ Refresh list</button><button class="btn primary live-only" id="scanall">✦ Scan unscanned with Jev</button></div></div>
    <div id="task"></div><div id="body"><div class="co-list">${'<div class="skeleton" style="height:120px"></div>'.repeat(5)}</div></div>`;
  $("#refresh").onclick = async () => { const r = await api("/api/companies/refresh", { method: "POST" }); toast(`List refreshed: ${r.lenny100} + ${r.next50} companies`); viewCompanies(list); };
  $("#scanall").onclick = async () => { await api("/api/companies/scan-all", { method: "POST", body: { list } }); watchTask("scan", list, $("#task"), () => viewCompanies(list)); };
  watchTask("scan", list, $("#task"), () => viewCompanies(list));

  const data = await api("/api/companies");
  if (!location.hash.startsWith(`#/${list}`)) return; // navigated away meanwhile
  let cos = data.companies.filter((c) => c.lists.includes(list));
  const scanned = cos.filter((c) => c.scan).length;
  const hiring = cos.filter((c) => c.scan?.verdict === "hiring").length;
  if (ui.q) cos = cos.filter((c) => (c.name + " " + c.description).toLowerCase().includes(ui.q.toLowerCase()));
  if (ui.filter === "hiring") cos = cos.filter((c) => c.scan?.verdict === "hiring");
  if (ui.filter === "unscanned") cos = cos.filter((c) => !c.scan);
  if (ui.filter === "new") cos = cos.filter((c) => c.facts?.new_on_list);
  const growth = (c) => parseFloat(c.facts?.headcount_growth_12mo || c.facts?.headcount_90d || "0");
  cos.sort(ui.sort === "name" ? (a, b) => a.name.localeCompare(b.name) : ui.sort === "growth" ? (a, b) => growth(b) - growth(a) : (a, b) => (b.scan?.score ?? -1) - (a.scan?.score ?? -1) || a.name.localeCompare(b.name));

  $("#body").innerHTML = `<div class="stats"><span><b>${data.companies.filter((c) => c.lists.includes(list)).length}</b>companies</span><span><b>${scanned}</b>scanned by Jev</span><span><b>${hiring}</b>hiring in your lane</span><span>List refreshed ${data.fetchedAt ? new Date(data.fetchedAt).toLocaleDateString() : "never"}</span></div>
    <div class="toolbar"><div class="chips">
      ${[["all", "All"], ["hiring", "Hiring in your lane"], ["unscanned", "Not scanned"], ...(isL ? [] : [["new", "New on list"]])].map(([k, l]) => `<button class="chip ${ui.filter === k ? "on" : ""}" data-f="${k}">${l}</button>`).join("")}
      <span style="width:12px"></span>
      ${[["score", "Jev score"], ["growth", "Growth"], ["name", "A–Z"]].map(([k, l]) => `<button class="chip ${ui.sort === k ? "on" : ""}" data-s="${k}">${l}</button>`).join("")}
    </div><input type="text" class="search" id="q" placeholder="Search companies" value="${esc(ui.q)}" /></div>
    <div class="co-list">${cos.map(companyCard).join("") || `<div class="empty">No companies match.</div>`}</div>`;
  $("#body").querySelectorAll("[data-f]").forEach((b) => (b.onclick = () => { ui.filter = b.dataset.f; viewCompanies(list); }));
  $("#body").querySelectorAll("[data-s]").forEach((b) => (b.onclick = () => { ui.sort = b.dataset.s; viewCompanies(list); }));
  $("#q").addEventListener("change", (e) => { ui.q = e.target.value; viewCompanies(list); });
  bindCompanies($("#body"), () => viewCompanies(list));
}

function companyCard(c) {
  const s = c.scan;
  const f = c.facts || {};
  const facts = [
    f.valuation && ["Valuation", f.valuation], f.headcount_growth_12mo && ["Headcount 12mo", f.headcount_growth_12mo],
    f.stage && ["Stage", f.stage], f.last_round && ["Last round", f.last_round], f.headcount && ["Team", f.headcount], f.headcount_90d && ["90-day hires", f.headcount_90d],
  ].filter(Boolean);
  const lane = (s?.roles || []).filter((r) => r.p >= 0.7).sort((a, b) => b.p - a.p);
  const local = lane.filter((r) => r.locOk);
  // Roles in your locations; other cities only when there are none.
  const mine = local.length ? local : lane;
  const sig = s?.signals;
  return `<div class="card co" data-co="${c.key}">
    <div class="mono"><span>${esc(c.name[0])}</span>${c.domain ? `<img src="https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(c.domain)}" alt="" onerror="this.remove()"/>` : ""}</div>
    <div style="min-width:0">
      <div class="co-name">${esc(c.name)} ${f.new_on_list ? `<span class="pill tiny stretch">New</span>` : ""} ${s ? pill(s.verdict) : ""}</div>
      <div class="co-desc">${esc(c.description)}</div>
      <div class="facts">${facts.map(([k, v]) => `<span class="fact">${k} <b>${esc(v)}</b></span>`).join("")}${f.investors ? `<span class="fact">${esc(f.investors)}</span>` : ""}</div>
      ${sig ? `<div class="signals"><span>Knows their market <b>${Math.round((sig.market_familiarity / 2) * 100)}%</b></span><span>Needs partnerships <b>${pct(sig.needs_partnerships)}</b></span><span>Expanding <b>${pct(sig.needs_expansion)}</b></span><span>Needs account mgmt <b>${pct(sig.needs_customer_success)}</b></span>${sig.needs_operations != null ? `<span>Scaling ops <b>${pct(sig.needs_operations)}</b></span>` : ""}<span>APAC useful <b>${pct(sig.apac_relevant)}</b></span></div>` : ""}
      ${s ? `<div class="co-roles">${mine.slice(0, 6).map((r) => `<div class="co-role" data-rid="${r.id}">
          <span class="pill tiny ${r.locOk ? "stretch" : ""}">${pct(r.p)}</span>
          <div class="t"><div>${esc(r.title)}</div><div>${esc(r.location)}</div></div>
          ${r.fit ? `<button class="btn sm on" data-open="${r.id}">${r.fit.score} · ${esc(VERDICT[r.fit.verdict])}</button>` : `<button class="btn sm live-only" data-deep="${r.id}">Check fit</button>`}</div>`).join("")}
          ${mine.length > 6 ? `<div class="small">+ ${mine.length - 6} more roles in your lane</div>` : ""}
          ${!mine.length ? `<div class="small">${s.totalJobs ? `${s.totalJobs} open jobs, none in your lane right now.` : s.board?.type ? "No open jobs found." : "Couldn't find their job board. Add its link →"}</div>` : ""}
        </div>` : ""}
    </div>
    <div class="co-side">
      ${s ? ring(s.score, isMuted(s.verdict)) : ""}
      <button class="btn sm live-only ${s ? "ghost" : "primary"}" data-scan="${c.key}">${s ? "Rescan" : "✦ Scan"}</button>
      ${c.board?.url ? `<a class="small link" href="${esc(c.board.url)}" target="_blank" rel="noopener">Job board ↗</a>` : ""}
      <button class="small link live-only" data-board="${c.key}">${c.board?.type ? "Change board" : "Add board link"}</button>
    </div>
  </div>`;
}

function bindCompanies(root, reload) {
  root.querySelectorAll("[data-scan]").forEach((b) => (b.onclick = async () => {
    b.disabled = true; b.innerHTML = `<span class="spinner" style="width:12px;height:12px"></span> Scanning`;
    try { await api(`/api/companies/${b.dataset.scan}/scan`, { method: "POST" }); refreshState(); reload(); } catch (e) { toast(e.message, true); b.disabled = false; b.textContent = "Retry"; }
  }));
  root.querySelectorAll("[data-board]").forEach((b) => (b.onclick = async () => {
    const url = prompt("Paste the company's careers page or job board link (Greenhouse, Lever and Ashby boards can be scanned):");
    if (!url) return;
    try { await api(`/api/companies/${b.dataset.board}/board`, { method: "POST", body: { url } }); toast("Board saved. Scan to read it."); reload(); } catch (e) { toast(e.message, true); }
  }));
  root.querySelectorAll("[data-open]").forEach((b) => (b.onclick = (e) => { e.stopPropagation(); openRole(b.dataset.open, reload); }));
  root.querySelectorAll("[data-deep]").forEach((b) => (b.onclick = async (e) => {
    e.stopPropagation();
    b.disabled = true; b.innerHTML = `<span class="spinner" style="width:12px;height:12px"></span>`;
    try { const r = await api(`/api/roles/${b.dataset.deep}/fit`, { method: "POST" }); openRole(r.id); refreshState(); b.textContent = `${r.fit.score} · open`; b.disabled = false; b.onclick = (ev) => { ev.stopPropagation(); openRole(r.id); }; }
    catch (err) { toast(err.message, true); b.disabled = false; b.textContent = "Retry"; }
  }));
}

// ---------- All picks ----------
// Every role Jev has fully checked, from every day, in one ranked list.
let picksUi = { verdict: "good", days: DEMO ? "any" : "14", fn: "", loc: "yours", sort: "score" };
// Roles found since your previous visit get a "New" tag. The first visit tags nothing.
const picksPrevVisit = (() => {
  if (!sessionStorage.getItem("jf-picks-prev")) {
    sessionStorage.setItem("jf-picks-prev", localStorage.getItem("jf-picks-visit") || "");
    localStorage.setItem("jf-picks-visit", new Date().toISOString());
  }
  return sessionStorage.getItem("jf-picks-prev");
})();
const shortDate = (d) => new Date(d + "T12:00:00").toLocaleDateString("en-US", { month: "short", day: "numeric" });

async function viewPicks() {
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Everything Jev has checked</div><h1>All <em>picks</em></h1>
    <div class="sub">Every role that got a full fit check, from every day's pull, the Lenny lists and your own checks, ranked in one list. Roles you've applied to or dismissed drop off; applied ones live in Pipeline.</div></div></div>
    <div id="body"><div class="grid">${'<div class="skeleton"></div>'.repeat(6)}</div></div>`;
  const { roles } = await api("/api/picks");
  const body = $("#body");
  if (!body || !location.hash.startsWith("#/picks")) return;
  const u = picksUi;
  const cutoff = u.days === "any" ? "" : new Date(Date.now() - (Number(u.days) - 1) * 864e5).toLocaleDateString("en-CA");
  const open = roles.filter((r) => !["applied", "dismissed"].includes(r.status));
  const inRange = open.filter((r) => (!cutoff || r.found >= cutoff) && (u.loc === "any" || r.fit.loc?.status === "ok") && (!u.fn || r.fit.signals?.function?.top === u.fn));
  const groups = { strong: (r) => r.fit.verdict === "strong", good: (r) => ["strong", "stretch"].includes(r.fit.verdict), all: () => true };
  const shown = inRange.filter(groups[u.verdict])
    .sort(u.sort === "newest" ? (a, b) => b.found.localeCompare(a.found) || b.fit.score - a.fit.score : (a, b) => b.fit.score - a.fit.score);
  const fns = [...new Set(open.map((r) => r.fit.signals?.function?.top).filter(Boolean))].sort();
  const isNew = (r) => picksPrevVisit && (r.createdAt || r.fit.at || "") > picksPrevVisit;
  const meta = (r) => `${isNew(r) ? `<span class="tag-new">New</span>` : ""}Found ${esc(shortDate(r.found))}${r.top20 ? ` · in that day's 20` : r.origin === "manual" ? " · you checked it" : r.origin === "lenny" ? " · from a Lenny board" : ""}`;
  const sel = (id, val, opts) => `<select id="${id}" class="pill-select">${opts.map(([v, l]) => `<option value="${v}" ${v === val ? "selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  const count = (k) => inRange.filter(groups[k]).length;
  body.innerHTML = `<div class="toolbar">
      <div class="chips">${[["strong", "Strong"], ["good", "Strong + worth a shot"], ["all", "Everything"]].map(([k, l]) => `<button class="chip ${u.verdict === k ? "on" : ""}" data-v="${k}">${l}<b>${count(k)}</b></button>`).join("")}</div>
      <div class="filters">
        ${sel("f-days", u.days, [["7", "Last 7 days"], ["14", "Last 14 days"], ["30", "Last 30 days"], ["any", "Any time"]])}
        ${sel("f-loc", u.loc, [["yours", "Your locations"], ["any", "Any location"]])}
        ${sel("f-fn", u.fn, [["", "Any kind of role"], ...fns.map((f) => [f, FN(f)])])}
        ${sel("f-sort", u.sort, [["score", "Highest score"], ["newest", "Newest first"]])}
      </div></div>
    ${shown.length ? `<div class="grid">${shown.map((r) => roleCard(r, { meta: meta(r) })).join("")}</div>`
      : `<div class="empty"><h2>Nothing matches these filters</h2><p>Try a longer time range or “Everything”.</p></div>`}`;
  body.querySelectorAll("[data-v]").forEach((b) => (b.onclick = () => { u.verdict = b.dataset.v; viewPicks(); }));
  for (const [id, k] of [["f-days", "days"], ["f-loc", "loc"], ["f-fn", "fn"], ["f-sort", "sort"]]) $("#" + id).onchange = (e) => { u[k] = e.target.value; viewPicks(); };
  bindCards(body, viewPicks);
}

// ---------- Pipeline ----------
async function viewPipeline() {
  const { roles } = await api("/api/roles");
  const cols = [["saved", "Saved", "♡"], ["reach_out", "Reach out", "✉"], ["applied", "Applied", "✓"]];
  const checked = roles.filter((r) => r.status === "new" && r.origin === "manual");
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Your search</div><h1>Pipe<em>line</em></h1>
    <div class="sub">Everything you've saved, want to reach out about, or applied to. Open a card to add notes or see Jev's read.</div></div></div>
    <div class="board">${cols.map(([k, l, i]) => {
      const rs = roles.filter((r) => r.status === k).sort((a, b) => (b.statusAt || "").localeCompare(a.statusAt || ""));
      return `<div class="col"><div class="col-head"><span><span style="color:var(--pink)">${i}</span> ${l}</span><span class="count">${rs.length}</span></div>
        ${rs.map((r) => roleCard(r, { compact: true })).join("") || `<div class="small" style="padding:8px">Nothing here yet.</div>`}</div>`;
    }).join("")}</div>
    ${checked.length ? `<h3>Roles you checked</h3><div class="grid">${checked.map((r) => roleCard(r)).join("")}</div>` : ""}`;
  bindCards(main, viewPipeline);
}

// ---------- How Jev decides ----------
async function viewHow() {
  const h = await api("/api/how");
  const q = (id, x) => {
    const instr = typeof x.instructions === "string" ? x.instructions : x.instructions?.question;
    const crit = Array.isArray(x.criteria) ? x.criteria.map((c, i) => `${i}. ${c}`) : x.criteria ? Object.entries(x.criteria).map(([k, v]) => `<b>${esc(k)}</b>${v ? ": " + esc(v) : ""}`) : [];
    return `<div class="q"><div><code>${esc(id)}</code><div class="small">${x.type}</div></div><div><div class="qt">${esc(instr)}</div>${crit.length ? `<ul>${crit.map((c) => `<li>${c.startsWith("<b>") ? c : esc(c)}</li>`).join("")}</ul>` : ""}</div></div>`;
  };
  main.innerHTML = `<div class="page-head"><div><div class="eyebrow">Under the hood · ${esc(h.model)}</div><h1>How <em>Jev</em> decides</h1>
    <div class="sub">Jev answers small, typed questions with calibrated probabilities. The app's code turns those answers into scores and verdicts, so every decision can be traced. Question wording lives in <code>server/questions.js</code>; weights and thresholds in <code>server/decide.js</code>.</div></div></div>
    <div class="two">
      <div class="section"><h3>How each role is labeled</h3>
        <div class="angle"><i>✦</i><span><b>Strong fit</b> at 75+ · <b>Worth a shot</b> at 60–74 · <b>Weak fit</b> below 60.</span></div>
        <p class="small" style="margin:14px 0 10px">${DEMO ? "Two checks" : "Three checks"} come first, because a high score can't fix them:</p>
        <div class="angle"><i>1</i><span><b>Not in your locations</b>: Jev isn't at least 70% sure the role is in ${esc(Object.values(STATE.locLabels || {}).join(", ").replace(/, ([^,]*)$/, " or $1"))}.</span></div>
        ${DEMO ? "" : `<div class="angle"><i>2</i><span><b>Needs sponsorship</b>: the role is US-only and the posting says no visa sponsorship.</span></div>`}
        <div class="angle"><i>${DEMO ? 2 : 3}</i><span><b>Long shot</b>: a hands-on technical role, or 2+ must-haves that take years or a credential.</span></div>
      </div>
      <div class="section"><h3>The fit score</h3>
        ${[["Requirements covered", 40], ["Core work match", 25], ["Function is yours", 10], ["Knows their market", 10], ["Not too technical", 10], ["Seniority match", 5]].map(([k, w]) => `<div class="meter"><span class="k">${k}</span><div class="track"><i style="width:${w * 2.5}%"></i></div><span class="v">${w}%</span></div>`).join("")}
        <p class="small">"Knows their market" counts only for roles that work directly with customers or partners; for internal roles its 10% moves to core work match. A role that owns a whole area of the business gets at least 80% on seniority, whatever its title.</p>
        <p class="small">Each requirement counts double if it's a must-have. Met = full credit, partly met = 60%, a gap you could learn in weeks = 40%, months = 15%, years or a credential = 0.${DEMO ? " Motivation and values lines (to explore in interviews) = 60%." : ""}</p>
      </div>
    </div>
    <div class="section"><h3>Asked about every line of the posting</h3>${Object.entries(h.lineQuestions).map(([k, v]) => q(k.replace(/_0$/, "_n"), v)).join("")}</div>
    <div class="section"><h3>Asked about the role</h3>${Object.entries(h.roleQuestions).map(([k, v]) => q(k, v)).join("")}</div>
    ${h.tips ? `<div class="section"><h3>How to apply: the tip library Jev picks from</h3>
      <p class="small" style="margin-top:-6px">For every role, Jev rates each tip with a yes/no question, and for each tip picks your best example with a multiple-choice question over your proof points. Code shows up to four tips rated 70% or more, never reusing an example.</p>
      ${Object.entries(h.tipQuestions).map(([k, v]) => q(k.replace("built_system", "<tip>"), v)).join("")}
      ${Object.entries(h.tips).map(([k, t]) => `<div class="angle"><i>${t.outreach ? "➜" : "✦"}</i><span>${esc(t.text)}${t.outreach ? ' <span class="small">· shown under Who to reach out to</span>' : ""}</span></div>`).join("")}</div>` : ""}
    <div class="section"><h3>Asked about each of your proof points</h3>${h.proofPoints.map((p) => `<div class="angle"><i>✦</i><span>${esc(p)}</span></div>`).join("")}</div>
    <div class="section"><h3>Asked about each Lenny company</h3>${Object.entries(h.companyQuestions).map(([k, v]) => q(k, v)).join("")}</div>`;
}

// ---------- Role drawer ----------
async function openRole(id, reload) {
  const r = await api(`/api/roles/${id}`);
  const drawer = $("#drawer");
  const close = () => { drawer.classList.remove("open"); $("#scrim").classList.remove("open"); };
  $("#scrim").onclick = close;
  document.onkeydown = (e) => e.key === "Escape" && close();
  drawer.innerHTML = drawerHtml(r);
  drawer.classList.add("open");
  $("#scrim").classList.add("open");
  drawer.scrollTop = 0;
  $(".d-close", drawer).onclick = close;
  drawer.querySelectorAll("[data-status]").forEach((b) => (b.onclick = async () => {
    const s = b.classList.contains("on") ? "new" : b.dataset.status;
    await setStatus(id, s);
    openRole(id, reload); reload?.();
  }));
  $("[data-applylink]", drawer)?.addEventListener("click", () => setTimeout(async () => {
    if (r.status !== "applied" && confirm("Mark this role as applied?")) { await setStatus(id, "applied"); openRole(id, reload); reload?.(); }
  }, 800));
  $("#study", drawer)?.addEventListener("click", () => $("#ramp", drawer)?.scrollIntoView({ behavior: "smooth" }));
  const notes = $("#notes", drawer);
  notes?.addEventListener("change", async () => { await api(`/api/roles/${id}`, { method: "PATCH", body: { notes: notes.value } }); toast("Notes saved"); });
  $("#rerun", drawer)?.addEventListener("click", async (e) => {
    e.target.disabled = true; e.target.textContent = "Asking Jev…";
    try { await api(`/api/roles/${id}/fit`, { method: "POST" }); refreshState(); openRole(id, reload); reload?.(); } catch (err) { toast(err.message, true); e.target.disabled = false; e.target.textContent = "Retry"; }
  });
}

function drawerHtml(r) {
  const f = r.fit;
  const statusBtns = ["saved", "reach_out", "applied", "dismissed"].map((s) => `<button class="btn sm ${r.status === s ? "on" : ""}" data-status="${s}">${{ saved: "♡ Save", reach_out: "✉ Reach out", applied: "✓ Applied", dismissed: "✕ Dismiss" }[s]}</button>`).join("");
  const head = `<button class="icon-btn d-close" title="Close">✕</button>
    <div class="d-head">${f ? ring(f.score, isMuted(f.verdict), true) : ring(null, true, true)}
      <div style="min-width:0"><div>${f ? pill(f.verdict) : ""}</div><h2>${esc(r.title)}</h2>
      <div class="role-co">${esc(r.company)} · ${esc(r.location || "Location not stated")}</div>
      ${/^https?:/.test(r.url) ? `<a class="small link" href="${esc(r.url)}" target="_blank" rel="noopener">Open posting ↗</a>` : ""}</div></div>`;
  if (!f) return head + `<div class="section"><p>Jev hasn't checked this role yet.</p><button class="btn primary live-only" id="rerun">✦ Check fit with Jev</button></div><div class="next-steps">${statusBtns}</div>`;

  const L = STATE.locLabels;
  const reqs = f.requirements;
  const musts = reqs.filter((x) => x.must), nices = reqs.filter((x) => !x.must);
  const reqRow = (x) => `<div class="req"><div><div class="l">${esc(x.line)}</div>${x.heading ? `<div class="h">${esc(x.heading)}</div>` : ""}</div>
    <div class="tags"><span class="pill tiny ${x.status}">${{ met: "✓ You have this", partial: "◐ Partly", gap: "Gap", explore: "◇ To explore in interviews" }[x.status]}</span>${x.gapLabel && x.status !== "explore" ? `<span class="pill tiny">${esc(x.gapLabel)}</span>` : ""}</div></div>`;
  const hm = HM[f.signals.hiring_manager] || "Hiring manager";
  const li = `https://www.linkedin.com/search/results/people/?keywords=${encodeURIComponent(`${r.company} ${hm.split(" / ")[0]}`)}`;
  const nextBtns = f.next.map((n) => {
    const [label, status] = NEXT[n];
    if (n === "study") return f.rampUp.length ? `<button class="btn" id="study">${label}</button>` : "";
    if (n === "apply" && /^https?:/.test(r.url)) return `<a class="btn ${n === f.next[0] ? "primary" : ""}" href="${esc(r.url)}" target="_blank" rel="noopener" data-applylink>Apply ↗</a>`;
    return `<button class="btn ${n === f.next[0] ? "primary" : ""}" data-status="${status}">${label}</button>`;
  }).join("");
  // Older checks have no stored weights; use the weights they were scored with.
  const Wt = f.weights || { requirements: 0.35, core_match: 0.2, function_match: 0.1, domain_match: 0.1, seniority: 0.15, technical: 0.1 };
  const meters = [
    ["Requirements covered", "requirements"], ["Core work match", "core_match"], ["Function is yours", "function_match"],
    ["Knows their market", "domain_match"], ["Not too technical", "technical"], ["Seniority match", "seniority"],
  ].filter(([, k]) => Wt[k] > 0).map(([label, k]) => [label, f.parts[k], Wt[k]]);
  return head + `
    <p class="why">${esc(f.why)}.</p>
    ${f.flags.length ? `<div class="flags">${f.flags.map((x) => `<div class="flag">${esc(x)}</div>`).join("")}</div>` : ""}
    <div class="next-steps">${nextBtns}</div>
    <div class="next-steps" style="margin-top:0">${statusBtns}</div>

    ${f.angles.length ? `<div class="section"><h3>Your angle: lead with these</h3>${f.angles.map((a) => `<div class="angle"><i>✦</i><span>${esc(a.text)} <span class="small">· ${pct(a.p)}</span></span></div>`).join("")}</div>` : ""}

    <div class="section"><h3>Requirements, line by line</h3>
      ${reqs.length ? `${musts.length ? `<div class="small" style="margin-bottom:4px">MUST-HAVES</div>${musts.map(reqRow).join("")}` : ""}${nices.length ? `<div class="small" style="margin:14px 0 4px">NICE TO HAVE</div>${nices.map(reqRow).join("")}` : ""}` : `<p class="small">No requirements list found in this posting.</p>`}
    </div>

    ${f.rampUp.length ? `<div class="section" id="ramp"><h3>Ramp-up plan: gaps you can close in weeks</h3>${f.rampUp.map((x) => `<div class="angle"><i>→</i><span>${esc(x)}</span></div>`).join("")}<p class="small">Close these before applying, or name them in your note: "I'm already working on X."</p></div>` : ""}

    <div class="two">
      <div class="section"><h3>Why this score</h3>${meters.map(([k, v, w]) => `<div class="meter" style="grid-template-columns:130px 1fr 64px"><span class="k">${k}</span><div class="track"><i style="width:${v * 100}%"></i></div><span class="v">${(v * w * 100).toFixed(1).replace(/\.0$/, "")} / ${+(w * 100).toFixed(1)}</span></div>`).join("")}
        <p class="small">Points earned / points possible. Function: ${esc(FN(f.signals.function.top))} · Seniority ${f.signals.seniority.toFixed(1)}/4${f.signals.owns_area != null ? ` · Owns an area: ${pct(f.signals.owns_area)}` : ""}${f.signals.customer_facing != null ? ` · Customer-facing: ${pct(f.signals.customer_facing)}` : ""} · Technical ${f.signals.technical.toFixed(1)}/3 · Manages people: ${f.signals.manages_people}</p></div>
      <div class="section"><h3>Where you could work</h3>${Object.entries(f.loc.probs).map(([k, p]) => `<div class="meter" style="grid-template-columns:130px 1fr 40px"><span class="k">${esc(L[k] || k)}</span><div class="track"><i style="width:${p * 100}%"></i></div><span class="v">${pct(p)}</span></div>`).join("")}
        <p class="small">No-sponsorship language: ${pct(f.loc.noSponsorship)}</p></div>
    </div>

    ${applyHtml(f)}

    <div class="section reach"><h3>Who to reach out to</h3>
      <div class="who">${esc(hm)} at ${esc(r.company)}</div>
      <div class="small">Jev's best guess at who owns this hire.</div>
      ${f.apply?.outreach?.length ? f.apply.outreach.map((t) => `<div class="angle"><i>➜</i><span>${esc(t.text)} <span class="small">· ${pct(t.p)}</span></span></div>`).join("") : `<div class="small">Find them, then send a short note that leads with your top angle.</div>`}
      <div class="actions"><a class="btn sm" href="${li}" target="_blank" rel="noopener">Find on LinkedIn ↗</a><button class="btn sm" data-status="reach_out">Add to Reach out</button></div>
    </div>

    <div class="section"><h3>Notes</h3><textarea id="notes" style="min-height:90px" placeholder="Who you contacted, referral ideas, interview dates…">${esc(r.notes || "")}</textarea></div>
    <p class="small" style="margin-top:16px">Checked ${new Date(f.at).toLocaleString()} · ${esc(f.model)} · ${f.tokens.toLocaleString()} tokens · log <code>data/payloads/${esc(f.log)}</code> <span class="live-only">· <button class="link" id="rerun">Re-run Jev</button></span></p>`;
}

// "How to apply": your top angles, plus the prep tips Jev picked for this role.
function applyHtml(f) {
  const ap = f.apply;
  if (!ap) return "";
  const lead = f.angles.slice(0, 3);
  return `<div class="section apply"><h3>How to apply</h3>
    <p class="small" style="margin-top:-6px">Jev picked these from a library of ${ap.librarySize} prep steps, and chose your best example for each.</p>
    ${lead.length ? `<div class="sub-h">Lead with</div>${lead.map((x, i) => `<div class="angle"><i>${i + 1}</i><span>${esc(x.text)}</span></div>`).join("")}` : ""}
    ${ap.prepare.length ? `<div class="sub-h">Prepare</div>${ap.prepare.map((t) => `<div class="tip"><div class="tip-top"><span>${esc(t.text)}</span><span class="small">${pct(t.p)}</span></div>${t.example ? `<div class="tip-ex">Your example: ${esc(t.example)}</div>` : ""}</div>`).join("")}` : ""}
    ${ap.notPicked.length ? `<p class="small" style="margin:12px 0 0">Not picked for this role: ${ap.notPicked.map((t) => `${esc(t.text.split(/[,:]/)[0].toLowerCase())} (${pct(t.p)})`).join("; ")}.</p>` : ""}
  </div>`;
}

// ---------- Boot ----------
refreshState().then(route).catch((e) => (main.innerHTML = `<div class="empty"><h2>Can't reach the app server</h2><p>${esc(e.message)}</p></div>`));
