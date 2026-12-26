import {pageBuilder} from "./page-editor.js";
import {addPageStats} from "./page-stats.js";
import {api,copy,offeringIDs} from "/static/ui.js";
import {activeCompany,coId,selectedOfferings} from "/static/workspace.js";
import {linksPanel,setupGuide,launchHelp,checklist,starterPlan} from "./guide.js";
import {performancePanel,crmSummary,weeklySummary} from "./results.js";
const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const add = (p, ...k) => { for (const x of k) if (x) p.appendChild(x); return p; };
const num = v => { const n = parseFloat(String(v).replace(/,/g, "")); return isFinite(n) ? n : 0; };

let ov,ctx,state,auth,err="",busy=null;
const ui = { open: new Set(["f", "1"]), entry: { week: 1, channel: "", days: 7 } };
const fresh = () => ({ v: 1, brief: { name: "", url: "", goal: "leads", audience: "", countries: "", currency: "USD", budget: 0, cap: 0, target: 0, title: "", text: "", notes: "", picked: {}, manual: {} }, plan: null, weeks: [], phases: [], done: {}, actuals: [], evals: [], script: null, scriptIn: { platform: "meta", seconds: 30, style: "" } });

const GOALS = [["leads", "Leads (forms or messages)"], ["sales", "Sales / purchases"], ["traffic", "Website visits"], ["awareness", "Awareness / reach"], ["followers", "Followers / engagement"], ["installs", "App installs"]];
const CUR = ["USD", "AED", "EUR", "GBP", "SAR", "QAR", "ETB", "KES", "INR", "NGN", "EGP"];
const PLAT = [["meta", "Facebook + Instagram ads"], ["instagram", "Instagram Reels"], ["facebook", "Facebook"], ["tiktok", "TikTok"], ["youtube", "YouTube"], ["linkedin", "LinkedIn"], ["google", "Google search"]];
const CH = { facebook: "meta", instagram: "meta", tiktok: "tiktok", google: "google" };
const MANUAL = [["linkedin", "LinkedIn Ads (you set it up in Campaign Manager)"], ["google", "Google Search ads (you set it up in Google Ads)"], ["other", "Another channel"]];

function copyText(t,b){copy(t,b)}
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
    if(!await flush())return;
    const res = a.id === "google" ? await api("POST", "/api/google/start") : await api("POST", "/api/social/start", { provider: a.id });
    sessionStorage.setItem("ficx.campaignReturn","1");
    if(window.parent!==window)sessionStorage.setItem("bz-crm","1");
    window.top.location.href = res.url;
  } catch (e) { err = e.message; render(); }
}
function channels() {
  const set = new Set();
  Object.keys(state.brief.picked).forEach(id => { if (isConn(id) && state.brief.picked[id] && CH[id]) set.add(CH[id]); });
  Object.keys(state.brief.manual).forEach(id => { if (state.brief.manual[id]) set.add(id); });
  return [...set];
}
function accountsCard() {
  const c = $("div", "rg-card");
  add(c, $("h3", null, "Choose accounts"));
  add(c, $("p", "rg-mut", "Ficx uses this workspace’s existing connections. Tick the accounts this ad run should use."));
  if (!ctx) { add(c, $("p", "rg-mut", "Checking your connections…")); return c; }
  ctx.accounts.forEach(a => {
    const row = $("div", "rg-row"), left = $("div"), right = $("div", "rg-btns");
    add(left, add($("div"), $("span", "rg-chip " + (a.status === "ok" ? "ok" : a.status === "warn" ? "warn" : "fail"), a.connected ? "Connected" : "Not connected"), $("b", null, a.name)));
    let d = a.detail || "";
    if (a.handle) d = a.handle + " · " + (a.followers ?? 0) + " followers · " + (a.posts30 ?? 0) + " posts in 30 days · avg " + (a.avgLikes ?? 0) + " likes, " + (a.avgComments ?? 0) + " comments" + (a.avgViews ? ", " + a.avgViews + " views" : "");
    add(left, $("div", "rg-mut", d));
    if (a.connected && CH[a.id]) {
      const l = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.checked = state.brief.picked[a.id] !== false;
      if (state.brief.picked[a.id] === undefined) state.brief.picked[a.id] = true;
      cb.onchange = () => { state.brief.picked[a.id] = cb.checked; save(); }; add(l, cb, $("span", null, "Use for ads")); add(right, l);
    }
    if (!a.connected && a.configured) add(right, btn("Connect", "pri", () => connect(a)));
    add(row, left, right); add(c, row);
  });
  if (ctx.adAccounts && ctx.adAccounts.length) add(c, $("p", "rg-mut", "Meta ad accounts Ficx can see: " + ctx.adAccounts.map(a => a.name + " (" + a.currency + ")").join(", ")));
  if (ctx.adNote) add(c, $("p", "rg-mut", ctx.adNote));
  add(c, $("div", "rg-lab", "Other paid channels · launch with the provider and record results here"));
  MANUAL.forEach(([id, t]) => { const l = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.checked = !!state.brief.manual[id]; cb.onchange = () => { state.brief.manual[id] = cb.checked; save(); }; add(l, cb, $("span", null, t)); add(c, l); });
  return c;
}

