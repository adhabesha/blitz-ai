# ficx design brief

ficx manages social media and acquires leads for any company, across industries. Redesign the experience throughout the app. A reskin or menu rename is insufficient. Preserve every feature, route and existing record. Use free tools, no paid services, deployment or merge to main.

## Design system

Aim for a premium, calm, Apple-like feel with self-hosted Inter, one icon set and shared components. Delete conflicting legacy CSS. Use subtle gradients, short smooth transitions and respect reduced motion.

| Token | Light | Dark |
| --- | --- | --- |
| Base | #F2F5F7 | #0F1115 |
| Text | #16181D | #F4F5F7 |
| Secondary | #5B616E | #A4ABB8 |
| Border | #E4E7EC | #2A2F38 |
| Primary | #047857 | #34D399 with dark button text |
| Glass | rgba(255,255,255,0.62) | rgba(24,27,33,0.60) |
| Glass border | 1px solid rgba(255,255,255,0.75) | 1px solid rgba(255,255,255,0.10) |
| Solid fallback | #FFFFFF | #181B21 |

Use #D1FAE5 as the light soft accent. The frosted glass update supersedes the original #F6F7F9 light background, opaque card colors, limited glass placement and 10/16px radii.

- Place static soft, blurred emerald, teal and pale blue shapes behind the interface.
- Frost cards, sidebar, top bar, bottom tabs, pop-ups and sheets. Use both `backdrop-filter` and `-webkit-backdrop-filter` with `blur(20px) saturate(160%)`. Add `0 8px 32px rgba(15,23,42,0.10)` and a thin top highlight.
- Use 0.85 opacity surfaces under tables, forms and chat text. Maintain at least 4.5:1 text contrast. Blur containers once, never nested elements or individual rows of long lists. Use solid surfaces without blur support or with reduced transparency.
- Only use 12, 14, 16, 20, 24 and 32px text. Body is 14px on desktop and 16px on phones. Inputs use 16px.
- Only use 4, 8, 12, 16, 24 and 32px spacing. Buttons and inputs are 44px high. Radius is 24px for cards, 28px for pop-ups and sheets, 14px for inputs. Buttons and tabs are fully rounded.

## Dashboard and mobile

Show total leads, qualified leads, appointments, sales, revenue, conversion, marketing ROI and monthly growth. Provide date and offering filters, interactive charts and AI insights with next actions. Use real data or clearly label demo data.

Find and fix desktop layout opening on phones. Provide app navigation with Home, Inbox, Create, Leads and More bottom tabs. Use one column, cards in place of tables, bottom sheets and safe areas. Prevent sideways scrolling.

## Approval stages

Stop after each stage for approval.

1. Design system, navigation and dashboard. Run locally. Show light and dark screenshots on desktop and at 390px.
2. Redesign all remaining screens.
3. Make an installable PWA and Android APK with free tools such as Capacitor and GitHub Actions. Specify the APK server address and any remaining deployment work.

## Stage 2 review

The screenshots show local Chrome sessions with simulated accounts and example records. No posts, messages or payments were sent.

| Screen | Desktop | Phone at 390px |
| --- | --- | --- |
| Homepage | [Light](screens/landing-1280.png) | [Dark](screens/landing-390.png) |
| Sign in | [Light](screens/login-1280.png) | [Dark](screens/login-390.png) |
| Leads | [Board](screens/leads-1280.png) | [List](screens/leads-390.png) and [record](screens/record-390.png) |
| Inbox | [Conversation](screens/inbox-1280.png) | [Search](screens/inbox-390.png) |
| Publishing | [Compose and schedule](screens/publish-1280.png) | [Compose](screens/publish-390.png) |

Company lead pages retain the company's selected colors, type style and layout. The local checks covered common desktop and mobile flows. Live accounts, packaged desktop builds and physical devices were outside these checks.
