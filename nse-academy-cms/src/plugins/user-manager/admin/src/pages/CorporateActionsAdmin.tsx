import React, { useRef, useState } from 'react';
import { Button } from '@strapi/design-system';
import { adminFetch, LTextInput, LTextarea } from './_ops';
import { useApi } from '../ui/api';
import { usePalette } from '../ui/theme';
import { Page } from '../ui/page';
import { Badge, Card, CardHead, EmptyState, Grid, Row, Skeleton, Stack } from '../ui/primitives';
import { ConfirmButton, FieldLabel } from './social/bits';

interface Action {
  id: string;
  ticker: string;
  kind: string;
  headline: string;
  amountKes: number | null;
  announcedOn: string | null;
  booksCloseOn: string | null;
  paymentOn: string | null;
  sourceUrl: string | null;
  status: 'published' | 'draft';
}

interface Draft extends Omit<Action, 'id' | 'sourceUrl' | 'ticker'> {
  ticker: string | null;
  notes: string[];
}

type Form = { ticker: string; kind: string; headline: string; amountKes: string; announcedOn: string; booksCloseOn: string; paymentOn: string; sourceUrl: string; status: string };
const EMPTY: Form = { ticker: '', kind: 'DIVIDEND', headline: '', amountKes: '', announcedOn: '', booksCloseOn: '', paymentOn: '', sourceUrl: '', status: 'published' };
const KINDS = [
  ['DIVIDEND', 'Dividend'],
  ['BONUS', 'Bonus issue'],
  ['RIGHTS', 'Rights issue'],
  ['SPLIT', 'Share split'],
  ['OTHER', 'Other announcement'],
];

const day = (ymd: string | null) => (ymd ? new Date(`${ymd}T00:00:00Z`).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '-');

