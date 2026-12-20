// Pure logic for Run Ads (no DOM). Unit tested in Node.
export const READY = ["ok", "confirmed", "overridden"];
export const isReady = l => READY.includes(l);

export function newState(plan) {
  return { v: 1, track: "toptimepro", budget: "5000", cap: 5000, started: null, reqs: {}, overrides: {}, steps: {}, gates: {}, approval: null, ledger: [], target: { cpl: 0 }, settings: { minPosts: plan && plan.gates ? plan.gates.minPosts : 3 } };
}

export function fill(text, plan, state) {
  const t = plan.tracks[state.track] || {};
  return String(text == null ? "" : text)
    .replace(/\{\{landing_root\}\}/g, t.landing_root || "")
    .replace(/\{\{landing\}\}/g, t.landing || "")
    .replace(/\{\{product\}\}/g, t.product || "")
    .replace(/\{\{offer\}\}/g, t.offer || "")
    .replace(/\{\{leadMagnet\}\}/g, t.leadMagnet || "");
}

export const budgetOf = (plan, state) => plan.tracks[state.track].budgets[state.budget];
export const channelsOf = (plan, state) => budgetOf(plan, state).channels;

// Steps visible for this track, with track overrides applied and "not needed" flags.
export function stepsFor(plan, state) {
  const ch = channelsOf(plan, state);
  const out = [];
  for (const s0 of plan.steps) {
    if (s0.track && s0.track !== state.track) continue;
    const s = Object.assign({}, s0);
    if (state.track === "topsoft" && s0.ts) { if (s0.ts.do) s.do = s0.ts.do; if (s0.ts.note) s.note = s0.ts.note; }
    s.na = false;
    if (s.channel && ["meta", "google", "linkedin"].includes(s.channel) && !ch.includes(s.channel)) { s.na = true; s.naWhy = "Not needed at the " + budgetOf(plan, state).label + " level: this channel stays organic only."; }
    if (s.channel === "youtube") { s.na = false; }
    out.push(s);
  }
  return out;
}

export function requiredReqs(plan, state) {
  const ch = channelsOf(plan, state);
  const ids = plan.baseReqs.slice();
  for (const c of ch) for (const r of plan.channels[c].reqs) if (!ids.includes(r)) ids.push(r);
  if (ch.includes("meta") && !ids.includes("meta_bizver")) ids.push("meta_bizver");
  // keep the order of plan.reqs
  return plan.reqs.filter(r => ids.includes(r.id));
}

// Level of one requirement from the server check (may be undefined) and the saved confirmations.
export function reqLevel(req, check, state) {
  if (state.overrides["req:" + req.id]) return { level: "overridden", detail: "You chose to continue anyway.", verified: false };
  const conf = state.reqs[req.id] && state.reqs[req.id].status === "confirmed";
  const apiCapable = req.verify === "api" || req.verify === "api+manual";
  if (apiCapable && check) {
    if (check.status === "ok") return { level: "ok", detail: check.detail, verified: true };
    if (check.status === "unknown") return conf ? { level: "confirmed", detail: "Blitz cannot check this, you confirmed it.", verified: false } : { level: "unknown", detail: check.detail, verified: false };
    return { level: check.status, detail: check.detail, verified: check.verified, missing: check.missing };
  }
  if (apiCapable && !check && req.verify === "api") return { level: "unknown", detail: "Not checked yet.", verified: false };
  if (conf) return { level: "confirmed", detail: "You confirmed this.", verified: false };
  return { level: "open", detail: req.verify === "manual" ? "Blitz cannot check this one. Do it, then confirm." : "Not confirmed yet.", verified: false };
}

export function readiness(plan, state, checks, stage) {
  const byId = {};
  (checks || []).forEach(c => (byId[c.id] = c));
  const items = requiredReqs(plan, state).filter(r => !stage || r.stage === stage).map(r => Object.assign({ req: r }, reqLevel(r, byId[r.id], state)));
  const open = items.filter(i => !isReady(i.level) && !i.req.optional);
  return { items, open, allReady: open.length === 0 };
}

