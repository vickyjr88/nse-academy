# Behaviour-based re-engagement

Twice a day (10:00 and 16:00 Nairobi) the engine looks at what each member did, or stopped doing, and picks at most
one nudge for them. It complements the date-based lifecycle emails in `src/lifecycle` rather than replacing them.

**Nothing is sent** unless the admin switch (CMS > Marketing > Re-engagement) is on **and** the API server has
`REENGAGEMENT_SENDS_ENABLED=true`. Upgrade, referral and win-back nudges ("promotional") also need
`promotionalAllowed`, which should only be switched on once members have agreed to promotional messages.

## Signals

| Signal | Where it comes from |
|---|---|
| Last visit, active days | `User.lastActiveAt`, `User.lastLoginAt`, `ActivityDay` (existing) |
| Lessons | `LessonProgress` (existing; only completions are recorded) |
| Investor quiz, referrals, plan | `InvestorProfile`, `Referral`, `Subscription`, org licence (existing) |
| Checkout started | **new** `CheckoutAttempt`, written by `PaymentsService.initializeTransaction`; paid when a `ProcessedPayment` has the same reference |
| Refused at a paid feature | **new** `PaywallHit`, written by `TierGuard` and the premium-lesson check (one row per member, feature and Nairobi day) |
| Earlier nudges | **new** `NudgeSend` (one row per decision: sent, held back, failed) |

## Rules (`rules.ts`)

| Rule | Kind | Who | Cooldown |
|---|---|---|---|
| `checkout-abandoned` | promotional | Unpaid checkout 2-48 h old | 14 d |
| `paid-dormant` | learning | Paying member away 10+ days, plan not ending within 3 days | 21 d |
| `paywall-interest` | promotional | 2+ refusals at a feature above their plan in 7 days, no open checkout, no payment in 7 days | 21 d |
| `stalled-learner` | learning | Finished a lesson, none in 5-45 days, away 5+ days | 14 d |
| `new-not-activated` | learning | Joined 3-14 days ago, no quiz, no lesson, away 2+ days | once |
| `lapsed-7` / `-14` / `-30` | learning / promotional / promotional | Free member away 7-13 / 14-29 / 30-90 days, once per absence | |
| `power-user-referral` | promotional | Active 8+ of last 30 days, member 14+ days, no referrals | 60 d |

After `lapsed-30` the member is **sunset**: nothing more until they come back.

## Policy (`policy.ts`)

- One nudge every 3 days at most, two in any 7 days, none within 24 h of a lifecycle email.
- 08:00-20:00 Nairobi only.
- A stable share (default 10%) of members is held back: the decision is recorded as `holdout` and nothing is sent,
  so the admin report compares nudged and un-nudged members fairly.
- Opted-out members (`User.remindersOptedOutAt`) get nothing.

## Channels

- **Email** to confirmed addresses only, through Brevo (which applies the suppression list), with a one-click
  "stop tips and reminders" link and `List-Unsubscribe` headers.
- **App push** when the member switched notifications on in the Android app and Firebase is configured.
- **In-app bell** for paying members (the notifications API is Intermediary and above).

## Opt-out

`/reminders/unsubscribe?u=&t=` on the website (HMAC token, same secret as the digest link), `POST /public/reminders/unsubscribe`
for mail apps, and a switch in account settings (`GET/PUT /reminders`). The older lifecycle emails (Day 1/7/14,
renewal nudge, win-back, app prompt) and the referral nudge now carry the same link and skip opted-out members.

## Admin API (`/admin/reengagement`, admin key)

`GET /` switches and rules · `PUT /config` · `GET /segments` · `GET /overview?days=` · `GET /recent` ·
`POST /preview` (sends and saves nothing) · `GET /explain/:userId`

## Going live

1. Back up the database, deploy, let migration `47_reengagement` run.
2. In the admin, run **Preview** and read the list.
3. Switch on in the admin. The server switch `REENGAGEMENT_SENDS_ENABLED` defaults to true in docker-compose.yml since Dec 22, 2026;
   set it to false in the server's .env and redeploy to stop every nudge from the server side.
4. Turn on promotional nudges only after confirming members' consent to promotional messages.
