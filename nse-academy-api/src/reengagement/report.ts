// What the nudges led to: for every nudge (and every held-back member), whether they came back within 7 days and
// whether they paid within 14, compared between the nudged and the held-back group. Pure, so it is tested directly.

const DAY = 86_400_000;
export const RETURN_WINDOW_DAYS = 7;
export const UPGRADE_WINDOW_DAYS = 14;

export interface DecisionRow {
  userId: string;
  rule: string;
  status: string; // sent | holdout | failed
  createdAt: Date;
}

export interface Payment {
  userId: string;
  at: Date;
  amountKes: number;
}

export interface GroupOutcome {
  members: number;
  returned: number;
  upgraded: number;
  revenueKes: number;
  returnRatePct: number | null;
  upgradeRatePct: number | null;
}

export interface RuleOutcome {
  rule: string;
  nudged: GroupOutcome;
  heldBack: GroupOutcome;
  failed: number;
  /** Nudged return rate minus held-back return rate, in percentage points; null until both groups have members. */
  returnLiftPts: number | null;
  upgradeLiftPts: number | null;
}

const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 1000) / 10 : null);

function empty(): GroupOutcome {
  return { members: 0, returned: 0, upgraded: 0, revenueKes: 0, returnRatePct: null, upgradeRatePct: null };
}

/**
 * `visits` are the times each member was seen (ActivityDay.lastSeenAt is enough: a later visit that day moves it).
 * A payment counts for the first decision before it in the window, so one payment is never credited to two nudges.
 */
export function summarizeOutcomes(decisions: DecisionRow[], visits: Map<string, Date[]>, payments: Payment[]): { total: RuleOutcome; byRule: RuleOutcome[] } {
  const byRule = new Map<string, RuleOutcome>();
  const total: RuleOutcome = { rule: 'all', nudged: empty(), heldBack: empty(), failed: 0, returnLiftPts: null, upgradeLiftPts: null };
  const credited = new Set<Payment>();
  const sorted = [...decisions].sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
  const paysBy = new Map<string, Payment[]>();
  for (const p of payments) {
    const l = paysBy.get(p.userId) ?? [];
    l.push(p);
    paysBy.set(p.userId, l);
  }

  for (const d of sorted) {
    const r = byRule.get(d.rule) ?? { rule: d.rule, nudged: empty(), heldBack: empty(), failed: 0, returnLiftPts: null, upgradeLiftPts: null };
    byRule.set(d.rule, r);
    if (d.status === 'failed') {
      r.failed++;
      total.failed++;
      continue;
    }
    const groups = d.status === 'holdout' ? [r.heldBack, total.heldBack] : [r.nudged, total.nudged];
    const t = d.createdAt.getTime();
    const came = (visits.get(d.userId) ?? []).some((v) => v.getTime() > t && v.getTime() <= t + RETURN_WINDOW_DAYS * DAY);
    const pays = (paysBy.get(d.userId) ?? []).filter((p) => !credited.has(p) && p.at.getTime() > t && p.at.getTime() <= t + UPGRADE_WINDOW_DAYS * DAY);
    pays.forEach((p) => credited.add(p));
    for (const g of groups) {
      g.members++;
      if (came) g.returned++;
      if (pays.length > 0) g.upgraded++;
      g.revenueKes += pays.reduce((n, p) => n + p.amountKes, 0);
    }
  }

  const finish = (o: RuleOutcome) => {
    for (const g of [o.nudged, o.heldBack]) {
      g.returnRatePct = pct(g.returned, g.members);
      g.upgradeRatePct = pct(g.upgraded, g.members);
    }
    o.returnLiftPts = o.nudged.returnRatePct !== null && o.heldBack.returnRatePct !== null ? Math.round((o.nudged.returnRatePct - o.heldBack.returnRatePct) * 10) / 10 : null;
    o.upgradeLiftPts = o.nudged.upgradeRatePct !== null && o.heldBack.upgradeRatePct !== null ? Math.round((o.nudged.upgradeRatePct - o.heldBack.upgradeRatePct) * 10) / 10 : null;
    return o;
  };
  return { total: finish(total), byRule: [...byRule.values()].map(finish).sort((a, b) => b.nudged.members - a.nudged.members) };
}
