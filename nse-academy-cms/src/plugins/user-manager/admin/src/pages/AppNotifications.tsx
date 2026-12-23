import React, { useCallback, useEffect, useState } from 'react';
import { Box, Button, Checkbox, Flex, Loader, SingleSelectOption, Table, Tbody, Td, Th, Thead, Tr, Typography } from '@strapi/design-system';
import { LSingleSelect, LTextInput, LTextarea, Pill, Stat, adminFetch, when } from './_ops';

type Kind = 'all' | 'tier' | 'tag' | 'behaviour' | 'app';
interface Destination { key: string; label: string; appRoute: string; webLink: string }
interface Options {
  push: { configured: boolean; devices: number; members: number };
  members: number;
  destinations: Destination[];
  tiers: string[];
  behaviours: { key: string; label: string; describe: string }[];
  tags: { id: string; name: string; members: number }[];
}
interface Preview { label: string; members: number; withApp: number; pushConfigured: boolean }
interface Campaign {
  id: string; title: string; body: string; audienceLabel: string; channels: string[]; status: string; test: boolean;
  members: number; inApp: number; pushDevices: number; pushSent: number; pushFailed: number; readCount: number; error: string | null;
  createdBy: string | null; createdAt: string;
}

const KIND_LABEL: Record<Kind, string> = {
  all: 'All members',
  tier: 'Members on a plan',
  behaviour: 'A behaviour segment',
  tag: 'Members with a tag',
  app: 'Members with app notifications on',
};

/**
 * Send an announcement to members: it lands in their notification inbox (the bell on the website, the inbox in the app)
 * and as a push on every phone where they switched notifications on. Test it on your own account first.
 */
