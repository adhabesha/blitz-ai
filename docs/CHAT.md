# CRM chat settings

## Appointments

1. Choose a company and open Chats → AI auto-reply setup → Questions and follow-up. Enter available starts in UTC, one per line, like `2030-05-21 14:30`. Allow enough time between appointments. Each start can be booked once per company.
2. Enter a Meta-approved template name and language such as `visit_reminder en_US` for each series you want. Use templates without variables. Click **Save appointment settings**. These settings stay separate from imported profiles. Enable AI replies and connect the company's WhatsApp number.
3. Deploy the separate **ficx-appointments** cron service from render.yaml. Check the cost before enabling it. Match the web service's Firebase credentials, project, STATE_SECRET and WhatsApp limits. Leave optional values blank if unset on the web service. The job runs `./app appointments` every five minutes against Firestore, even when the web service sleeps.

Sales sees alerts in the Chats list. Hot WhatsApp leads can reply BOOK or حجز to confirm the offered time. Removing a time prevents new reservations. It leaves existing bookings intact.

Scheduled messages require START consent. Follow-ups run once per company and contact at 2 hours and on days 1, 3, 7 and 14 after qualification. A reply ends the series. Booking replaces it with reminders 24 hours, 2 hours and 15 minutes before the appointment, skipping times already past. STOP cancels both. Blocked contacts and chats on human handoff receive no scheduled messages.

After downtime only the latest due step runs. The job claims each step before sending to prevent duplicate sends. An interrupted or failed send can therefore be missed. Check Chats for failed sends and Render for job failures.

## Chat controls

In Chats, open AI auto-reply setup. Save active offerings, their questions and the business facts the team has reviewed. Use Try it for a multi-turn simulation. This sends the test conversation to the configured model without contacting a customer or saving a lead. Use New chat after a handoff.

- Text uses the first configured AI provider. Set CRM_AI_PROVIDER and CRM_AI_MODEL together to choose a low-cost model. The agent makes one request without retries. Images, PDFs and voice without STT_URL use GEMINI_API_KEY and GEMINI_MODEL. Attachments must be smaller than 10 MiB. Check Chats for failures.
- Daily limits reset at midnight UTC. WA_DAILY_MESSAGES defaults to 1000 send attempts and WA_DAILY_TOKENS to 2000000 estimated tokens, counted separately for each company across its WhatsApp numbers. Reservations count prompt bytes plus 4096 for output and 65536 for attachments. These estimates differ from provider billing. A limit warning appears in Chats. Review the conversation and resume automation when ready.
- In a WhatsApp chat, type /block or /unblock to manage that phone for the company. STOP opts out across all its numbers. START records opt-in. After 24 hours, use /template greeting en_US with the name and language of a Meta-approved template without variables. Meta checks approval at send time.
- A request for a person, a complaint, negotiation or an uncertain answer pauses automation. Choose Resume automation after the team has finished. Manual replies also pause WhatsApp automation.
- Edit the scoring rules using fit=20 timeline=25 area=15 budget=15 decision=10 meeting=15. Only confirmed criteria count. The maximum is 100. Warm starts at 40 and hot starts at 70.
- Copy new company-specific links from Lead sources. Existing workspace links still work until you rotate the workspace key. Rotation invalidates all existing forms and webhook links in that workspace.
