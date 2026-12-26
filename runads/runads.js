import {offeringIDs} from "/static/ui.js";
import * as L from "./logic.js";
import { openSetup, mountPanels, loadGuides, guideFor } from "./setup.js";
import { mountBooster } from "./booster.js";

const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const add = (p, ...k) => { for (const x of k) if (x) p.appendChild(x); return p; };
let plan = null, state = null, checks = [], organic = null, log = [], ov = null, loaded = false, err = "";
const ui = { open: new Set(), phaseOpen: new Set(["w1"]), readyOpen: true, how: new Set() };
let apiFn = null, chain = Promise.resolve();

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

function save(type, step, detail) {
  const body = { state, event: type ? { type, step: step || "", detail: detail || "" } : undefined };
  if (type) log.push({ at: new Date().toISOString(), type, step: step || "", detail: detail || "" });
  chain = chain.then(() => api("POST", "/api/runads/state", body)).catch(e => { err = "Could not save progress: " + e.message; render(); });
}
const T = s => L.fill(s, plan, state);
const fmtAED = n => "AED " + Number(n).toLocaleString("en-US");

// ---------- modal ----------
function modal(title, nodes, buttons) {
  return new Promise(res => {
    const m = $("div", "ra-modal"), b = $("div");
    add(b, Object.assign($("h3", null, title), {}));
    for (const n of nodes) add(b, typeof n === "string" ? $("p", null, n) : n);
    const bar = $("div", "ra-btns"); bar.style.marginTop = "14px";
    for (const x of buttons) { const k = $("button", "ra-b " + (x.cls || ""), x.label); k.onclick = () => { m.remove(); res(x.val); }; bar.appendChild(k); }
    add(b, bar); m.appendChild(b); document.body.appendChild(m);
  });
}
const ulist = items => { const u = $("ul", "ra-ul"); items.forEach(i => add(u, $("li", null, i))); return u; };

// ---------- load ----------
async function load(force) {
  err = "";
  try {
    if (!plan) plan = await (await fetch("/runads/plan.json", { cache: "no-cache" })).json();
    await loadGuides().catch(() => {});
    const st = await api("GET", "/api/runads/state");
    state = Object.assign(L.newState(plan), st.state || {});
    log = st.log || [];
  } catch (e) { err = e.message; }
  loaded = true; render();
  recheck();
}
async function recheck(withOrganic) {
  if (!plan) return;
  try {
    const r = await api("GET", "/api/runads/readiness" + (withOrganic ? "?organic=1" : ""));
    checks = r.checks || [];
    if (withOrganic) organic = r.organic;
  } catch (e) { err = "Readiness check failed: " + e.message; }
  render();
}

