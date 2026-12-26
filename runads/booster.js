// Post Booster: a pre-publish check, a 7-day follow-through plan, and honest checkpoint verdicts.
import * as B from "./booster-logic.js";
import { getApi } from "./setup.js";

const $ = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
const add = (p, ...k) => { for (const x of k) if (x) p.appendChild(x); return p; };
const btn = (label, cls, fn) => { const b = $("button", "ra-b " + (cls || ""), label); b.onclick = fn; return b; };
const KEY = "blitz_booster_v1";
let ov = null, store = null, view = { name: "home" }, posts = null, postNotes = [], err = "";

function load() { if (store) return store; try { store = JSON.parse(localStorage.getItem(KEY) || "null"); } catch (e) {} if (!store || !store.boosts) store = { boosts: [], th: { breakout: 2, low: 0.5 } }; return store; }
function save() { try { localStorage.setItem(KEY, JSON.stringify(store)); } catch (e) { err = "This browser would not save your boosts."; } }
const uid = () => "b" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const fmt = iso => new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const localInput = d => { const p = n => String(n).padStart(2, "0"); return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate()) + "T" + p(d.getHours()) + ":" + p(d.getMinutes()); };
const field = (label, input, hint) => { const d = $("div"); add(d, $("label", "ra-mut", label), input); if (hint) add(d, $("div", "ra-mut", hint)); return d; };
const sel = (obj, val) => { const s = $("select", "ra-in"); Object.entries(obj).forEach(([k, v]) => { const o = $("option", null, typeof v === "string" ? v : v.label); o.value = k; s.appendChild(o); }); s.value = val; return s; };
const num = v => { const i = $("input", "ra-in"); i.type = "number"; i.min = "0"; i.value = v == null ? "" : v; return i; };

async function loadPosts(force) {
  if (posts && !force) return;
  try { const r = await (await getApi())("GET", "/api/runads/posts"); posts = (r.posts || []).map(p => ({ platform: p.platform, id: p.id, text: p.text, url: p.url, when: p.when, likes: p.likes, comments: p.comments, shares: p.shares, views: p.views })); postNotes = r.notes || []; }
  catch (e) { posts = []; postNotes = ["Could not read your posts: " + e.message]; }
  render();
}

// ---------- home ----------
function home(w) {
  const S = load();
  add(w, $("h2", null, "Post Booster"));
  add(w, $("div", "ra-stop", "Nobody can guarantee a post goes viral: platform algorithms are not public, and anyone who promises it is guessing. This tool does what is in your control: it checks the post before you publish, gives you a 7-day plan so the first hours are not wasted, and judges the result against your own recent posts so you learn what works."));
  add(w, btn("New boost", "pri", () => { view = { name: "new" }; render(); }));
  if (!S.boosts.length) add(w, $("p", "ra-mut", "No boosts yet."));
  S.boosts.slice().reverse().forEach(b => {
    const c = $("div", "ra-card"), sch = B.buildSchedule(b.publishAt, b.platform), nxt = sch.find(s => !b.done[s.id]);
    add(c, $("b", null, b.title), $("div", "ra-mut", B.PLATFORMS[b.platform].label + " · publish " + fmt(b.publishAt) + " · craft score " + b.score + "/100"));
    add(c, $("div", null, nxt ? "Next: " + nxt.title + " (" + fmt(nxt.at) + ")" : "All steps done."));
    const bar = $("div", "ra-btns"); bar.style.marginTop = "8px"; add(bar, btn("Open", "pri", () => { view = { name: "detail", id: b.id }; render(); loadPosts(); }));
    add(bar, btn("Delete", "", () => { if (confirm("Delete this boost?")) { S.boosts = S.boosts.filter(x => x.id !== b.id); save(); render(); } })); add(c, bar); add(w, c);
  });
}

