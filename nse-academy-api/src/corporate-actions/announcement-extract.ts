/**
 * Drafting an announcement from pasted text. The AI only proposes: whatever it returns is a draft for the admin to
 * check against the source before anything is published, and a figure that does not appear in the pasted text is dropped.
 */
import { ChatMessage } from '../openrouter/openrouter.service';
import { KINDS } from './corporate-actions';

export function buildExtractMessages(text: string, today: string): ChatMessage[] {
  return [
    {
      role: 'system',
      content:
        'You read a company announcement from the Nairobi Securities Exchange and pull out the facts a shareholder needs. ' +
        'Reply with one JSON object and nothing else. Use only what the text says; if something is not stated, use null. Never guess a date or an amount.',
    },
    {
      role: 'user',
      content:
        `Today is ${today}. Return JSON with these keys:\n` +
        `ticker: the NSE stock code in capitals, if the text gives it or names the company clearly, else null\n` +
        `kind: one of ${KINDS.join(', ')}\n` +
        `headline: one plain sentence of at most 150 characters, in everyday words, e.g. "Final dividend of KSh 1.50 per share"\n` +
        `amountKes: cash per share in shillings as a number, only for a dividend, else null\n` +
        `announcedOn, booksCloseOn, paymentOn: dates as YYYY-MM-DD, else null ("books closure" and "register closes" mean booksCloseOn)\n\n` +
        `Announcement:\n"""\n${text.slice(0, 6000)}\n"""`,
    },
  ];
}

export interface Draft {
  ticker: string | null;
  kind: string;
  headline: string;
  amountKes: number | null;
  announcedOn: string | null;
  booksCloseOn: string | null;
  paymentOn: string | null;
  status: 'draft';
  /** What the admin should look at again, in plain words. */
  notes: string[];
}

/**
 * The money amounts a text states: a number next to KSh, Kshs, KES or Sh, or followed by "per share". A date such as
 * "15 January" must not make an invented amount of 15 look confirmed.
 */
function amountsIn(text: string): Set<number> {
  const out = new Set<number>();
  const num = '(\\d[\\d,]*(?:\\.\\d+)?)';
  const patterns = [new RegExp(`(?:ksh?s?|kes|sh)\\.?\\s*${num}`, 'gi'), new RegExp(`${num}\\s*(?:\\/=|per\\s+(?:ordinary\\s+)?share)`, 'gi')];
  for (const re of patterns) {
    for (const m of text.matchAll(re)) {
      const n = Number(m[1].replace(/,/g, '').replace(/\.$/, ''));
      if (Number.isFinite(n)) out.add(n);
    }
  }
  return out;
}

export function parseDraft(content: string, source: string): Draft | null {
  const start = content.indexOf('{');
  const end = content.lastIndexOf('}');
  if (start < 0 || end <= start) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(content.slice(start, end + 1));
  } catch {
    return null;
  }
  const notes: string[] = [];
  const text = (v: unknown) => (typeof v === 'string' && v.trim() ? v.trim() : null);

  let amountKes: number | null = null;
  if (raw.amountKes != null && raw.amountKes !== '') {
    const n = Number(raw.amountKes);
    if (Number.isFinite(n) && n >= 0) {
      if (amountsIn(source).has(n)) amountKes = n;
      else notes.push(`The AI suggested an amount of ${n}, but the text does not state that as an amount of money, so it was left blank.`);
    }
  }
  const date = (v: unknown) => {
    const s = text(v)?.slice(0, 10) ?? null;
    return s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
  };
  const kind = String(raw.kind ?? '').toUpperCase();
  const ticker = text(raw.ticker)?.toUpperCase() ?? null;
  if (!ticker) notes.push('No stock code was clear from the text. Choose one.');
  notes.push('Check every date against the announcement before publishing.');
  return {
    ticker,
    kind: (KINDS as readonly string[]).includes(kind) ? kind : 'OTHER',
    headline: (text(raw.headline) ?? '').slice(0, 160),
    amountKes,
    announcedOn: date(raw.announcedOn),
    booksCloseOn: date(raw.booksCloseOn),
    paymentOn: date(raw.paymentOn),
    status: 'draft',
    notes,
  };
}
