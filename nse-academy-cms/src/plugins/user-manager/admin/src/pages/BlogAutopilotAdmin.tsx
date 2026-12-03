import React, { useEffect, useState } from 'react';
import { Button } from '@strapi/design-system';
import { adminFetch, when } from './_ops';
import { useApi } from '../ui/api';
import { Page } from '../ui/page';
import { Badge, Card, CardHead, EmptyState, Grid, Row, Skeleton, Stack } from '../ui/primitives';
import { usePalette } from '../ui/theme';

type Mode = 'off' | 'draft' | 'publish';
interface Config { enabled: boolean; dailyCap: number; emailCopy: boolean; categories: Record<string, { mode: Mode }> }
interface Post { id: string; category: string; key: string; title: string; slug: string; status: string; attempts: number; note: string | null; emailedAt: string | null; createdAt: string; sources: { title: string; url: string }[] }
interface Overview { config: Config; status: { cmsTokenSet: boolean; cmsTokenName: string | null; cmsRefused: boolean; searchConfigured: boolean; aiConfigured: boolean; postedToday: number }; categories: string[]; posts: Post[] }
interface RunResult { status: string; title?: string; url?: string; note?: string; preview?: { title: string; excerpt: string; body: string; sources: { title: string; url: string }[]; problems: string[] } }

const WHEN: Record<string, string> = {
  'Daily Update': 'Weekdays from 21:10, once the day\'s report is out',
  'Weekly Roundup': 'Fridays from 21:30, once Friday\'s report is out',
  'Market Analysis': 'Sundays from 10:00',
  'NSE News': 'Weekdays, within half an hour of a confirmed dividend announcement',
  'IPO Watch': 'Mondays from 09:30, only if recent sources are found',
  'Stock Deep Dive': 'Wednesdays from 10:00',
  'Investor Education': 'Saturdays from 09:00, one topic a week',
};
const MODE_LABEL: Record<Mode, string> = { off: 'Off', draft: 'Save as draft', publish: 'Publish automatically' };
const STATUS_TONE: Record<string, string> = { published: 'success', draft: 'primary', skipped: 'warning', failed: 'danger', working: 'neutral' };

