// Pure logic for Post Booster (no DOM). Unit tested in Node.
// Honest by design: nothing here predicts virality. It scores craft, schedules the follow-through,
// and judges results against YOUR OWN recent posts.

export const PLATFORMS = {
  instagram: { label: "Instagram", short: true, vertical: true, tags: [3, 5], hookChars: 125 },
  facebook: { label: "Facebook", short: false, vertical: false, tags: [0, 3], hookChars: 125 },
  tiktok: { label: "TikTok", short: true, vertical: true, tags: [3, 5], hookChars: 100 },
  youtube: { label: "YouTube", short: false, vertical: false, tags: [0, 3], hookChars: 100 },
  linkedin: { label: "LinkedIn", short: false, vertical: false, tags: [0, 5], hookChars: 140 },
};
export const GOALS = { comments: "Comments", saves: "Saves", shares: "Shares", leads: "Leads (WhatsApp or form)", follows: "Followers" };

const CTA = /(comment|save|share|send|dm\b|message|whatsapp|book|download|follow|reply|tag |tell us|let us know|click|link in|sign up|register|try)/i;

export function countHashtags(text) { return (String(text || "").match(/(^|\s)#[\p{L}\p{N}_]+/gu) || []).length; }

export function scoreDraft(d) {
  const P = PLATFORMS[d.platform] || PLATFORMS.instagram, v = d.format === "video", items = [];
  const hook = String(d.hook || "").trim(), cap = String(d.caption || "");
  const add = (id, label, weight, pass, fix) => items.push({ id, label, weight, pass: !!pass, fix });
  add("hook", "The first line stands on its own and is short", 15, hook.length >= 8 && hook.length <= P.hookChars, "Rewrite the first line so it works alone in under " + P.hookChars + " characters. State the result or the problem, not the company name. Only about " + P.hookChars + " characters show before people must tap to read more.");
  add("cta", "One clear thing you want people to do", 10, d.goal && (CTA.test(cap) || CTA.test(hook) || /\?/.test(cap + hook)), "Ask for ONE action that matches your goal (" + (GOALS[d.goal] || "pick a goal") + "): a question to answer, 'save this for later', 'send this to your HR manager', or 'message us on WhatsApp'.");
  const h = countHashtags(cap), [lo, hi] = P.tags;
  add("tags", "Hashtags are few and relevant (" + lo + " to " + hi + ")", 5, h >= lo && h <= hi, "Use " + lo + " to " + hi + " specific hashtags. Long lists of generic tags look like spam. You have " + h + ".");
  add("idea", "The post makes one point only", 10, d.checks && d.checks.oneIdea, "Cut it down to one idea. If you have three points, make three posts.");
  add("proof", "It shows something real (screen, number, customer, before and after)", 5, d.checks && d.checks.proof, "Add a real screenshot, a real number, or an approved customer result. Do not invent figures or use a client name without written permission.");
  add("reply", "Someone will reply to every comment in the first hour", 15, d.checks && d.checks.replyReady, "Name the person who will be online for the first hour after posting and will reply to every comment.");
  add("cover", "The cover or first frame is readable on a phone", 5, d.checks && d.checks.cover, "Use large text (5 words or fewer) on a plain background, and check it on a phone.");
  if (v) {
    add("three", "The first 3 seconds show the point", 10, d.checks && d.checks.firstThree, "Open on the result or the problem, not a logo or an intro. Cut the first 2 seconds if you can.");
    add("subs", "Subtitles are on the video", 10, d.checks && d.checks.subtitles, "Add burned-in subtitles. Most people watch with the sound off.");
    const sec = Number(d.seconds) || 0;
    add("len", "Length keeps people to the end" + (P.short ? " (under 45 seconds)" : " (under 3 minutes)"), 5, sec > 0 && sec <= (P.short ? 45 : 180), "Shorter videos are easier to watch to the end. Trim the slow parts.");
    if (P.vertical) add("vert", "Vertical 9:16 format", 5, d.checks && d.checks.vertical, "Export it vertical (9:16) so it fills the screen.");
  }
  const max = items.reduce((a, i) => a + i.weight, 0), got = items.filter(i => i.pass).reduce((a, i) => a + i.weight, 0);
  return { score: max ? Math.round(got / max * 100) : 0, items, fixes: items.filter(i => !i.pass) };
}

const TIPS = {
  youtube: "In YouTube Studio open Analytics and look at impressions click-through rate and average view duration. If the click-through rate is low, change the thumbnail and title.",
  instagram: "In Instagram Insights look at reach, watch time or retention, shares and saves. Shares and saves matter more than likes.",
  tiktok: "In TikTok analytics look at average watch time and the share of people who watched to the end.",
  facebook: "In Meta Business Suite look at reach, reactions, comments and shares.",
  linkedin: "In LinkedIn analytics look at impressions, reactions, comments and profile views.",
};

export function buildSchedule(publishAt, platform) {
  const P = PLATFORMS[platform] || PLATFORMS.instagram, tip = TIPS[platform] || "";
  const S = [
    [-1440, "prep", "Prepare the launch", "Write the first comment (a question or a useful link). Make the cover. List 3 to 5 colleagues or customers who genuinely care about the topic and will see it. List the company WhatsApp groups and communities where it is relevant to share. Real people only: do not buy likes or join engagement pods, platforms penalise that."],
    [0, "post", "Publish at the planned time", "Publish, then add the first comment straight away" + (platform === "linkedin" ? "." : " and pin it where the platform allows.")],
    [5, "amplify", "Share it where your people are", "Send the link to the company WhatsApp groups and communities where it is relevant, post it to your Stories or Status, and ask staff to share it on their own pages only if they want to. Ask people to comment with their honest view."],
    [15, "engage", "Golden hour: reply to every comment", "Reply to every comment within minutes. Ask a follow-up question in your reply so the conversation continues. Do not delete or edit the post."],
    [60, "check", "Checkpoint 1 (1 hour)", "Record the numbers. Nothing to change yet; just keep replying. " + tip],
    [180, "engage", "Reply round", "Reply to new comments. If people ask a question, answer it fully. If a comment brings up a good point, pin it or answer it in a Story."],
    [1440, "check", "Checkpoint 2 (24 hours): get the verdict", "Record the numbers and read the verdict. " + tip],
    [2880, "followup", "Day 2: act on the verdict", "If it is working: reply to the best comments with short videos or Stories, and share it again in a new way. If it is not: do not delete it. Prepare a new first line and cover for a fresh post later."],
    [4320, "check", "Checkpoint 3 (3 days) and repurpose", "Record the numbers. Turn the post into another format: a carousel from the points, a LinkedIn text version, a short vertical cut, a WhatsApp Status."],
    [5760, "followup", "Day 5: follow-up post", "Make a part 2: answer the top question from the comments, or show what happened since. If this post is clearly above your normal results, consider a small paid test inside your approved budget (Run Ads has the gate and cap)."],
    [10080, "review", "Checkpoint 4 (7 days): final review", "Record the final numbers. Write down what you will repeat: the hook style, the format, the length, the posting time. Add the winners to your templates."],
  ];
  return S.map(([off, kind, title, detail], i) => ({ id: "s" + i, offsetMin: off, kind, title, detail, at: new Date(new Date(publishAt).getTime() + off * 60000).toISOString() }));
}

const pad = n => String(n).padStart(2, "0");
const local = d => d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) + "T" + pad(d.getHours()) + pad(d.getMinutes()) + "00";
const esc = s => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
export function toICS(title, sched, uidBase) {
  const L = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Blitz AI//Post Booster//EN", "CALSCALE:GREGORIAN"];
  sched.forEach((s, i) => {
    const d = new Date(s.at);
    L.push("BEGIN:VEVENT", "UID:" + uidBase + "-" + i + "@blitz", "DTSTAMP:" + new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, ""), "DTSTART:" + local(d), "DURATION:PT15M",
      "SUMMARY:" + esc("Boost: " + s.title + " (" + title + ")"), "DESCRIPTION:" + esc(s.detail), "BEGIN:VALARM", "TRIGGER:-PT10M", "ACTION:DISPLAY", "DESCRIPTION:" + esc(s.title), "END:VALARM", "END:VEVENT");
  });
  L.push("END:VCALENDAR");
  return L.join("\r\n") + "\r\n";
}

const med = a => { const s = a.filter(x => Number.isFinite(x)).sort((x, y) => x - y); if (!s.length) return null; const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
export const interactions = m => (Number(m.likes) || 0) + (Number(m.comments) || 0) + (Number(m.shares) || 0) + (Number(m.saves) || 0);

// Median of your own recent posts on the same platform (excluding the post being judged).
export function baselineFrom(posts, platform, excludeId, n = 15) {
  const ps = posts.filter(p => p.platform === platform && p.id !== excludeId).sort((a, b) => b.when.localeCompare(a.when)).slice(0, n);
  if (ps.length < 3) return null;
  const views = ps.map(p => p.views).filter(v => v > 0);
  return { n: ps.length, interactions: med(ps.map(p => (p.likes || 0) + (p.comments || 0) + (p.shares || 0))), views: views.length >= 3 ? med(views) : null };
}

export function verdict(metrics, baseline, th) {
  th = Object.assign({ breakout: 2, low: 0.5 }, th || {});
  const inter = interactions(metrics), views = Number(metrics.views) || 0;
  if (!baseline || (!baseline.interactions && !baseline.views)) return { level: "nodata", ratio: null, basis: null, detail: "Not enough of your own past posts to compare with. Type what a normal post gets, or post a few more.", actions: ["Judge by direction: is the second number bigger than the first? Keep replying either way."] };
  let ratio, basis;
  if (baseline.views && views) { ratio = views / baseline.views; basis = "views"; } else if (baseline.interactions && inter) { ratio = inter / baseline.interactions; basis = "interactions"; } else return { level: "nodata", ratio: null, basis: null, detail: "Enter the numbers from the platform to get a verdict.", actions: [] };
  const r = Math.round(ratio * 10) / 10, vs = r + "x your recent median " + basis;
  if (ratio >= th.breakout) return { level: "breakout", ratio: r, basis, detail: "Breaking out: " + vs + ".", actions: ["Reply to every comment and turn the best questions into short videos or Stories today.", "Share it again in new places (company groups, staff pages) and pin it.", "Make a follow-up post within 2 to 3 days while attention is high.", "Consider a small paid test inside your approved budget; keep the winning hook and cover unchanged."] };
  if (ratio >= 1) return { level: "on_track", ratio: r, basis, detail: "On track: " + vs + ".", actions: ["Keep replying for 48 hours.", "Repurpose it into another format on day 3.", "Note what worked: the hook, the format, the time."] };
  if (ratio >= th.low) return { level: "below", ratio: r, basis, detail: "Below normal: " + vs + ".", actions: ["Do not delete it.", "Test whether the first line or the cover is the problem: if people saw it but did not react, rewrite the hook; if few people saw it, change the topic or time.", "Re-post a new version with a different first line and cover after at least 3 days."] };
  return { level: "weak", ratio: r, basis, detail: "Weak: " + vs + ".", actions: ["Do not boost it with money.", "Keep the post up, reply to any comments, and post a different hook on the same topic after 3 days.", "Compare it with your best recent post: what is different about the first line, format and posting time?"] };
}
