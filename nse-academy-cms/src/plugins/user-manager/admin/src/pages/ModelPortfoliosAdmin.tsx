import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Flex, SingleSelectOption, Typography } from '@strapi/design-system';
import { LSingleSelect, LTextInput, LTextarea, adminFetch } from './_ops';
import { Page } from '../ui/page';
import { Kpi, KpiSkeleton } from '../ui/kpi';
import { AreaTrend } from '../ui/charts';
import { Badge, Card, CardHead, EmptyState, Grid, Row, Skeleton, Split, Stack } from '../ui/primitives';
import { usePalette, Palette } from '../ui/theme';
import { shortDay } from '../ui/format';

interface Holding { ticker: string; weightPct: number; rationale: string | null }
interface Perf { sincePct: number; last30Pct: number | null; asOf: string; series: { date: string; value: number }[] }
interface Model {
  id: string; slug: string; name: string; summary: string; description: string; riskProfile: string | null; status: string;
  reviewedBy: string | null; inceptionDate: string; holdings: Holding[]; performance: Perf | null;
}
interface Draft {
  id: string | null; slug: string; name: string; summary: string; description: string; riskProfile: string; inceptionDate: string; reviewedBy: string;
  holdings: { ticker: string; weightPct: string; rationale: string }[];
}

const RISKS = ['conservative', 'moderate', 'aggressive', 'dividend', 'growth'];
const today = () => new Date(Date.now() + 3 * 3_600_000).toISOString().slice(0, 10);
const blank = (): Draft => ({ id: null, slug: '', name: '', summary: '', description: '', riskProfile: '', inceptionDate: today(), reviewedBy: '', holdings: [{ ticker: '', weightPct: '', rationale: '' }, { ticker: '', weightPct: '', rationale: '' }] });
const toDraft = (m: Model): Draft => ({
  id: m.id, slug: m.slug, name: m.name, summary: m.summary, description: m.description, riskProfile: m.riskProfile ?? '', inceptionDate: m.inceptionDate, reviewedBy: m.reviewedBy ?? '',
  holdings: m.holdings.map((h) => ({ ticker: h.ticker, weightPct: String(h.weightPct), rationale: h.rationale ?? '' })),
});


const signed = (n: number) => `${n >= 0 ? '+' : '−'}${Math.abs(n).toFixed(1)}%`;
const RISK_TONE: Record<string, string> = { conservative: 'success', dividend: 'success', moderate: 'primary', growth: 'warning', aggressive: 'danger' };

/** How a basket is split: one segment per stock (the biggest five, the rest folded into "Other"), a 2px gap between them. */
function weightsOf(rows: { ticker: string; weightPct: number }[], p: Palette) {
  const sorted = rows.filter((r) => r.weightPct > 0).slice().sort((a, b) => b.weightPct - a.weightPct);
  const top = sorted.slice(0, 5).map((r, i) => ({ label: r.ticker, pct: r.weightPct, color: p.series[i % p.series.length] }));
  const rest = sorted.slice(5).reduce((s, r) => s + r.weightPct, 0);
  return rest > 0 ? [...top, { label: 'Other', pct: rest, color: p.faint }] : top;
}

function AllocationBar({ parts, height = 10 }: { parts: { label: string; pct: number; color: string }[]; height?: number }) {
  const p = usePalette();
  const total = parts.reduce((s, x) => s + x.pct, 0) || 1;
  return (
    <div>
      <div role="img" aria-label={parts.map((x) => `${x.label} ${Math.round(x.pct * 10) / 10}%`).join(', ')} style={{ display: 'flex', gap: 2, height, borderRadius: 4, overflow: 'hidden', background: p.soft }}>
        {parts.map((x) => <div key={x.label} title={`${x.label} ${x.pct}%`} style={{ width: `${(x.pct / total) * 100}%`, background: x.color, borderRadius: 2 }} />)}
      </div>
      <Row $wrap $gap={4} style={{ columnGap: 12, marginTop: 8 }}>
        {parts.map((x) => (
          <span key={x.label} style={{ fontSize: 12, color: p.muted, display: 'inline-flex', alignItems: 'center', gap: 5, fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ width: 8, height: 8, borderRadius: 2, background: x.color }} />
            <span style={{ color: p.text, fontWeight: 600 }}>{x.label}</span> {Math.round(x.pct * 10) / 10}%
          </span>
        ))}
      </Row>
    </div>
  );
}

