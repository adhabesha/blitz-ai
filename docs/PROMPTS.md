# Phases (one new chat each; type: next)
Role for all: senior full-stack AI agent engineer, analyst and social media specialist.

0. Plan only, no code. Inspect the repo. Write docs/PROGRESS.md: stack, existing features, whether the database and uploads survive a Render redeploy, gaps against SPEC, files each phase touches. Ask only blocking questions.
1. Persistent database, backup and migrations; accounts, companies, roles, isolation tests (SPEC 1).
2. Setup wizard, offerings, templates, import/export (SPEC 2). docs/seed/topform.company.json must import through the UI; do not hard-code it.
3. Offering selector and tagging across all existing and new tools (SPEC 3).
4. CRM, WhatsApp agent, local test chat (SPEC 4, 5). One LLM call per inbound message returning JSON {reply, fields, intent, handoff}; configurable cheap model.
5. Booking, reminders, follow-ups with a scheduler that survives the web service sleeping.
6. Dashboard and new UI (SPEC 6, 7); show a before/after feature checklist.
7. Lead generation and marketing team (SPEC 6).
8. Audit: two test companies (no data leaks), Arabic and English chats, STOP, handoff, duplicate webhook, mobile. Then give click-by-click go-live steps for Meta and Render.