export function BlogAutopilotAdmin() {
  const { data, error, loading, reload } = useApi<Overview>('/admin/blog-autopilot');
  const p = usePalette();
  const [config, setConfig] = useState<Config | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);
  const [result, setResult] = useState<{ category: string; run: RunResult } | null>(null);

  useEffect(() => { if (data) setConfig(data.config); }, [data]);

  const dirty = !!data && !!config && JSON.stringify(data.config) !== JSON.stringify(config);

  async function save() {
    if (!config) return;
    setBusy('save');
    setMessage(null);
    try { await adminFetch('/admin/blog-autopilot/config', { method: 'PUT', body: JSON.stringify(config) }); setMessage({ text: 'Saved.' }); reload(); } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(null); }
  }

  async function run(category: string, dryRun: boolean) {
    if (!dryRun && !window.confirm(`Write and post a ${category} now? It goes out under the "${config?.categories[category]?.mode}" setting and an email copy is sent.`)) return;
    setBusy(`${category}:${dryRun ? 'preview' : 'post'}`);
    setMessage(null);
    setResult(null);
    try { setResult({ category, run: await adminFetch<RunResult>('/admin/blog-autopilot/run', { method: 'POST', body: JSON.stringify({ category, dryRun }) }) }); if (!dryRun) reload(); } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(null); }
  }

  const setMode = (c: string, mode: Mode) => config && setConfig({ ...config, categories: { ...config.categories, [c]: { mode } } });
  const select: React.CSSProperties = { height: 36, padding: '0 10px', borderRadius: 6, border: `1px solid ${p.border}`, background: p.surface, color: p.text, fontSize: 13 };

  return (
    <Page
      title="Blog autopilot"
      description="Writes the blog for you. Each post is built from NSE Academy's own prices and records, with extra context from web search that must cite its sources and use only figures those sources contain. Every post is emailed to the admin address so it can be checked."
      actions={<Button disabled={!dirty} loading={busy === 'save'} onClick={save}>Save changes</Button>}
    >
      {error && <Card><div style={{ color: p.danger }}>Failed to load: {error}</div></Card>}
      {message && <div role="status" style={{ padding: '10px 14px', borderRadius: 8, fontSize: 13.5, fontWeight: 600, background: message.bad ? p.dangerSoft : p.successSoft, color: message.bad ? p.danger : p.success }}>{message.text}</div>}

      {loading || !config || !data ? <Skeleton $h={90} /> : (
        <>
          <Grid $min={220}>
            {[
              ['Can write to the blog', data.status.cmsTokenSet && !data.status.cmsRefused, data.status.cmsRefused ? 'The CMS refused the token. In Strapi, Settings, API Tokens: give it permission to create and update Articles, or create a new token and set CMS_WRITE_TOKEN.' : 'Set CMS_WRITE_TOKEN on the server: a Strapi API token that can create and update articles.', data.status.cmsTokenName === 'CMS_API_TOKEN' ? 'Using the shared CMS token. For tighter security, create CMS_WRITE_TOKEN limited to creating and updating articles.' : undefined],
              ['Web search', data.status.searchConfigured, 'Set TAVILY_API_KEY. Without it posts have no outside context, and IPO Watch, Stock Deep Dive and Investor Education cannot be written.'],
              ['Writer (AI)', data.status.aiConfigured, 'Set OPENROUTER_API_KEY.'],
            ].map(([label, ok, fix, note]) => (
              <Card key={label as string} $pad={16}>
                <Row $justify="space-between"><span style={{ fontSize: 13, color: p.muted }}>{label as string}</span><Badge tone={ok ? 'success' : 'danger'}>{ok ? 'Ready' : label === 'Can write to the blog' && data.status.cmsRefused ? 'Refused' : 'Not set'}</Badge></Row>
                {!ok && <div style={{ fontSize: 12, color: p.muted, marginTop: 6 }}>{fix as string}</div>}
                {ok && note ? <div style={{ fontSize: 12, color: p.warning, marginTop: 6 }}>{note as string}</div> : null}
              </Card>
            ))}
            <Card $pad={16}><div style={{ fontSize: 13, color: p.muted }}>Posted today</div><div style={{ fontSize: 28, fontWeight: 700, color: p.text }}>{data.status.postedToday}<span style={{ fontSize: 14, color: p.muted, fontWeight: 400 }}> of {config.dailyCap}</span></div></Card>
          </Grid>

          <Card>
            <CardHead title="Settings" hint="The master switch stops every category at once. The daily cap counts posts and drafts together." />
            <Stack $gap={12}>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: p.text }}>
                <input type="checkbox" checked={config.enabled} onChange={(e) => setConfig({ ...config, enabled: e.target.checked })} />
                <span><strong>Autopilot is {config.enabled ? 'on' : 'off'}.</strong> {config.enabled ? 'Switch off to stop all posting.' : 'Nothing will be posted.'}</span>
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: p.text }}>
                <input type="checkbox" checked={config.emailCopy} onChange={(e) => setConfig({ ...config, emailCopy: e.target.checked })} />
                Email a copy of every post, with its sources, to the admin address
              </label>
              <label style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14, color: p.text }}>
                Most posts a day
                <input type="number" min={0} max={20} value={config.dailyCap} onChange={(e) => setConfig({ ...config, dailyCap: Number(e.target.value) })} style={{ ...select, width: 80 }} />
              </label>
            </Stack>
          </Card>

          <Card>
            <CardHead title="Categories" hint="Preview builds and checks a post without publishing anything. Post now publishes one under the setting beside it." />
            <Stack $gap={0}>
              {data.categories.map((c) => (
                <Row key={c} $justify="space-between" $wrap $gap={12} style={{ padding: '14px 0', borderTop: `1px solid ${p.soft}` }}>
                  <div style={{ minWidth: 220, flex: '1 1 260px' }}>
                    <div style={{ fontWeight: 700, color: p.text }}>{c}</div>
                    <div style={{ fontSize: 12.5, color: p.muted }}>{WHEN[c]}</div>
                  </div>
                  <Row $gap={8} $wrap>
                    <select aria-label={`${c} mode`} value={config.categories[c]?.mode ?? 'off'} onChange={(e) => setMode(c, e.target.value as Mode)} style={select}>
                      {(['off', 'draft', 'publish'] as Mode[]).map((m) => <option key={m} value={m}>{MODE_LABEL[m]}</option>)}
                    </select>
                    <Button size="S" variant="secondary" loading={busy === `${c}:preview`} onClick={() => run(c, true)}>Preview</Button>
                    <Button size="S" variant="tertiary" disabled={!data.status.cmsTokenSet || config.categories[c]?.mode === 'off' || dirty} loading={busy === `${c}:post`} onClick={() => run(c, false)}>Post now</Button>
                  </Row>
                </Row>
              ))}
            </Stack>
          </Card>

          {result && (
            <Card>
              <CardHead title={`${result.category}: ${result.run.status === 'preview' ? 'preview' : result.run.status}`} hint={result.run.note} />
              {result.run.preview ? (
                <Stack $gap={10}>
                  <div style={{ fontSize: 18, fontWeight: 700, color: p.text }}>{result.run.preview.title}</div>
                  {result.run.preview.problems.length > 0 && <div style={{ fontSize: 13, color: p.warning }}>The writer's text did not pass checking: {result.run.preview.problems.slice(0, 3).join('; ')}</div>}
                  {result.run.preview.body ? <pre style={{ whiteSpace: 'pre-wrap', fontFamily: 'inherit', fontSize: 13.5, lineHeight: 1.55, color: p.text, margin: 0, maxHeight: 420, overflow: 'auto', padding: 12, background: p.surfaceAlt, borderRadius: 8 }}>{result.run.preview.body}</pre> : <div style={{ color: p.muted }}>Nothing would be posted: {result.run.note}</div>}
                  {result.run.preview.sources.length > 0 && <div style={{ fontSize: 12.5, color: p.muted }}>Sources: {result.run.preview.sources.map((s) => s.title || s.url).join(' · ')}</div>}
                </Stack>
              ) : result.run.url ? <a href={result.run.url} target="_blank" rel="noreferrer" style={{ color: p.primary, fontWeight: 600 }}>{result.run.title}</a> : <EmptyState title={result.run.status === 'nothing-due' ? 'Nothing is due for this category right now' : result.run.status}>{result.run.note}</EmptyState>}
            </Card>
          )}

          <Card>
            <CardHead title="Recent posts" hint="What the autopilot has written, newest first. To take a post down, unpublish it in the Article section of this admin." />
            {data.posts.length === 0 ? <EmptyState title="Nothing yet">Posts appear here as the schedule runs.</EmptyState> : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                  <thead><tr style={{ textAlign: 'left', color: p.muted }}>{['When', 'Category', 'Post', 'Status', 'Emailed', 'Note'].map((h) => <th key={h} style={{ padding: '6px 8px', fontWeight: 600 }}>{h}</th>)}</tr></thead>
                  <tbody>
                    {data.posts.map((r) => (
                      <tr key={r.id} style={{ borderTop: `1px solid ${p.soft}` }}>
                        <td style={{ padding: '8px', whiteSpace: 'nowrap', color: p.muted }}>{when(r.createdAt)}</td>
                        <td style={{ padding: '8px', whiteSpace: 'nowrap' }}>{r.category}</td>
                        <td style={{ padding: '8px', minWidth: 220 }}>{r.slug && r.status === 'published' ? <a href={`https://nseacademy.co.ke/blog/${r.slug}`} target="_blank" rel="noreferrer" style={{ color: p.primary, fontWeight: 600 }}>{r.title}</a> : r.title || r.key}</td>
                        <td style={{ padding: '8px' }}><Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{r.status}</Badge></td>
                        <td style={{ padding: '8px', color: p.muted }}>{r.emailedAt ? 'yes' : '-'}</td>
                        <td style={{ padding: '8px', color: p.muted, maxWidth: 320 }}>{r.note ?? ''}{r.attempts > 1 ? ` (attempt ${r.attempts})` : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </Page>
  );
}
