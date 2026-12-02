import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { OpenRouterService } from '../openrouter/openrouter.service';
import { eatDayBounds } from '../reports/report-helpers';
import { ActionInput, ActionRow, checkAction, recent, upcoming } from './corporate-actions';
import { Draft, buildExtractMessages, parseDraft } from './announcement-extract';

type DbAction = {
  id: string;
  ticker: string;
  kind: string;
  headline: string;
  amountKes: number | null;
  announcedOn: Date | null;
  booksCloseOn: Date | null;
  paymentOn: Date | null;
  sourceUrl: string | null;
  status: string;
  createdAt: Date;
};

const ymd = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

export function toRow(a: DbAction): ActionRow {
  return { id: a.id, ticker: a.ticker, kind: a.kind, headline: a.headline, amountKes: a.amountKes, announcedOn: ymd(a.announcedOn), booksCloseOn: ymd(a.booksCloseOn), paymentOn: ymd(a.paymentOn), sourceUrl: a.sourceUrl };
}

const data = (v: ActionInput) => ({ ...v, announcedOn: toDate(v.announcedOn), booksCloseOn: toDate(v.booksCloseOn), paymentOn: toDate(v.paymentOn) });

@Injectable()
export class CorporateActionsService {
  constructor(
    private prisma: PrismaService,
    private ai: OpenRouterService,
  ) {}

  private today(now = new Date()) {
    return eatDayBounds(now, 0).ymd;
  }

  private check(raw: Record<string, unknown>): ActionInput {
    const r = checkAction(raw ?? {});
    if (!r.ok) throw new BadRequestException({ message: r.problems.join('. '), problems: r.problems });
    return r.value;
  }

  // ---- public

  /** Published announcements still ahead of us, soonest first, and what finished in the last two months. */
  async calendar(now = new Date()) {
    const today = this.today(now);
    const since = new Date(now.getTime() - 120 * 86_400_000);
    const rows = (await this.prisma.corporateAction.findMany({ where: { status: 'published', OR: [{ booksCloseOn: { gte: since } }, { paymentOn: { gte: since } }, { announcedOn: { gte: since } }] } })).map(toRow);
    return { today, upcoming: upcoming(rows, today), recent: recent(rows, today) };
  }

  /** One company's announcements over the last two years, newest first. */
  async forTicker(ticker: string): Promise<ActionRow[]> {
    const since = new Date(Date.now() - 730 * 86_400_000);
    const rows = await this.prisma.corporateAction.findMany({
      where: { ticker: ticker.trim().toUpperCase(), status: 'published', OR: [{ booksCloseOn: { gte: since } }, { paymentOn: { gte: since } }, { announcedOn: { gte: since } }] },
    });
    return rows.map(toRow).sort((a, b) => (b.booksCloseOn ?? b.paymentOn ?? b.announcedOn ?? '').localeCompare(a.booksCloseOn ?? a.paymentOn ?? a.announcedOn ?? ''));
  }

  // ---- admin

  async listAll() {
    const rows = await this.prisma.corporateAction.findMany({ orderBy: [{ booksCloseOn: 'desc' }, { createdAt: 'desc' }], take: 300 });
    return rows.map((a) => ({ ...toRow(a), status: a.status }));
  }

  async create(raw: Record<string, unknown>) {
    const a = await this.prisma.corporateAction.create({ data: data(this.check(raw)) });
    return { ...toRow(a), status: a.status };
  }

  async update(id: string, raw: Record<string, unknown>) {
    const existing = await this.prisma.corporateAction.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Announcement not found');
    // A change names only what it changes; the rest is checked as it already stands.
    const merged = { ...toRow(existing), status: existing.status, ...raw };
    const a = await this.prisma.corporateAction.update({ where: { id }, data: data(this.check(merged)) });
    return { ...toRow(a), status: a.status };
  }

  async remove(id: string) {
    await this.prisma.corporateAction.deleteMany({ where: { id } });
    return { deleted: true };
  }

  /** A draft from pasted text. Nothing is saved: the admin checks it, then saves it. */
  async extract(text: string, now = new Date()): Promise<Draft> {
    const body = String(text ?? '').trim();
    if (body.length < 30) throw new BadRequestException('Paste the announcement text first');
    let content: string;
    try {
      content = await this.ai.chatCompletion({ messages: buildExtractMessages(body, this.today(now)), temperature: 0 });
    } catch (err) {
      throw new ServiceUnavailableException(`The AI could not read that just now (${(err as Error).message}). Fill the form by hand.`);
    }
    const draft = parseDraft(content, body);
    if (!draft) throw new ServiceUnavailableException('The AI answer could not be understood. Fill the form by hand.');
    return draft;
  }
}