export function AppNotifications() {
  const [opts, setOpts] = useState<Options | null>(null);
  const [history, setHistory] = useState<Campaign[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [destination, setDestination] = useState('home');
  const [kind, setKind] = useState<Kind>('all');
  const [value, setValue] = useState('');
  const [skipOptedOut, setSkipOptedOut] = useState(true);
  const [inApp, setInApp] = useState(true);
  const [push, setPush] = useState(true);
  const [preview, setPreview] = useState<Preview | null>(null);
  const [testEmails, setTestEmails] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; bad?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const [o, h] = await Promise.all([adminFetch<Options>('/admin/announcements/options'), adminFetch<Campaign[]>('/admin/announcements?limit=30')]);
      setOpts(o); setHistory(h); setError(null);
    } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  // A campaign that is still going out is re-read every few seconds.
  useEffect(() => {
    if (!history.some((c) => c.status === 'sending')) return;
    const t = setTimeout(() => adminFetch<Campaign[]>('/admin/announcements?limit=30').then(setHistory).catch(() => {}), 4000);
    return () => clearTimeout(t);
  }, [history]);

  const audience = { kind, value: kind === 'all' || kind === 'app' ? undefined : value, skipOptedOut };
  const audienceReady = kind === 'all' || kind === 'app' || !!value;

  useEffect(() => {
    setPreview(null); setConfirmed(false);
    if (!audienceReady) return;
    let cancelled = false;
    adminFetch<Preview>('/admin/announcements/preview', { method: 'POST', body: JSON.stringify(audience) })
      .then((p) => { if (!cancelled) setPreview(p); })
      .catch((e) => { if (!cancelled) setMessage({ text: e.message, bad: true }); });
    return () => { cancelled = true; };
  }, [kind, value, skipOptedOut]); // eslint-disable-line react-hooks/exhaustive-deps

  const payload = { title, body, destination, audience, inApp, push };
  const contentReady = title.trim().length >= 3 && body.trim().length >= 3;

  async function sendTest() {
    const emails = testEmails.split(/[\s,;]+/).map((e) => e.trim()).filter(Boolean).slice(0, 5);
    if (emails.length === 0) { setMessage({ text: 'Type your own email (or a few, separated by commas) to test with.', bad: true }); return; }
    setBusy(true); setMessage(null);
    const lines: string[] = [];
    let bad = false;
    for (const email of emails) {
      try {
        const r = await adminFetch<Campaign & { phones: number }>('/admin/announcements/test', { method: 'POST', body: JSON.stringify({ ...payload, email }) });
        lines.push(`${email}: in the inbox${push ? `, pushed to ${r.pushSent} of ${r.phones} phone${r.phones === 1 ? '' : 's'}` : ''}${r.pushFailed ? ` (${r.pushFailed} failed)` : ''}.`);
      } catch (e: any) { bad = true; lines.push(`${email}: ${e.message}`); }
    }
    setMessage({ text: lines.join(' '), bad });
    setBusy(false);
    load();
  }

  async function send() {
    if (!preview) return;
    if (!window.confirm(`Send "${title.trim()}" to ${preview.members.toLocaleString()} members now? This cannot be taken back.`)) return;
    setBusy(true); setMessage(null);
    try {
      await adminFetch<Campaign>('/admin/announcements/send', { method: 'POST', body: JSON.stringify({ ...payload, expectedMembers: preview.members }) });
      setMessage({ text: 'Sending. The list below shows how it goes.' });
      setTitle(''); setBody(''); setConfirmed(false);
      load();
    } catch (e: any) { setMessage({ text: e.message, bad: true }); } finally { setBusy(false); }
  }

  if (error) return <Box padding={8}><Typography textColor="danger600">Failed to load: {error}</Typography></Box>;
  if (!opts) return <Box padding={8} style={{ display: 'flex', justifyContent: 'center' }}><Loader>Loading…</Loader></Box>;

  const dest = opts.destinations.find((d) => d.key === destination);

  return (
    <Box padding={8}>
      <Box paddingBottom={4}>
        <Typography variant="alpha">App notifications</Typography>
        <Box paddingTop={2}>
          <Typography textColor="neutral600">
            An announcement goes to each member's notification inbox (the bell on the website, the inbox in the app) and as a push to every
            phone where they turned notifications on. Send a test to your own account first.
          </Typography>
        </Box>
      </Box>

      <Box paddingBottom={6}>
        <Flex gap={3} wrap="wrap">
          <Stat label="Members" value={opts.members.toLocaleString()} />
          <Stat label="Phones with notifications on" value={opts.push.devices.toLocaleString()} note={`${opts.push.members.toLocaleString()} members`} />
          <Stat label="App push" value={opts.push.configured ? 'Connected' : 'Not connected'} note={opts.push.configured ? 'Firebase Cloud Messaging' : 'The server needs FIREBASE_SERVICE_ACCOUNT_JSON'} />
        </Flex>
      </Box>

      <Box paddingBottom={6} style={{ maxWidth: 760 }}>
        <Typography variant="beta">New announcement</Typography>
        <Flex direction="column" alignItems="stretch" gap={4} paddingTop={3}>
          <LTextInput label={`Title (${title.trim().length}/65)`} value={title} maxLength={65} placeholder="New: six lessons on derivatives" onChange={(e: any) => setTitle(e.target.value)} />
          <LTextarea label={`Message (${body.trim().length}/240)`} value={body} maxLength={240} placeholder="Futures and options at the NSE, explained in plain words. Start the first lesson today." onChange={(e: any) => setBody(e.target.value)} />
          <Flex gap={4} wrap="wrap" alignItems="flex-start">
            <Box style={{ width: 300 }}>
              <LSingleSelect label="A tap opens" value={destination} onChange={(v: string) => setDestination(v)}>
                {opts.destinations.map((d) => <SingleSelectOption key={d.key} value={d.key}>{d.label}</SingleSelectOption>)}
              </LSingleSelect>
              {dest ? <Typography variant="pi" textColor="neutral500">App: {dest.appRoute} · Website: {dest.webLink}</Typography> : null}
            </Box>
            <Flex direction="column" alignItems="flex-start" gap={1} paddingTop={5}>
              <Checkbox checked={inApp} onCheckedChange={(c: boolean) => setInApp(!!c)}>Notification inbox (website and app)</Checkbox>
              <Checkbox checked={push} onCheckedChange={(c: boolean) => setPush(!!c)}>Push to phones</Checkbox>
            </Flex>
          </Flex>

          <Flex gap={4} wrap="wrap" alignItems="flex-start">
            <Box style={{ width: 300 }}>
              <LSingleSelect label="Audience" value={kind} onChange={(v: string) => { setKind(v as Kind); setValue(''); }}>
                {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <SingleSelectOption key={k} value={k}>{KIND_LABEL[k]}</SingleSelectOption>)}
              </LSingleSelect>
            </Box>
            {kind === 'tier' ? (
              <Box style={{ width: 260 }}>
                <LSingleSelect label="Plan" value={value} placeholder="Pick a plan" onChange={(v: string) => setValue(v)}>
                  {opts.tiers.map((t) => <SingleSelectOption key={t} value={t}>{t.replace(/^./, (c) => c.toUpperCase())}</SingleSelectOption>)}
                </LSingleSelect>
              </Box>
            ) : null}
            {kind === 'behaviour' ? (
              <Box style={{ width: 300 }}>
                <LSingleSelect label="Segment" value={value} placeholder="Pick a segment" onChange={(v: string) => setValue(v)}>
                  {opts.behaviours.map((b) => <SingleSelectOption key={b.key} value={b.key}>{b.label}</SingleSelectOption>)}
                </LSingleSelect>
                {value ? <Typography variant="pi" textColor="neutral500">{opts.behaviours.find((b) => b.key === value)?.describe}</Typography> : null}
              </Box>
            ) : null}
            {kind === 'tag' ? (
              <Box style={{ width: 300 }}>
                <LSingleSelect label="Tag" value={value} placeholder={opts.tags.length ? 'Pick a tag' : 'No tags yet'} disabled={!opts.tags.length} onChange={(v: string) => setValue(v)}>
                  {opts.tags.map((t) => <SingleSelectOption key={t.id} value={t.id}>{t.name} ({t.members})</SingleSelectOption>)}
                </LSingleSelect>
              </Box>
            ) : null}
            <Box paddingTop={5}>
              <Checkbox checked={skipOptedOut} onCheckedChange={(c: boolean) => setSkipOptedOut(!!c)}>Leave out members who turned off tips and reminders</Checkbox>
            </Box>
          </Flex>
          <Typography variant="pi" textColor="neutral600">
            {!audienceReady ? 'Pick who it goes to.' : preview
              ? `Reaches ${preview.members.toLocaleString()} member${preview.members === 1 ? '' : 's'}; ${preview.withApp.toLocaleString()} of them have a phone with notifications on.${!preview.pushConfigured && push ? ' Push is not connected on the server yet, so only the inbox would get it.' : ''}`
              : 'Counting…'}
          </Typography>

          <Box padding={4} background="neutral100" hasRadius>
            <Typography variant="delta">1. Test it</Typography>
            <Flex gap={2} alignItems="flex-end" paddingTop={2} wrap="wrap">
              <Box style={{ flex: '1 1 320px' }}>
                <LTextInput label="Send only to these member emails (up to 5, separated by commas)" value={testEmails} placeholder="you@example.com" onChange={(e: any) => setTestEmails(e.target.value)} />
              </Box>
              <Button variant="secondary" disabled={busy || !contentReady} onClick={sendTest}>Send test</Button>
            </Flex>
          </Box>

          <Box padding={4} background="neutral100" hasRadius>
            <Typography variant="delta">2. Send to the audience</Typography>
            <Flex direction="column" alignItems="flex-start" gap={3} paddingTop={2}>
              <Checkbox checked={confirmed} disabled={!contentReady || !preview || preview.members === 0} onCheckedChange={(c: boolean) => setConfirmed(!!c)}>
                I tested it and want {preview ? preview.members.toLocaleString() : 'these'} members to get it now
              </Checkbox>
              <Button disabled={busy || !confirmed || !contentReady || !preview} onClick={send}>Send to {preview ? preview.members.toLocaleString() : ''} members</Button>
            </Flex>
          </Box>
          {message ? <Typography textColor={message.bad ? 'danger600' : 'success600'}>{message.text}</Typography> : null}
        </Flex>
      </Box>

      <Box>
        <Typography variant="beta">Sent</Typography>
        {history.length === 0 ? <Box paddingTop={2}><Typography textColor="neutral600">Nothing sent yet.</Typography></Box> : (
          <Box paddingTop={3}>
            <Table colCount={5} rowCount={history.length + 1}>
              <Thead><Tr>
                <Th><Typography variant="sigma">When</Typography></Th><Th><Typography variant="sigma">Announcement</Typography></Th>
                <Th><Typography variant="sigma">Audience</Typography></Th><Th><Typography variant="sigma">Delivered</Typography></Th><Th><Typography variant="sigma">Opened in inbox</Typography></Th>
              </Tr></Thead>
              <Tbody>
                {history.map((c) => (
                  <Tr key={c.id}>
                    <Td><Typography>{when(c.createdAt)}</Typography><Box><Typography variant="pi" textColor="neutral500">{c.createdBy ?? ''}</Typography></Box></Td>
                    <Td><Typography fontWeight="semiBold">{c.title}</Typography> {c.test ? <Pill kind="neutral">test</Pill> : null}<Box><Typography variant="pi" textColor="neutral600">{c.body}</Typography></Box></Td>
                    <Td><Typography variant="pi">{c.audienceLabel}</Typography></Td>
                    <Td>
                      <Pill kind={c.status === 'sent' ? 'success' : c.status === 'failed' ? 'danger' : 'warning'}>{c.status}</Pill>
                      <Box><Typography variant="pi">{c.channels.includes('in_app') ? `${c.inApp} inbox` : ''}{c.channels.includes('push') ? ` · ${c.pushSent}/${c.pushDevices} phones${c.pushFailed ? `, ${c.pushFailed} failed` : ''}` : ''}</Typography></Box>
                      {c.error ? <Typography variant="pi" textColor="danger600">{c.error}</Typography> : null}
                    </Td>
                    <Td><Typography>{c.channels.includes('in_app') && c.inApp ? `${c.readCount} (${Math.round((c.readCount / c.inApp) * 100)}%)` : '-'}</Typography></Td>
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

export default AppNotifications;
