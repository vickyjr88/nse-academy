import { appRouteFor, composeNudge, featureInfo, reminderFooter, trackedUrl } from './messages';
import { RULE_KEYS, RuleMatch } from './rules';
import { member } from './fixtures';

describe('nudge messages', () => {
  it('every rule has a subject, a body, a button and a push', () => {
    for (const rule of RULE_KEYS) {
      const msg = composeNudge({ rule, facts: { plan: 'premium', months: 1, feature: 'journal', requiredTier: 'intermediary', tier: 'intermediary', completedLessons: 2 } } as RuleMatch, member());
      expect(msg.subject.length).toBeGreaterThan(5);
      expect(msg.paragraphs.length).toBeGreaterThan(0);
      expect(msg.button.path.startsWith('/')).toBe(true);
      expect(msg.push.title.length).toBeLessThanOrEqual(60);
      expect(msg.push.body.length).toBeLessThanOrEqual(180);
      expect(msg.appRoute.startsWith('/')).toBe(true);
    }
  });

  it('greets by first name', () => {
    expect(composeNudge({ rule: 'stalled-learner', facts: { completedLessons: 1 } }, member()).heading).toContain('Amina');
  });

  it('names the feature the member tried and its plan', () => {
    const msg = composeNudge({ rule: 'paywall-interest', facts: { feature: 'journal', requiredTier: 'intermediary', hits: 2 } }, member());
    expect(msg.subject).toBe('Trade journal comes with Intermediary');
    expect(msg.paragraphs[0]).toContain('the trade journal');
  });

  it('an unfinished checkout says nothing was charged', () => {
    const msg = composeNudge({ rule: 'checkout-abandoned', facts: { plan: 'premium', months: 1 } }, member());
    expect(msg.paragraphs.join(' ')).toMatch(/nothing was charged/);
    expect(msg.button.path).toBe('/dashboard/billing');
  });

  it('the last-try message says it is the last and points to the opt-out', () => {
    const msg = composeNudge({ rule: 'lapsed-30', facts: { daysAway: 35 } }, member());
    expect(msg.paragraphs.join(' ')).toMatch(/stop sending tips and reminders after this one/);
  });

  it('knows members-only lessons and unknown features', () => {
    expect(featureInfo('lesson:abc').path).toBe('/dashboard/learn');
    expect(featureInfo('nope').label).toBe('a paid feature');
  });

  it('tags links with the nudge, so return visits can be traced', () => {
    expect(trackedUrl('https://nseacademy.co.ke/', '/dashboard/learn', 'stalled-learner', 'email')).toBe('https://nseacademy.co.ke/dashboard/learn?utm_source=nudge&utm_medium=email&utm_campaign=stalled-learner');
  });

  it('maps website pages to the Android app screens it allows', () => {
    expect(appRouteFor('/dashboard/billing')).toBe('/profile/plan');
    expect(appRouteFor('/investor-profiler')).toBe('/tools/profiler');
    expect(appRouteFor('/market-report')).toBe('/home');
  });

  it('the footer says why they got it and links the one-click stop', () => {
    const f = reminderFooter('https://x/dashboard/account', 'https://x/reminders/unsubscribe?u=1&t=2');
    expect(f.html).toContain('reminders/unsubscribe?u=1&amp;t=2');
    expect(f.text).toContain('https://x/reminders/unsubscribe?u=1&t=2');
  });
});
