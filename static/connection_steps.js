// Each entry pairs account-owner instructions with the app administrator's setup.
export const providers={
 facebook:["Facebook Page","https://www.facebook.com/pages/","https://developers.facebook.com/apps/"],
 instagram:["Instagram","https://www.instagram.com/","https://developers.facebook.com/apps/"],
 whatsapp:["WhatsApp Business","https://business.facebook.com/","https://developers.facebook.com/apps/"],
 google:["Google and YouTube","https://studio.youtube.com/","https://console.cloud.google.com/auth/clients",
 "Sign in with the Google account that manages the channel or property. In YouTube Studio, use your avatar and Switch account to confirm the channel. For Analytics, check property access in Admin. In Search Console, select the verified site.",
 "In Google Cloud select or create the project. Enable YouTube Data API v3, YouTube Analytics API, Search Console API, Google Analytics Admin API and Google Analytics Data API. In Google Auth Platform complete Branding, Audience and Data Access. Add test users during testing.",
 "In Clients create a Web application. Add the exact authorized redirect URI below. Save the OAuth client ID and secret in ficx Admin under Google & YouTube. Complete verification for external access if required."],
 tiktok:["TikTok","https://www.tiktok.com/","https://developers.tiktok.com/apps/",
 "Open Profile and confirm the username. Switch accounts before authorizing. In testing, accept the sandbox invitation with this account.",
 "Open Manage apps, create or select an app, add Web and Login Kit. Enter the site, privacy and terms links. In Login Kit register the redirect URI.",
 "Request user.info.basic, user.info.profile and user.info.stats. Match the approved scopes in ficx. Add Content Posting API and video.upload or video.publish only for publishing. Submit for review and save the client key and secret."],
 x:["X","https://x.com/","https://developer.x.com/en/portal/dashboard",
 "Sign in to the intended handle. Check the account name on the authorization screen. Ask the administrator to verify API read access and costs before proceeding.",
 "Select the project and app, open User authentication settings and enable OAuth 2.0 for a web app. Enter the website and callback URL.",
 "Allow read access for tweet.read, users.read and offline.access. Save the OAuth 2.0 client ID and secret in ficx. Check usage pricing before granting access."],
 linkedin:["LinkedIn","https://www.linkedin.com/","https://www.linkedin.com/developers/apps",
 "Use your personal profile. For company access, open the Page under Manage and check that you can enter its admin view. Ask a super admin for access if needed.",
 "Create an app linked to the organization Page. Have a Page super admin verify it. Request Sign In with LinkedIn using OpenID Connect under Products.",
 "Under Auth add the authorized redirect URL. Save the client ID and secret in ficx. Profile access uses openid, profile and email. Organization analytics requires separate approved access."],
 pinterest:["Pinterest","https://www.pinterest.com/business/","https://developers.pinterest.com/apps/",
 "Sign in to the business account. Check the profile and boards you intend to share. Use Settings to switch to a business account if needed.",
 "Open My apps, create or select an app, describe the use case and add the privacy policy. Register the callback under Redirect URIs.",
 "Request user_accounts:read, pins:read and boards:read. Check the account is eligible for the current access level. Save the app ID and secret in ficx."],
 threads:["Threads","https://www.threads.com/","https://developers.facebook.com/apps/",
 "Open Threads and check the active profile. If the developer app is in testing, accept its tester invitation before signing in.",
 "In Meta for Developers select or create an app with the Threads API use case. Open Threads API settings and add the redirect callback URL.",
 "Enable threads_basic and threads_manage_insights. Copy the Threads app ID and secret into ficx. Complete review for users outside your test group."],
 reddit:["Reddit","https://www.reddit.com/","https://www.reddit.com/prefs/apps",
 "Sign in and check your Reddit username. Review permissions for identity, history and reading posts before approving.",
 "Confirm Reddit has approved this API use. In the application settings choose a web app and set its name, description and exact redirect URI.",
 "Use the web app client ID and secret in ficx. Confirm authorization for identity, history and read before testing."],
 bluesky:["Bluesky","https://bsky.app/settings/app-passwords",null,
 "Open Settings, Privacy and security, then App passwords. Create an app password named ficx and copy it while visible.",
 "Enter your handle and that app password. Keep your main password private. Revoke the app password from Bluesky if you stop using ficx."],
 telegram:["Telegram","https://t.me/BotFather",null,
 "Open the verified @BotFather chat, send /newbot and follow the prompts for a name and bot username. Copy the bot token privately.",
 "Open the intended channel or group, choose Manage, then Administrators and add the bot with only the required permissions. Enter its token and the public @channel username in ficx."]
};