// ---------- new boost ----------
function draftForm(w) {
  const d = view.draft || (view.draft = { title: "", platform: "instagram", format: "video", hook: "", caption: "", goal: "comments", seconds: 30, checks: {}, publishAt: localInput(new Date(Date.now() + 24 * 3600e3 - (Date.now() % 3600e3) + 3600e3 * 0)) });
  add(w, btn("← Back", "", () => { view = { name: "home" }; render(); }));
  add(w, $("h2", null, "New boost: check the post before you publish"));
  const g = $("div", "ra-grid"), I = {};
  I.title = $("input", "ra-in"); I.title.value = d.title; I.title.placeholder = "Short name, e.g. Visa expiry carousel";
  I.platform = sel(B.PLATFORMS, d.platform); I.format = sel({ video: "Video (Reel, Short, TikTok)", image: "Single image", carousel: "Carousel or document", text: "Text only" }, d.format);
  I.goal = sel(B.GOALS, d.goal); I.seconds = num(d.seconds); I.hook = $("input", "ra-in"); I.hook.value = d.hook; I.hook.placeholder = "The first line people will see";
  I.caption = $("textarea", "ra-in"); I.caption.rows = 5; I.caption.value = d.caption;
  add(g, field("Name", I.title), field("Platform", I.platform), field("Format", I.format), field("Main goal", I.goal), field("Video length (seconds)", I.seconds));
  add(w, g, field("First line (the hook)", I.hook), field("Full caption with hashtags", I.caption));
  const box = $("div", "ra-card"), CH = [["oneIdea", "The post makes one point only"], ["proof", "It shows something real (screen, number, approved customer)"], ["cover", "The cover or first frame is readable on a phone"], ["replyReady", "A named person will reply to every comment in the first hour"], ["firstThree", "Video: the first 3 seconds show the point"], ["subtitles", "Video: subtitles are on"], ["vertical", "Video: vertical 9:16"]];
  add(box, $("b", null, "Tick what is true"));
  CH.forEach(([k, l]) => { const lab = $("label"); lab.style.display = "block"; const c = $("input"); c.type = "checkbox"; c.checked = !!d.checks[k]; c.onchange = () => { d.checks[k] = c.checked; refresh(); }; add(lab, c, document.createTextNode(" " + l)); add(box, lab); });
  add(w, box);
  const res = $("div", "ra-card"); add(w, res);
  const when = $("input", "ra-in"); when.type = "datetime-local"; when.value = d.publishAt;
  const refresh = () => {
    Object.assign(d, { title: I.title.value, platform: I.platform.value, format: I.format.value, goal: I.goal.value, seconds: I.seconds.value, hook: I.hook.value, caption: I.caption.value, publishAt: when.value });
    const s = B.scoreDraft(d); res.innerHTML = "";
    add(res, $("div", "pb-score", s.score + " / 100"), $("div", "ra-mut", "Craft score. This measures how well the post is built. It does not predict views."));
    if (!s.fixes.length) add(res, $("p", null, "Nothing to fix. Publish it."));
    s.fixes.forEach(f => add(res, $("div", "ra-rec fix", f.label + ": " + f.fix)));
    d._score = s.score;
  };
  [I.title, I.platform, I.format, I.goal, I.seconds, I.hook, I.caption, when].forEach(i => { i.oninput = refresh; i.onchange = refresh; });
  refresh();
  add(w, field("Planned publish time", when, "Pick when you will publish. If you have Blitz analytics, use the time your audience is most active; otherwise try evenings or lunchtime and compare."));
  const go = btn("Make my 7-day plan", "pri", () => {
    refresh();
    if (!d.title.trim()) { err = "Give it a short name."; render(); return; }
    if (!when.value) { err = "Pick the publish time."; render(); return; }
    const b = { id: uid(), title: d.title.trim(), platform: d.platform, format: d.format, hook: d.hook, caption: d.caption, goal: d.goal, seconds: d.seconds, checks: d.checks, score: d._score, publishAt: new Date(when.value).toISOString(), done: {}, metrics: {}, linked: null, manual: null };
    load().boosts.push(b); save(); err = ""; view = { name: "detail", id: b.id }; render(); loadPosts();
  }); go.style.marginTop = "12px"; add(w, go);
}

