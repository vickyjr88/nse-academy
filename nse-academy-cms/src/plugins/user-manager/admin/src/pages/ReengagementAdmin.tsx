import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Box, Button, Flex, Loader, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';
import { Pill, Stat, adminFetch, kes, when } from './_ops';

interface Rule { key: string; label: string; kind: 'learning' | 'promotional'; describe: string; cooldownDays: number; priority: number }
interface Config { enabled: boolean; promotionalAllowed: boolean; emailEnabled: boolean; pushEnabled: boolean; inAppEnabled: boolean; holdoutPct: number; disabledRules: string[]; updatedAt: string; updatedBy: string | null }
interface Status { config: Config; live: boolean; why: string; rules: Rule[] }
interface Segments { members: number; optedOut: number; sizes: Record<string, { matching: number; reachableNow: number }> }
interface Group { members: number; returned: number; upgraded: number; revenueKes: number; returnRatePct: number | null; upgradeRatePct: number | null }
interface Outcome { rule: string; nudged: Group; heldBack: Group; failed: number; returnLiftPts: number | null; upgradeLiftPts: number | null }
interface Overview { days: number; returnWindowDays: number; upgradeWindowDays: number; total: Outcome; byRule: Outcome[]; channels: Record<string, number> }
interface Recent { id: string; at: string; rule: string; status: string; channels: string[]; reason: string | null; userId: string; name: string; email: string }
interface Preview { evaluated: number; matched: number; nudged: number; heldBack: number; preview: { userId: string; name: string; email: string; rule: string; holdout: boolean; subject: string }[] }

const rate = (v: number | null) => (v === null ? '-' : `${v}%`);
const lift = (v: number | null) => (v === null ? '-' : `${v > 0 ? '+' : ''}${v} pts`);

/**
 * Behaviour-based re-engagement: the switches, how many members each rule matches now, what nudged members did next
 * compared with the held-back group, and the latest decisions. Nothing reaches members until it is switched on here AND
 * the API server has REENGAGEMENT_SENDS_ENABLED=true.
 */