export function stepStatus(state, id) { return (state.steps[id] && state.steps[id].status) || null; }

export function stepBlock(plan, state, checks, step) {
  if (step.na) return null;
  const why = { missing: [], paidLocked: false, paused: false, overridden: !!state.overrides["step:" + step.id] };
  const byId = {};
  (checks || []).forEach(c => (byId[c.id] = c));
  for (const id of step.needs || []) {
    const req = plan.reqs.find(r => r.id === id);
    if (!req) continue;
    const l = reqLevel(req, byId[id], state);
    if (!isReady(l.level)) why.missing.push({ req, level: l.level, detail: l.detail });
  }
  const paid = state.gates.paid;
  if (step.mode === "paid") {
    if (!paid || (paid.decision !== "go")) why.paidLocked = true;
    else if (paid.paused) why.paused = true;
  }
  const blocked = (why.missing.length > 0 || why.paidLocked || why.paused) && !why.overridden;
  // pausing can never be skipped with "continue anyway"
  if (why.paused) why.blockedHard = true;
  return Object.assign(why, { blocked: blocked || !!why.paused });
}

export function applicableSteps(plan, state) { return stepsFor(plan, state).filter(s => !s.na); }

export function progress(plan, state) {
  const st = applicableSteps(plan, state).filter(s => s.mode !== "gate");
  const done = st.filter(s => stepStatus(state, s.id)).length;
  return { done, total: st.length, pct: st.length ? Math.round(done / st.length * 100) : 0 };
}

export function foundationOpen(plan, state) {
  return applicableSteps(plan, state).filter(s => s.phase === "w1" && s.id !== "w1-checkpoint" && !s.optional && s.mode !== "gate" && !stepStatus(state, s.id));
}

export function dailyBudgets(plan, state) {
  const b = budgetOf(plan, state);
  const cap = Number(state.cap) || 0;
  const total = Object.values(b.split).reduce((a, c) => a + c, 0) || 1;
  const out = [];
  for (const [k, v] of Object.entries(b.split)) {
    const monthly = Math.round(v / total * cap);
    out.push({ channel: k, monthly, daily: Math.round(monthly / 30) });
  }
  return out;
}

export function gateChecks(plan, state, checks, organic) {
  const out = [];
  const open = foundationOpen(plan, state);
  out.push({ id: "foundation", label: "Week 1 foundation steps done", pass: open.length === 0, detail: open.length ? open.length + " still open: " + open.slice(0, 4).map(s => s.title).join(", ") + (open.length > 4 ? "…" : "") : "All done." });
  const byId = {};
  (checks || []).forEach(c => (byId[c.id] = c));
  const tr = plan.reqs.find(r => r.id === "tracking_test");
  const tl = reqLevel(tr, byId.tracking_test, state);
  out.push({ id: "tracking", label: "Tracking tested end to end", pass: isReady(tl.level), detail: isReady(tl.level) ? "Confirmed." : "A test lead must appear in every tool before any spend." });
  const need = [];
  for (const c of channelsOf(plan, state)) for (const id of plan.channels[c].reqs) {
    const r = plan.reqs.find(x => x.id === id);
    if (!r || need.includes(r.id) || id === "tracking_test") continue;
    const l = reqLevel(r, byId[id], state);
    if (!isReady(l.level)) need.push(r.label);
  }
  out.push({ id: "accounts", label: "Ad accounts, pixels and conversions ready", pass: need.length === 0, detail: need.length ? "Not ready: " + need.join("; ") : "Ready." });
  const min = Number(state.settings.minPosts) || 0;
  if (!organic || !organic.checked) out.push({ id: "organic", label: "Organic posting has started (" + min + " or more posts in 14 days)", pass: min === 0, soft: true, detail: min === 0 ? "Check disabled." : "Not checked yet. Press Check organic posts." });
  else out.push({ id: "organic", label: "Organic posting has started (" + min + " or more posts in 14 days)", pass: organic.posts >= min, soft: true, detail: organic.posts + " Facebook and Instagram posts in the last " + organic.windowDays + " days" + (organic.by ? " (" + Object.entries(organic.by).map(([k, v]) => k + " " + v).join(", ") + ")" : "") + "." });
  const ap = state.approval;
  out.push({ id: "budget", label: "Monthly budget cap approved", pass: !!(ap && ap.ack && Number(ap.cap) > 0), mandatory: true, detail: ap && ap.ack ? "Cap AED " + ap.cap + " approved." : "Set the cap and tick the approval. This one cannot be skipped." });
  return out;
}