/** A tiny line of the model's value since inception. Own gradient id, so several on one page keep their own colours. */
function Trace({ series, up, id }: { series: { value: number }[]; up: boolean; id: string }) {
  const p = usePalette();
  if (series.length < 2) return null;
  const vs = series.map((s) => s.value);
  const lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
  const W = 100, H = 36;
  const pts = vs.map((v, i) => [(i / (vs.length - 1)) * W, H - 3 - ((v - lo) / span) * (H - 6)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
  const c = up ? p.success : p.danger;
  return (
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" width="100%" height={H} aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor={c} stopOpacity={0.25} /><stop offset="100%" stopColor={c} stopOpacity={0} /></linearGradient></defs>
      <path d={`${line} L${W} ${H} L0 ${H} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={c} strokeWidth={1.6} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function ModelCard({ m, selected, onOpen }: { m: Model; selected: boolean; onOpen: () => void }) {
  const p = usePalette();
  const perf = m.performance;
  const up = (perf?.sincePct ?? 0) >= 0;
  const published = m.status === 'published';
  return (
    <Card
      $pad={18}
      role="button"
      tabIndex={0}
      aria-pressed={selected}
      onClick={onOpen}
      onKeyDown={(e: React.KeyboardEvent) => (e.key === 'Enter' || e.key === ' ') && (e.preventDefault(), onOpen())}
      style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 14, borderColor: selected ? p.primary : undefined, boxShadow: selected ? `0 0 0 1px ${p.primary}` : undefined }}
    >
      <Row $justify="space-between" $align="flex-start" $gap={10}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontSize: 17, fontWeight: 700, color: p.text, lineHeight: 1.25 }}>{m.name}</div>
          <div style={{ fontSize: 12, color: p.faint, marginTop: 2 }}>/{m.slug}</div>
        </div>
        <Row $gap={6} style={{ flexShrink: 0 }}>
          {m.riskProfile ? <Badge tone={RISK_TONE[m.riskProfile] ?? 'neutral'}>{m.riskProfile}</Badge> : null}
          <Badge tone={published ? 'success' : 'warning'}>{published ? 'Published' : 'Draft'}</Badge>
        </Row>
      </Row>

      <div style={{ fontSize: 13.5, color: p.muted, lineHeight: 1.45 }}>{m.summary}</div>

      <AllocationBar parts={weightsOf(m.holdings, p)} />

      <Row $gap={16} $align="flex-end" style={{ borderTop: `1px solid ${p.soft}`, paddingTop: 12 }}>
        <div style={{ flex: '0 0 auto' }}>
          <div style={{ fontSize: 12, color: p.muted }}>Since {m.inceptionDate}</div>
          {perf ? (
            <div style={{ fontSize: 24, fontWeight: 700, lineHeight: 1.2, color: up ? p.success : p.danger, fontVariantNumeric: 'tabular-nums' }}>{up ? '▲' : '▼'} {signed(perf.sincePct)}</div>
          ) : (
            <div style={{ fontSize: 13, color: p.warning, fontWeight: 600, paddingTop: 4 }}>History incomplete</div>
          )}
          {perf?.last30Pct != null ? <div style={{ fontSize: 12, color: p.muted }}>{signed(perf.last30Pct)} in 30 days</div> : null}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>{perf ? <Trace series={perf.series} up={up} id={`tr-${m.id}`} /> : null}</div>
      </Row>

      <div style={{ fontSize: 12, color: m.reviewedBy ? p.muted : p.warning }}>
        {m.reviewedBy ? <>Reviewed by <strong style={{ color: p.text }}>{m.reviewedBy}</strong></> : 'Not reviewed yet. It cannot be published until a reviewer is named.'}
      </div>
    </Card>
  );
}

export function ModelPortfoliosAdmin() {
  const [models, setModels] = useState<Model[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    try { setModels(await adminFetch<Model[]>('/admin/model-portfolios')); setError(null); } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(done: string, fn: () => Promise<unknown>) {
    setBusy(true);
    setMessage(null);
    try { await fn(); setMessage({ text: done }); await load(); } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(false); }
  }

  const total = draft ? draft.holdings.reduce((s, h) => s + (Number(h.weightPct) || 0), 0) : 0;
  const body = (d: Draft) => ({
    slug: d.slug, name: d.name, summary: d.summary, description: d.description, riskProfile: d.riskProfile || undefined, inceptionDate: d.inceptionDate, reviewedBy: d.reviewedBy || undefined,
    holdings: d.holdings.filter((h) => h.ticker.trim()).map((h) => ({ ticker: h.ticker.trim().toUpperCase(), weightPct: Number(h.weightPct), rationale: h.rationale.trim() || undefined })),
  });

  const save = () => draft && act(draft.id ? 'Saved.' : 'Created as a draft.', async () => {
    const r = draft.id
      ? await adminFetch<Model & { backToDraft?: boolean }>(`/admin/model-portfolios/${draft.id}`, { method: 'PUT', body: JSON.stringify(body(draft)) })
      : await adminFetch<Model>('/admin/model-portfolios', { method: 'POST', body: JSON.stringify(body(draft)) });
    setDraft(toDraft(r));
    if ((r as any).backToDraft) setMessage({ text: 'Saved. Because the weights changed, this model went back to draft: publish it again after it has been reviewed.' });
  });
  const publish = (m: Model) => window.confirm(`Publish "${m.name}"? It becomes public and members can copy its weights. Reviewed by: ${m.reviewedBy || '(nobody yet)'}.`) && act('Published.', () => adminFetch(`/admin/model-portfolios/${m.id}/publish`, { method: 'POST' }));
  const unpublish = (m: Model) => act('Back to draft.', () => adminFetch(`/admin/model-portfolios/${m.id}/unpublish`, { method: 'POST' }));
  const remove = (m: Model) => window.confirm(`Delete "${m.name}" permanently? Members who copied its weights keep their own targets.`) && act('Deleted.', async () => { await adminFetch(`/admin/model-portfolios/${m.id}`, { method: 'DELETE' }); if (draft?.id === m.id) setDraft(null); });

  const setHolding = (i: number, patch: Partial<Draft['holdings'][number]>) => draft && setDraft({ ...draft, holdings: draft.holdings.map((h, k) => (k === i ? { ...h, ...patch } : h)) });

  const pal = usePalette();
  const open = draft?.id ? models.find((x) => x.id === draft.id) : undefined;
  const published = models.filter((m) => m.status === 'published').length;
  const unreviewed = models.filter((m) => !m.reviewedBy?.trim()).length;
  const NewButton = <Button onClick={() => { setDraft(blank()); setMessage(null); }}>New model</Button>;

  if (error) return <Page title="Model portfolios"><Card><Typography textColor="danger600">Failed to load: {error}</Typography></Card></Page>;

  return (
    <Page
      title="Model portfolios"
      description="Illustrative NSE portfolios shown on the website, where members can compare them with their holdings and copy the weights. A model goes public only when someone qualified has reviewed it and is named on it. Performance is worked out from stored closing prices since the inception date, never typed in. Editing the weights of a published model sends it back to draft."
      actions={NewButton}
    >
      <Grid $min={200}>
        {loading ? [0, 1, 2].map((i) => <KpiSkeleton key={i} />) : (
          <>
            <Kpi label="Models" value={models.length} />
            <Kpi label="Published" value={published} hint="visible to the public" />
            <Kpi label="Waiting for a reviewer" value={unreviewed} hint="cannot be published yet" />
          </>
        )}
      </Grid>

      {message && (
        <div role="status" style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, background: message.bad ? pal.dangerSoft : pal.successSoft, color: message.bad ? pal.danger : pal.success }}>{message.text}</div>
      )}

      {loading ? (
        <Grid $min={340}>{[0, 1].map((i) => <Card key={i}><Skeleton $h={170} /></Card>)}</Grid>
      ) : models.length === 0 ? (
        <Card><EmptyState title="No models yet">Create one to see how it looks. It stays a draft until a reviewer is named and you publish it.</EmptyState></Card>
      ) : (
        <Grid $min={340}>
          {models.map((m) => <ModelCard key={m.id} m={m} selected={draft?.id === m.id} onOpen={() => { setDraft(toDraft(m)); setMessage(null); }} />)}
        </Grid>
      )}

      {draft && (
        <Split $ratio="3fr 2fr">
          <Card $pad={22}>
            <CardHead title={draft.id ? `Edit: ${draft.name || 'untitled'}` : 'New model'} hint="Everything here except the reviewer line is shown publicly once the model is published." />
            <Flex gap={3} wrap="wrap" alignItems="flex-start">
              <Box style={{ width: 260 }}><LTextInput label="Name" name="name" value={draft.name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, name: e.target.value })} /></Box>
              <Box style={{ width: 230 }}><LTextInput label="Address (slug)" name="slug" placeholder="steady-blue-chips" value={draft.slug} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, slug: e.target.value })} /></Box>
              <Box style={{ width: 190 }}>
                <LSingleSelect label="Risk profile" placeholder="Not set" value={draft.riskProfile} onChange={(v: string | number) => setDraft({ ...draft, riskProfile: String(v) })} onClear={() => setDraft({ ...draft, riskProfile: '' })}>
                  {RISKS.map((r) => <SingleSelectOption key={r} value={r}>{r}</SingleSelectOption>)}
                </LSingleSelect>
              </Box>
              <Box style={{ width: 170 }}><LTextInput label="Inception date" name="inception" placeholder="YYYY-MM-DD" value={draft.inceptionDate} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, inceptionDate: e.target.value })} /></Box>
            </Flex>
            <Box paddingTop={3}><LTextInput label="Summary (one sentence, shown on the list)" name="summary" value={draft.summary} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, summary: e.target.value })} /></Box>
            <Box paddingTop={3}><LTextarea label="How it is built and who it is for" name="description" value={draft.description} onChange={(e: React.ChangeEvent<HTMLTextAreaElement>) => setDraft({ ...draft, description: e.target.value })} /></Box>
            <Box paddingTop={3} style={{ maxWidth: 520 }}><LTextInput label="Reviewed by (name and credentials, required to publish)" name="reviewedBy" placeholder="Jane Kamau, CFA, CMA licence no. ..." value={draft.reviewedBy} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDraft({ ...draft, reviewedBy: e.target.value })} /></Box>

            <Box paddingTop={5}>
              <Flex justifyContent="space-between" alignItems="center" paddingBottom={2}>
                <Typography variant="delta">Holdings</Typography>
                <Badge tone={Math.abs(total - 100) < 0.01 ? 'success' : 'danger'}>Weights add up to {Math.round(total * 100) / 100}% (must be exactly 100)</Badge>
              </Flex>
              {draft.holdings.map((h, i) => (
                <Flex key={i} gap={2} paddingBottom={2} alignItems="flex-end">
                  <Box style={{ width: 110 }}><LTextInput label={i === 0 ? 'Stock' : `Stock ${i + 1}`} name={`t${i}`} placeholder="SCOM" value={h.ticker} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHolding(i, { ticker: e.target.value })} /></Box>
                  <Box style={{ width: 90 }}><LTextInput label="Weight %" name={`w${i}`} value={h.weightPct} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHolding(i, { weightPct: e.target.value })} /></Box>
                  <Box style={{ flex: 1 }}><LTextInput label="Why it is here (shown publicly)" name={`r${i}`} value={h.rationale} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setHolding(i, { rationale: e.target.value })} /></Box>
                  <Button size="S" variant="tertiary" disabled={draft.holdings.length <= 2} onClick={() => setDraft({ ...draft, holdings: draft.holdings.filter((_, k) => k !== i) })}>Remove</Button>
                </Flex>
              ))}
              <Button size="S" variant="secondary" disabled={draft.holdings.length >= 15} onClick={() => setDraft({ ...draft, holdings: [...draft.holdings, { ticker: '', weightPct: '', rationale: '' }] })}>Add a stock</Button>
            </Box>

            <Flex gap={2} paddingTop={6} wrap="wrap">
              <Button loading={busy} onClick={save}>{draft.id ? 'Save changes' : 'Create draft'}</Button>
              {open && (
                <>
                  {open.status === 'published' ? <Button variant="secondary" loading={busy} onClick={() => unpublish(open)}>Unpublish</Button> : <Button variant="secondary" loading={busy} onClick={() => publish(open)}>Publish</Button>}
                  <Button variant="danger-light" loading={busy} onClick={() => remove(open)}>Delete</Button>
                </>
              )}
              <Button variant="tertiary" onClick={() => setDraft(null)}>Close</Button>
            </Flex>
          </Card>

          <Stack>
            <Card $pad={22}>
              <CardHead title="Allocation" hint="Updates as you type." />
              {total > 0 ? <AllocationBar height={14} parts={weightsOf(draft.holdings.map((h) => ({ ticker: h.ticker.trim().toUpperCase() || '?', weightPct: Number(h.weightPct) || 0 })), pal)} /> : <EmptyState title="No weights yet" />}
            </Card>
            {open && (
              <Card $pad={22}>
                <CardHead title="Value of 100 invested at inception" hint={open.performance ? `Buy-and-hold to ${open.performance.asOf}. No fees, tax or dividends.` : 'Shown once every stock has prices from the inception date.'} />
                {open.performance ? <AreaTrend data={open.performance.series} x="date" series={[{ key: 'value', label: 'Value', color: open.performance.sincePct >= 0 ? pal.success : pal.danger }]} height={200} zoom format={(n) => n.toFixed(1)} xFormat={shortDay} /> : <EmptyState title="History incomplete">Move the inception date later or check the stock codes.</EmptyState>}
              </Card>
            )}
          </Stack>
        </Split>
      )}
    </Page>
  );
}
