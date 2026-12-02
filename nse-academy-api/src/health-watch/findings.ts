/**
 * What is worth waking the admin for. Pure: the service gathers the facts, these decide whether they are a problem and
 * say what to do about it. An email goes out only when there is at least one finding, so silence means all is well.
 */
import { escapeHtml } from '../brevo/email-template';

export interface Finding {
  /** 'bad' needs action now; 'warn' needs it soon. */
  level: 'bad' | 'warn';
  title: string;
  detail: string;
  /** The one thing to do. */
  action: string;
}

const DAY_MS = 86_400_000;

export interface TokenFacts {
  platform: string;
  accountName: string;
  isActive: boolean;
  expiresAt: Date | null;
  /** The result of a live check, when one was made. */
  test: { success: boolean; message: string } | null;
}

const LABEL: Record<string, string> = { facebook: 'Facebook', instagram: 'Instagram', threads: 'Threads', tiktok: 'TikTok', x: 'X' };
const label = (p: string) => LABEL[p] ?? p;

/** A token that already fails, is about to end, or will end without anyone being told. */
export function tokenFindings(tokens: TokenFacts[], now: Date, warnDays = 7): Finding[] {
  const out: Finding[] = [];
  for (const t of tokens) {
    if (!t.isActive) continue;
    const who = `${label(t.platform)} (${t.accountName})`;
    if (t.test && !t.test.success) {
      out.push({ level: 'bad', title: `${who} is not accepting its token`, detail: t.test.message, action: 'Make a new token and save it under Social media, Accounts.' });
      continue;
    }
    if (t.expiresAt) {
      const days = Math.floor((t.expiresAt.getTime() - now.getTime()) / DAY_MS);
      if (days < 0) out.push({ level: 'bad', title: `${who} token ended ${-days} day${days === -1 ? '' : 's'} ago`, detail: `It was due to end on ${t.expiresAt.toISOString().slice(0, 10)}.`, action: 'Make a new token and save it under Social media, Accounts.' });
      else if (days <= warnDays) out.push({ level: 'warn', title: `${who} token ends in ${days} day${days === 1 ? '' : 's'}`, detail: `It ends on ${t.expiresAt.toISOString().slice(0, 10)}.`, action: t.platform === 'threads' ? 'It renews itself on the next post. If this keeps appearing, make a new one.' : 'Make a new token before then and save it under Social media, Accounts.' });
    } else if (t.platform === 'threads') {
      out.push({ level: 'warn', title: `${who} token has no end date saved`, detail: 'Threads tokens last about 60 days and renew only when they know their end date.', action: 'Set Token expiry on the account, and the next post will renew it.' });
    }
  }
  return out;
}

/** Sends left on the email plan against what tonight's digest needs, with room for sign-up and password mail. */
export function creditFindings(remaining: number | null, digestRecipients: number, buffer = 25): Finding[] {
  if (remaining == null) return [];
  const need = digestRecipients + buffer;
  if (remaining >= need) return [];
  const short = remaining < digestRecipients;
  return [
    {
      level: short ? 'bad' : 'warn',
      title: short ? `Not enough email sends left for tonight's digest` : 'Email sends are running low',
      detail: `${remaining} left today. The digest needs about ${digestRecipients}${short ? '' : `, and ${buffer} more are wanted for sign-up and password mail`}.`,
      action: short ? 'Some members will not get tonight\'s digest, and password resets may fail. Upgrade the Brevo plan.' : 'Upgrade the Brevo plan before membership grows further.',
    },
  ];
}

export type SessionState = 'new' | 'repeat' | 'missing';

/** After the 21:00 report time: was today's report made, and if not, why. */
export function reportFindings(state: SessionState, published: boolean, ymd: string): Finding[] {
  if (published) return [];
  if (state === 'repeat' || state === 'missing') {
    return [
      {
        level: 'warn',
        title: `Today's market report was held`,
        detail: state === 'missing' ? `No prices at all were stored for ${ymd}.` : `The price feed has not updated since the previous trading day (${ymd} only repeats it). This is normal on a holiday.`,
        action: 'Nothing to do. If new prices arrive overnight, the report and digest go out at 09:20.',
      },
    ];
  }
  return [{ level: 'bad', title: `Today's market report was not published`, detail: `Prices for ${ymd} arrived, but no report exists.`, action: 'Check the Public market report job under System health.' }];
}

/** The last digest run of the day: did it fail for anyone? */
export function digestFindings(run: { ok: boolean; summary: string | null; error: string | null } | null): Finding[] {
  if (!run) return [];
  if (!run.ok) return [{ level: 'bad', title: `Tonight's digest run failed`, detail: run.error ?? 'No reason was recorded.', action: 'Check the Evening market digest emails job under System health.' }];
  const failed = Number(/(\d+) failed/.exec(run.summary ?? '')?.[1] ?? 0);
  if (failed > 0) return [{ level: 'warn', title: `${failed} digest email${failed === 1 ? '' : 's'} failed to send`, detail: run.summary ?? '', action: 'They are retried automatically in the next run.' }];
  return [];
}

export function alertSubject(findings: Finding[]): string {
  const bad = findings.filter((f) => f.level === 'bad').length;
  return bad ? `Needs action: ${findings.find((f) => f.level === 'bad')!.title}${findings.length > 1 ? ` (+${findings.length - 1} more)` : ''}` : `Heads up: ${findings[0].title}${findings.length > 1 ? ` (+${findings.length - 1} more)` : ''}`;
}

export function renderFindings(findings: Finding[]): { rawHtml: string; text: string[] } {
  const rows = findings
    .map((f) => {
      const colour = f.level === 'bad' ? '#b91c1c' : '#b45309';
      return `<div style="margin:0 0 14px;padding:12px 14px;border-left:4px solid ${colour};background:#fafafa;">
  <p style="margin:0 0 4px;font-size:15px;font-weight:700;color:#18181b;">${escapeHtml(f.title)}</p>
  <p style="margin:0 0 6px;font-size:14px;color:#52525b;">${escapeHtml(f.detail)}</p>
  <p style="margin:0;font-size:14px;color:#18181b;"><strong>What to do:</strong> ${escapeHtml(f.action)}</p>
</div>`;
    })
    .join('\n');
  return { rawHtml: rows, text: findings.map((f) => `${f.level === 'bad' ? 'ACT NOW' : 'SOON'}: ${f.title}\n${f.detail}\nWhat to do: ${f.action}`) };
}