export const kpis = r => {
  const n = v => Number(v) || 0;
  const ctr = n(r.impressions) ? n(r.clicks) / n(r.impressions) * 100 : null;
  return { ctr, cpl: n(r.leads) ? n(r.spend) / n(r.leads) : null, cpd: n(r.demos) ? n(r.spend) / n(r.demos) : null, l2d: n(r.leads) ? n(r.demos) / n(r.leads) * 100 : null };
};

const SEV = { pause: 0, fix: 1, hold: 2, scale: 3, info: 4 };
export function evalRules(plan, state, rows) {
  const R = plan.rules[state.track];
  const assumed = !(Number(state.target.cpl) > 0);
  const target = assumed ? 600 : Number(state.target.cpl);
  const recs = [];
  const add = (level, row, msg, rule) => recs.push({ level, channel: row.channel, msg, rule });
  for (const r of rows) {
    const n = v => Number(v) || 0, k = kpis(r), ch = r.channel;
    const lab = (r.name ? r.name + " (" + ch + ")" : ch);
    if (state.track === "toptimepro") {
      if (n(r.days) && n(r.days) < R.holdDays) { add("hold", r, lab + ": only " + r.days + " days in. Change nothing unless it is broken (no spend, wrong links, no tracking).", "First 3 to 4 days of a new campaign"); continue; }
      if (n(r.leads) === 0 && n(r.spend) >= R.killMultiple * target) add("pause", r, lab + ": spent AED " + n(r.spend) + " (at least " + R.killMultiple + "x the AED " + target + " target) with no lead. Pause it and replace the creative.", "Spent 2 to 3 times target CPL with no lead");
      if (ch === "linkedin" && k.ctr != null && n(r.impressions) >= R.linkedinMinImpr && k.ctr < R.linkedinCtrFloor) add("fix", r, lab + ": CTR " + k.ctr.toFixed(2) + "% after " + r.impressions + " impressions. Change the image and the first line.", "LinkedIn CTR below about 0.3% after roughly 1,000 impressions");
      if (r.hook !== "" && r.hook != null && n(r.hook) > 0 && n(r.hook) < R.hookFloor) add("fix", r, lab + ": 3-second hook rate " + r.hook + "%. Rewrite only the first line and first image.", "Video hook rate below about 25%");
      if (n(r.leads) > 0 && n(r.gradeC) / n(r.leads) >= R.gradeCShare) add("fix", r, lab + ": " + Math.round(n(r.gradeC) / n(r.leads) * 100) + "% of leads are grade C. Tighten the audience (company size, industry) and add a qualifying question.", "Many leads but poor quality");
      else if (n(r.leads) > 0 && k.cpl <= target) add("scale", r, lab + ": CPL AED " + Math.round(k.cpl) + " is at or under the AED " + target + " target with good leads. Raise the budget by about " + R.scalePct + "% every " + R.scaleEvery + ".", "Cost per lead below target and leads are grade A or B");
      if (n(r.creativeWeeks) >= R.refreshWeeks) add("fix", r, lab + ": creative has run " + r.creativeWeeks + " weeks. Refresh images and hooks.", "Creative running 3 to 4 weeks");
    } else {
      const minSpend = (R.judgeSpend || {})[ch] || 150;
      if (n(r.days) < R.judgeDays && n(r.spend) < minSpend) { add("hold", r, lab + ": judge it only after " + R.judgeDays + " days or AED " + minSpend + " spent. Now: " + n(r.days) + " days, AED " + n(r.spend) + ".", "Judge an ad only after 7 days or AED 150 (Meta) / AED 300 (LinkedIn)"); continue; }
      const floor = (R.ctrFloor || {})[ch];
      if (floor != null && k.ctr != null && k.ctr < floor) add("pause", r, lab + ": CTR " + k.ctr.toFixed(2) + "% is below " + floor + "%. Kill it.", "Kill if CTR is below 0.8% (Meta) or 0.3% (LinkedIn)");
      if (k.cpl != null && k.cpl > R.killMultiple * target) add("pause", r, lab + ": CPL AED " + Math.round(k.cpl) + " is more than double the AED " + target + " target. Kill it.", "Kill if CPL is more than double target");
      else if (k.cpl != null && k.cpl <= target) add("scale", r, lab + ": CPL AED " + Math.round(k.cpl) + " is at or under target. Scale by " + R.scalePct + "% every " + R.scaleEvery + ".", "Scale 20% every 3 days while CPL stays at or below target");
      if (n(r.leads) >= R.qualAfterLeads && n(r.qualified) / n(r.leads) < R.qualMin) add("fix", r, lab + ": fewer than 1 in 4 leads qualified after " + r.leads + " leads. Change the audience, not the budget.", "Fewer than 1 in 4 leads qualified after 10 leads");
      if (n(r.sheetLeads) > 0 && n(r.leads) > 0 && Math.abs(n(r.leads) - n(r.sheetLeads)) / Math.max(n(r.leads), n(r.sheetLeads)) * 100 > R.disagreePct) add("pause", r, lab + ": the platform says " + r.leads + " leads, your sheet says " + r.sheetLeads + ". They disagree by more than " + R.disagreePct + "%. Pause everything until they match.", "Pause everything if the platform and lead sheet disagree by more than 20%");
      if (n(r.creativeWeeks) >= R.refreshWeeks && ch === "linkedin") add("fix", r, lab + ": refresh the LinkedIn creative (running " + r.creativeWeeks + " weeks).", "Refresh LinkedIn creative every 3 to 4 weeks");
    }
  }
  if (!recs.length) recs.push({ level: "info", channel: "", msg: rows.length ? "No rule fires for these numbers." : "Add a row to evaluate the decision rules.", rule: "" });
  recs.sort((a, b) => SEV[a.level] - SEV[b.level]);
  return { recs, assumed, target };
}