// ---- the open brief ----
function briefCard() {
  const c = $("div", "rg-card"), b = state.brief;
  add(c, $("h3", null, "Campaign brief"));
  const g = $("div", "rg-grid");
  add(g, field("Campaign name or offer", inp("name", "e.g. my online course, a restaurant, an app")), field("Website or landing page", inp("url", "https://…")), field("Goal", sel("goal", GOALS)), field("Currency", sel("currency", CUR)));
  add(g, field("Monthly ad budget", inp("budget", "e.g. 1500", "number")), field("Monthly planning limit", inp("cap", "e.g. 1500", "number")), field("Target cost per result (optional)", inp("target", "set it after week 2 if unsure", "number")), field("Countries", inp("countries", "e.g. ET, AE, QA")));
  add(c, g);
  add(c, field("Who should see it?", inp("audience", "age, job, interests, problem they have…", "text", b, true)));
  const g2 = $("div", "rg-grid"); add(g2, field("Ad title idea (optional)", inp("title", "max 40 characters on Meta")), field("Ad description / primary text (optional)", inp("text", "max 125 characters on Meta")));
  add(c, g2, field("Anything else Ficx should know", inp("notes", "offer, deadline, what you already tried…", "text", b, true)));
  const bar = $("div", "rg-btns"); bar.style.marginTop = "10px";
  const ok = $("label", "rg-chk"), cb = $("input"); cb.type = "checkbox"; cb.id = "rg-ack"; add(ok, cb, $("span", null, "Create a plan only. Launch and spending require separate actions."));
  function build(starter) {
    if (!cb.checked) return problem("Confirm you want to generate a plan.");
    if (!b.name || !(b.budget > 0)) return problem("Say what you are advertising and set a monthly budget.");
    if (!channels().length) return problem("Tick at least one connected account or channel above.");
    if (!(b.cap > 0)) b.cap = b.budget;
    if (!starter) return runPlan("analyze");
    if (state.plan && !confirm("Replace the existing strategy and weekly plan with a template based on your brief?")) return;
    setPlan(starterPlan(briefPayload(),state.tracking.destination));
    go("brief","plan");
  }
  add(bar, ok, btn(state.plan ? "Re-analyze with these inputs" : "Analyze and build my 4-week plan", "pri", () => build(false)));
  if(state.plan)add(bar,btn("View saved plan","",()=>go("brief","plan")));
  if(err)add(bar,btn("Build a starter plan without AI","",()=>build(true)));
  add(c, bar);
  return c;
}
function briefPayload() { const b = state.brief; return { name: b.name, url: b.url, goal: b.goal, audience: b.audience, countries: b.countries, currency: b.currency, budget: b.budget, cap: b.cap, target: b.target, title: b.title, text: b.text, notes: "Destination: "+state.tracking.destination+". "+b.notes, channels: channels() }; }

// Bound the entire wait, including sign-in, and ignore late replies after cancellation.
async function runAnalysis(path, payload, message, apply) {
  if (busy) return;
  const controller = new AbortController(), {signal} = controller;
  const confirmed = ov.querySelector("#rg-ack")?.checked;
  const seconds = path === "/api/rag/script" ? 90 : 65;
  const timer = setTimeout(() => controller.abort(new Error("The request timed out. Your inputs are still here. Please try again.")), seconds * 1000);
  const stopped = new Promise((_, reject) => signal.addEventListener("abort", () => reject(signal.reason), {once:true}));
  busy = {message, seconds, cancel: () => controller.abort()};
  err = "";
  try {
    render();
    ov.querySelector(".rg-progress").scrollIntoView({block:"center"});
    const r = await Promise.race([api("POST", path, payload, signal), stopped]);
    apply(r);
    save();
  } catch (e) {
    if (e.name !== "AbortError") {
      err = e.message || "Analysis failed. Please try again.";
      if (confirmed) err += " You can also build a starter plan without AI below.";
    }
  } finally {
    clearTimeout(timer);
    busy = null;
    render();
    const ack = ov.querySelector("#rg-ack");
    if (ack && confirmed) ack.checked = true;
    if (err) problem(err);
    else ov.scrollIntoView({block:"start"});
  }
}

function setPlan(res) {
  if (!Array.isArray(res?.weeks) || res.weeks.length !== 4 || res.weeks.some(w => !Array.isArray(w?.steps) || !w.steps.length)) {
    throw Error("The analysis returned an incomplete plan. Your brief is unchanged. Please try again.");
  }
  state.plan = res;
  state.weeks = res.weeks.map((w, i) => ({ ...w, week: w.week || i + 1 }));
  state.phases = []; state.evals = []; delete state.ninety;
  if (!state.brief.target && res.target?.costPerResult) state.brief.target = Math.round(res.target.costPerResult * 100) / 100;
  tab=state.tab="brief";view=state.view="plan";
}