export function CorporateActionsAdmin() {
  const p = usePalette();
  const { data, error, loading, reload } = useApi<Action[]>('/admin/corporate-actions');
  const [form, setForm] = useState<Form>(EMPTY);
  const [editing, setEditing] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [notes, setNotes] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const formCard = useRef<HTMLDivElement>(null);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setForm({ ...form, [k]: e.target.value });
  const say = (text: string, bad = false) => setMessage({ text, bad });

  async function run(key: string, fn: () => Promise<string>) {
    setBusy(key);
    setMessage(null);
    try {
      say(await fn());
      reload();
    } catch (e: any) {
      say(e.message, true);
    } finally {
      setBusy(null);
    }
  }

  const body = () => ({
    ...form,
    amountKes: form.amountKes.trim() === '' ? null : Number(form.amountKes),
    announcedOn: form.announcedOn || null,
    booksCloseOn: form.booksCloseOn || null,
    paymentOn: form.paymentOn || null,
    sourceUrl: form.sourceUrl.trim() || null,
  });

  const clear = () => {
    setForm(EMPTY);
    setEditing(null);
    setNotes([]);
  };

  const save = () =>
    run('save', async () => {
      await adminFetch(editing ? `/admin/corporate-actions/${editing}` : '/admin/corporate-actions', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(body()) });
      const published = form.status === 'published';
      clear();
      return published ? 'Saved and published. It is on the public calendar, and followers will be reminded.' : 'Saved as a draft. Nobody sees it until you publish it.';
    });

  const edit = (a: Action) => {
    setForm({ ticker: a.ticker, kind: a.kind, headline: a.headline, amountKes: a.amountKes == null ? '' : String(a.amountKes), announcedOn: a.announcedOn ?? '', booksCloseOn: a.booksCloseOn ?? '', paymentOn: a.paymentOn ?? '', sourceUrl: a.sourceUrl ?? '', status: a.status });
    setEditing(a.id);
    setNotes([]);
    setMessage(null);
    setTimeout(() => formCard.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
  };

  const toggle = (a: Action) =>
    run(`pub-${a.id}`, async () => {
      await adminFetch(`/admin/corporate-actions/${a.id}`, { method: 'PUT', body: JSON.stringify({ status: a.status === 'published' ? 'draft' : 'published' }) });
      return `${a.ticker}: ${a.status === 'published' ? 'taken off the public calendar' : 'published'}.`;
    });

  const remove = (a: Action) =>
    run(`del-${a.id}`, async () => {
      await adminFetch(`/admin/corporate-actions/${a.id}`, { method: 'DELETE' });
      return `${a.ticker} announcement deleted.`;
    });

  const draftFromText = () =>
    run('extract', async () => {
      const d = await adminFetch<Draft>('/admin/corporate-actions/extract', { method: 'POST', body: JSON.stringify({ text: pasted }) });
      setForm({ ticker: d.ticker ?? '', kind: d.kind, headline: d.headline, amountKes: d.amountKes == null ? '' : String(d.amountKes), announcedOn: d.announcedOn ?? '', booksCloseOn: d.booksCloseOn ?? '', paymentOn: d.paymentOn ?? '', sourceUrl: '', status: 'draft' });
      setEditing(null);
      setNotes(d.notes);
      setTimeout(() => formCard.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0);
      return 'The form is filled in as a draft. Check it against the announcement, then save.';
    });

  const selectStyle: React.CSSProperties = { width: '100%', padding: '9px 10px', borderRadius: 4, border: `1px solid ${p.border}`, background: p.surface, color: p.text, font: 'inherit' };
  const select = (label: string, k: 'kind' | 'status', options: string[][]) => (
    <label style={{ display: 'block' }}>
      <FieldLabel>{label}</FieldLabel>
      <select value={form[k]} onChange={set(k)} style={selectStyle}>
        {options.map(([v, l]) => (
          <option key={v} value={v}>{l}</option>
        ))}
      </select>
    </label>
  );

  const rows = data ?? [];
  const today = new Date().toISOString().slice(0, 10);

  return (
    <Page
      title="Dividends and company announcements"
      description="What shareholders need to know: the dividend, the day the register closes and the day it is paid. Published ones appear on the public dividend calendar, in followers' evening digest, and followers get a reminder a week and a day before the register closes."
    >
      {message ? (
        <Card $pad={14}>
          <span role="status" style={{ color: message.bad ? p.danger : p.success, fontWeight: 600 }}>{message.text}</span>
        </Card>
      ) : null}

      <Card>
        <CardHead title="Start from the announcement" hint="Paste the text of the company's notice. The AI drafts the form, and you check it. It never publishes anything itself." />
        <Stack $gap={10}>
          <LTextarea label="Announcement text" rows={5} value={pasted} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setPasted(e.target.value)} placeholder="Paste the announcement here" />
          <div>
            <Button variant="secondary" disabled={pasted.trim().length < 30 || !!busy} loading={busy === 'extract'} onClick={draftFromText}>Fill the form from this text</Button>
          </div>
        </Stack>
      </Card>

      <div ref={formCard} style={{ scrollMarginTop: 16 }}>
        <Card>
          <CardHead title={editing ? 'Edit announcement' : 'Add an announcement'} />
          <Stack $gap={14}>
            {notes.length ? (
              <ul style={{ margin: 0, paddingLeft: 18, color: p.warning, fontSize: 13 }}>
                {notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            ) : null}
            <Grid $min={180}>
              <LTextInput label="Stock code" placeholder="SCOM" value={form.ticker} onChange={set('ticker')} />
              {select('Kind', 'kind', KINDS)}
              <LTextInput label="Amount per share (KSh)" type="number" step="0.01" min="0" placeholder="1.50" value={form.amountKes} onChange={set('amountKes')} />
            </Grid>
            <LTextInput label="One plain sentence" placeholder="Final dividend of KSh 1.50 per share" value={form.headline} onChange={set('headline')} />
            <Grid $min={180}>
              <LTextInput label="Announced on" type="date" value={form.announcedOn} onChange={set('announcedOn')} />
              <LTextInput label="Register closes on" type="date" value={form.booksCloseOn} onChange={set('booksCloseOn')} />
              <LTextInput label="Paid on" type="date" value={form.paymentOn} onChange={set('paymentOn')} />
            </Grid>
            <Grid $min={260}>
              <LTextInput label="Link to the announcement (optional)" placeholder="https://" value={form.sourceUrl} onChange={set('sourceUrl')} />
              {select('Status', 'status', [['published', 'Published: visible and alerts go out'], ['draft', 'Draft: only you can see it']])}
            </Grid>
            <Row $gap={8}>
              <Button loading={busy === 'save'} disabled={!!busy && busy !== 'save'} onClick={save}>{editing ? 'Save changes' : 'Save'}</Button>
              {editing || form.headline || form.ticker ? <Button variant="tertiary" onClick={clear}>Clear</Button> : null}
            </Row>
          </Stack>
        </Card>
      </div>

      <Card>
        <CardHead title="All announcements" hint="Newest register date first." />
        {loading ? (
          <Skeleton $h={120} />
        ) : error ? (
          <EmptyState title="Could not load the announcements">{error}</EmptyState>
        ) : rows.length === 0 ? (
          <EmptyState title="Nothing yet">Add the first one above, or paste an announcement and let the AI draft it.</EmptyState>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
              <thead>
                <tr style={{ textAlign: 'left', color: p.muted, fontSize: 12 }}>
                  {['Stock', 'What', 'Per share', 'Register closes', 'Paid', 'Status', ''].map((h, i) => (
                    <th key={i} style={{ padding: '6px 8px', fontWeight: 600, borderBottom: `1px solid ${p.border}` }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((a) => {
                  const ahead = !!a.booksCloseOn && a.booksCloseOn >= today;
                  return (
                    <tr key={a.id} style={{ opacity: a.status === 'draft' ? 0.7 : 1 }}>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}`, fontWeight: 700, color: p.text }}>{a.ticker}</td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}`, color: p.text, minWidth: 220 }}>{a.headline}</td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}`, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{a.amountKes == null ? '-' : a.amountKes.toFixed(2)}</td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}`, whiteSpace: 'nowrap' }}>
                        {day(a.booksCloseOn)} {ahead ? <Badge tone="primary">ahead</Badge> : null}
                      </td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}`, whiteSpace: 'nowrap' }}>{day(a.paymentOn)}</td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}` }}><Badge tone={a.status === 'published' ? 'ok' : 'neutral'}>{a.status}</Badge></td>
                      <td style={{ padding: '10px 8px', borderBottom: `1px solid ${p.soft}` }}>
                        <Row $gap={6} $wrap $justify="flex-end">
                          <Button size="S" variant="secondary" disabled={!!busy} onClick={() => edit(a)}>Edit</Button>
                          <Button size="S" variant="tertiary" loading={busy === `pub-${a.id}`} disabled={!!busy && busy !== `pub-${a.id}`} onClick={() => toggle(a)}>{a.status === 'published' ? 'Unpublish' : 'Publish'}</Button>
                          <ConfirmButton label="Delete" confirmLabel="Delete for good" disabled={!!busy} loading={busy === `del-${a.id}`} onConfirm={() => remove(a)} />
                        </Row>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </Page>
  );
}