const suite="https://business.facebook.com/",settings=suite+"settings/",apps="https://developers.facebook.com/apps/";
const step=(title,items,link,label)=>({title,items,link,label});
const portfolio=step("Choose a business portfolio",[
 "Open Meta Business Suite with the profile that manages the business. Use the business selector to look for an existing portfolio first.",
 "If the business has none, choose Create a business portfolio. Enter the business name, your name and work email. Submit and confirm the email.",
 "In Settings, check People and your assigned assets. If another business owns the asset, ask its admin to share access. Avoid creating a duplicate."
],suite,"Open Business Suite");
const developer=step("Register or open the Meta app",[
 "The person managing the integration opens Meta for Developers with their own Facebook profile. Select Get started if prompted, accept the terms and finish account and email verification.",
 "In My Apps, open the app already used by ficx. Only for a new integration, choose Create App, enter a name and contact email, choose the relevant business use case and associate the correct portfolio.",
 "Under App settings, Basic, enter the public domain, privacy policy and data deletion details. Use the ficx privacy page and the published deletion instructions for this installation. Save. Keep the App Secret private."
],apps,"Open Meta apps");
const review=step("Check app availability",[
 "If Facebook says Feature Unavailable, open the same app in Meta for Developers. Check alerts, required actions, restrictions and any outstanding data checks.",
 "For development, add the person under App roles and have them accept. For customers, check publication status, required business verification and App Review for the permissions requested.",
 "Confirm the app ID, configuration ID and callback all belong to this app. If Meta still blocks login, the app administrator must resolve the notice with Meta before retrying."
],apps,"Review Meta app");
export function stepsFor(id,admin,create,test){
 const [name,home,portal,owner,setup,keys]=providers[id];
 const meta=id==="facebook"||id==="instagram";
 if(id==="whatsapp")return [
  portfolio,developer,
  step(test?"Set up a test sender":"Add the business number",[
   "In your Meta app, add the WhatsApp use case or product. Open WhatsApp, API Setup and select the right WhatsApp Business Account.",
   test?"Select the test number under From. Under To, add your own phone with country code and verify it. Only approved test recipients can participate.":"Choose Add phone number, fill in the business profile and verify the number by SMS or voice. For an existing WhatsApp number, check eligibility for coexistence or migration with Meta before changing anything. Do not delete the existing account.",
   "Copy the Phone number ID under From. It differs from the displayed phone number and WhatsApp Business Account ID."
  ],apps,"Open API Setup in Meta"),
  step("Verify the webhook",[
   "Use the Meta app configured in ficx Admin under Facebook. In WhatsApp, Configuration, open Webhooks and choose Edit.",
   "Copy the callback URL and verify token below into the matching fields. Choose Verify and save. Under Manage, subscribe to messages.",
   "Confirm the app is subscribed to the intended WhatsApp Business Account. If verification fails, check the public address and token. The app secret must match for message signatures."
  ],apps,"Open Meta apps"),
  step(test?"Get a test token":"Create a system user token",test?[
   "In WhatsApp API Setup, generate a temporary token for this test account. Copy it privately. Replace it before it expires."
  ]:[
   "In Business settings select Users, System users, then Add or choose an authorized user. Assign the Meta app and WhatsApp account under Assign assets.",
   "Choose Generate new token, the same app and an allowed expiry. Select whatsapp_business_management and whatsapp_business_messaging. Copy the token privately and plan its renewal."
  ],test?apps:settings+"system-users","Open token settings"),
  step("Connect and test in ficx",["Confirm the selected company. Enter the Phone number ID and token, then connect. Check the displayed number.","Send a message from your own allowed phone to the sender. Check Inbox for the incoming chat. Saving a token alone does not verify delivery."])
 ];
 if(admin&&meta)return [portfolio,developer,
  step("Configure business login",[
   "In the app, add or open Facebook Login for Business. Under Settings enable web OAuth login and save the exact Valid OAuth Redirect URI below. Register both callbacks if connecting Facebook and Instagram.",
   "Open Configurations, create or select a configuration and choose the assets and permissions needed for this account. For Page reports include pages_show_list, pages_read_engagement and read_insights. For Instagram include instagram_basic and instagram_manage_insights.",
   "For lead capture and inbox features request only the relevant approved permissions, including leads_retrieval, pages_manage_metadata and pages_messaging. For Instagram messaging include instagram_manage_messages.",
   "Copy the configuration ID. For Instagram use the configuration for Instagram API with Facebook Login that grants access to the linked professional account."
  ],apps,"Open Meta apps"),review];
 if(admin&&portal)return [step("Prepare the developer app",[setup],portal,"Open developer console"),step("Configure permissions and callback",[keys],portal,"Open developer console")];
 if(meta){
  const steps=[step(create?"Create a Facebook Page":"Find the existing Page",create?[
   "Sign in with your Facebook profile. In Pages choose Create new Page, enter the business name, category and bio, then Create Page.",
   "Add contact details and check that you can switch into the Page."
  ]:[
   "Use the Facebook profile that manages the Page. Open your profile picture, select See all profiles and switch into the Page.",
   "Open Settings & privacy, Settings, Page setup, then Page access. If the Page is missing or you lack access, ask someone with full control to grant the needed permissions and accept the invitation.",
   "You can use an existing Page without creating another developer app. The ficx app administrator handles developer setup."
  ],providers.facebook[1],"Open Facebook Pages")];
  if(create)steps.push(portfolio);
  steps.push(step("Check business access",[
   "If the Page belongs to a portfolio, select it in Business settings. Under Accounts, Pages, select the Page and check your assigned permissions.",
   "To add an owned Page choose Add, Add an existing Facebook Page and enter its name or URL. If a client owns it, request access and wait for approval.",
   "If you already manage the Page directly, continue. Use the portfolio guide only if needed."
  ],settings,"Open Business settings"));
  if(id==="instagram")steps.push(step("Link a professional Instagram account",[
   "In Instagram open Profile, menu, Account type and tools. If personal, switch to a professional account and choose Business or Creator.",
   "Switch into the Facebook Page, then Settings, Linked accounts, Instagram, Connect account. Sign in to the correct Instagram profile and approve the link.",
   "Confirm both names. This ficx connection uses Facebook Login, so you will sign in through Facebook."
  ],home,"Open Instagram"));
  steps.push(step("Choose the right assets",[
   "Authorize with the Facebook profile you checked. If available, use Edit access or Edit previous settings to change earlier selections.",
   "Choose the intended business and Page"+(id==="instagram"?" and its linked Instagram profile":"")+". Review the requested access and save. Only share assets intended for this workspace.",
   "After returning, check Connected accounts. For lead forms and messages, open Lead sources, choose Connect my Pages and review the listed Pages before syncing forms."
  ]));
  return steps;
 }
 return [step("Prepare "+name,[owner],home,"Open "+name),step("Check access",[portal?"Confirm the correct profile, review the permissions on the provider screen, then return to ficx. If access is refused, check account roles and the administrator setup.":setup])];
}
export const portfolioStep=portfolio;
