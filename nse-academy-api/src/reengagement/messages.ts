// What each nudge says. Pure: given the rule's facts and the member, it returns the email, the push and the in-app text.
// Plain, specific and honest: no invented numbers, no fake deadlines, and every promotional email names how to stop it.
import { escapeHtml } from '../brevo/email-template';
import { FEATURE_TIER_LABEL, MemberSnapshot, RuleMatch, Tier } from './rules';

export interface FeatureInfo {
  label: string;
  path: string;
}

/** Paid features a member can be refused, as the tier guard names them (the first part of the API path). */
export const PAID_FEATURES: Record<string, FeatureInfo> = {
  journal: { label: 'the trade journal', path: '/dashboard/journal' },
  alerts: { label: 'price alerts', path: '/dashboard/alerts' },
  allocation: { label: 'portfolio targets and rebalancing', path: '/dashboard/stocks' },
  'model-portfolios': { label: 'the model portfolios', path: '/model-portfolios' },
  advisor: { label: 'the AI stock advisor', path: '/dashboard/advisor' },
  'portfolio-watch': { label: 'Portfolio Watch', path: '/dashboard/stocks' },
  community: { label: "the members' community", path: '/dashboard' },
};

export function featureInfo(feature: string): FeatureInfo {
  if (feature.startsWith('lesson:')) return { label: 'a members-only lesson', path: '/dashboard/learn' };
  return PAID_FEATURES[feature] ?? { label: 'a paid feature', path: '/dashboard/billing' };
}

const PLAN_PITCH: Record<Exclude<Tier, 'free'>, string> = {
  intermediary: 'full courses, the trade journal with broker-fee tracking, price alerts and dividend tracking',
  premium: "everything in Intermediary plus the Investor's Guide academy, the AI stock advisor and daily Portfolio Watch",
};

export interface NudgeMessage {
  subject: string;
  heading: string;
  paragraphs: string[];
  button: { label: string; path: string };
  push: { title: string; body: string };
  /** Where a tap on the push lands in the Android app (its own screen names, not website paths). */
  appRoute: string;
}

const first = (name: string) => (name || '').trim().split(/\s+/)[0] || 'there';

/** The Android app's screen for a website path. The app ignores a route it does not allow and simply opens. */
export function appRouteFor(path: string): string {
  if (path.startsWith('/dashboard/billing')) return '/profile/plan';
  if (path === '/investor-profiler') return '/tools/profiler';
  if (path.startsWith('/dashboard/alerts')) return '/tools/alerts';
  if (path.startsWith('/dashboard/journal') || path === '/dashboard' || path.startsWith('/dashboard/stocks')) return '/tools/portfolio';
  if (path.startsWith('/dashboard/learn')) return '/learn';
  return '/home';
}

export function composeNudge(match: RuleMatch, m: MemberSnapshot): NudgeMessage {
  const msg = composeBody(match, m);
  return { ...msg, appRoute: appRouteFor(msg.button.path) };
}

