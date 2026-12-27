import {connectionWizard} from "/static/connections.js";
// Beginner setup guides for connecting accounts (Google, Meta, WhatsApp, LinkedIn, TikTok).
// Shown as a guide button on the Connected Google and Connected social tabs, and inside Run Ads.
const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const add = (p, ...k) => { for (const x of k) if (x) p.appendChild(x); return p; };
let data = null, ov = null, cur = null, apiFn = null;
const KEY = "blitz_setup_v1";
const GROUPS = { google: "Google (YouTube, Analytics, Business Profile, Ads)", meta: "Facebook, Instagram and Meta ads", other: "WhatsApp, LinkedIn and TikTok" };

function prog() { try { return JSON.parse(localStorage.getItem(KEY) || "{}"); } catch (e) { return {}; } }
function setProg(id, i, on) { const p = prog(); const s = new Set((p[id] || {}).done || []); on ? s.add(i) : s.delete(i); p[id] = { done: [...s] }; try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }
const doneOf = id => new Set((prog()[id] || {}).done || []);

export async function loadGuides() {
  if (data) return data;
  data = await (await fetch("/runads/guides.json", { cache: "no-cache" })).json();
  if (!data.guides.find(g => g.id === "youtube-ads")) {
    data.guides.push({
      id: "youtube-ads", title: "YouTube ad campaign",
      short: "Build In-Feed and Shorts video campaigns with verified video, billing and tracking.",
      group: "google", who: "A verified YouTube channel, Google Ads account, company card and a 9:16 or 16:9 video.",
      time: "35 minutes",
      steps: [
        {t:"Verify the YouTube channel", do:["Open YouTube Studio and confirm the business channel is verified.","Upload or record a 9:16 Short and a 16:9 demo video.","Do not use copyrighted music or reused campaign footage."],links:[{l:"YouTube Studio",u:"https://studio.youtube.com"}],why:"YouTube ads need a channel and advertiser-safe, owned media.",see:"The channel is verified and the videos are public or unlisted.",stuck:"Finish phone verification before creating the campaign."},
        {t:"Prepare conversion tracking", do:["In Google Ads create one primary conversion for a demo, lead or qualified WhatsApp response.","Install the tag through Google Tag Manager.","Submit a test conversion and confirm Tag Manager Preview fires."],links:[{l:"Google Ads",u:"https://ads.google.com"},{l:"Google Tag Manager",u:"https://tagmanager.google.com"}],why:"A video campaign should optimize for a real enquiry, not likes.",see:"The conversion has recent test activity.",stuck:"Do not launch if the test does not reach Google Ads."},
        {t:"Create the campaign paused", do:["In Google Ads choose Create campaign, then Expert mode.","Choose Video, the demand-gen or a single-video in-stream objective that matches the result, and New campaign.","Set the country, language, bidding and budget.","Use separate ad groups for 9:16 Shorts and 16:9 in-stream formats.","Paste the HTTPS destination and add an approved ad name."],links:[{l:"Create a YouTube ad",u:"https://ads.google.com"}],why:"A separate campaign and budget per format keeps data clean.",see:"The campaign is created as paused or draft, not running.",stuck:"If guided mode appears, choose Skip guided setup or Expert mode."},
        {t:"Review creative and compliance", do:["Upload each video, verify the thumbnail and end card.","Check audio, captions, first 5-second hook and a clear CTA.","Remove sensitive, misleading or unsupported claims.","Preview on mobile and desktop."],links:[{l:"YouTube advertiser policies",u:"https://support.google.com/youtube/answer/6162278"}],why:"YouTube rejects some claims and short hooks lose attention.",see:"Creative preview, destination and CTA are correct.",stuck:"Fix policy warnings before setting the campaign live."},
        {t:"Review and launch", do:["Confirm the monthly cap and daily budget.","Ask a second approver to review audience, bid, videos and destination.","Use the platform control to activate only after approval.","Record the campaign ID and spend in ficx tracking."],links:[],why:"No ad spend is taken by the setup wizard automatically.",see:"The campaign status changes from paused to active only after your approval.",stuck:"Keep it paused if tracking or the destination is not proven."}
      ],
      ready:["google"], connect:{type:"google"}
    });
  }
  return data;
}
export const guideFor = reqId => (data && data.guideFor && data.guideFor[reqId]) || null;