// ---------- readiness UI ----------
const LEVEL = { ok: "Verified by Blitz", confirmed: "You confirmed", overridden: "Continuing anyway", warn: "Warning", fail: "Missing", unknown: "Cannot verify", open: "Not done yet" };
function reqRow(item) {
  const r = item.req, row = $("div", "ra-row"), left = $("div"), right = $("div", "ra-btns");
  add(left, add($("div"), Object.assign($("span", "ra-chip " + item.level, LEVEL[item.level]), {}), $("b", null, r.label + (r.optional ? " (recommended)" : ""))));
  add(left, $("div", "ra-mut", item.detail || r.why));
  if (!L.isReady(item.level)) {
    if (item.level !== "ok" && ui.how.has(r.id)) {
      add(left, $("div", "ra-mut", r.why), ulist(r.how));
      const lk = $("div", "ra-btns"); r.links.forEach(l => { const a = $("a", "ra-b", l.l); a.href = l.u; a.target = "_blank"; a.rel = "noopener"; lk.appendChild(a); }); add(left, lk);
    }
    if (r.kind === "connect" && (item.level === "fail" || item.level === "unknown")) add(right, btn("Connect", "pri", () => connect(r)));
    if (r.kind === "connect" && item.level === "warn") add(right, btn("Reconnect", "", () => connect(r)));
    const gid = guideFor(r.id);
    if (gid) add(right, btn("Step-by-step guide", "", () => openSetup(gid)));
    add(right, btn(ui.how.has(r.id) ? "Hide guide" : "How to fix", "", () => { ui.how.has(r.id) ? ui.how.delete(r.id) : ui.how.add(r.id); render(); }));
    const canConfirm = r.kind !== "connect" && (item.level === "open" || item.level === "unknown");
    if (canConfirm) add(right, btn("I did this", "pri", () => { state.reqs[r.id] = { status: "confirmed", at: new Date().toISOString() }; save("confirm", r.id, r.label); render(); }));
    add(right, btn("Continue anyway", "warn", async () => {
      const ok = await modal("Continue without this?", ["You are choosing to go ahead without: " + r.label + ".", item.detail || r.why, "This is saved in the audit log."], [{ label: "Go back", val: false }, { label: "Continue anyway", val: true, cls: "warn" }]);
      if (ok) { state.overrides["req:" + r.id] = { at: new Date().toISOString() }; save("override", r.id, r.label); render(); }
    }));
  } else if (item.level === "confirmed" || item.level === "overridden") {
    add(right, btn("Undo", "", () => { delete state.reqs[r.id]; delete state.overrides["req:" + r.id]; save("undo", r.id, r.label); render(); }));
  }
  add(row, left, right); return row;
}
function btn(label, cls, fn) { const b = $("button", "ra-b " + (cls || ""), label); b.onclick = fn; return b; }
async function connect(r) {
  try {
    try { sessionStorage.setItem("runads_return", "1"); } catch (e) {}
    const res = r.provider === "google" ? await api("POST", "/api/google/start") : await api("POST", "/api/social/start", { provider: r.provider });
    location.href = res.url;
  } catch (e) { err = e.message; render(); }
}
function readinessCard() {
  const rd = L.readiness(plan, state, checks, "A");
  const c = $("div", "ra-card");
  add(c, $("h3", null, "1 · Readiness: connections and ad accounts"));
  add(c, $("p", "ra-mut", "Blitz checks the accounts it can reach through the Connected tabs, and asks you to confirm the ones it cannot (LinkedIn, WhatsApp, Google Ads). A tick from Blitz means the platform itself confirmed it."));
  if (!checks.length) add(c, $("p", "ra-mut", "Checking your connections…"));
  rd.items.forEach(i => add(c, reqRow(i)));
  const dec = state.gates.ready, bar = $("div", "ra-btns"); bar.style.marginTop = "10px";
  if (dec && dec.decision === "go") add(c, $("p", null, "✓ Readiness decision: " + (dec.override ? "continued with open items" : "all clear") + ". You can still change connections above."));
  add(bar, btn("Re-check now", "", () => { checks = []; render(); recheck(); }));
  add(bar, btn("Stop here", "", () => { state.gates.ready = { decision: "stop", at: new Date().toISOString() }; save("gate_ready_stop"); render(); }));
  add(bar, btn(rd.allReady ? "Continue to the plan" : "Continue anyway (" + rd.open.length + " open)", rd.allReady ? "pri" : "warn", async () => {
    if (!rd.allReady) {
      const ok = await modal("Continue with open items?", ["These are not ready:", ulist(rd.open.map(i => i.req.label + " — " + LEVEL[i.level]))], [{ label: "Go back", val: false }, { label: "Continue anyway", val: true, cls: "warn" }]);
      if (!ok) return;
      rd.open.forEach(i => { state.overrides["req:" + i.req.id] = { at: new Date().toISOString(), via: "gate" }; });
    }
    state.gates.ready = { decision: "go", override: !rd.allReady, at: new Date().toISOString() };
    save(rd.allReady ? "gate_ready_go" : "gate_ready_override", "", rd.open.map(i => i.req.id).join(","));
    ui.readyOpen = false; render();
  }));
  add(c, bar); return c;
}