// ---------- detail ----------
const CPS = [["h1", "Checkpoint 1: 1 hour"], ["d1", "Checkpoint 2: 24 hours"], ["d3", "Checkpoint 3: 3 days"], ["d7", "Checkpoint 4: 7 days"]];
function detail(w, b) {
  const S = load(), sch = B.buildSchedule(b.publishAt, b.platform), now = Date.now();
  add(w, btn("← All boosts", "", () => { view = { name: "home" }; render(); }));
  add(w, $("h2", null, b.title));
  add(w, $("div", "ra-mut", B.PLATFORMS[b.platform].label + " · publish " + fmt(b.publishAt) + " · craft score " + b.score + "/100"));
  const bar = $("div", "ra-btns"); bar.style.margin = "10px 0";
  add(bar, btn("Add to my calendar (.ics)", "pri", () => { const blob = new Blob([B.toICS(b.title, sch, b.id)], { type: "text/calendar" }); const a = $("a"); a.href = URL.createObjectURL(blob); a.download = "boost-" + b.title.replace(/[^a-z0-9]+/gi, "-").toLowerCase() + ".ics"; a.click(); }));
  add(bar, btn("Copy plan as text", "", () => { const t = sch.map(s => fmt(s.at) + " - " + s.title + "\n" + s.detail).join("\n\n"); navigator.clipboard && navigator.clipboard.writeText(t); }));
  add(bar, btn("Open Publish to all", "", () => { const n = document.querySelector('.bz-nav[data-kind="publish"]'); if (n) n.click(); })); add(w, bar);

  const tl = $("div", "pb-tl"); let marked = false;
  sch.forEach(s => { const isDone = !!b.done[s.id], isNow = !isDone && !marked && new Date(s.at).getTime() >= now - 3600e3; if (isNow) marked = true;
    const r = $("div", (isDone ? "done " : "") + (isNow ? "now" : "")), lab = $("label"), c = $("input"); c.type = "checkbox"; c.checked = isDone; c.onchange = () => { b.done[s.id] = c.checked; save(); render(); };
    add(lab, c, document.createTextNode(" " + s.title)); lab.style.fontWeight = "700"; add(r, lab, $("div", "ra-mut", fmt(s.at)), $("div", null, s.detail)); add(tl, r); });
  add(w, $("h3", null, "Your 7-day plan")); add(w, tl);

  // numbers and verdict
  add(w, $("h3", null, "Numbers and verdicts"));
  const card = $("div", "ra-card");
  add(card, $("p", "ra-mut", "Blitz judges the post against the median of your own recent posts on the same platform. Facebook, Instagram and TikTok numbers can be pulled from your connected accounts; for YouTube and LinkedIn type them in."));
  if (!posts) add(card, $("p", "ra-mut", "Loading your recent posts…"));
  else {
    const mine = posts.filter(p => p.platform === b.platform), s2 = $("select", "ra-in"); const o0 = $("option", null, mine.length ? "Choose the published post…" : "No posts found for this platform (type numbers by hand)"); o0.value = ""; s2.appendChild(o0);
    mine.forEach(p => { const o = $("option", null, new Date(p.when).toLocaleDateString() + " · " + (p.text || p.id).slice(0, 60)); o.value = p.id; s2.appendChild(o); }); s2.value = b.linked || "";
    s2.onchange = () => { b.linked = s2.value || null; save(); render(); }; add(card, field("Which published post is this?", s2));
    if (postNotes.length) add(card, $("div", "ra-mut", postNotes.join(" · ")));
    add(card, btn("Refresh my posts", "", () => loadPosts(true)));
  }
  const base = posts && B.baselineFrom(posts, b.platform, b.linked) || (b.manual && (b.manual.views || b.manual.interactions) ? { n: 0, views: Number(b.manual.views) || null, interactions: Number(b.manual.interactions) || null } : null);
  add(card, $("p", "ra-mut", base ? "Your normal on " + B.PLATFORMS[b.platform].label + ": median " + (base.views ? Math.round(base.views).toLocaleString() + " views" : "") + (base.views && base.interactions ? " and " : "") + (base.interactions ? Math.round(base.interactions).toLocaleString() + " likes+comments+shares" : "") + (base.n ? " over your last " + base.n + " posts." : " (typed by you).") : "No baseline yet: fewer than 3 past posts found. Type what a normal post gets:"));
  if (!base || !base.n) { const mv = num(b.manual && b.manual.views), mi = num(b.manual && b.manual.interactions); const g = $("div", "ra-grid"); add(g, field("Normal views per post", mv), field("Normal likes+comments+shares", mi)); mv.onchange = mi.onchange = () => { b.manual = { views: mv.value, interactions: mi.value }; save(); render(); }; add(card, g); }
  CPS.forEach(([k, lab]) => {
    const m = b.metrics[k] || (b.metrics[k] = {}), box = $("div", "pb-v"); add(box, $("b", null, lab));
    const g = $("div", "ra-grid"), inp = {}; [["views", "Views / impressions"], ["likes", "Likes"], ["comments", "Comments"], ["shares", "Shares"], ["saves", "Saves"]].forEach(([f, l]) => { inp[f] = num(m[f]); inp[f].onchange = () => { m[f] = inp[f].value === "" ? undefined : Number(inp[f].value); save(); render(); }; add(g, field(l, inp[f])); }); add(box, g);
    const lp = b.linked && posts && posts.find(p => p.id === b.linked);
    if (lp) add(box, btn("Pull latest from " + B.PLATFORMS[b.platform].label, "", () => { Object.assign(m, { views: lp.views || undefined, likes: lp.likes, comments: lp.comments, shares: lp.shares }); save(); render(); }));
    if (k !== "h1" && (m.views || B.interactions(m))) { const v = B.verdict(m, base, S.th); const vb = $("div", "pb-v " + v.level); vb.style.marginTop = "8px"; add(vb, $("b", null, v.detail)); if (v.actions.length) { const u = $("ul", "ra-ul"); v.actions.forEach(a => add(u, $("li", null, a))); add(vb, u); } add(box, vb); }
    else if (k === "h1") add(box, $("div", "ra-mut", "No verdict at 1 hour: it is too early. Just reply to comments and record the numbers."));
    add(card, box);
  });
  add(card, $("div", "ra-mut", "Verdict levels use your recent median: " + S.th.breakout + "x or more is a breakout, below " + S.th.low + "x is weak. These are Blitz defaults, not platform rules."));
  add(w, card);
}

