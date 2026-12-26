# Launch ficx on Render with WhatsApp

Start with a test Firebase project, a Meta test sender and phones you control. Use the same Meta app for all connected numbers on this deployment. The server checks incoming messages against one app secret.

## 1. Prepare the accounts

1. In [Firebase Console](https://console.firebase.google.com/), select the project. For a new project, open **Build → Firestore Database → Create database** and create the default database in production mode. Under **Authentication → Sign-in method**, enable **Email/Password**.
2. Open **Project settings → General → Your apps**. Select or register the web app. Keep its project ID, API key and auth domain handy. Under **Service accounts**, use an authorized Firebase Admin credential. Keep private keys in secure storage.
3. For an existing installation, complete the [backup and credential checks](FIRESTORE.md) before deployment. Keep its project, credentials and encryption settings unchanged. Adding a new key to an installation that used the credentials as its key can make saved connections unreadable.
4. Open [Meta Apps](https://developers.facebook.com/apps/) → **Create App** or select the existing app. Choose the WhatsApp use case, select the business portfolio and complete setup. Open **WhatsApp → API Setup** (sometimes under **Use cases → Customize**). Select the test sender, add your test recipient under **To**, and verify it. Record the **Phone number ID** and **WhatsApp Business Account ID** separately.
5. Open **App settings → Basic**. Retrieve the app ID and app secret for the next step. Never paste credentials into Git, chat, screenshots or the AI knowledge base.

## 2. Deploy the web service

1. Open [Render](https://dashboard.render.com/) → the existing **blitz-ai** web service → **Settings**. For a new installation choose **New → Web Service**, connect the Git provider and select this repository. Avoid creating a second production service against the same data.
2. Choose the reviewed branch (`ficx-agent-setup` for this audit). Use the folder containing `go.mod` as the root. Select **Go**, build command `go build -o app .`, start command `./app`, health check `/healthz`. Choose an always-on instance for customer traffic. A [free service can sleep](https://render.com/docs/free), delaying replies.
3. In **Environment → Add Environment Variable**, enter these values. Keep any existing integrations. Saved ficx Admin settings override matching environment values.

| Name | Value |
| --- | --- |
| `FIREBASE_CREDENTIALS` | Entire service account JSON as a single environment value |
| `FIREBASE_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_AUTH_DOMAIN` | Corresponding Firebase web app settings |
| `STATE_SECRET` | For a new install, generate a long random secret in a password manager and keep a recovery copy |
| `ADMIN_EMAILS` | Comma-separated administrator email addresses |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Provider key and a model available to that account |
| `FACEBOOK_APP_ID`, `FACEBOOK_APP_SECRET` | Values from the same Meta app |
| `META_WEBHOOK_VERIFY_TOKEN` | A separate random verification value stored securely |
| `BASE_URL` | Public HTTPS origin without a trailing slash. Set this after deployment if Render assigns the address |

4. Click **Create Web Service** or **Save and deploy**. Under **Events**, check the deployed commit and wait for **Live**. Open the public URL followed by `/healthz` and check for HTTP 200. In Firebase **Authentication → Settings → Authorized domains**, add the public hostname. Sign in with the admin email and create or select the test company. [Render web service guide](https://render.com/docs/web-services)

## 3. Connect each company

1. In ficx, select the company → **Chats → AI auto-reply setup → Connect WhatsApp**. Copy **Callback URL** and **Verify token**. Confirm the URL ends in `/api/crm/meta/webhook` on your public domain.
2. In the same Meta app open **WhatsApp → Configuration → Webhooks → Edit**. Paste both values, click **Verify and save**, then **Manage** and subscribe to **messages** for the WhatsApp Business Account. If verification fails, check the public URL, service health and verify token.
3. In [Business Settings](https://business.facebook.com/settings/system-users) select the portfolio → **Users → System users → Add**. Select the system user → **Assign assets** and grant access to the app and intended WhatsApp account. Click **Generate new token**, select that app, choose the permitted expiry and grant `whatsapp_business_management` and `whatsapp_business_messaging`. Store the token securely and schedule renewal before expiry. [Meta Cloud API permissions](https://www.postman.com/meta/whatsapp-business-platform/documentation/wlk6lh4/whatsapp-cloud-api)
4. Confirm the app is subscribed to the business account. In [Graph API Explorer](https://developers.facebook.com/tools/explorer/) select the app and a supported version. Use an authorized management token in the access token field. Run **GET** on `/<WhatsApp Business Account ID>/subscribed_apps`. If the app is absent, select **POST** on that same path → **Submit**, then repeat **GET** and check the app ID. [Meta account subscription](https://www.postman.com/meta/whatsapp-business-platform/request/c1ai24q/subscribe-to-your-waba)
5. In ficx **Lead sources → WhatsApp**, enter the **Phone number ID** and system user token. Click **Connect number** and check the displayed number. Assign each phone number ID to one company only. Connecting it again can change where messages go.
6. In **Chats → AI auto-reply setup**, review the company facts, active offerings and questions. Save, run **Try it** in both languages, then enable replies for the test company. If verification worked but no messages appear, check the account subscription and phone ID. For signature rejections check the app secret in both Render and ficx Admin.

## 4. Enable reminders once

1. In **WhatsApp Manager → Message templates**, create and submit templates without variables. After approval, save their exact names, language codes and UTC slots in [Questions and follow-up](CHAT.md#appointments).
2. In Render, check for **ficx-appointments** first. If missing, select **New → Cron Job** and choose the same repository, branch, root, Go runtime and build command. Enter `./app appointments` and schedule `*/5 * * * *`. Match the web service's Firebase credentials, project, encryption settings and any `WA_DAILY_MESSAGES` and `WA_DAILY_TOKENS` overrides.
3. Review the [cron cost and schedule](https://render.com/docs/cronjobs) before creating the job. Check **Runs** for a successful exit. **Trigger Run** processes real due messages, so use it only with controlled test data during rehearsal.

## 5. Decide whether to launch

- Using two test senders assigned to different companies, contact both from the same recipient phone. Ask for a demo in English and send “أريد عرضا” to the second. Confirm one introduction per chat, the right business name, separate leads and no shared history. Check from a company-restricted account on a phone too.
- Send “أريد موظف” and another message. Confirm the chat switches to a human and the bot stays silent. Click **Resume automation** after review. Send **START**, test a booking with **BOOK**, then send **STOP**. Confirm further messages and scheduled reminders stop for that company. Check the other company still works.
- Before taking customer traffic, register and verify the real number in Meta, complete any required business verification, billing and app review, then publish the app or switch to **Live** as prompted. Repeat section 3 with the production IDs and repeat the checks with consenting staff. Confirm approved templates, delivery and response time before advertising the number.
- If routing or consent fails, disable AI replies for the affected company, suspend the appointment job and investigate before resuming. For a deployment regression use **Render → Events → last known good deploy → Rollback** only after checking credential compatibility in [Firestore operations](FIRESTORE.md).