// ---------- setup ----------
function setupCard() {
  const c = $("div", "ra-card"), tr = plan.tracks;
  add(c, $("h3", null, "Set up your run"));
  add(c, $("p", "ra-mut", "Run Ads turns your Topform playbook and the strategy conversation into a guided plan: organic first, then paid. Blitz checks, guides, tracks and records. It does not create campaigns or spend money: you create and fund each campaign inside Meta, Google and LinkedIn by following the steps."));
  const g = $("div", "ra-grid");
  const sel1 = $("select", "ra-in"); Object.entries(tr).forEach(([k, v]) => { const o = $("option", null, v.name); o.value = k; sel1.appendChild(o); }); sel1.value = state.track;
  const sel2 = $("select", "ra-in"); const bud = () => { sel2.innerHTML = ""; Object.entries(plan.tracks[sel1.value].budgets).forEach(([k, v]) => { const o = $("option", null, v.label); o.value = k; sel2.appendChild(o); }); if (plan.tracks[sel1.value].budgets[state.budget]) sel2.value = state.budget; };
  bud();
  const cap = $("input", "ra-in"); cap.type = "number"; cap.min = "0"; cap.value = state.cap;
  const note = $("p", "ra-mut"); const upd = () => { const b = plan.tracks[sel1.value].budgets[sel2.value]; note.textContent = b.note + " Source: " + plan.tracks[sel1.value].source + "."; cap.value = sel2.value; };
  sel1.onchange = () => { bud(); upd(); }; sel2.onchange = upd; upd();
  const f = (l, i) => { const d = $("div"); add(d, $("label", null, l), i); return d; };
  add(g, f("What are you promoting?", sel1), f("Monthly ad budget", sel2), f("Monthly cap you approve (AED)", cap)); add(c, g, note);
  add(c, $("p", "ra-mut", "The playbook is about TopTimePro; the strategy conversation recommended TopSoft e-invoicing first. They disagree on the product, so you choose. Both are in this plan."));
  const ack = $("label"); const cb = $("input"); cb.type = "checkbox"; add(ack, cb, document.createTextNode(" I understand Blitz does not spend money for me.")); add(c, ack);
  const go = btn("Start", "pri", () => {
    if (!cb.checked) { err = "Tick the box to continue."; render(); return; }
    state.track = sel1.value; state.budget = sel2.value; state.cap = Number(cap.value) || Number(sel2.value); state.started = new Date().toISOString();
    save("start", "", state.track + " / AED " + state.budget); err = ""; render();
  }); go.style.marginTop = "10px"; add(c, go); return c;
}

// ---------- summary ----------
function summaryCard() {
  const p = L.progress(plan, state), b = L.budgetOf(plan, state), c = $("div", "ra-card");
  add(c, $("h3", null, plan.tracks[state.track].name + " · " + b.label));
  add(c, $("div", "ra-bar")).appendChild(Object.assign($("i"), { style: "width:" + p.pct + "%" }));
  add(c, $("p", "ra-mut", p.done + " of " + p.total + " steps done (" + p.pct + "%). " + (state.gates.paid && state.gates.paid.decision === "go" ? (state.gates.paid.paused ? "Paid is PAUSED." : "Paid mode is on.") : "You are in organic mode.")));
  const n = L.nextStep(plan, state); if (n) add(c, $("p", null, "Next: " + n.title + " (" + n.day + ")"));
  const bar = $("div", "ra-btns");
  add(bar, btn("Change setup", "", async () => { const ok = await modal("Change budget or product?", ["Your progress stays. Steps for channels you no longer fund are hidden."], [{ label: "Cancel", val: false }, { label: "Change", val: true, cls: "pri" }]); if (ok) { state.started = null; save("change_setup"); render(); } }));
  add(bar, btn("Audit log", "", showLog));
  add(c, bar); return c;
}
function showLog() {
  const body = $("div"); const rows = log.slice().reverse().slice(0, 120);
  if (!rows.length) add(body, $("p", "ra-mut", "Nothing recorded yet."));
  rows.forEach(e => add(body, $("div", "ra-mut", new Date(e.at).toLocaleString() + " · " + e.type + (e.step ? " · " + e.step : "") + (e.detail ? " · " + e.detail : ""))));
  modal("Audit log (latest first)", [body], [{ label: "Close", val: 1, cls: "pri" }]);
}