function render() {
  if (!ov || ov.hidden) return;
  const keep = ov.scrollTop, w = $("div", "ra-wrap"), top = $("div", "ra-top"); add(top, $("div", "ra-mut", "Blitz")); top.firstChild.style.flex = "1"; add(top, btn("Close", "", close)); add(w, top);
  if (err) add(w, $("div", "ra-stop", err));
  const S = load();
  if (view.name === "new") draftForm(w); else if (view.name === "detail" && S.boosts.find(x => x.id === view.id)) detail(w, S.boosts.find(x => x.id === view.id)); else home(w);
  ov.innerHTML = ""; ov.appendChild(w); ov.scrollTop = view.name === "home" ? keep : keep;
}
let prevOn = [];
function place() { const side = document.querySelector(".bz-side"); ov.style.left = "0"; ov.style.top = "0"; if (!side) return; const r = side.getBoundingClientRect(); if (window.innerWidth > 900) ov.style.left = Math.max(0, r.right) + "px"; else ov.style.top = Math.max(0, r.bottom) + "px"; }
function open() { ov.hidden = false; place(); { const cur = [...document.querySelectorAll(".bz-nav.on")].filter(n => n.id !== "ra-nav" && n.id !== "pb-nav"); if (cur.length) window.__bzPrev = cur; prevOn = window.__bzPrev || []; prevOn.forEach(n => n.classList.remove("on")); } const me = document.getElementById("pb-nav"); if (me) me.classList.add("on"); err = ""; render(); }
function close() { ov.hidden = true; const me = document.getElementById("pb-nav"); if (me) me.classList.remove("on"); prevOn.forEach(n => n.classList.add("on")); prevOn = []; }
export function mountBooster() {
  if (document.getElementById("pb-ov")) return;
  ov = $("div", "pb-ov"); ov.id = "pb-ov"; ov.hidden = true; document.body.appendChild(ov);
  const side = document.querySelector(".bz-side");
  const b = $("button", side ? "bz-nav" : "ra-b pri ra-fab", "Post Booster"); b.id = "pb-nav"; b.dataset.kind = "postbooster"; if (!side) b.style.right = "130px"; b.onclick = e => { e.stopPropagation(); ov.hidden ? open() : close(); };
  if (side) { const adm = document.getElementById("admin-link"); adm ? side.insertBefore(b, adm) : side.appendChild(b); } else document.body.appendChild(b);
  document.addEventListener("click", e => { const n = e.target.closest && e.target.closest(".bz-nav"); if (n && n.id !== "pb-nav" && ov && !ov.hidden) { ov.hidden = true; b.classList.remove("on"); prevOn = []; } }, true);
  window.addEventListener("resize", () => { if (!ov.hidden) place(); });
}