function composeBody(match: RuleMatch, m: MemberSnapshot): Omit<NudgeMessage, 'appRoute'> {
  const name = first(m.name);
  const f = match.facts;
  switch (match.rule) {
    case 'checkout-abandoned': {
      const plan = FEATURE_TIER_LABEL[(f.plan as Tier) ?? 'intermediary'];
      return {
        subject: `Your ${plan} upgrade did not go through`,
        heading: `Your ${plan} upgrade is not finished, ${name}`,
        paragraphs: [
          `You started paying for ${plan} but the payment did not complete, so nothing was charged and your account is unchanged.`,
          'If something went wrong at the payment step, you can try again from your billing page, by M-Pesa or card. If you changed your mind, there is nothing to do.',
        ],
        button: { label: `Finish ${plan}`, path: '/dashboard/billing' },
        push: { title: `Finish your ${plan} upgrade`, body: 'Your payment did not complete. Nothing was charged; you can try again from Billing.' },
      };
    }
    case 'paywall-interest': {
      const info = featureInfo(String(f.feature ?? ''));
      const tier = (f.requiredTier as Exclude<Tier, 'free'>) ?? 'intermediary';
      const plan = FEATURE_TIER_LABEL[tier];
      return {
        subject: `${capital(info.label)} comes with ${plan}`,
        heading: `You tried ${info.label}, ${name}`,
        paragraphs: [
          `You opened ${info.label} a couple of times this week. It is part of the ${plan} plan, which includes ${PLAN_PITCH[tier]}.`,
          'You can pay monthly by M-Pesa or card, and a longer plan costs less per month.',
        ],
        button: { label: `See ${plan}`, path: '/dashboard/billing' },
        push: { title: `${capital(info.label)} is in ${plan}`, body: `You tried it this week. See what ${plan} includes.` },
      };
    }
    case 'paid-dormant': {
      const tier = (f.tier as Exclude<Tier, 'free'>) ?? 'intermediary';
      const plan = FEATURE_TIER_LABEL[tier];
      return {
        subject: `What your ${plan} plan can do for you this week`,
        heading: `Your ${plan} tools are ready, ${name}`,
        paragraphs: [
          `We have not seen you for a little while, so here is a reminder of what your ${plan} plan includes: ${PLAN_PITCH[tier]}.`,
          'A quick place to start: add your latest trades to the journal, or set a price alert on a stock you are watching.',
        ],
        button: { label: 'Open my dashboard', path: '/dashboard' },
        push: { title: `Your ${plan} tools are waiting`, body: 'Add your latest trades or set a price alert on a stock you watch.' },
      };
    }
    case 'stalled-learner': {
      const done = Number(f.completedLessons ?? 0);
      return {
        subject: 'Pick up your next NSE lesson',
        heading: `Ready for the next lesson, ${name}?`,
        paragraphs: [
          `You have finished ${done} lesson${done === 1 ? '' : 's'} so far. Your next one is a few minutes away, and it picks up where you stopped.`,
        ],
        button: { label: 'Continue learning', path: '/dashboard/learn' },
        push: { title: 'Your next lesson is ready', body: `You have finished ${done} so far. Pick up where you stopped.` },
      };
    }
    case 'new-not-activated':
      return {
        subject: 'Find out what kind of investor you are (3 minutes)',
        heading: `Start with your investor profile, ${name}`,
        paragraphs: [
          'The quickest way to get value from NSE Academy is the investor profile quiz. It takes about 3 minutes and matches you to a learning path for your goals and risk.',
        ],
        button: { label: 'Take the quiz', path: '/investor-profiler' },
        push: { title: 'Take the 3-minute investor quiz', body: 'It matches you to a learning path for your goals.' },
      };
    case 'lapsed-7':
      return {
        subject: 'This week on the NSE',
        heading: `Catch up on the market, ${name}`,
        paragraphs: [
          'The daily market report sums up how the NSE closed, the biggest movers and what changed, in a two-minute read.',
          Number(f.completedLessons ?? 0) > 0 ? 'Your lessons are where you left them whenever you want to continue.' : 'The first three course modules are free whenever you want to start.',
        ],
        button: { label: 'Read the market report', path: '/market-report' },
        push: { title: 'This week on the NSE', body: 'How the market closed and the biggest movers, in two minutes.' },
      };
    case 'lapsed-14':
      return f.hasInvestorProfile
        ? {
            subject: 'Your learning path is still waiting',
            heading: `Your learning path is still there, ${name}`,
            paragraphs: ['Your investor profile picked a learning path for you. The next step on it takes a few minutes.'],
            button: { label: 'See my learning path', path: '/dashboard/learn' },
            push: { title: 'Your learning path is waiting', body: 'The next step takes a few minutes.' },
          }
        : {
            subject: 'A 3-minute start on NSE investing',
            heading: `A quick restart, ${name}`,
            paragraphs: ['If investing on the NSE is still on your list, the investor profile quiz is the quickest place to restart. It takes about 3 minutes.'],
            button: { label: 'Take the quiz', path: '/investor-profiler' },
            push: { title: 'A 3-minute restart', body: 'Take the investor quiz and get a learning path.' },
          };
    case 'lapsed-30':
      return {
        subject: 'Should we keep sending you NSE Academy tips?',
        heading: `Still interested, ${name}?`,
        paragraphs: [
          'It has been about a month since your last visit. We will stop sending tips and reminders after this one unless you come back.',
          'Your account and anything you saved stay as they are. If you would rather not hear from us, the link at the bottom of this email stops these reminders at once.',
        ],
        button: { label: 'Take me back to NSE Academy', path: '/dashboard' },
        push: { title: 'Still interested in NSE investing?', body: 'This is our last reminder unless you come back.' },
      };
    case 'power-user-referral':
      return {
        subject: 'Give a friend a free month of NSE Academy',
        heading: `Know someone who should be investing, ${name}?`,
        paragraphs: [
          'You use NSE Academy more than most members. If a friend joins with your referral link and subscribes, you each get a free month.',
        ],
        button: { label: 'Get my referral link', path: '/dashboard/referrals' },
        push: { title: 'Give a friend a free month', body: 'Share your link. When they subscribe, you both get a month free.' },
      };
  }
}

function capital(s: string): string {
  const t = s.replace(/^the /, '');
  return t.charAt(0).toUpperCase() + t.slice(1);
}

/** Adds campaign tags to a site link so the page-view tracker shows which nudge brought someone back. */
export function trackedUrl(site: string, path: string, rule: string, channel: string): string {
  const base = site.replace(/\/$/, '');
  const sep = path.includes('?') ? '&' : '?';
  return `${base}${path}${sep}utm_source=nudge&utm_medium=${encodeURIComponent(channel)}&utm_campaign=${encodeURIComponent(rule)}`;
}

/** The footer every reminder email carries: why they got it and the one-click way to stop it. */
export function reminderFooter(manageUrl: string, unsubscribeUrl: string): { html: string; text: string } {
  return {
    html: `You get this because you have an NSE Academy account. <a href="${escapeHtml(unsubscribeUrl)}" style="color:#047857;">Stop tips and reminders</a> in one click, or <a href="${escapeHtml(manageUrl)}" style="color:#047857;">manage your emails</a>.`,
    text: `You get this because you have an NSE Academy account. Stop tips and reminders: ${unsubscribeUrl}`,
  };
}