// ---------- gate B ----------
function paidGate(step) {
  const wrap = $("div"), g = state.gates.paid, gc = L.gateChecks(plan, state, checks, organic);
  add(wrap, $("p", null, T(step.intro)));
  if (step.warn) add(wrap, $("div", "ra-stop", step.warn));
  gc.forEach(x => add(wrap, add($("div", "ra-row"), add($("div"), $("span", "ra-chip " + (x.pass ? "ok" : (x.soft ? "warn" : "fail")), x.pass ? "Pass" : (x.mandatory ? "Required" : "Not yet")), $("b", null, x.label), $("div", "ra-mut", x.detail)))));
  const org = btn("Check organic posts now", "", async () => { organic = null; render(); await recheck(true); }); add(wrap, org);
  const bx = $("div", "ra-card"); add(bx, $("h4", null, "Budget cap you approve"));
  const cap = $("input", "ra-in"); cap.type = "number"; cap.value = (state.approval && state.approval.cap) || state.cap; cap.oninput = () => { state.cap = Number(cap.value) || 0; };
  add(bx, cap);
  L.dailyBudgets(plan, state).forEach(d => add(bx, $("div", "ra-mut", d.channel + ": " + fmtAED(d.monthly) + " a month, about " + fmtAED(d.daily) + " a day")));
  const lab = $("label"); const cb = $("input"); cb.type = "checkbox"; cb.checked = !!(state.approval && state.approval.ack);
  cb.onchange = () => { state.approval = { cap: Number(cap.value) || 0, ack: cb.checked, at: new Date().toISOString() }; save("approval", "", "cap " + cap.value + " ack " + cb.checked); render(); };
  add(lab, cb, document.createTextNode(" I approve up to this monthly cap. I will set these daily budgets inside each platform; Blitz does not spend money.")); add(bx, lab); add(wrap, bx);
  const bar = $("div", "ra-btns");
  const fails = gc.filter(x => !x.pass && !x.mandatory), mand = gc.find(x => x.mandatory && !x.pass);
  if (g && g.decision === "go") {
    add(wrap, $("p", null, "✓ Paid mode is " + (g.paused ? "PAUSED" : "ON") + " since " + new Date(g.at).toLocaleDateString() + (g.override ? " (continued with open checks)." : ".")));
    add(bar, btn(g.paused ? "Resume paid" : "Pause paid", g.paused ? "pri" : "warn", () => { g.paused = !g.paused; save(g.paused ? "paid_pause" : "paid_resume"); render(); }));
    if (g.paused) add(wrap, $("div", "ra-stop", "Paused here only locks the paid steps in this plan. Also pause the live campaigns inside Meta Ads Manager, Google Ads and LinkedIn Campaign Manager."));
    add(bar, btn("Back to organic only", "", () => { state.gates.paid = { decision: "stop", at: new Date().toISOString() }; save("paid_stop"); render(); }));
  } else {
    add(bar, btn("Stop: stay organic only", "", () => { state.gates.paid = { decision: "stop", at: new Date().toISOString() }; save("paid_stop"); render(); }));
    add(bar, btn(fails.length ? "Continue anyway (" + fails.length + " open)" : "Continue to paid", fails.length ? "warn" : "pri", async () => {
      if (mand) { err = "Approve the monthly cap first. This check cannot be skipped."; render(); return; }
      if (fails.length) {
        const ok = await modal("Go to paid with open checks?", ["These checks have not passed:", ulist(fails.map(f => f.label + " — " + f.detail)), "Weak tracking or no organic base makes small budgets teach you nothing."], [{ label: "Go back", val: false }, { label: "Continue anyway", val: true, cls: "warn" }]);
        if (!ok) return;
      }
      state.gates.paid = { decision: "go", override: fails.length > 0, at: new Date().toISOString(), paused: false };
      save(fails.length ? "paid_go_override" : "paid_go", "", fails.map(f => f.id).join(",")); render();
    }));
  }
  add(wrap, bar); return wrap;
}