export async function getApi() {
  if (apiFn) return apiFn;
  if (globalThis.__RUNADS_API) return (apiFn = globalThis.__RUNADS_API);
  try { const m = await import("/static/ui.js"); if (m.api) return (apiFn = m.api); } catch (e) {}
  const { getAuth } = await import("https://www.gstatic.com/firebasejs/10.14.1/firebase-auth.js");
  const a = getAuth();
  return (apiFn = async (m, p, b) => {
    const tok = await a.currentUser.getIdToken();
    const r = await fetch(p, { method: m, headers: { Authorization: "Bearer " + tok, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined });
    if (!r.ok) throw new Error(await r.text());
    return r.json();
  });
}
async function connect(c, msgEl) {
  try {
    const api = await getApi();
    connectionWizard(c.type==="google"?"google":c.provider,{api});
  } catch (e) { msgEl.textContent=e.message; }
}
const btn = (label, cls, fn) => { const b = $("button", "ra-b " + (cls || ""), label); b.onclick = fn; return b; };
const link = l => { const a = $("a", "ra-b", l.l + " ↗"); a.href = l.u; a.target = "_blank"; a.rel = "noopener"; return a; };

function ensure() {
  if (ov) return;
  ov = $("div", "su-ov"); ov.id = "su-ov"; ov.hidden = true; document.body.appendChild(ov);
}
const channels={"google-account":"google","facebook-page":"facebook",instagram:"instagram","whatsapp-business":"whatsapp",linkedin:"linkedin",tiktok:"tiktok",youtube:"google"};
export async function openSetup(id) {
  const channel=channels[id];
  if(channel){connectionWizard(channel,{api:await getApi()});return}
  return openReference(id);
}
async function openReference(id) {
  await loadGuides(); ensure();
  const g = id && data.guides.find(x => x.id === id);
  if (g) { const d = doneOf(g.id); let i = 0; while (i < g.steps.length - 1 && d.has(i)) i++; cur = { id: g.id, i }; } else cur = null;
  ov.hidden = false; render();
}
function close() { ov.hidden = true; }

function picker(w) {
  add(w, $("h2", null, "Account setup guides"));
  add(w, $("p", "ra-mut", "New to this? Pick an account and follow the steps one at a time. Each step says what to click, where to go and what you should see. Your progress is saved in this browser."));
  Object.entries(GROUPS).forEach(([k, lab]) => {
    const gs = data.guides.filter(g => g.group === k); if (!gs.length) return;
    add(w, $("h3", null, lab)); const grid = $("div", "su-g");
    gs.forEach(g => { const n = doneOf(g.id).size, c = $("div"); add(c, $("h4", null, g.title), $("div", "ra-mut", g.short), $("div", "ra-mut", "Time: " + g.time), $("div", "ra-mut", "You need: " + g.who));
      if(channels[g.id])add(c,btn("Connection wizard","pri",()=>openSetup(g.id)));
      const b = btn(n ? "Continue (" + n + "/" + g.steps.length + ")" : "Start", "pri", () => openReference(g.id)); b.style.marginTop = "8px"; add(c, b); add(grid, c); });
    add(w, grid);
  });
}
function wizard(w, g) {
  const d = doneOf(g.id), s = g.steps[cur.i];
  add(w, btn("← All guides", "", () => { cur = null; render(); }));
  add(w, $("h2", null, g.title));
  add(w, $("p", "ra-mut", "You need: " + g.who + "  ·  Time: " + g.time));
  const dots = $("div", "su-dots");
  g.steps.forEach((_, i) => { const x = $("i", (d.has(i) ? "done " : "") + (i === cur.i ? "cur" : ""), d.has(i) ? "✓" : String(i + 1)); x.onclick = () => { cur.i = i; render(); }; dots.appendChild(x); });
  add(w, dots);
  const card = $("div", "ra-card");
  add(card, $("div", "ra-mut", "Step " + (cur.i + 1) + " of " + g.steps.length), $("h3", null, s.t));
  if (s.why) add(card, $("p", "ra-mut", s.why));
  const ol = $("ol", "su-do"); s.do.forEach(x => add(ol, $("li", null, x))); add(card, ol);
  if (s.links.length) { const lk = $("div", "ra-btns"); s.links.forEach(l => add(lk, link(l))); add(card, lk); }
  if (s.see) add(card, $("div", "su-see", "You should see: " + s.see));
  if (s.stuck) add(card, $("div", "su-stuck", "If it is not working: " + s.stuck));
  const msg = $("p", "ra-mut");
  const last = cur.i === g.steps.length - 1, bar = $("div", "ra-btns"); bar.style.marginTop = "12px";
  if (cur.i > 0) add(bar, btn("Back", "", () => { cur.i--; render(); }));
  if (last && g.connect && /Connect it to Blitz|Connect/.test(s.t)) add(bar, btn("Connect now", "pri", () => connect(g.connect, msg)));
  add(bar, btn(last ? "Done ✓ Finish" : "I did this ✓ Next", last && g.connect ? "" : "pri", () => { setProg(g.id, cur.i, true); if (last) { cur = null; } else cur.i++; render(); }));
  if (!last) add(bar, btn("Skip", "", () => { cur.i++; render(); }));
  if (d.has(cur.i)) add(bar, btn("Mark not done", "", () => { setProg(g.id, cur.i, false); render(); }));
  add(card, bar, msg); add(w, card);
}
function render() {
  const keep = ov.scrollTop, w = $("div", "su-wrap");
  const top = $("div", "ra-top"); add(top, $("div", "ra-mut", "ficx setup guides")); top.firstChild.style.flex = "1"; add(top, btn("Close", "", close)); add(w, top);
  const g = cur && data.guides.find(x => x.id === cur.id);
  if (g) wizard(w, g); else picker(w);
  ov.innerHTML = ""; ov.appendChild(w); ov.scrollTop = g ? 0 : keep;
}

// Adds a "Setup guide" box to the Connected Google and Connected social tabs.
export async function mountPanels() {
  try { await loadGuides(); } catch (e) { return; }
  const defs = [["f-google", ["google"], "Connected Google"], ["f-socialc", ["meta", "other"], "Connected social"]];
  defs.forEach(([pid, groups, name]) => {
    const p = document.getElementById(pid); if (!p || p.querySelector("[data-su]")) return;
    const box = $("div", "su-panel wide"); box.dataset.su = "1";
    add(box, $("b", null, "Connection wizard"));
    add(box, $("div", "ra-mut", "Choose a platform below or open its card for guided setup."));
    const bar = $("div", "ra-btns");
    data.guides.filter(g => groups.includes(g.group)).forEach(g => add(bar,btn(g.title,"",()=>openSetup(g.id))));
    if(pid==="f-socialc")for(const [id,label] of [["x","X"],["pinterest","Pinterest"],["threads","Threads"],["reddit","Reddit"],["bluesky","Bluesky"],["telegram","Telegram"]]){
      add(bar,btn(label,"",async()=>connectionWizard(id,{api:await getApi()})));
    }
    add(bar, btn("All setup guides", "pri", () => openSetup()));
    add(box, bar); p.insertBefore(box, p.firstChild);
  });
}
