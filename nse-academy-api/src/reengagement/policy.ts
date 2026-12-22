// How often a member may be nudged, when, and who is held back as the comparison group. Pure functions.
import { createHash } from 'crypto';
import { isSunset, matchingRules, MemberSnapshot, RuleDef, RuleKey, RuleMatch, RULES, RULES_BY_KEY } from './rules';

const DAY = 86_400_000;
const EAT_OFFSET_MS = 3 * 3_600_000;

export const CAPS = {
  /** Minimum days between two nudges to the same member. */
  minGapDays: 3,
  /** At most this many nudges in any 7 days. */
  maxPer7Days: 2,
  /** No nudge within this many hours of one of the older automatic lifecycle emails. */
  afterLifecycleEmailHours: 24,
} as const;

/** Nudges go out only from 08:00 until 20:00 Nairobi time. */
export const QUIET_HOURS = { startHour: 8, endHour: 20 } as const;

export function nairobiHour(now: Date): number {
  return new Date(now.getTime() + EAT_OFFSET_MS).getUTCHours();
}

export function withinSendingHours(now: Date): boolean {
  const h = nairobiHour(now);
  return h >= QUIET_HOURS.startHour && h < QUIET_HOURS.endHour;
}

/**
 * A stable share of members who never get nudged, so the admin can compare what nudged and un-nudged members did next.
 * Hashing the member id (not a random draw) keeps a person in the same group on every run with nothing to store.
 */
export function inHoldout(userId: string, pct: number): boolean {
  if (pct <= 0) return false;
  if (pct >= 100) return true;
  const n = parseInt(createHash('sha256').update(`reengage-holdout:${userId}`).digest('hex').slice(0, 8), 16);
  return n % 100 < pct;
}

export interface PolicyConfig {
  promotionalAllowed: boolean;
  disabledRules: string[];
  holdoutPct: number;
}

export type Decision =
  | { action: 'nudge'; match: RuleMatch; holdout: boolean; matched: RuleKey[] }
  | { action: 'none'; reason: string; matched: RuleKey[] };

/** Why a member who matches no rule, or matches but may not be nudged now, gets nothing. Checked in this order. */
export function capReason(m: MemberSnapshot, now: Date): string | null {
  if (m.optedOut) return 'opted out of reminders';
  if (isSunset(m)) return 'sent the last-try nudge; waiting for them to come back';
  const last = m.history[0]?.at;
  if (last && now.getTime() - last.getTime() < CAPS.minGapDays * DAY) return `nudged in the last ${CAPS.minGapDays} days`;
  const inWeek = m.history.filter((h) => now.getTime() - h.at.getTime() < 7 * DAY).length;
  if (inWeek >= CAPS.maxPer7Days) return `already ${inWeek} nudges in the last 7 days`;
  if (m.lastLifecycleEmailAt && now.getTime() - m.lastLifecycleEmailAt.getTime() < CAPS.afterLifecycleEmailHours * 3_600_000) {
    return 'had another automatic email in the last 24 hours';
  }
  return null;
}

function allowedRules(cfg: PolicyConfig): RuleDef[] {
  return RULES.filter((r) => !cfg.disabledRules.includes(r.key) && (r.kind === 'learning' || cfg.promotionalAllowed));
}

function inCooldown(m: MemberSnapshot, rule: RuleKey, now: Date): boolean {
  const at = m.history.find((h) => h.rule === rule)?.at;
  return !!at && now.getTime() - at.getTime() < RULES_BY_KEY[rule].cooldownDays * DAY;
}

/** The one nudge (if any) this member should get now. */
export function decide(m: MemberSnapshot, now: Date, cfg: PolicyConfig): Decision {
  const matches = matchingRules(m, now, allowedRules(cfg));
  const matched = matches.map((x) => x.rule);
  if (matches.length === 0) return { action: 'none', reason: 'matches no rule', matched };
  const blocked = capReason(m, now);
  if (blocked) return { action: 'none', reason: blocked, matched };
  const pick = matches.find((x) => !inCooldown(m, x.rule, now));
  if (!pick) return { action: 'none', reason: 'every matching rule is cooling down for this member', matched };
  return { action: 'nudge', match: pick, holdout: inHoldout(m.id, cfg.holdoutPct), matched };
}

/** Whether a send may actually reach members: the admin switch and the server's own switch must both be on. */
export function sendsLive(cfg: { enabled: boolean }, env: string | undefined): { live: boolean; why: string } {
  if (!cfg.enabled) return { live: false, why: 'Re-engagement is switched off in the admin.' };
  if ((env ?? '').toLowerCase() !== 'true') return { live: false, why: 'The server does not have REENGAGEMENT_SENDS_ENABLED=true, so nothing is sent.' };
  return { live: true, why: 'Live: nudges go out on the scheduled runs.' };
}