// ---------- widgets ----------
function copyBlock(title, text) {
  const w = $("div", "ra-copy"), h = $("div"), ta = $("textarea"); ta.value = T(text); ta.readOnly = true; ta.rows = Math.min(Math.max(ta.value.split("\n").length + 1, 2), 12);
  const b = $("button", "ra-b", "Copy"); b.onclick = () => { navigator.clipboard ? navigator.clipboard.writeText(ta.value) : (ta.select(), document.execCommand("copy")); b.textContent = "Copied ✓"; setTimeout(() => (b.textContent = "Copy"), 1400); };
  add(h, $("span", null, T(title)), b); add(w, h, ta); return w;
}
function utmWidget() {
  const w = $("div", "ra-card"); add(w, $("h4", null, "UTM link builder (lowercase, no spaces)"));
  const g = $("div", "ra-grid"), f = {};
  const t = plan.tracks[state.track];
  [["base", "Page link", t.landing], ["source", "Source", "linkedin"], ["medium", "Medium", "paid_social"], ["campaign", "Campaign", "docad_checklist"], ["content", "Content (optional)", ""]].forEach(([k, l, v]) => { const i = $("input", "ra-in"); i.value = v; f[k] = i; const d = $("div"); add(d, $("label", null, l), i); add(g, d); });
  const out = $("textarea", "ra-in"); out.rows = 2; out.readOnly = true;
  const up = () => { out.value = L.utmLink(f.base.value, f.source.value, f.medium.value, f.campaign.value, f.content.value); if(out.value&&offeringIDs()&&URL.canParse(out.value)){const u=new URL(out.value);u.searchParams.set("offering_id",offeringIDs());out.value=u.href} };
  Object.values(f).forEach(i => (i.oninput = up)); up(); add(w, g, out); return w;
}
function leadsheetWidget() {
  const w = $("div", "ra-card"); add(w, btn("Download lead sheet template (.csv)", "", () => { const a = $("a"); a.href = URL.createObjectURL(new Blob([L.leadSheetCSV(state)], { type: "text/csv" })); a.download = "topform-lead-sheet.csv"; a.click(); }));
  add(w, $("p", "ra-mut", "Opens in Excel or Google Sheets. One row per lead."));
  return w;
}
const FIELDS = [["name", "Name / ad", "text"], ["channel", "Channel", "sel"], ["days", "Days running", "number"], ["spend", "Spend (AED)", "number"], ["impressions", "Impressions", "number"], ["clicks", "Clicks", "number"], ["leads", "Leads", "number"], ["qualified", "Qualified leads", "number"], ["gradeC", "Grade C leads", "number"], ["demos", "Demos booked", "number"], ["creativeWeeks", "Creative age (weeks)", "number"], ["hook", "3s hook rate % (video)", "number"], ["sheetLeads", "Leads in your sheet", "number"]];
function ledgerWidget(step) {
  const w = $("div", "ra-card"); add(w, $("h4", null, "Weekly numbers and decision rules"));
  add(w, $("p", "ra-mut", "Enter one row per ad or channel from the ad platform and your lead sheet. Blitz applies the rules from " + plan.rules[state.track].source + "."));
  const tg = $("input", "ra-in"); tg.type = "number"; tg.placeholder = "Your target cost per lead (AED)"; tg.value = state.target.cpl || ""; tg.onchange = () => { state.target.cpl = Number(tg.value) || 0; save(); render(); };
  const d = $("div"); add(d, $("label", "ra-mut", "Target cost per lead (empty = planning ceiling AED 600, an assumption from the playbook)"), tg); add(w, d);
  if (state.ledger.length) {
    const tb = $("table", "ra-table"), hd = $("tr"); ["Ad", "Ch", "Spend", "Leads", "CTR", "CPL", "Cost/demo", ""].forEach(x => add(hd, $("th", null, x))); add(tb, hd);
    state.ledger.forEach((r, i) => { const k = L.kpis(r), tr = $("tr"); [r.name, r.channel, r.spend, r.leads, k.ctr == null ? "-" : k.ctr.toFixed(2) + "%", k.cpl == null ? "-" : Math.round(k.cpl), k.cpd == null ? "-" : Math.round(k.cpd)].forEach(x => add(tr, $("td", null, x == null ? "" : String(x)))); const td = $("td"); add(td, btn("Remove", "", () => { state.ledger.splice(i, 1); save(); render(); })); add(tr, td); add(tb, tr); });
    add(w, tb);
  }
  const form = $("div", "ra-grid"), inp = {};
  FIELDS.forEach(([k, l, ty]) => { let i; if (ty === "sel") { i = $("select", "ra-in"); ["meta", "google", "linkedin", "youtube"].forEach(c => { const o = $("option", null, c); o.value = c; i.appendChild(o); }); } else { i = $("input", "ra-in"); i.type = ty; } inp[k] = i; const dd = $("div"); add(dd, $("label", null, l), i); add(form, dd); });
  add(w, form, btn("Add row", "", () => { const r = {}; FIELDS.forEach(([k]) => (r[k] = inp[k].value)); state.ledger.push(r); save("ledger_row", step.id, r.channel + " spend " + r.spend); render(); }));
  const res = L.evalRules(plan, state, state.ledger);
  add(w, $("h4", null, "What the rules say" + (res.assumed ? " (using the AED 600 planning ceiling)" : "")));
  res.recs.forEach(x => add(w, $("div", "ra-rec " + x.level, (x.level === "info" ? "" : x.level.toUpperCase() + ": ") + x.msg + (x.rule ? "  [Rule: " + x.rule + "]" : ""))));
  add(w, $("p", "ra-mut", "These are your documents' rules applied to your numbers. Blitz only advises: you change the campaigns inside each platform."));
  const rt = $("details"); add(rt, $("summary", null, "Show the rules in full")); plan.rules[state.track].text.forEach(r => add(rt, $("p", null, r[0] + ": " + r[1]))); add(w, rt);
  return w;
}