export function ReengagementAdmin() {
  const navigate = useNavigate();
  const [status, setStatus] = useState<Status | null>(null);
  const [segments, setSegments] = useState<Segments | null>(null);
  const [overview, setOverview] = useState<Overview | null>(null);
  const [recent, setRecent] = useState<Recent[]>([]);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [days, setDays] = useState(30);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, seg, o, r] = await Promise.all([
        adminFetch<Status>('/admin/reengagement'),
        adminFetch<Segments>('/admin/reengagement/segments'),
        adminFetch<Overview>(`/admin/reengagement/overview?days=${days}`),
        adminFetch<Recent[]>('/admin/reengagement/recent?limit=40'),
      ]);
      setStatus(s); setSegments(seg); setOverview(o); setRecent(r); setError(null);
    } catch (e: any) { setError(e.message); } finally { setLoading(false); }
  }, [days]);
  useEffect(() => { load(); }, [load]);

  async function save(patch: Partial<Config>, confirmText?: string) {
    if (confirmText && !window.confirm(confirmText)) return;
    setBusy(true); setMessage(null);
    try {
      setStatus(await adminFetch<Status>('/admin/reengagement/config', { method: 'PUT', body: JSON.stringify(patch) }));
      setMessage({ text: 'Saved.' });
    } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(false); }
  }

  async function runPreview() {
    setBusy(true); setMessage(null);
    try { setPreview(await adminFetch<Preview>('/admin/reengagement/preview', { method: 'POST' })); } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(false); }
  }

  if (loading) return <Box padding={8} style={{ display: 'flex', justifyContent: 'center' }}><Loader>Loading re-engagement…</Loader></Box>;
  if (error || !status || !segments || !overview) return <Box padding={8}><Typography textColor="danger600">Failed to load: {error}</Typography></Box>;

  const cfg = status.config;
  const label = (key: string) => status.rules.find((r) => r.key === key)?.label ?? key;
  const toggleRule = (key: string) => save({ disabledRules: cfg.disabledRules.includes(key) ? cfg.disabledRules.filter((k) => k !== key) : [...cfg.disabledRules, key] });
  const t = overview.total;

  return (
    <Box padding={8}>
      <Box paddingBottom={4}>
        <Typography variant="alpha">Re-engagement</Typography>
        <Box paddingTop={2}>
          <Typography textColor="neutral600">
            Nudges picked from what each member does or stops doing, twice a day (10:00 and 16:00 Nairobi). At most one every 3 days and two a week,
            none within a day of a lifecycle email, and only from 08:00 to 20:00. {cfg.holdoutPct}% of members are held back so you can see what the nudges change.
          </Typography>
        </Box>
      </Box>

      <Box paddingBottom={6}>
        <Box padding={4} background={status.live ? 'success100' : 'neutral100'} hasRadius>
          <Flex justifyContent="space-between" alignItems="center" gap={4} wrap="wrap">
            <Box>
              <Typography variant="delta">{status.live ? 'Sending' : 'Not sending'}</Typography>
              <Box paddingTop={1}><Typography textColor="neutral600">{status.why}</Typography></Box>
            </Box>
            <Flex gap={2} wrap="wrap">
              {cfg.enabled
                ? <Button variant="danger-light" disabled={busy} onClick={() => save({ enabled: false })}>Switch off</Button>
                : <Button disabled={busy} onClick={() => save({ enabled: true }, 'Switch re-engagement on? Members will start getting nudges on the next scheduled run (if the server switch is also on). Run a preview first to see who would get what.')}>Switch on</Button>}
              <Button variant="secondary" disabled={busy} onClick={runPreview}>Preview who would get what</Button>
            </Flex>
          </Flex>
        </Box>
        <Box paddingTop={3}>
          <Flex gap={2} wrap="wrap">
            <Button size="S" variant={cfg.promotionalAllowed ? 'default' : 'tertiary'} disabled={busy}
              onClick={() => save({ promotionalAllowed: !cfg.promotionalAllowed }, cfg.promotionalAllowed ? undefined : 'Allow upgrade, referral and win-back nudges? Only do this once you are sure members agreed to promotional messages.')}>
              Promotional nudges: {cfg.promotionalAllowed ? 'allowed' : 'off'}
            </Button>
            <Button size="S" variant={cfg.emailEnabled ? 'default' : 'tertiary'} disabled={busy} onClick={() => save({ emailEnabled: !cfg.emailEnabled })}>Email: {cfg.emailEnabled ? 'on' : 'off'}</Button>
            <Button size="S" variant={cfg.pushEnabled ? 'default' : 'tertiary'} disabled={busy} onClick={() => save({ pushEnabled: !cfg.pushEnabled })}>App push: {cfg.pushEnabled ? 'on' : 'off'}</Button>
            <Button size="S" variant={cfg.inAppEnabled ? 'default' : 'tertiary'} disabled={busy} onClick={() => save({ inAppEnabled: !cfg.inAppEnabled })}>In-app bell: {cfg.inAppEnabled ? 'on' : 'off'}</Button>
            {[0, 10, 20].map((p) => (
              <Button key={p} size="S" variant={cfg.holdoutPct === p ? 'default' : 'tertiary'} disabled={busy} onClick={() => save({ holdoutPct: p })}>Hold back {p}%</Button>
            ))}
          </Flex>
        </Box>
        {message ? <Box paddingTop={2}><Typography textColor={message.bad ? 'danger600' : 'success600'}>{message.text}</Typography></Box> : null}
      </Box>

      {preview ? (
        <Box paddingBottom={6}>
          <Typography variant="beta">Preview: if it ran now</Typography>
          <Box paddingTop={2}><Typography textColor="neutral600">{preview.nudged} would be nudged and {preview.heldBack} held back, out of {preview.evaluated} members ({preview.matched} match a rule). Nothing was sent or saved.</Typography></Box>
          {preview.preview.length > 0 ? (
            <Box paddingTop={3}>
              <Table colCount={3} rowCount={Math.min(preview.preview.length, 50) + 1}>
                <Thead><Tr><Th><Typography variant="sigma">Member</Typography></Th><Th><Typography variant="sigma">Nudge</Typography></Th><Th><Typography variant="sigma">Email subject</Typography></Th></Tr></Thead>
                <Tbody>
                  {preview.preview.slice(0, 50).map((p) => (
                    <Tr key={p.userId} onClick={() => navigate(`/plugins/user-manager/members/${p.userId}`)} style={{ cursor: 'pointer' }}>
                      <Td><Typography>{p.name} <Typography textColor="neutral500">{p.email}</Typography></Typography></Td>
                      <Td><Typography>{label(p.rule)} {p.holdout ? <Pill kind="neutral">held back</Pill> : null}</Typography></Td>
                      <Td><Typography>{p.subject}</Typography></Td>
                    </Tr>
                  ))}
                </Tbody>
              </Table>
            </Box>
          ) : null}
        </Box>
      ) : null}

      <Box paddingBottom={6}>
        <Flex justifyContent="space-between" alignItems="center">
          <Typography variant="beta">What the nudges led to</Typography>
          <Flex gap={1}>{[7, 30, 90].map((d) => <Button key={d} size="S" variant={days === d ? 'default' : 'tertiary'} onClick={() => setDays(d)}>{d} days</Button>)}</Flex>
        </Flex>
        <Box paddingTop={3}>
          <Flex gap={3} wrap="wrap">
            <Stat label="Nudged" value={t.nudged.members} note={Object.entries(overview.channels).map(([c, n]) => `${n} ${c.replace('_', '-')}`).join(', ') || 'none yet'} />
            <Stat label={`Came back in ${overview.returnWindowDays} days`} value={rate(t.nudged.returnRatePct)} note={`held back: ${rate(t.heldBack.returnRatePct)} (${lift(t.returnLiftPts)})`} />
            <Stat label={`Paid in ${overview.upgradeWindowDays} days`} value={rate(t.nudged.upgradeRatePct)} note={`held back: ${rate(t.heldBack.upgradeRatePct)} (${lift(t.upgradeLiftPts)})`} />
            <Stat label="Revenue after a nudge" value={kes(t.nudged.revenueKes)} note={`held back: ${kes(t.heldBack.revenueKes)}`} />
          </Flex>
        </Box>
        <Box paddingTop={2}><Typography variant="pi" textColor="neutral500">Recent nudges are still inside their {overview.returnWindowDays}- and {overview.upgradeWindowDays}-day windows, so their numbers can still grow. The held-back group is the fair comparison: same rules, no message.</Typography></Box>
        {overview.byRule.length > 0 ? (
          <Box paddingTop={3}>
            <Table colCount={6} rowCount={overview.byRule.length + 1}>
              <Thead><Tr>
                <Th><Typography variant="sigma">Nudge</Typography></Th><Th><Typography variant="sigma">Nudged / held back</Typography></Th>
                <Th><Typography variant="sigma">Came back</Typography></Th><Th><Typography variant="sigma">Paid</Typography></Th>
                <Th><Typography variant="sigma">Revenue</Typography></Th><Th><Typography variant="sigma">Failed</Typography></Th>
              </Tr></Thead>
              <Tbody>
                {overview.byRule.map((o) => (
                  <Tr key={o.rule}>
                    <Td><Typography>{label(o.rule)}</Typography></Td>
                    <Td><Typography>{o.nudged.members} / {o.heldBack.members}</Typography></Td>
                    <Td><Typography>{rate(o.nudged.returnRatePct)} vs {rate(o.heldBack.returnRatePct)} <Typography textColor="neutral500">{lift(o.returnLiftPts)}</Typography></Typography></Td>
                    <Td><Typography>{rate(o.nudged.upgradeRatePct)} vs {rate(o.heldBack.upgradeRatePct)} <Typography textColor="neutral500">{lift(o.upgradeLiftPts)}</Typography></Typography></Td>
                    <Td><Typography>{kes(o.nudged.revenueKes)}</Typography></Td>
                    <Td><Typography>{o.failed}</Typography></Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        ) : <Box paddingTop={3}><Typography textColor="neutral600">No nudges in this period yet.</Typography></Box>}
      </Box>

      <Box paddingBottom={6}>
        <Typography variant="beta">Rules and who they match now</Typography>
        <Box paddingTop={2}><Typography textColor="neutral600">{segments.members} members, {segments.optedOut} of them turned off tips and reminders. "Could nudge now" is after caps, cooldowns and opt-outs, with every rule counted as if allowed.</Typography></Box>
        <Box paddingTop={3}>
          <Table colCount={5} rowCount={status.rules.length + 1}>
            <Thead><Tr>
              <Th><Typography variant="sigma">Nudge</Typography></Th><Th><Typography variant="sigma">Who</Typography></Th>
              <Th><Typography variant="sigma">Match now</Typography></Th><Th><Typography variant="sigma">Could nudge now</Typography></Th><Th><Typography variant="sigma">On</Typography></Th>
            </Tr></Thead>
            <Tbody>
              {status.rules.map((r) => {
                const off = cfg.disabledRules.includes(r.key);
                const blocked = r.kind === 'promotional' && !cfg.promotionalAllowed;
                return (
                  <Tr key={r.key}>
                    <Td><Typography fontWeight="semiBold">{r.label}</Typography><Box><Pill kind={r.kind === 'learning' ? 'success' : 'warning'}>{r.kind}</Pill></Box></Td>
                    <Td><Typography variant="pi">{r.describe} Not again for {r.cooldownDays >= 3650 ? 'ever' : `${r.cooldownDays} days`}.</Typography></Td>
                    <Td><Typography>{segments.sizes[r.key]?.matching ?? 0}</Typography></Td>
                    <Td><Typography>{segments.sizes[r.key]?.reachableNow ?? 0}</Typography></Td>
                    <Td>
                      <Button size="S" variant={off ? 'tertiary' : 'secondary'} disabled={busy} onClick={() => toggleRule(r.key)}>{off ? 'Off' : blocked ? 'On (needs promotional)' : 'On'}</Button>
                    </Td>
                  </Tr>
                );
              })}
            </Tbody>
          </Table>
        </Box>
      </Box>

      <Box>
        <Typography variant="beta">Latest decisions</Typography>
        {recent.length === 0 ? <Box paddingTop={2}><Typography textColor="neutral600">Nothing yet.</Typography></Box> : (
          <Box paddingTop={3}>
            <Table colCount={5} rowCount={recent.length + 1}>
              <Thead><Tr><Th><Typography variant="sigma">When</Typography></Th><Th><Typography variant="sigma">Member</Typography></Th><Th><Typography variant="sigma">Nudge</Typography></Th><Th><Typography variant="sigma">Result</Typography></Th><Th><Typography variant="sigma">Note</Typography></Th></Tr></Thead>
              <Tbody>
                {recent.map((r) => (
                  <Tr key={r.id} onClick={() => navigate(`/plugins/user-manager/members/${r.userId}`)} style={{ cursor: 'pointer' }}>
                    <Td><Typography>{when(r.at)}</Typography></Td>
                    <Td><Typography>{r.name} <Typography textColor="neutral500">{r.email}</Typography></Typography></Td>
                    <Td><Typography>{label(r.rule)}</Typography></Td>
                    <Td><Pill kind={r.status === 'sent' ? 'success' : r.status === 'failed' ? 'danger' : 'neutral'}>{r.status === 'holdout' ? 'held back' : r.status}</Pill> <Typography variant="pi">{r.channels.join(', ')}</Typography></Td>
                    <Td><Typography variant="pi" textColor="neutral500">{r.reason ?? ''}</Typography></Td>
                  </Tr>
                ))}
              </Tbody>
            </Table>
          </Box>
        )}
      </Box>
    </Box>
  );
}

export default ReengagementAdmin;