export function utmLink(base, source, medium, campaign, content) {
  const clean = v => String(v || "").toLowerCase().trim().replace(/\s+/g, "_").replace(/[^a-z0-9_\-]/g, "");
  let b = String(base || "").trim();
  if (!b) return "";
  if (!/^https?:\/\//i.test(b)) b = "https://" + b;
  const p = [["utm_source", source], ["utm_medium", medium], ["utm_campaign", campaign], ["utm_content", content]].filter(x => clean(x[1])).map(x => x[0] + "=" + clean(x[1]));
  return b + (p.length ? (b.includes("?") ? "&" : "?") + p.join("&") : "");
}

export function leadSheetCSV(state) {
  const cols = ["Date", "Name", "Company", "Phone", "Email", "Source", "Campaign", "Employees", "Industry", "Current attendance method", "Lead grade (A/B/C)", "Status (new, contacted, demo booked, demo done, proposal, won, lost)", "Cost of the lead (AED)"];
  if (state.track === "topsoft") cols.push("Qualified (Y/N)", "Demo (Y/N)", "Closed (Y/N)", "Value (AED)");
  return cols.map(c => '"' + c.replace(/"/g, '""') + '"').join(",") + "\n";
}

export function nextStep(plan, state) {
  return applicableSteps(plan, state).find(s => s.mode !== "gate" && !stepStatus(state, s.id)) || null;
}