// ---------- steps ----------
const SRC = { pb: "Playbook", cv: "Conversation", bz: "Blitz" };
function stepCard(s) {
  const st = L.stepStatus(state, s.id), blk = L.stepBlock(plan, state, checks, s), open = ui.open.has(s.id);
  const card = $("div", "ra-step" + (st ? " done" : "") + (s.na ? " na" : ""));
  const h = $("div", "ra-sh"); h.onclick = () => { open ? ui.open.delete(s.id) : ui.open.add(s.id); render(); };
  add(h, Object.assign($("span", "ra-dot", st ? "✓" : ""), {}));
  const t = $("div"); t.style.flex = "1"; add(t, $("b", null, T(s.title)), $("div", "ra-mut", s.day + (st === "skipped" ? " · skipped" : "")));
  add(h, t); if (s.mode === "paid") add(h, $("span", "ra-chip paid", "PAID")); else add(h, $("span", "ra-chip", s.mode)); if (s.channel) add(h, $("span", "ra-chip", s.channel)); if (s.optional) add(h, $("span", "ra-chip", "optional"));
  add(card, h);
  if (!open) return card;
  const b = $("div", "ra-sb");
  if (s.na) { add(b, $("p", "ra-mut", s.naWhy)); add(card, b); return card; }
  if (s.id === "gate-paid") { add(b, paidGate(s)); add(card, b); return card; }
  if (s.intro) add(b, $("p", null, T(s.intro)));
  if (s.note) add(b, $("p", "ra-mut", s.note));
  if (blk && blk.blocked) {
    const stop = $("div", "ra-stop"); add(stop, $("b", null, "Stop: this step is not ready"));
    if (blk.paused) add(stop, $("div", null, "Paid is paused. Resume it in the Organic to paid gate."));
    else {
      if (blk.paidLocked) add(stop, $("div", null, "Paid mode is not on. Decide in the Organic to paid gate first (Week 2)."));
      if (blk.missing.length) { add(stop, $("div", null, "Not ready:")); add(stop, ulist(blk.missing.map(m => m.req.label + " — " + LEVEL[m.level]))); }
      const bb = $("div", "ra-btns");
      if (blk.missing.length) add(bb, btn("Fix now", "", () => { ui.readyOpen = true; ui.how = new Set(blk.missing.map(m => m.req.id)); render(); document.querySelector(".ra-ov").scrollTo({ top: 0, behavior: "smooth" }); }));
      add(bb, btn("Continue anyway", "warn", async () => { const ok = await modal("Continue anyway?", ["This step needs things that are not ready. Spending money without working tracking usually teaches you nothing.", ulist(blk.missing.map(m => m.req.label)), "Saved in the audit log."], [{ label: "Go back", val: false }, { label: "Continue anyway", val: true, cls: "warn" }]); if (ok) { state.overrides["step:" + s.id] = { at: new Date().toISOString() }; save("step_override", s.id, blk.missing.map(m => m.req.id).join(",")); render(); } }));
      add(stop, bb);
    }
    add(b, stop);
  } else if (blk && blk.overridden && (blk.missing.length || blk.paidLocked)) add(b, $("p", "ra-mut", "You chose to continue anyway for this step."));
  if (s.do && s.do.length) { const u = $("ul", "ra-ul"); s.do.forEach(d => { const li = $("li", null, T(d.x)); add(li, $("span", "ra-src", SRC[d.s] || d.s)); u.appendChild(li); }); add(b, u); }
  if (s.table) { const tb = $("table", "ra-table"), hd = $("tr"); s.table.head.forEach(x => add(hd, $("th", null, x))); add(tb, hd); s.table.rows.forEach(r => { const tr = $("tr"); r.forEach(x => add(tr, $("td", null, x))); add(tb, tr); }); add(b, tb); }
  (s.copy || []).forEach(c => add(b, copyBlock(c.t, c.x)));
  (s.assets || []).forEach(a => { const d = $("details"); add(d, $("summary", null, T(a.title))); a.fields.forEach(f => add(d, copyBlock(f.t, f.x))); add(b, d); });
  if (s.widget === "utm") add(b, utmWidget());
  if (s.widget === "leadsheet") add(b, leadsheetWidget());
  if (s.widget === "ledger") add(b, ledgerWidget(s));
  if (s.rules && s.widget !== "ledger") add(b, ledgerWidget(s));
  if (s.gate === "foundation") { const o = L.foundationOpen(plan, state); add(b, $("p", o.length ? "ra-stop" : "ra-mut", o.length ? "Still open: " + o.map(x => x.title).join("; ") : "Every week 1 step is done.")); }
  const lk = $("div", "ra-btns"); (s.links || []).forEach(l => { const a = $("a", "ra-b", l.l); a.href = l.u; a.target = "_blank"; a.rel = "noopener"; lk.appendChild(a); });
  if (s.action) add(lk, btn(s.action.label, "", () => { const n = document.querySelector('.bz-nav[data-kind="' + s.action.kind + '"]'); if (n) n.click(); else err = "That Blitz menu was not found."; }));
  if (lk.children.length) add(b, lk);
  if (s.verify) add(b, $("p", "ra-mut", "How you know it is done: " + s.verify));
  const bar = $("div", "ra-btns"); bar.style.marginTop = "10px";
  if (!st) {
    const done = btn("Mark done", "pri", () => {
      const now = new Date().toISOString();
      state.steps[s.id] = { status: "done", at: now };
      (s.confirms || []).forEach(id => { const r = plan.reqs.find(x => x.id === id); const lv = L.reqLevel(r, checks.find(c => c.id === id), state); if (lv.level !== "ok") state.reqs[id] = { status: "confirmed", via: s.id, at: now }; });
      save("done", s.id, s.title); render();
    });
    if (blk && blk.blocked) done.disabled = true;
    add(bar, done, btn("Skip", "", () => { state.steps[s.id] = { status: "skipped", at: new Date().toISOString() }; save("skip", s.id, s.title); render(); }));
  } else add(bar, btn("Undo", "", () => { delete state.steps[s.id]; save("undo", s.id); render(); }));
  add(b, bar); add(card, b); return card;
}
function timeline() {
  const wrap = $("div"), all = L.stepsFor(plan, state);
  plan.phases.forEach(ph => {
    const ss = all.filter(s => s.phase === ph.id); if (!ss.length) return;
    const ap = ss.filter(s => !s.na && s.mode !== "gate"), done = ap.filter(s => L.stepStatus(state, s.id)).length;
    const d = $("details", "ra-phase"); if (ui.phaseOpen.has(ph.id)) d.open = true; d.ontoggle = () => { d.open ? ui.phaseOpen.add(ph.id) : ui.phaseOpen.delete(ph.id); };
    add(d, $("summary", null, ph.label + "  ·  " + done + "/" + ap.length)); add(d, $("p", "ra-mut", ph.goal));
    ss.forEach(s => add(d, stepCard(s))); add(wrap, add($("div", "ra-card"), d));
  });
  return wrap;
}

