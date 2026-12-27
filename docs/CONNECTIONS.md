# Connect an account to ficx

Choose your company, then open Reports → Connected accounts (live). Select the platform. Resume setup in the same browser tab if you leave partway through. Progress stores the selected path and step only. The last step checks account settings or opens the provider's sign-in page. A saved connection alone does not confirm every permission.

## Connect an existing Facebook Page

1. Choose Facebook Page → Use an existing Page. Sign in on Facebook with the personal profile that manages the Page. Use the profile menu → See all profiles → select the Page.
2. Under Settings & privacy → Settings → Page setup → Page access, check your role. If the Page is missing, ask a person with full control for the necessary access and accept the invitation.
3. For a business-managed Page, select the right business in [Meta Business Suite](https://business.facebook.com/). Go to Settings → Accounts → Pages. Confirm that you and the Page belong to the intended portfolio. To manage a client's Page, request access from its owner. Avoid claiming it as your own.
4. If you need a new portfolio, use the business selector → Create a business portfolio. Enter the business name, your name and work email, then confirm the email. In Business settings → Accounts → Pages → Add, select the existing Page.
5. For Instagram, switch to Business or Creator, then use Page settings → Linked accounts → Instagram and approve linking the professional profile. See [Meta's Instagram API guide](https://www.postman.com/meta/instagram/documentation/6yqw8pt/instagram-api).
6. Choose Continue to Facebook. Review prior access, choose the intended assets and approve. On return check the account shown by Analyze now. For messages and lead forms also authorize Facebook, then choose Set up messages and leads. In Lead sources, Connect my Pages imports the Pages you shared. Review the list before syncing.
7. Ask the Meta app administrator to configure Page webhooks using the callback and verify token shown in ficx. Subscribe to the fields needed for leads, messages and comments. Send a test from an allowed account. Check the Meta activity log and Inbox.

## If Facebook refuses to open

An embedded sign-in can get blocked. The wizard sends authorization to the full browser window. In the installed app, use the system browser if prompted and select the same company.

If Facebook itself displays **Feature Unavailable**, a new Page will not resolve an app restriction. The ficx administrator should check the current app in [Meta for Developers](https://developers.facebook.com/apps/). The exact cause requires access to that app's dashboard.

- Choose Set up the developer app in the wizard. For a first integration, register at Meta for Developers, complete verification, create an app for the relevant business use case and associate the correct business. Reuse an existing app whenever possible.
- Check the domain, contact email, privacy policy, user data deletion details and any alerts. Review app roles for testing, publication, business verification and permission review for public access.
- In Facebook Login for Business settings enable web OAuth, add the exact callback URLs displayed by ficx and save. Create or select a configuration with the correct assets and approved permissions. Copy its configuration ID.
- In ficx Admin enter the public URL, matching Facebook app ID and secret, and login configuration IDs. Instagram uses the same Facebook app credentials and its own login configuration. Check settings, then authorize as the Page manager. Never put secrets in messages or screenshots.

## WhatsApp

Select WhatsApp Business and choose a test sender or a business number. Follow the wizard for the portfolio, Meta app, phone number ID, webhook and token. A [Meta phone number ID](https://www.postman.com/meta/whatsapp-business-platform/request/hrio0ah/get-phone-number-id) differs from the phone number and business account ID. Confirm the [app subscription](https://www.postman.com/meta/whatsapp-business-platform/request/c1ai24q/subscribe-to-your-waba). Test the incoming chat before enabling automation. See the [launch checklist](GO-LIVE.md) for server requirements.

## Other providers

The account owner authorizes an existing account. App administrators register the redirect URL shown in the wizard with the provider and save matching credentials in ficx Admin. Provider consoles and availability vary by account.

- [Google and YouTube](https://developers.google.com/identity/oauth2/web/guides/get-google-api-clientid), [TikTok](https://developers.tiktok.com/docs/en/login-kit-web), [LinkedIn](https://learn.microsoft.com/linkedin/consumer/integrations/self-serve/sign-in-with-linkedin-v2), [X](https://docs.x.com/fundamentals/authentication/oauth-2-0/user-access-token), [Pinterest](https://developers.pinterest.com/docs/getting-started/set-up-authentication-and-authorization/), [Threads](https://www.postman.com/meta/threads/documentation/dht3nzz/threads-api) and [Reddit](https://developers.reddit.com/docs/guides/faq) each have different permission and approval requirements.
- [Bluesky](https://bsky.app/settings/app-passwords) uses an app password. [Telegram](https://core.telegram.org/bots/features) uses a BotFather token and channel access. Enter these only in the protected connection fields.