function runPlan(stage, week) {
  const message = stage === "analyze" ? "Building your four-week plan…" : stage === "evaluate" ? "Evaluating your numbers…" : "Building days 31 to 90…";
  const payload = {stage, brief: briefPayload(), actuals: state.actuals, week: week || 0};
  if (stage !== "analyze") payload.plan = {summary: state.plan?.summary, weeks: state.weeks, phases: state.phases};
  return runAnalysis("/api/rag/plan", payload, message, r => {
    const res = r.result;
    if (stage === "analyze") {
      setPlan(res);
    } else if (stage === "evaluate") {
      state.evals.push({ at: new Date().toISOString(), week, ...res });
      if (res.nextWeek && res.nextWeek.steps) state.weeks = state.weeks.filter(w => !(w.week === res.nextWeek.week && w.adjusted)).concat([{ ...res.nextWeek, adjusted: true }]);
      if (res.newTarget > 0 && !state.brief.target) state.brief.target = res.newTarget;
    } else { state.phases = res.phases || []; state.ninety = res; }
    if (r.accounts) ctx = r.accounts;
  });
}

// ---- plan display ----
// A model may omit a list or return a single value. Keep the plan navigable.
const planList = value => Array.isArray(value) ? value.filter(Boolean) : [];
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
  const needs = planList(s.needs).map(n => (n === "meta" ? "facebook" : n));
  needs.forEach(n => { const ch = needChip(n); if (ch) add(body, ch); });
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  if (s.link && /^https:\/\//.test(s.link)) add(bar, link(s.link, "Open link"));
  add(bar, btn(done ? "Undo" : "Mark done", done ? "" : "pri", () => { if (done) delete state.done[id]; else state.done[id] = new Date().toISOString(); save(); render(); }));
  add(body, bar); add(card, h, body); return card;
}
function weekBlock(w, pre, label) {
  const steps = planList(w.steps), dn = steps.filter(s => state.done[pre + (s.id || s.title)]).length;
  const d = $("details", "rg-phase"); const key = pre + "open"; if (ui.open.has(key)) d.open = true; d.ontoggle = () => { d.open ? ui.open.add(key) : ui.open.delete(key); };
  add(d, $("summary", null, (label || ("Week " + w.week)) + (w.title ? " · " + w.title : "") + "  ·  " + dn + "/" + steps.length));
  if (w.goal) add(d, $("p", "rg-mut", w.goal));
  steps.forEach(s => add(d, stepCard(s, pre)));
  const kpis = planList(w.kpis);
  if (kpis.length) add(d, $("div", "rg-pre", "Targets: " + kpis.map(k => k.name + " " + k.target).join(" · ")));
  if (w.decision) add(d, $("div", "rg-stop", w.decision));
  return add($("div", "rg-card"), d);
}
function planCard() {
  const p = state.plan, c = $("div", "rg-card"), cur = state.brief.currency;
  add(c, $("h3", null, "Recommended budget and audience"));
  if (p.summary) add(c, $("div", "rg-pre", p.summary));
  if (p.audience) {
    add(c, $("b", null, "Audience: "), $("span", null, p.audience.primary || ""));
    const targeting = planList(p.audience.targeting);
    if (targeting.length) { const u = $("ul", "rg-ul"); targeting.forEach(t => add(u, $("li", null, t))); add(c, u); }
  }
  const t = $("table", "rg-table"), hr = $("tr"); ["Channel", "Monthly", "Per day", "Why"].forEach(x => add(hr, $("th", null, x))); add(t, hr);
  const channelInfo = planList(p.channels);
  Object.keys(p.split || {}).forEach(k => { const r = $("tr"), why = channelInfo.find(x => x.id === k); add(r, $("td", null, k), $("td", null, cur + " " + Number(p.split[k]).toLocaleString("en-US")), $("td", null, p.dailyBudget && p.dailyBudget[k] ? cur + " " + p.dailyBudget[k] : "-"), $("td", null, why ? why.why : "")); add(t, r); });
  add(c, t);
  if (p.monthlyBudget && state.brief.cap && p.monthlyBudget < state.brief.budget) add(c, $("p", "rg-mut", "Your planned budget was capped at " + cur + " " + p.monthlyBudget + " by the cap you approved."));
  if (p.target && p.target.explain) add(c, $("p", "rg-mut", "Target cost per result: " + (state.brief.target || "") + ". " + p.target.explain));
  const risks = planList(p.risks), ideas = planList(p.adIdeas);
  if (risks.length) { add(c, $("b", null, "Risks")); const u = $("ul", "rg-ul"); risks.forEach(r => add(u, $("li", null, r))); add(c, u); }
  if (ideas.length) {
    add(c, $("b", null, "Ad ideas"));
    ideas.forEach(a => { const row = $("div", "rg-rec"); add(row, $("b", null, a.title || ""), $("div", "rg-mut", (a.description || "") + (a.hook ? " · Hook: " + a.hook : "")));
      add(row, btn("Write a script for this idea", "", () => { state.brief.title = a.title || state.brief.title; state.brief.text = a.description || state.brief.text; go("create","script"); })); add(c, row); });
  }
  return c;
}
// ---- numbers and evaluation ----
const FIELDS = [["days", "Days live"], ["spend", "Amount spent"], ["impressions", "Impressions"], ["clicks", "Link clicks"], ["results", "Results (leads, sales…)"], ["qualified", "Qualified results"], ["outcomes", "Demos / orders"], ["sheetResults", "Matched CRM results (optional)"]];
function numbersCard() {
  const c = $("div", "rg-card"), chs = [...new Set([...channels(),...state.actuals.map(x=>x.channel)])]; if(!chs.length)chs.push("meta","linkedin","google","tiktok","other"); if (!chs.includes(ui.entry.channel)) ui.entry.channel = chs[0];
  add(c, $("h3", null, "Weekly scorecard"));
  add(c, $("p", "rg-mut", "Copy the last 7 days from each ad platform. Ficx checks them against the guide's stop and scale rules, then the AI adjusts the plan."));
  const g = $("div", "rg-grid");
  const wk = $("input", "rg-in"); wk.type = "number"; wk.min = 1; wk.max = 13; wk.value = ui.entry.week; wk.onchange = () => { ui.entry.week = Math.max(1, num(wk.value)); };
  const cs = $("select", "rg-sel"); chs.forEach(x => { const o = $("option", null, x); o.value = x; cs.appendChild(o); }); cs.value = ui.entry.channel; cs.onchange = () => { ui.entry.channel = cs.value; };
  add(g, field("Week", wk), field("Channel", cs));
  const refs = {}; FIELDS.forEach(([k, t]) => { const i = $("input", "rg-in"); i.type = "number"; i.min = 0; i.placeholder = k === "days" ? "7" : "0"; refs[k] = i; add(g, field(t, i)); });
  add(c, g);
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  add(bar, btn("Add these numbers", "", () => {
    const a = { week: ui.entry.week, channel: ui.entry.channel }; FIELDS.forEach(([k]) => { a[k] = num(refs[k].value); }); if (!a.days) a.days = 7;
    a.compared=refs.sheetResults.value!=="";
    if(a.week>13||!Number.isInteger(a.week)||FIELDS.some(([k])=>a[k]<0)||refs.spend.value==="")return problem("Enter spend, week 1–13 and non-negative numbers.");
    const prior=state.actuals.find(x=>x.week===a.week&&x.channel===a.channel);
    record({...prior,...a});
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
      add(r, $("td", null, a.week), $("td", null, a.channel), $("td", null, a.spend), $("td", null, ctr), $("td", null, cpc), $("td", null, a.results), $("td", null, cpr), $("td", null, a.qualified)); const x = $("td"); add(x,btn("Edit","",()=>{
        wk.value=ui.entry.week=a.week;cs.value=ui.entry.channel=a.channel;
        for(const [key] of FIELDS)refs[key].value=key==="sheetResults"&&!a.compared&&!a[key]?"":a[key]??"";
        refs.outcomes.focus();
      }), btn("Remove", "", () => { state.actuals.splice(i, 1); save(); render(); })); add(r, x); add(t, r); });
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
  add(c, $("h3", null, "Research similar ads and write a script"));
  add(c, $("p", "rg-mut", "Ficx searches the web for ads that perform in your niche, takes the pattern, and writes a script around the title and description you give. Then use Optimizer & Publish or Publish to all, the same way as your other content."));
  const g = $("div", "rg-grid"); add(g, field("Platform", sel("platform", PLAT, si)), field("Video length (seconds)", inp("seconds", "30", "number", si)), field("Style (optional)", inp("style", "e.g. testimonial, UGC, screen demo", "text", si)));
  add(c, g);
  const t = field("Title (your words)", inp("title", "your ad title")), d = field("Description (your words)", inp("text", "your ad description", "text", state.brief, true));
  add(c, t, d);
  const bar = $("div", "rg-btns"); bar.style.marginTop = "8px";
  const research = btn("Research top ads and write the script", "pri", () => {
    if (!state.brief.name && !state.brief.title && !state.brief.text) { err = "Add what you are advertising, a title or a description first."; return render(); }
    const payload = {platform: si.platform, brief: briefPayload(), title: state.brief.title, description: state.brief.text, seconds: num(si.seconds) || 30, style: si.style || ""};
    runAnalysis("/api/rag/script", payload, "Researching ads and writing your script…", r => { state.script = r; });
  });
  add(bar, research); add(c, bar);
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
  const draft={head:s.title||state.brief.title,prim:s.primaryText||s.description||s.hook,desc:s.description||"",topic:state.brief.name};
  add(b2,btn("Use in Run ads","pri",()=>useCopy(draft,"paid")),
    btn("Use in Publish to all","",()=>useCopy(draft,"post")),
    btn("Generate similar ads","",()=>{state.winner=[draft.head,draft.prim].filter(Boolean).join("\n");go("create","ideas",true)}));
  return add(c,b2);
}

const stages=[["brief","Accounts & plan"],["setup","Set up"],["create","Create ads"],["launch","Launch"],["leads","Follow up"],["track","Track results"]];
const subviews={
  brief:[["brief","Campaign brief"],["plan","Strategy & weeks"],["socialc","Account tools"]],
  setup:[["guide","Setup guide"],["landing","Landing page"],["links","Tracking links"],["sources","Lead sources"],["whatsapp","WhatsApp"],["test","Check access"]],
  create:[["ideas","Similar ads"],["script","Research & script"],["optimizer","Optimizer"],["seo","Search & competitors"]],
  launch:[["paid","Run ads"],["post","Publish to all"],["manual","Other ad formats"]],
  leads:[["inbox","Campaign leads"],["chats","Chats"],["leads","CRM leads"],["deals","Deals"],["automations","Automations"],["tasks","Tasks"],["prospects","Prospects"],["sequences","Sequences"],["mail","Email inbox"],["obsettings","Email setup"],["contacts","Contacts"],["companies","Companies"]],
  track:[["live","Meta performance"],["score","Weekly review"],["mreport","Marketing report"],["dashboard","CRM revenue"],["website","Website"],["youtube","YouTube"]]
};
let canLeave=null,pagePending=null;
function exitEditor(){
  if(canLeave&&!canLeave())return false;
  canLeave=null;pagePending=null;return true;
}
const drafts=new Map();
let project,projects=[],scope,storeKey,revision=0,dirty=false,pending,saveT,saving="",tab,view,loading=false,focusLead="",jobs=0;
const cached=new Map();
const card=(title,note)=>add($("section","rg-card"),$("h3",null,title),note&&$("p","rg-mut",note));
const row=(...nodes)=>add($("div","rg-btns"),...nodes);
function problem(message){
  err=message;const n=ov.querySelector(".rg-error");
  if(n){n.textContent=message;n.hidden=false;n.scrollIntoView({block:"nearest"})}
}
function saveLabel(msg){
  saving=msg;const n=ov.querySelector(".rg-save");if(n)n.textContent=msg;
}
function save(){
  dirty=true;clearTimeout(saveT);saveLabel("Saving…");saveT=setTimeout(flush,350);
}
async function flush(){
  clearTimeout(saveT);
  if(pending)return pending;
  if(!dirty)return true;
  pending=(async()=>{
    try{
      while(dirty){
        if(scope!==coId())throw Error("Workspace changed. Reload to continue.");
        dirty=false;
        const snapshot=JSON.parse(JSON.stringify(state));
        const r=await api("POST","/api/rag/state?id="+project,{state:snapshot,revision});
        revision=r.revision;
        const p=projects.find(x=>x.id===project);
        if(p)p.name=snapshot.brief.name;
        const option=ov.querySelector(".rg-head select")?.selectedOptions[0];
        if(option)option.textContent=snapshot.brief.name||"Untitled campaign";
      }
      saveLabel("Saved");return true;
    }catch(e){dirty=true;saveLabel("Unsaved · retry");problem(e.message);return false}
    finally{pending=null}
  })();
  return pending;
}
function token(){return Array.from(crypto.getRandomValues(new Uint8Array(12)),n=>n.toString(16).padStart(2,"0")).join("")}
async function selectProject(id,isNew=false){
  if(loading||busy||jobs){problem("Wait for the current operation to finish.");return}
  if(!exitEditor())return;
  loading=true;
  if(!await flush()){loading=false;return}
  try{
    ov.textContent="Loading campaign…";
    const r=isNew?{revision:0}:await api("GET","/api/rag/state?id="+id);
    project=id;revision=r.revision||0;
    const saved={...fresh(),...r.state,brief:{...fresh().brief,...r.state?.brief}};
    if(!drafts.has(id))drafts.set(id,{});
    state=drafts.get(id);
    for(const k of Object.keys(state))delete state[k];
    Object.assign(state,saved);
    if(!r.state){
      const items=selectedOfferings();
      const site=items.find(o=>o.url)?.url||activeCompany()?.website||"";
      state.brief.audience=items.map(o=>o.audience).filter(Boolean).join(", ");
      state.brief.name=items.map(o=>o.name).join(", ");
      state.brief.url=site&&!/^https?:/.test(site)?"https://"+site:site;
    }
    if(!state.tag)state.tag="campaign-"+token().slice(0,10);
    state.tracking||={source:"meta",medium:"paid-social",content:"variant-a",destination:"website"};
    if(!projects.some(p=>p.id===id))projects.unshift({id,name:state.brief.name});
    sessionStorage.setItem(storeKey,project);
    tab=state.tab in subviews?state.tab:"brief";
    view=subviews[tab].some(([v])=>v===state.view)?state.view:subviews[tab][0][0];
    ui.entry={week:1,channel:""};ui.open=new Set(["w1:open"]);focusLead="";
    err="";saving=r.state?"Saved":"New draft";loading=false;
    if(isNew||!r.state?.tag)save();
    render();
  }catch(e){loading=false;ov.replaceChildren($("p","rg-stop",e.message),btn("Retry","",()=>selectProject(id,isNew)))}
}
function go(next,sub,refill=false,lead=""){
  if(loading||!state||busy)return;
  if(!exitEditor())return;
  tab=next;view=sub||subviews[next][0][0];focusLead=lead;
  state.tab=tab;state.view=view;err="";
  if(refill)state.fill=view;
  save();render();
  ov.scrollIntoView({block:"start"});
}
function useCopy(draft,mode){state.draft=draft;go("launch",mode,true)}
function record(a){
  const existing=state.actuals.findIndex(x=>x.week===a.week&&x.channel===a.channel);
  if(existing>=0){
    if(!confirm("Replace the existing "+a.channel+" totals for week "+a.week+"?"))return;
    state.actuals[existing]=a;
  }else state.actuals.push(a);
  go("track","score");
}
function chooser(opts,current,onchange,label){
  const node=$("select","rg-sel");
  node.setAttribute("aria-label",label);
  for(const [id,text] of opts){const o=$("option",null,text);o.value=id;add(node,o)}
  node.value=current;node.onchange=()=>onchange(node.value);return node;
}
function trackedLink(t=state.tracking){
  if(t.destination==="whatsapp"){
    const phone=(t.phone||"").replace(/\D/g,"");
    if(!/^[1-9]\d{6,14}$/.test(phone))return "";
    return "https://wa.me/"+phone+"?text="+encodeURIComponent((t.greeting||"Hi, I would like more information.")+" [ficx:"+state.tag+"]"+(offeringIDs()?" [offers:"+offeringIDs()+"]":""));
  }
  try{
    const hosted=t.destination==="landing";
    if(hosted&&(!state.landing?.live||!/^[a-f0-9]{32}$/.test(state.landing.id)))return "";
    const url=new URL(hosted?location.origin+"/p/"+state.landing.id:t.destination==="form"?t.form:state.brief.url);
    if(url.protocol!=="https:"||url.username||url.password)return "";
    for(const [k,v] of Object.entries({source:t.source,medium:t.medium,campaign:state.tag,content:t.content})){
      if(!v)return "";
      url.searchParams.set("utm_"+k,v.toLowerCase().trim().replace(/\s+/g,"-"));
    }
    if(offeringIDs())url.searchParams.set("offering_id",offeringIDs());
    return url.href;
  }catch{return ""}
}
function embedded(){
  const dashboard=["optimizer","socialc","website","youtube","seo","mreport"].includes(view);
  const frame=$("iframe","rg-frame");
  frame.title=subviews[tab].find(([v])=>v===view)[1];
  frame.allow="clipboard-write";
  const params=new URLSearchParams({campaignView:view==="whatsapp"?"sources":view==="mail"?"inbox":view,tag:state.tag});
  if(view==="whatsapp")params.set("wa","1");
  if(focusLead)params.set("lead",focusLead);
  frame.src=dashboard?"/dashboard?embed=1&kind="+view:"/crm?"+params;
  const c=$("section","rg-embed");
  add(c,$("p","rg-mut",dashboard?"This tool uses the current workspace.":"Workspace view · includes other campaigns. New CRM leads default to "+state.tag+"."),frame);
  return c;
}
function services(){
  return {$,add,btn,link,row,card,chooser,field,api,state,channels,go,save,record,problem,trackedLink,copyBox,scope,render,inp,lock,
    project,company:activeCompany(),flush,
    guard:(leave,dirty)=>{canLeave=leave;pagePending=dirty},
    invalidateLinks:()=>{for(const k of ["paid","post"]){const item=cached.get(project+"/"+k);if(item)item.refreshLink=true}}
  };
}
function readiness(){
  const c=card("Check connected tools","Check posting access, ad permissions, pixels and recent organic activity. This check never launches an ad.");
  const body=$("div"),check=btn("Run checks","pri",async()=>{
    check.disabled=true;body.textContent="Checking…";
    try{
      const d=await api("GET","/api/runads/readiness");body.replaceChildren();
      for(const item of d.checks||[])add(body,add($("div","rg-row"),$("b",null,item.id),$("span","rg-chip "+item.status,item.status),$("div","rg-mut",item.detail)));
      if(d.organic?.checked)add(body,$("p","rg-mut",d.organic.posts+" posts in the last "+d.organic.windowDays+" days."));
    }catch(e){body.textContent=e.message}finally{check.disabled=false}
  });
  return add(c,check,body);
}
function fillTool(m,kind){
  const b=state.brief,d=state.draft||{},t=state.tracking;
  if(kind==="ideas"){
    m.fillCreative({product:b.name,offer:b.title,audience:b.audience,country:b.countries,winners:state.winner||b.text,
      objective:({sales:"Sales (maximise ROAS)",traffic:"Traffic",awareness:"Awareness"})[b.goal]||"Leads (lowest CPA)"});
  }else if(kind==="paid"){
    const cap=Math.min(b.budget||Infinity,b.cap||Infinity);
    const amount=state.plan?.split?.meta||cap;
    m.fillCampaign({account:state.meta?.account||state.selectedAccount,name:b.name||state.tag,link:trackedLink(),countries:b.countries,
      head:(d.head||b.title||"").slice(0,40),prim:(d.prim||b.text||"").slice(0,125),desc:(d.desc||"").slice(0,30),
      topic:b.name,cta:d.cta||"LEARN_MORE",obj:b.goal==="awareness"?"awareness":"traffic",
      budget:Number.isFinite(amount)?Math.floor(Math.min(cap,amount)/30*100)/100:"",days:7});
  }else{
    const url=trackedLink({...t,medium:"organic-social",source:"social"});
    m.fillPost({link:url,title:(d.head||b.title||b.name||"").slice(0,100),caption:[d.prim||b.text,url].filter(Boolean).join("\n\n"),topic:b.name});
  }
}
function lock(on){
  jobs=Math.max(0,jobs+(on?1:-1));
  for(const n of ov.querySelectorAll(".rg-head select,.rg-head button:not(.rg-save)"))n.disabled=!!(jobs||busy);
}
function nativeTool(kind){
  const c=card(({ideas:"Build on a winning ad",post:"Publish to all",paid:"Run ads · Meta"})[kind],
    kind==="ideas"?"Use an existing winner or paste a reference. Generate original variations, then change one thing at a time.":
    kind==="paid"?"Create an image, GIF or video ad for traffic or awareness. A form or WhatsApp link measures responses separately. For a native Leads or messaging objective, use Other ad formats.":
    "Organic post or scheduled upload. Review the caption, media and selected accounts before publishing.");
  const key=project+"/"+kind, target=state;
  let item=cached.get(key);
  const fill=btn("Refill from brief","",()=>{if(item.module)fillTool(item.module,kind)});
  add(c,row(fill,btn("Tracking link","",()=>go("setup","links")),btn("View results","",()=>go("track"))));
  if(kind==="paid"&&state.meta?.id)add(c,$("p","rg-mut","Currently tracking "+(state.meta.name||state.meta.id)+". A new ad creates a separate paused campaign."));
  if(!item){
    item={root:$("div","rg-tool"),module:null};cached.set(key,item);
    const hooks={lock,
      account:value=>{if(target!==state)return;state.selectedAccount=value;save()},
      review:async x=>{
        if(target!==state||scope!==coId())return false;
        if(!x.account||!x.name.trim()||!x.link.startsWith("https://")||!(x.budget>0)||x.days<1||x.days>60||!Number.isInteger(x.days)){
          problem("Choose an account, name, HTTPS link, positive daily budget and 1–60 whole days.");return false;
        }
        const limit=Math.min(state.brief.budget||Infinity,state.brief.cap||Infinity);
        if(x.currency!==state.brief.currency&&Number.isFinite(limit)){problem("The ad account uses "+x.currency+". Match the currency and review the budget in Accounts & plan.");return false}
        if(x.days*x.budget>limit){problem("The proposed spend exceeds your monthly plan. Reduce the budget or duration.");return false}
        if(!await flush())return false;
        return confirm("Create a PAUSED campaign named "+x.name+"?\n"+x.currency+" "+x.budget+" per day for "+x.days+" days. Estimated total "+x.currency+" "+(x.budget*x.days).toFixed(2)+".\nReview the destination, Page and tracking before activating.\n"+x.link);
      },
      created:d=>{
        if(target!==state)return;
        const account="act_"+d.account.replace(/^act_/,"");
        target.meta={account,id:d.campaignId,name:d.name,status:"PAUSED"};
        (target.launches||=[]).unshift({...target.meta,at:new Date().toISOString(),summary:d.summary});
        save();flush();
      },
      activated:d=>{if(target===state&&target.meta?.id===d.campaignId){target.meta.status="Activation requested";save()}},
      generated:r=>{if(target===state){target.concepts=r;save()}},
      use:useCopy,
      posted:d=>{
        if(target!==state)return;
        target.posts||=[];
        const entry=target.posts.find(p=>p.id===d.id);
        if(entry)entry.items=(d.items||[]).map(({platform,url,state})=>({platform,url,state}));
        else target.posts.unshift({...d,at:new Date().toISOString()});
        save();
      }
    };
    const path=({paid:"runads",ideas:"adcreative",post:"publish"})[kind];
    item.root.textContent="Opening tool…";
    import("/static/"+path+".js?campaign="+project).then(async m=>{
      if(kind==="paid")await m.mountRunAds(item.root,auth,()=>go("track"),hooks)();
      else if(kind==="post")m.mountPublish(item.root,auth,hooks);
      else{m.mountAdCreative(item.root,()=>target.winner||"",hooks);if(target.concepts)m.draw(target.concepts)}
      item.module=m;
      if(target===state){fillTool(m,kind);if(state.fill===kind)delete state.fill}
    }).catch(e=>{item.root.textContent=e.message;cached.delete(key)});
  }else if(state.fill===kind&&item.module){fillTool(item.module,kind);delete state.fill;item.refreshLink=false}
  else if(item.refreshLink&&item.module){
    if(kind==="paid")item.module.fillCampaign({link:trackedLink()});
    if(kind==="post")item.module.setPageLink(trackedLink({...state.tracking,medium:"organic-social",source:"social"}));
    item.refreshLink=false;
  }
  return add(c,item.root);
}
function render(){
  if(!ov||!state||loading)return;
  const x=services(),w=$("div","rg-wrap");
  const head=$("div","rg-head"),identity=$("div");
  add(identity,$("small","rg-eyebrow",activeCompany()?.name||"My connected accounts"),$("h2",null,"Run Ads General"));
  const pick=chooser(projects.map(p=>[p.id,p.id===project?state.brief.name||"Untitled campaign":p.name||"Saved campaign"]),project,id=>{
    pick.value=project;selectProject(id);
  },"Saved campaigns");
  pick.disabled=!!(busy||jobs);
  const create=btn("+ New campaign","",()=>selectProject(token(),true));create.disabled=pick.disabled;
  const status=btn(saving,"rg-save",flush);status.title="Save changes";
  add(head,identity,row(pick,create,status));add(w,head);
  const steps=$("nav","rg-steps");steps.setAttribute("aria-label","Campaign steps");
  stages.forEach(([id,label],i)=>{
    const button=btn(label,"",()=>go(id));
    button.prepend($("span",null,String(i+1)));
    if(tab===id)button.setAttribute("aria-current","step");
    add(steps,button);
  });
  const sub=$("div","rg-sub");
  for(const [id,label] of subviews[tab]){
    const b=btn(label,view===id?"selected":"",()=>go(tab,id));
    b.setAttribute("aria-pressed",String(view===id));add(sub,b);
  }
  const warning=$("div","rg-stop rg-error",err);warning.hidden=!err;warning.setAttribute("role","alert");
  add(w,steps,sub,warning);
  if(busy){
    const progress=card(busy.message,"This can take up to "+busy.seconds+" seconds. You can cancel and keep your inputs.");
    progress.classList.add("rg-progress");
    progress.querySelector("h3").setAttribute("role","status");
    add(progress,$("progress"),btn("Cancel analysis","",busy.cancel));
    add(w,progress);
  }else if(view==="brief"){
    const accounts=accountsCard();add(accounts,row(btn("Refresh connections","",refreshCtx),btn("Connect WhatsApp","",()=>go("setup","whatsapp")),btn("Check access","",()=>go("setup","test"))));
    add(w,accounts,briefCard());
  }else if(view==="plan"){
    if(state.plan){
      add(w,planCard());
      state.weeks.forEach(wk=>add(w,weekBlock(wk,"w"+wk.week+(wk.adjusted?"a":"")+":","Week "+wk.week+(wk.adjusted?" (adjusted)":""))));
      add(w,phasesBlock());
    }else add(w,add(card("Plan your first four weeks","Choose accounts, describe the offer and enter a budget to build a plan."),btn("Edit brief","pri",()=>go("brief"))));
  }else if(view==="guide")add(w,setupGuide(x));
  else if(view==="landing")add(w,pageBuilder(x));
  else if(view==="links")add(w,linksPanel(x));
  else if(view==="test")add(w,readiness());
  else if(view==="manual")add(w,launchHelp(x));
  else if(view==="script")add(w,scriptCard());
  else if(["ideas","paid","post"].includes(view)){
    if(view==="paid")add(w,checklist(x));
    add(w,nativeTool(view));
  }else if(view==="inbox")add(w,crmSummary(x));
  else if(view==="live"){addPageStats(w,x);add(w,performancePanel(x))}
  else if(view==="score")add(w,weeklySummary(x),numbersCard(),evalCards(),phasesBlock());
  else add(w,embedded());
  const i=stages.findIndex(([k])=>k===tab);
  const footer=$("div","rg-footer");
  if(i)add(footer,btn("← "+stages[i-1][1],"",()=>go(stages[i-1][0])));
  if(stages[i+1])add(footer,btn("Next · "+stages[i+1][1]+" →","pri",()=>go(stages[i+1][0])));
  else add(footer,btn("Review this week →","pri",()=>go("track","score")));
  add(w,footer);
  if(busy)for(const b of w.querySelectorAll(".rg-steps button,.rg-sub button,.rg-footer button"))b.disabled=true;
  ov.replaceChildren(w);
}
async function refreshCtx(){
  try{
    const data=await api("GET","/api/rag/context");
    ctx=data;
    if(view==="brief"&&state&&!loading&&!busy){
      const old=ov.querySelector(".rg-wrap > .rg-card");
      if(old){
        const fresh=accountsCard();fresh.append(old.lastElementChild);old.replaceWith(fresh);
      }
    }
  }catch(e){problem("Could not read accounts. "+e.message)}
}
export async function mount(root,userAuth){
  if(ov===root)return;
  ov=root;auth=userAuth;scope=coId();
  storeKey="ficx.campaign."+auth.currentUser.uid+"."+scope+"."+offeringIDs();
  window.addEventListener("storage",e=>{if(e.key==="ficx.co"&&scope!==coId())location.reload()});
  window.addEventListener("beforeunload",e=>{if(dirty||pending||jobs||pagePending?.()){e.preventDefault();e.returnValue=""}});
  document.addEventListener("visibilitychange",()=>{if(document.hidden&&dirty)flush()});
  const data=await api("GET","/api/rag/state?list=1").catch(e=>{ov=null;throw e});
  projects=(data.items||[]).sort((a,b)=>String(b.updated).localeCompare(String(a.updated)));
  const last=sessionStorage.getItem(storeKey);
  await selectProject(projects.some(p=>p.id===last)?last:projects[0]?.id||(offeringIDs()?token():"state"));
  refreshCtx();
}
