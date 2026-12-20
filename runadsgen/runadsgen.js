// Run Ads General: strategy, 4-week plan, 90-day plan and ad script for ANY connected account.
const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const add = (p, ...k) => { for (const x of k) if (x) p.appendChild(x); return p; };
const num = v => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : 0; };

let ov = null, ctx = null, state = null, loaded = false, err = "", busy = "", apiFn = null, saveT = null, scriptBusy = false;
const ui = { open: new Set(["f", "1"]), entry: { week: 1, channel: "", days: 7 } };
const fresh = () => ({ v: 1, brief: { name: "", url: "", goal: "leads", audience: "", countries: "", currency: "USD", budget: 0, cap: 0, target: 0, title: "", text: "", notes: "", picked: {}, manual: {} }, plan: null, weeks: [], phases: [], done: {}, actuals: [], evals: [], script: null, scriptIn: { platform: "meta", seconds: 30, style: "" } });

async function getApi() {
  if (apiFn) return apiFn;
  if (globalThis.__RUNADS_API) return (apiFn = globalThis.__RUNADS_API);
  try { const m = await import("/static/ui.js"); if (m.api) return (apiFn = m.api); } catch (e) {}
  try {
    const { getAuth } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
    const a = getAuth();
    return (apiFn = async (m, p, b) => {
      const tok = await a.currentUser.getIdToken();
      const r = await fetch(p, { method: m, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
      if (!r.ok) throw new Error(await r.text());
      return r.json();
    });
  } catch (e) { throw new Error("Could not find the Blitz sign-in helper. Reload the page."); }
}
const api = async (m, p, b) => (await getApi())(m, p, b);

function save() { clearTimeout(saveT); saveT = setTimeout(() => api("POST", "/api/rag/state", { state }).catch(e => { err = "Could not save progress: " + e.message; render(); }), 500); }

// ---- the guide's foundations, generalised (Parts 2 to 8 of the Topform Ads guide) ----
const FOUND = [
  { id: "f1", title: "Accounts and access", how: "Create or open your business portfolio. Create the ad account with the RIGHT currency and time zone (they cannot be changed later), add a payment method, and link your Page and Instagram professional account.", link: "https://business.facebook.com/", needs: ["meta"] },
  { id: "f2", title: "Landing page with a short form and a separate thank-you page", how: "One page that matches the ad promise, a form with only the fields you need, and a SEPARATE thank-you address (not a pop-up) shown only after sending. Visiting it is how every tool counts a result.", needs: [] },
  { id: "f3", title: "Tag manager and analytics", how: "Create a Tag Manager container and a GA4 property, install the Google tag on every page, then create a key event (generate_lead) for the thank-you page. Test in Preview and Realtime before you publish.", link: "https://tagmanager.google.com/", needs: ["google"] },
  { id: "f4", title: "Ad platform pixel and result event", how: "Create the Meta dataset (pixel), install it through Tag Manager, fire the Lead event on the thank-you page only, then check Test events shows PageView and Lead.", link: "https://business.facebook.com/events_manager2/", needs: ["meta"] },
  { id: "f5", title: "LinkedIn Insight Tag and conversion", how: "Create the Insight Tag, install it through Tag Manager, and make a conversion for the thank-you page. The tag can take up to 24 hours to show active.", link: "https://www.linkedin.com/campaignmanager/", needs: ["linkedin"] },
  { id: "f6", title: "UTM labels on every link", how: "Lowercase, no spaces: utm_source (meta, linkedin, tiktok), utm_medium (paid-social, organic-social), utm_campaign, utm_content (reel, carousel, offer). Keep every link in a Links tab.", link: "https://ga-dev-tools.google/ga4/campaign-url-builder/", needs: [] },
  { id: "f7", title: "Lead sheet and weekly scorecard", how: "Leads tab: date, name, company, contact, source, campaign, content, first reply time, qualified Y/N, outcome, value, notes. Scorecard tab per week per channel: spend, impressions, clicks, CTR, CPC, results, cost per result, qualified, outcomes, cost per outcome (wrap formulas in IF(divisor=0,0,...)).", link: "https://sheets.google.com/", needs: [] },
  { id: "f8", title: "Three ad messages to test", how: "A video or reel, a carousel or checklist, and one angle (deadline, benefit, proof or risk). Use the Ad script card below to research top ads and write the first one.", link: "https://www.canva.com/", needs: [] },
  { id: "f9", title: "Check every claim before publishing", how: "Confirm dates, prices, penalties and promises against the official source. Remove absolute claims; ads with them get rejected.", needs: [] },
  { id: "f10", title: "Reply routine", how: "Reply to every new lead within 15 minutes in working hours, add it to the sheet with source and campaign, ask three qualifying questions and mark Qualified Yes or No.", needs: [] }
];
const GOALS = [["leads", "Leads (forms or messages)"], ["sales", "Sales / purchases"], ["traffic", "Website visits"], ["awareness", "Awareness / reach"], ["followers", "Followers / engagement"], ["installs", "App installs"]];
const CUR = ["USD", "AED", "EUR", "GBP", "SAR", "QAR", "ETB", "KES", "INR", "NGN", "EGP"];
const PLAT = [["meta", "Facebook + Instagram ads"], ["instagram", "Instagram Reels"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["google", "Google search"]];
const CH = { facebook: "meta", instagram: "meta", tiktok: "tiktok", google: "google" };
const MANUAL = [["linkedin", "LinkedIn Ads (you set it up in Campaign Manager)"], ["google", "Google Search ads (you set it up in Google Ads)"], ["other", "Another channel"]];

function copyText(t, b) {
  const done = () => { if (b) { const o = b.dataset.l || b.textContent; b.dataset.l = o; b.textContent = "Copied ✓"; setTimeout(() => { b.textContent = o; }, 1500); } };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, done); else done();
}
function copyBox(title, text) {
  const w = $("div", "rg-copy"), hd = $("div"), ta = $("textarea"); ta.value = text || ""; ta.readOnly = true; ta.rows = Math.min(Math.max(String(text || "").split("\n").length, 2), 10);
  const b = $("button", "rg-b", "Copy"); b.onclick = () => copyText(ta.value, b);
  add(hd, $("span", null, title), b); add(w, hd, ta); return w;
}
const btn = (label, cls, fn) => { const b = $("button", "rg-b " + (cls || ""), label); b.onclick = fn; return b; };
const link = (u, t) => { const a = $("a", "rg-b", t || "Open"); a.href = u; a.target = "_blank"; a.rel = "noopener noreferrer"; return a; };
function field(label, el) { const l = $("label"); add(l, $("span", "rg-lab", label), el); return l; }
function inp(key, ph, type, obj, area) {
  obj = obj || state.brief;
  const e = $(area ? "textarea" : "input", "rg-in"); if (!area) e.type = type || "text"; else e.rows = 2; e.placeholder = ph || "";
  const v = obj[key]; e.value = v === 0 || v == null ? "" : v;
  e.onchange = () => { obj[key] = (type === "number") ? num(e.value) : e.value.trim(); save(); };
  return e;
}
function sel(key, opts, obj) {
  obj = obj || state.brief; const e = $("select", "rg-sel");
  opts.forEach(o => { const [v, t] = Array.isArray(o) ? o : [o, o]; const op = $("option", null, t); op.value = v; e.appendChild(op); });
  e.value = obj[key]; e.onchange = () => { obj[key] = e.value; save(); }; return e;
}

// ---- accounts ----
const acct = id => ctx && ctx.accounts.find(a => a.id === id);
const isConn = id => { const a = acct(id); return !!(a && a.connected); };
async function connect(a) {
  try {
    try { sessionStorage.setItem("rungen_return", "1"); } catch (e) {}
    const res = a.id === "google" ? await api("POST", "/api/google/start") : await api("POST", "/api/social/start", { provider: a.id });
    location.href = res.url;
  } catch (e) { err = e.message; render(); }
}
function channels() {
  const set = new Set();
  Object.keys(state.brief.picked).forEach(id => { if (state.brief.picked[id] && CH[id]) set.add(CH[id]); });
  Object.keys(state.brief.manual).forEach(id => { if (state.brief.manual[id]) set.add(id); });
  return [...set];
}
function accountsCard() {
  const c = $("div", "rg-card");
  add(c, $("h3", null, "1 · Your connected accounts"));
  add(c, $("p", "rg-mut", "Blitz reads what is already connected (Connected social and Connected Google). Nothing is asked to reconnect. Tick the accounts this ad run should use."));
  if (!ctx) { add(c, $("p", "rg-mut", "Checking your connections…")); return c; }
  ctx.accounts.forEach(a => {
    const row = $("div", "rg-row"), left = $("div"), right = $("div", "rg-btns");
    add(left, add($("div"), $("span", "rg-chip " + (a.status === "ok" ? "ok" : a.status === "warn" ? "warn" : "fail"), a.connected ? "Connected" : "Not connected"), $("b", null, a.name)));
    let d = a.detail || "";
    if (a.handle) d = a.handle + " · " + a.followers + " followers · " + a.posts30 + " posts in 30 days · avg " + a.avgLikes + " likes, " + a.avgComments + " comments" + (a.avgViews ? ", " + a.avgViews + " views" : "");
    add(left, $("div", "rg-mut", d));
    if (a.connected && CH[a.id]) {
      const l = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.checked = state.brief.picked[a.id] !== false;
      if (state.brief.picked[a.id] === undefined) state.brief.picked[a.id] = true;
      cb.onchange = () => { state.brief.picked[a.id] = cb.checked; save(); }; add(l, cb, $("span", null, "Use for ads")); add(right, l);
    }
    if (!a.connected && a.configured) add(right, btn("Connect", "pri", () => connect(a)));
    add(row, left, right); add(c, row);
  });
  if (ctx.adAccounts && ctx.adAccounts.length) add(c, $("p", "rg-mut", "Meta ad accounts Blitz can see: " + ctx.adAccounts.map(a => a.name + " (" + a.currency + ")").join(", ")));
  if (ctx.adNote) add(c, $("p", "rg-mut", ctx.adNote));
  add(c, $("div", "rg-lab", "Channels Blitz cannot connect (you create these yourself, Blitz plans and tracks them)"));
  MANUAL.forEach(([id, t]) => { const l = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.checked = !!state.brief.manual[id]; cb.onchange = () => { state.brief.manual[id] = cb.checked; save(); }; add(l, cb, $("span", null, t)); add(c, l); });
  return c;
}

// ---- the open brief ----
function briefCard() {
  const c = $("div", "rg-card"), b = state.brief;
  add(c, $("h3", null, "2 · Your ad: type anything, Blitz uses exactly what you enter"));
  const g = $("div", "rg-grid");
  add(g, field("What are you advertising?", inp("name", "e.g. my online course, a restaurant, an app")), field("Website or landing page", inp("url", "https://…")), field("Goal", sel("goal", GOALS)), field("Currency", sel("currency", CUR)));
  add(g, field("Monthly ad budget", inp("budget", "e.g. 1500", "number")), field("Monthly cap you approve (never exceeded)", inp("cap", "e.g. 1500", "number")), field("Target cost per result (optional)", inp("target", "set it after week 2 if unsure", "number")), field("Countries", inp("countries", "e.g. ET, AE, QA")));
  add(c, g);
  add(c, field("Who should see it?", inp("audience", "age, job, interests, problem they have…", "text", b, true)));
  const g2 = $("div", "rg-grid"); add(g2, field("Ad title idea (optional)", inp("title", "max 40 characters on Meta")), field("Ad description / primary text (optional)", inp("text", "max 125 characters on Meta")));
  add(c, g2, field("Anything else Blitz should know", inp("notes", "offer, deadline, what you already tried…", "text", b, true)));
  const bar = $("div", "rg-btns"); bar.style.marginTop = "10px";
  const ok = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.id = "rg-ack"; add(ok, cb, $("span", null, "I understand Blitz plans and tracks; it does not create campaigns or spend money."));
  const go = btn(state.plan ? "Re-analyze with these inputs" : "Analyze and build my 4-week plan", "pri", async () => {
    if (!cb.checked) { err = "Tick the box first."; return render(); }
    if (!b.name || !(b.budget > 0)) { err = "Say what you are advertising and set a monthly budget."; return render(); }
    if (!(b.cap > 0)) b.cap = b.budget;
    if (!channels().length) { err = "Tick at least one connected account or channel above."; return render(); }
    await runPlan("analyze");
  });
  go.disabled = !!busy; add(bar, ok, go); add(c, bar);
  return c;
}
function briefPayload() { const b = state.brief; return { name: b.name, url: b.url, goal: b.goal, audience: b.audience, countries: b.countries, currency: b.currency, budget: b.budget, cap: b.cap, target: b.target, title: b.title, text: b.text, notes: b.notes, channels: channels() }; }

async function runPlan(stage, week) {
  err = ""; busy = stage === "analyze" ? "Analyzing your inputs and accounts…" : stage === "evaluate" ? "Evaluating your numbers…" : "Building days 31 to 90…"; render();
  try {
    const r = await api("POST", "/api/rag/plan", { stage, brief: briefPayload(), plan: { summary: state.plan && state.plan.summary, weeks: state.weeks, phases: state.phases }, actuals: state.actuals, week: week || 0 });
    const res = r.result; ctx = r.accounts || ctx;
    if (stage === "analyze") {
      state.plan = res; state.weeks = (res.weeks || []).map((w, i) => ({ ...w, week: w.week || i + 1 })); state.phases = []; state.evals = [];
      if (!state.brief.target && res.target && res.target.costPerResult) state.brief.target = Math.round(res.target.costPerResult * 100) / 100;
    } else if (stage === "evaluate") {
      state.evals.push({ at: new Date().toISOString(), week, ...res });
      if (res.nextWeek && res.nextWeek.steps) state.weeks = state.weeks.filter(w => !(w.week === res.nextWeek.week && w.adjusted)).concat([{ ...res.nextWeek, adjusted: true }]);
      if (res.newTarget > 0 && !state.brief.target) state.brief.target = res.newTarget;
    } else { state.phases = res.phases || []; state.ninety = res; }
    save();
  } catch (e) { err = e.message; }
  busy = ""; render();
}

// ---- plan display ----
function needChip(n) {
  if (!n || n === "none") return null;
  if (n === "linkedin") return $("span", "rg-chip open", "LinkedIn: you confirm");
  const a = acct(n);
  if (a && a.connected) return $("span", "rg-chip ok", a.name.split(" ")[0] + " connected");
  const s = $("span"); add(s, $("span", "rg-chip warn", (a ? a.name.split(" ")[0] : n) + " needed"));
  if (a && a.configured) add(s, btn("Connect now", "pri", () => connect(a)));
  return s;
}
function stepCard(s, pre) {
  const id = pre + (s.id || s.title); const done = !!state.done[id];
  const card = $("div", "rg-step" + (done ? " done" : "")), h = $("div", "rg-sh"), dot = $("span", "rg-dot", done ? "✓" : "");
  add(h, dot, $("b", null, s.title || "Step"));
  const body = $("div", "rg-sb"); body.hidden = !ui.open.has(id);
  h.onclick = () => { ui.open.has(id) ? ui.open.delete(id) : ui.open.add(id); body.hidden = !ui.open.has(id); };
  if (s.how) add(body, $("div", "rg-pre", s.how));
  const needs = (s.needs || []).map(n => (n === "meta" ? "facebook" : n));
  needs.forEach(n => { const ch = needChip(n); if (ch) add(body, ch); });
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  if (s.link && /^https:\/\//.test(s.link)) add(bar, link(s.link, "Open link"));
  add(bar, btn(done ? "Undo" : "Mark done", done ? "" : "pri", () => { if (done) delete state.done[id]; else state.done[id] = new Date().toISOString(); save(); render(); }));
  add(body, bar); add(card, h, body); return card;
}
function weekBlock(w, pre, label) {
  const steps = w.steps || [], dn = steps.filter(s => state.done[pre + (s.id || s.title)]).length;
  const d = $("details", "rg-phase"); const key = pre + "open"; if (ui.open.has(key)) d.open = true; d.ontoggle = () => { d.open ? ui.open.add(key) : ui.open.delete(key); };
  add(d, $("summary", null, (label || ("Week " + w.week)) + (w.title ? " · " + w.title : "") + "  ·  " + dn + "/" + steps.length));
  if (w.goal) add(d, $("p", "rg-mut", w.goal));
  steps.forEach(s => add(d, stepCard(s, pre)));
  if ((w.kpis || []).length) add(d, $("div", "rg-pre", "Targets: " + w.kpis.map(k => k.name + " " + k.target).join(" · ")));
  if (w.decision) add(d, $("div", "rg-stop", w.decision));
  return add($("div", "rg-card"), d);
}
function planCard() {
  const p = state.plan, c = $("div", "rg-card"), cur = state.brief.currency;
  add(c, $("h3", null, "3 · Analysis and budget"));
  if (p.summary) add(c, $("div", "rg-pre", p.summary));
  if (p.audience) {
    add(c, $("b", null, "Audience: "), $("span", null, p.audience.primary || ""));
    if ((p.audience.targeting || []).length) { const u = $("ul", "rg-ul"); p.audience.targeting.forEach(t => add(u, $("li", null, t))); add(c, u); }
  }
  const t = $("table", "rg-table"), hr = $("tr"); ["Channel", "Monthly", "Per day", "Why"].forEach(x => add(hr, $("th", null, x))); add(t, hr);
  Object.keys(p.split || {}).forEach(k => { const r = $("tr"), why = (p.channels || []).find(x => x.id === k); add(r, $("td", null, k), $("td", null, cur + " " + Number(p.split[k]).toLocaleString("en-US")), $("td", null, p.dailyBudget && p.dailyBudget[k] ? cur + " " + p.dailyBudget[k] : "-"), $("td", null, why ? why.why : "")); add(t, r); });
  add(c, t);
  if (p.monthlyBudget && state.brief.cap && p.monthlyBudget < state.brief.budget) add(c, $("p", "rg-mut", "Your budget was capped at " + cur + " " + p.monthlyBudget + " by the cap you approved."));
  if (p.target && p.target.explain) add(c, $("p", "rg-mut", "Target cost per result: " + (state.brief.target || "") + ". " + p.target.explain));
  if ((p.risks || []).length) { add(c, $("b", null, "Risks")); const u = $("ul", "rg-ul"); p.risks.forEach(r => add(u, $("li", null, r))); add(c, u); }
  if ((p.adIdeas || []).length) {
    add(c, $("b", null, "Ad ideas"));
    p.adIdeas.forEach(a => { const row = $("div", "rg-rec"); add(row, $("b", null, a.title || ""), $("div", "rg-mut", (a.description || "") + (a.hook ? " · Hook: " + a.hook : "")));
      add(row, btn("Use in the script below", "", () => { state.brief.title = a.title || state.brief.title; state.brief.text = a.description || state.brief.text; save(); render(); document.getElementById("rg-script") && document.getElementById("rg-script").scrollIntoView(); })); add(c, row); });
  }
  return c;
}
function foundCard() {
  const ch = channels(), c = $("div", "rg-card"), items = FOUND.filter(f => (f.needs || []).every(n => n === "google" || ch.includes(n)) || !(f.needs || []).length);
  const d = $("details", "rg-phase"); if (ui.open.has("f")) d.open = true; d.ontoggle = () => { d.open ? ui.open.add("f") : ui.open.delete("f"); };
  const dn = items.filter(s => state.done["f:" + s.id]).length;
  add(d, $("summary", null, "Foundations from your Word guide · " + dn + "/" + items.length)); add(d, $("p", "rg-mut", "Do these before any paid money. Tracking must pass its test first (guide Parts 2 to 8)."));
  items.forEach(s => add(d, stepCard(s, "f:"))); add(c, d); return c;
}

// ---- numbers and evaluation ----
const FIELDS = [["days", "Days live"], ["spend", "Amount spent"], ["impressions", "Impressions"], ["clicks", "Link clicks"], ["results", "Results (leads, sales…)"], ["qualified", "Qualified results"], ["outcomes", "Demos / orders"], ["sheetResults", "Results in YOUR sheet"]];
function numbersCard() {
  const c = $("div", "rg-card"), chs = channels(); if (!ui.entry.channel) ui.entry.channel = chs[0] || "meta";
  add(c, $("h3", null, "4 · Weekly numbers: type them in, Blitz applies the rules and plans the next step"));
  add(c, $("p", "rg-mut", "Copy the last 7 days from each ad platform. Blitz checks them against the guide's stop and scale rules, then the AI adjusts the plan."));
  const g = $("div", "rg-grid");
  const wk = $("input", "rg-in"); wk.type = "number"; wk.min = 1; wk.max = 13; wk.value = ui.entry.week; wk.onchange = () => { ui.entry.week = Math.max(1, num(wk.value)); };
  const cs = $("select", "rg-sel"); chs.forEach(x => { const o = $("option", null, x); o.value = x; cs.appendChild(o); }); cs.value = ui.entry.channel; cs.onchange = () => { ui.entry.channel = cs.value; };
  add(g, field("Week", wk), field("Channel", cs));
  const refs = {}; FIELDS.forEach(([k, t]) => { const i = $("input", "rg-in"); i.type = "number"; i.min = 0; i.placeholder = k === "days" ? "7" : "0"; refs[k] = i; add(g, field(t, i)); });
  add(c, g);
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  add(bar, btn("Add these numbers", "", () => {
    const a = { week: ui.entry.week, channel: ui.entry.channel }; FIELDS.forEach(([k]) => { a[k] = num(refs[k].value); }); if (!a.days) a.days = 7;
    if (!(a.spend >= 0)) return; state.actuals.push(a); save(); render();
  }));
  if (state.actuals.length) add(bar, btn("Evaluate and plan the next week", "pri", () => runPlan("evaluate", Math.max(...state.actuals.map(a => a.week)))));
  if (state.actuals.length) add(bar, btn("Build days 31 to 90", "pri", async () => {
    const wks = new Set(state.actuals.map(a => a.week)).size;
    if (wks < 4 && !confirm("You entered numbers for " + wks + " week(s) only. A 90-day plan is more reliable after 4 weeks. Build it anyway?")) return;
    runPlan("ninety");
  }));
  add(c, bar);
  if (state.actuals.length) {
    const t = $("table", "rg-table"), hr = $("tr"); ["Wk", "Channel", "Spend", "CTR", "CPC", "Results", "Cost/result", "Qualified", ""].forEach(x => add(hr, $("th", null, x))); add(t, hr);
    state.actuals.forEach((a, i) => { const r = $("tr"); const ctr = a.impressions ? (a.clicks / a.impressions * 100).toFixed(2) + "%" : "-", cpc = a.clicks ? (a.spend / a.clicks).toFixed(2) : "-", cpr = a.results ? (a.spend / a.results).toFixed(2) : "-";
      add(r, $("td", null, a.week), $("td", null, a.channel), $("td", null, a.spend), $("td", null, ctr), $("td", null, cpc), $("td", null, a.results), $("td", null, cpr), $("td", null, a.qualified)); const x = $("td"); add(x, btn("Remove", "", () => { state.actuals.splice(i, 1); save(); render(); })); add(r, x); add(t, r); });
    add(c, t);
  }
  return c;
}
function evalCards() {
  const w = $("div");
  state.evals.slice().reverse().forEach(e => {
    const c = $("div", "rg-card"); add(c, $("h3", null, "Evaluation after week " + e.week + " · " + (e.verdict || "")));
    if (e.headline) add(c, $("div", "rg-pre", e.headline));
    (e.findings || []).forEach(f => { const d = $("div", "rg-find " + f.level); add(d, $("b", null, f.level), $("span", null, (f.channel ? f.channel + ": " : "") + f.rule + " "), $("span", "rg-mut", f.action)); add(c, d); });
    if ((e.whatWorked || []).length) { add(c, $("b", null, "What worked")); const u = $("ul", "rg-ul"); e.whatWorked.forEach(x => add(u, $("li", null, x))); add(c, u); }
    if ((e.whatToChange || []).length) { add(c, $("b", null, "What to change")); const u = $("ul", "rg-ul"); e.whatToChange.forEach(x => add(u, $("li", null, (x.change || "") + (x.why ? " — " + x.why : "")))); add(c, u); }
    if ((e.budgetMoves || []).length) { add(c, $("b", null, "Budget moves")); const u = $("ul", "rg-ul"); e.budgetMoves.forEach(x => add(u, $("li", null, (x.channel || "") + ": " + (x.change || "") + (x.why ? " — " + x.why : "")))); add(c, u); }
    add(w, c);
  });
  return w;
}
function phasesBlock() {
  const w = $("div");
  if (state.ninety && state.ninety.summary) { const c = $("div", "rg-card"); add(c, $("h3", null, "Days 31 to 90")); add(c, $("div", "rg-pre", state.ninety.summary)); [["scaleRules", "Scale rules"], ["stopRules", "Stop rules"], ["risks", "Risks"]].forEach(([k, t]) => { if ((state.ninety[k] || []).length) { add(c, $("b", null, t)); const u = $("ul", "rg-ul"); state.ninety[k].forEach(x => add(u, $("li", null, x))); add(c, u); } }); add(w, c); }
  state.phases.forEach(p => { const sp = p.split ? " · " + Object.keys(p.split).map(k => k + " " + p.split[k]).join(", ") : ""; add(w, weekBlock({ ...p, title: "", goal: (p.goal || "") + sp }, p.id + ":", p.label)); });
  return w;
}

// ---- ad script ----
function scriptCard() {
  const c = $("div", "rg-card"), si = state.scriptIn; c.id = "rg-script";
  add(c, $("h3", null, "5 · Ad script: researches top-performing ads, then writes yours"));
  add(c, $("p", "rg-mut", "Blitz searches the web for ads that perform in your niche, takes the pattern, and writes a script around the title and description you give. Then use Optimizer & Publish or Publish to all, the same way as your other content."));
  const g = $("div", "rg-grid"); add(g, field("Platform", sel("platform", PLAT, si)), field("Video length (seconds)", inp("seconds", "30", "number", si)), field("Style (optional)", inp("style", "e.g. testimonial, UGC, screen demo", "text", si)));
  add(c, g);
  const t = field("Title (your words)", inp("title", "your ad title")), d = field("Description (your words)", inp("text", "your ad description", "text", state.brief, true));
  add(c, t, d);
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  const go = btn(scriptBusy ? "Researching…" : "Research top ads and write the script", "pri", async () => {
    if (!state.brief.name && !state.brief.title && !state.brief.text) { err = "Add what you are advertising, a title or a description first."; return render(); }
    scriptBusy = true; err = ""; render();
    try { const r = await api("POST", "/api/rag/script", { platform: si.platform, brief: briefPayload(), title: state.brief.title, description: state.brief.text, seconds: num(si.seconds) || 30, style: si.style || "" }); state.script = r; save(); }
    catch (e) { err = e.message; } scriptBusy = false; render();
  });
  go.disabled = scriptBusy; add(bar, go); add(c, bar);
  const r = state.script; if (!r) return c;
  const s = r.script || {}, rs = r.research || {};
  if (!r.searched) add(c, $("div", "rg-stop", "Live web search was not available, so the research below is general knowledge, not a fresh search."));
  if ((rs.patterns || []).length) { add(c, $("b", null, "What top ads do")); const u = $("ul", "rg-ul"); rs.patterns.forEach(p => add(u, $("li", null, (p.hook || "") + (p.format ? " [" + p.format + "]" : "") + (p.why ? " — " + p.why : "")))); add(c, u); }
  if ((rs.examples || []).length) { add(c, $("b", null, "Examples found")); const u = $("ul", "rg-ul"); rs.examples.forEach(x => { const li = $("li", null, (x.advertiser || "") + ": " + (x.title || "") + (x.description ? " — " + x.description : "") + " "); if (x.url && /^https?:\/\//.test(x.url)) { const a = $("a", "rg-link", "source"); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; li.appendChild(a); } add(u, li); }); add(c, u); }
  if ((r.sources || []).length) { add(c, $("div", "rg-lab", "Search sources")); const u = $("ul", "rg-ul"); r.sources.forEach(x => { const li = $("li"), a = $("a", "rg-link", x.title || x.url); a.href = x.url; a.target = "_blank"; a.rel = "noopener noreferrer"; add(li, a); add(u, li); }); add(c, u); }
  if (s.hook) add(c, copyBox("Hook", s.hook));
  if ((s.scenes || []).length) { const tb = $("table", "rg-table"), hr = $("tr"); ["Time", "Visual", "Voiceover", "On screen"].forEach(x => add(hr, $("th", null, x))); add(tb, hr); s.scenes.forEach(x => { const row = $("tr"); [x.time, x.visual, x.voiceover, x.onScreen].forEach(v => { const td = $("td", null, v || ""); td.style.whiteSpace = "normal"; td.style.minWidth = "120px"; add(row, td); }); add(tb, row); }); add(c, tb);
    add(c, copyBox("Whole script", s.scenes.map(x => (x.time || "") + "\nVisual: " + (x.visual || "") + "\nVoiceover: " + (x.voiceover || "") + "\nOn screen: " + (x.onScreen || "")).join("\n\n") + (s.cta ? "\n\nCTA: " + s.cta : ""))); }
  [["Title", s.title], ["Description", s.description], ["Primary text", s.primaryText], ["Hashtags", (s.hashtags || []).join(" ")]].forEach(([t, v]) => { if (v) add(c, copyBox(t, v)); });
  if ((s.notes || []).length) { const u = $("ul", "rg-ul"); s.notes.forEach(x => add(u, $("li", null, x))); add(c, u); }
  const b2 = $("div", "rg-btns");
  const nav = k => () => { const n = document.querySelector('.bz-nav[data-kind="' + k + '"]'); if (n) n.click(); else { err = "That Blitz menu was not found."; render(); } };
  add(b2, btn("Use in Optimizer & Publish", "", nav("optimizer")), btn("Use in Publish to all", "", nav("publish")), btn("Open Run ads (campaign form)", "", openRunAds));
  add(c, b2); return c;
}
function openRunAds() {
  const n = [...document.querySelectorAll(".bz-nav")].find(x => x.id !== "rg-nav" && x.id !== "ra-nav" && x.textContent.trim().toLowerCase() === "run ads");
  if (n) n.click(); else { err = "The Run ads campaign page was not found in this menu."; render(); }
}

// ---- render ----
function render() {
  if (!ov || ov.hidden) return;
  const keep = ov.scrollTop, w = $("div", "rg-wrap"), top = $("div", "rg-top");
  add(top, $("h2", null, "Run Ads General · any connected account"), btn("Close", "", close)); add(w, top);
  if (err) add(w, $("div", "rg-stop", err));
  if (busy) add(w, $("div", "rg-stop", busy));
  if (!loaded) add(w, $("p", "rg-mut", "Loading…"));
  else {
    const intro = $("div", "rg-card"); add(intro, $("p", "rg-mut", "Real money: Blitz plans, analyzes and tracks. It does not create campaigns or spend. Create each campaign PAUSED in your Run ads page or the ad platform, and activate it yourself."), btn("Open Run ads (campaign form)", "", openRunAds)); add(w, intro);
    add(w, accountsCard(), briefCard());
    if (state.plan) {
      add(w, planCard(), foundCard());
      state.weeks.forEach(wk => add(w, weekBlock(wk, "w" + wk.week + (wk.adjusted ? "a" : "") + ":", "Week " + wk.week + (wk.adjusted ? " (adjusted)" : ""))));
      add(w, numbersCard(), evalCards(), phasesBlock());
    }
    add(w, scriptCard());
  }
  ov.innerHTML = ""; ov.appendChild(w); ov.scrollTop = keep;
}

// ---- load and mount ----
async function load() {
  err = "";
  try { const st = await api("GET", "/api/rag/state"); state = Object.assign(fresh(), st.state || {}); state.brief = Object.assign(fresh().brief, state.brief || {}); state.scriptIn = Object.assign(fresh().scriptIn, state.scriptIn || {}); }
  catch (e) { err = e.message; state = fresh(); }
  loaded = true; render(); refreshCtx();
}
async function refreshCtx() { try { ctx = await api("GET", "/api/rag/context"); } catch (e) { err = "Could not read your connected accounts: " + e.message; } render(); }
let prevOn = [];
function place() { const side = document.querySelector(".bz-side"); ov.style.left = "0"; ov.style.top = "0"; if (!side) return; const r = side.getBoundingClientRect(); if (window.innerWidth > 900) ov.style.left = Math.max(0, r.right) + "px"; else ov.style.top = Math.max(0, r.bottom) + "px"; }
function open() {
  ov.hidden = false; place(); prevOn = [...document.querySelectorAll(".bz-nav.on")]; prevOn.forEach(n => n.classList.remove("on"));
  const me = document.getElementById("rg-nav"); if (me) me.classList.add("on");
  render(); if (!loaded) load(); else refreshCtx();
}
function close() { ov.hidden = true; const me = document.getElementById("rg-nav"); if (me) me.classList.remove("on"); prevOn.forEach(n => n.classList.add("on")); prevOn = []; }
function mount() {
  if (document.getElementById("rg-ov")) return;
  const css = $("link"); css.rel = "stylesheet"; css.href = "/runadsgen/runadsgen.css"; document.head.appendChild(css);
  ov = $("div", "rg-ov"); ov.id = "rg-ov"; ov.hidden = true; document.body.appendChild(ov);
  const side = document.querySelector(".bz-side");
  const b = $("button", side ? "bz-nav" : "rg-b pri rg-fab", "Run Ads General"); b.id = "rg-nav"; b.dataset.kind = "runadsgen"; b.onclick = e => { e.stopPropagation(); ov.hidden ? open() : close(); };
  if (side) { const adm = document.getElementById("admin-link"); adm ? side.insertBefore(b, adm) : side.appendChild(b); } else document.body.appendChild(b);
  document.addEventListener("click", e => { const n = e.target.closest && e.target.closest(".bz-nav"); if (n && n.id !== "rg-nav" && ov && !ov.hidden) { ov.hidden = true; b.classList.remove("on"); prevOn = []; } }, true);
  window.addEventListener("resize", () => { if (!ov.hidden) place(); });
  try { if (sessionStorage.getItem("rungen_return")) { sessionStorage.removeItem("rungen_return"); setTimeout(open, 2500); } } catch (e) {}
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
export { mount };