// ---------- render ----------
function render() {
  if (!ov || ov.hidden) return;
  const keep = ov.scrollTop, w = $("div", "ra-wrap");
  const top = $("div", "ra-top"); add(top, $("h2", null, "Run Ads · organic to paid")); add(top, btn("Setup guides", "", () => openSetup())); add(top, btn("Close", "", close));
  add(w, top);
  if (err) { const e = $("div", "ra-stop", err); add(w, e); }
  if (!loaded) add(w, $("p", "ra-mut", "Loading…"));
  else if (!plan || !state) add(w, $("p", "ra-mut", "Could not load Run Ads."));
  else if (!state.started) add(w, setupCard());
  else {
    add(w, summaryCard());
    const c = readinessCard(); if (!ui.readyOpen && state.gates.ready && state.gates.ready.decision === "go") { const d = $("details", "ra-card"); add(d, $("summary", null, "1 · Readiness (done, tap to review)")); d.ontoggle = () => { if (d.open) { ui.readyOpen = true; render(); } }; add(w, d); } else add(w, c);
    add(w, timeline());
  }
  ov.innerHTML = ""; ov.appendChild(w); ov.scrollTop = keep;
}

// ---------- mount ----------
let prevOn = [];
function place() {
  const side = document.querySelector(".bz-side"); ov.style.left = "0"; ov.style.top = "0";
  if (!side) return;
  const r = side.getBoundingClientRect();
  if (window.innerWidth > 900) ov.style.left = Math.max(0, r.right) + "px"; else ov.style.top = Math.max(0, r.bottom) + "px";
}
function open() {
  ov.hidden = false; place();
  { const cur = [...document.querySelectorAll(".bz-nav.on")].filter(n => n.id !== "ra-nav" && n.id !== "pb-nav"); if (cur.length) window.__bzPrev = cur; prevOn = window.__bzPrev || []; prevOn.forEach(n => n.classList.remove("on")); }
  const me = document.getElementById("ra-nav"); if (me) me.classList.add("on");
  render(); if (!loaded) load(); else recheck();
}
function close() { ov.hidden = true; const me = document.getElementById("ra-nav"); if (me) me.classList.remove("on"); prevOn.forEach(n => n.classList.add("on")); prevOn = []; }
function mount() {
  if (document.getElementById("ra-ov")) return;
  const css = $("link"); css.rel = "stylesheet"; css.href = "/runads/runads.css"; document.head.appendChild(css);
  ov = $("div", "ra-ov"); ov.id = "ra-ov"; ov.hidden = true; document.body.appendChild(ov);
  const side = document.querySelector(".bz-side");
  const b = $("button", side ? "bz-nav" : "ra-b pri ra-fab", "Run Ads"); b.id = "ra-nav"; b.dataset.kind = "runads"; b.onclick = e => { e.stopPropagation(); ov.hidden ? open() : close(); };
  if (side) { const adm = document.getElementById("admin-link"); adm ? side.insertBefore(b, adm) : side.appendChild(b); } else document.body.appendChild(b);
  document.addEventListener("click", e => { const n = e.target.closest && e.target.closest(".bz-nav"); if (n && n.id !== "ra-nav" && ov && !ov.hidden) { ov.hidden = true; b.classList.remove("on"); prevOn = []; } }, true);
  window.addEventListener("resize", () => { if (!ov.hidden) place(); });
  mountPanels();
  mountBooster();
  try { if (sessionStorage.getItem("runads_return")) { sessionStorage.removeItem("runads_return"); setTimeout(open, 2500); } } catch (e) {}
}
if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount); else mount();
export { mount };
