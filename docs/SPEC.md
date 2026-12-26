# ficx: multi-company growth platform + WhatsApp agent
Source of truth. reference.pdf (local only) shows flow logic; never copy its branding or wording.

## 0. Rules
- Build on the existing ficx app. Remove or rename no feature, route or data.
- NOTHING about any company or industry is hard-coded. Everything below is editable in the UI, stored per company.
- No fake numbers: live data or a clear DEMO label.
- Plain code for routing, scoring, scheduling, dedupe. LLM only to understand text and write.

## 1. Accounts and companies
- Email sign up/sign in (extend existing auth; hashed passwords, reset). A user owns or joins company workspaces; roles owner, admin, agent.
- Strict data isolation by company_id, with tests. Integration tokens encrypted at rest.

## 2. Company setup wizard (beginner friendly, resumable, editable later)
1 Company: name, MAIN website, country, timezone, languages, branches, contacts, brand voice.
2 Offerings: any number of products/services. Each: name, type, own URL (same or different domain), description, audience, areas, price notes, keywords, active flag.
   "Import from URL" drafts these from the site; the user approves before saving.
3 Social accounts (reuse Connected accounts). 4 WhatsApp number. 5 Knowledge base. 6 Questions, scoring, follow-up, templates. 7 Test chat.
- Industry templates are optional starting JSON (blank, IT services, real estate), freely editable. Export/import company setup as JSON (no secrets).

## 3. Offering awareness (everywhere)
- A selector: "Whole company" or one or more offerings, on ads, content, analysis, SEO, reports, dashboard and leads.
- AI prompts receive only the company profile plus the selected offering(s), and use that offering's URL, audience and keywords.
- Store offering_id on posts, campaigns, leads and analyses. Add UTM tags to links and a reference code to WhatsApp click-to-chat links so the source is known.

## 4. Agent flow
Capture -> Reply (<1 min) -> Qualify -> Score -> Meeting/visit/demo -> Follow-up
- Capture: WhatsApp, forms, click-to-chat, Meta lead ads, manual/CSV into one CRM (extend /crm), dedupe by phone per company.
- Identify the offering from the reference code or the message; if unclear, ask. External product sites/CRMs: provide a per-company lead webhook/API.
- First message says it is the company's AI assistant. Voice notes transcribed; images/PDFs read.
- One question at a time; skip known answers. Questions are configurable per offering. Defaults: need, location, size/scope, timeline, budget, decision maker.
- Editable score 0-100: fit 20, timeline 25, area 15, budget 15, decision maker 10, ready to meet 15. Hot 70+, warm 40-69, cold <40.
- Hot: alert sales, offer a slot, 3 reminders. Follow-up day 0,1,3,7,14; stop on reply, booking or opt-out.

## 5. WhatsApp safety
- Official Meta Cloud API; verify webhook signature; idempotent; spam/blocklist/rate limit first.
- Outside 24h: approved templates only, with opt-in. STOP = opt-out.
- Human handoff on request, complaint, low confidence or price negotiation; bot pauses.
- Unknown fact or price: never invent, hand off. Per-company message and token caps with alerts.

## 6. Modules
- Inbox + agent; memory = last 8 messages + lead fields; daily report.
- Dashboard: leads, qualified, appointments, sales, revenue, conversion, ROI, monthly growth, date and offering filters, AI insights.
- Lead generation: authorized sources only. Prospector may check public company pages for published work contacts, respecting crawl rules. No other scraping or cold WhatsApp. Outreach drafts need approval.
- Marketing team: researcher, strategist, copywriter, designer brief, video brief, ads strategist, analyst; one shared runner, on demand; shared calendar; approval before publishing or spending. Reuse publishing, Run Ads, Post Booster.

## 7. UI
White and charcoal, emerald accents, subtle gradients, rounded glass cards, light motion, mobile first, keep dark mode.
Nav: Home | Inbox | Leads | Agents | Content | Ads | Reports | Settings, with a company switcher. All existing tools stay reachable.
