import React, { useEffect, useState } from 'react';
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Divider,
  Flex,
  Loader,
  SingleSelect,
  SingleSelectOption,
  Table,
  Tbody,
  Td,
  Textarea,
  TextInput,
  Th,
  Thead,
  Tr,
  Typography,
} from '@strapi/design-system';
import { NSE_API_URL, NSE_ADMIN_KEY } from '../index';

type Tier = 'free' | 'intermediary' | 'premium' | '';

interface Campaign {
  id: string;
  subject: string;
  tier: string | null;
  audienceCount: number;
  failedCount: number;
  createdAt: string;
}

interface Draft {
  id: string;
  name: string;
  subject: string;
  htmlContent: string;
  tier: string | null;
  tagId: string | null;
  updatedAt: string;
}

interface TagOption {
  id: string;
  name: string;
  memberCount: number;
}

export function ComposeEmail() {
  const [subject, setSubject] = useState('');
  const [htmlContent, setHtmlContent] = useState('');
  const [tier, setTier] = useState<Tier>('');
  const [tagId, setTagId] = useState<string>('');
  const [tags, setTags] = useState<TagOption[]>([]);
  const [audienceCount, setAudienceCount] = useState<number | null>(null);
  const [audienceLoading, setAudienceLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<{
    campaignId: number;
    audienceCount: number;
    failedCount: number;
    failedEmails: string[];
  } | null>(null);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [campaignsLoading, setCampaignsLoading] = useState(true);

  // Saved drafts: written now, sent later. The audience is worked out when it is sent, not when it is saved.
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [draftId, setDraftId] = useState<string | null>(null);
  const [draftBusy, setDraftBusy] = useState(false);
  const [draftNote, setDraftNote] = useState<string | null>(null);

  const adminHeaders = { 'Content-Type': 'application/json', 'x-admin-key': NSE_ADMIN_KEY };

  async function fetchDrafts() {
    try {
      const res = await fetch(`${NSE_API_URL}/admin/broadcast/drafts`, { headers: adminHeaders });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDrafts(await res.json());
    } catch {
      setDrafts([]);
    }
  }

  function openDraft(d: Draft) {
    setSubject(d.subject);
    setHtmlContent(d.htmlContent);
    setTier((d.tier ?? '') as Tier);
    setTagId(d.tagId ?? '');
    setDraftId(d.id);
    setDraftNote(`Opened "${d.name}". Check it, then send it below or save your changes.`);
    setError(null);
  }

  async function saveDraft() {
    const current = drafts.find((d) => d.id === draftId);
    const name = window.prompt('Name this draft', current?.name ?? subject.trim().slice(0, 60));
    if (!name || !name.trim()) return;
    setDraftBusy(true);
    setError(null);
    try {
      const res = await fetch(`${NSE_API_URL}/admin/broadcast/drafts${draftId ? `/${draftId}` : ''}`, {
        method: draftId ? 'PUT' : 'POST',
        headers: adminHeaders,
        body: JSON.stringify({ name: name.trim(), subject, htmlContent, tier: tier || undefined, tagId: tagId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(Array.isArray(data?.message) ? data.message.join(' ') : data?.message || `HTTP ${res.status}`);
      setDraftId(data.id);
      setDraftNote(`Saved as "${data.name}". Nothing was sent.`);
      fetchDrafts();
    } catch (e: any) {
      setError(e.message || 'Could not save the draft');
    } finally {
      setDraftBusy(false);
    }
  }

  async function deleteDraft(d: Draft) {
    if (!window.confirm(`Delete the draft "${d.name}"?`)) return;
    try {
      const res = await fetch(`${NSE_API_URL}/admin/broadcast/drafts/${d.id}`, { method: 'DELETE', headers: adminHeaders });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      if (draftId === d.id) setDraftId(null);
      setDraftNote(`Deleted "${d.name}".`);
      fetchDrafts();
    } catch (e: any) {
      setError(e.message || 'Could not delete the draft');
    }
  }

  async function fetchCampaigns() {
    try {
      const res = await fetch(`${NSE_API_URL}/admin/broadcast/campaigns?limit=20`, {
        headers: { 'x-admin-key': NSE_ADMIN_KEY },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      setCampaigns(data.data);
    } catch {
      setCampaigns([]);
    } finally {
      setCampaignsLoading(false);
    }
  }

  async function fetchTags() {
    try {
      const res = await fetch(`${NSE_API_URL}/admin/tags`, {
        headers: { 'x-admin-key': NSE_ADMIN_KEY },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setTags(await res.json());
    } catch {
      setTags([]);
    }
  }

  useEffect(() => {
    fetchCampaigns();
    fetchTags();
    fetchDrafts();
  }, []);

  useEffect(() => {
    setAudienceLoading(true);
    const timer = setTimeout(async () => {
      try {
        const params = new URLSearchParams();
        if (tier) params.append('tier', tier);
        if (tagId) params.append('tagId', tagId);
        const res = await fetch(`${NSE_API_URL}/admin/broadcast/audience?${params.toString()}`, {
          headers: { 'x-admin-key': NSE_ADMIN_KEY },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setAudienceCount(data.count);
      } catch {
        setAudienceCount(null);
      } finally {
        setAudienceLoading(false);
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [tier, tagId]);

  // Any change to the message invalidates a previous confirmation, so a
  // stale checkbox can't carry over into an edited message.
  useEffect(() => {
    setConfirmed(false);
    setSuccess(null);
  }, [subject, htmlContent, tier, tagId]);

  const canSend =
    subject.trim().length > 0 &&
    htmlContent.trim().length >= 10 &&
    confirmed &&
    !sending &&
    (audienceCount ?? 0) > 0;

  async function handleSend() {
    setSending(true);
    setError(null);
    try {
      const res = await fetch(`${NSE_API_URL}/admin/broadcast/send`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-admin-key': NSE_ADMIN_KEY },
        body: JSON.stringify({ subject, htmlContent, tier: tier || undefined, tagId: tagId || undefined }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.message || `HTTP ${res.status}`);
      setSuccess(data);
      setConfirmed(false);
      fetchCampaigns();
      // A draft that has been sent is finished: remove it so it is not sent a second time by mistake.
      if (draftId) {
        fetch(`${NSE_API_URL}/admin/broadcast/drafts/${draftId}`, { method: 'DELETE', headers: adminHeaders }).catch(() => undefined);
        setDraftId(null);
        fetchDrafts();
      }
    } catch (e: any) {
      setError(e.message || 'Failed to send broadcast');
    } finally {
      setSending(false);
    }
  }

  return (
    <Box padding={8} style={{ maxWidth: '760px' }}>
      <Box paddingBottom={4}>
        <Typography variant="alpha">Compose Email</Typography>
        <Box paddingTop={2}>
          <Typography textColor="neutral600">
            Send an announcement to all users, or filter by subscription tier. This goes out
            immediately as a real Brevo campaign to real users - there is no undo.
          </Typography>
        </Box>
      </Box>

      {success && (
        <Box paddingBottom={4}>
          <Alert
            closeLabel="Close"
            title="Sent"
            variant={success.failedCount > 0 ? 'warning' : 'success'}
            onClose={() => setSuccess(null)}
          >
            Campaign #{success.campaignId} sent to {success.audienceCount.toLocaleString()} users.
            {success.failedCount > 0 && (
              <>
                {' '}
                {success.failedCount.toLocaleString()} user{success.failedCount === 1 ? '' : 's'} could not
                be synced to Brevo and did NOT receive this email:
                <Box
                  paddingTop={2}
                  style={{ maxHeight: '160px', overflowY: 'auto', fontFamily: 'monospace', fontSize: '12px' }}
                >
                  {success.failedEmails.map((email) => (
                    <div key={email}>{email}</div>
                  ))}
                </Box>
              </>
            )}
          </Alert>
        </Box>
      )}

      {error && (
        <Box paddingBottom={4}>
          <Alert closeLabel="Close" title="Failed to send" variant="danger" onClose={() => setError(null)}>
            {error}
          </Alert>
        </Box>
      )}

      {draftNote && (
        <Box paddingBottom={4}>
          <Alert closeLabel="Close" title="Draft" variant="default" onClose={() => setDraftNote(null)}>
            {draftNote}
          </Alert>
        </Box>
      )}

      {drafts.length > 0 && (
        <Box paddingBottom={6}>
          <Typography variant="delta">Saved drafts</Typography>
          <Box paddingTop={1} paddingBottom={2}>
            <Typography variant="pi" textColor="neutral600">
              Written ahead of time and not sent. Open one to check it, then send it when you are ready. Who receives it is worked out at that moment.
            </Typography>
          </Box>
          {drafts.map((d) => (
            <Flex key={d.id} justifyContent="space-between" alignItems="center" gap={3} paddingTop={2} paddingBottom={2} style={{ borderTop: '1px solid rgba(128,128,128,.25)' }}>
              <Box>
                <Typography fontWeight={d.id === draftId ? 'bold' : 'semiBold'}>{d.name}</Typography>
                <br />
                <Typography variant="pi" textColor="neutral600">
                  {d.subject} · {d.tier ? `${d.tier} tier` : 'all users'} · saved {new Date(d.updatedAt).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })}
                </Typography>
              </Box>
              <Flex gap={2}>
                <Button size="S" variant="secondary" onClick={() => openDraft(d)}>
                  Open
                </Button>
                <Button size="S" variant="danger-light" onClick={() => deleteDraft(d)}>
                  Delete
                </Button>
              </Flex>
            </Flex>
          ))}
        </Box>
      )}

      <Flex direction="column" alignItems="stretch" gap={4}>
        <TextInput
          label="Subject"
          name="subject"
          placeholder="New: Trade Journal, Price Alerts & Dividend Tracking"
          value={subject}
          onChange={(e: any) => setSubject(e.target.value)}
        />

        <Textarea
          label="Message (HTML)"
          name="htmlContent"
          placeholder="<p>We just shipped a trade journal...</p>"
          value={htmlContent}
          onChange={(e: any) => setHtmlContent(e.target.value)}
          style={{ minHeight: '260px', fontFamily: 'monospace' }}
        />

        <Flex gap={4}>
          <Box style={{ width: '260px' }}>
            <SingleSelect
              label="Audience"
              placeholder="All users"
              value={tier}
              onChange={(v: string) => setTier(v as Tier)}
              onClear={() => setTier('')}
            >
              <SingleSelectOption value="free">Free tier only</SingleSelectOption>
              <SingleSelectOption value="intermediary">Intermediary tier only</SingleSelectOption>
              <SingleSelectOption value="premium">Premium tier only</SingleSelectOption>
            </SingleSelect>
          </Box>

          <Box style={{ width: '260px' }}>
            <SingleSelect
              label="AND has tag"
              placeholder="Any tag"
              value={tagId}
              onChange={(v: string) => setTagId(v)}
              onClear={() => setTagId('')}
              disabled={tags.length === 0}
            >
              {tags.map((t) => (
                <SingleSelectOption key={t.id} value={t.id}>
                  {t.name} ({t.memberCount})
                </SingleSelectOption>
              ))}
            </SingleSelect>
          </Box>
        </Flex>

        <Typography variant="pi" textColor="neutral600">
          {audienceLoading
            ? 'Calculating audience...'
            : audienceCount != null
              ? `This will reach ${audienceCount.toLocaleString()} user${audienceCount === 1 ? '' : 's'}.`
              : 'Could not load audience count.'}
        </Typography>

        <Checkbox
          checked={confirmed}
          onCheckedChange={(checked: boolean) => setConfirmed(checked)}
          disabled={!subject.trim() || htmlContent.trim().length < 10}
        >
          I understand this sends immediately to {audienceCount ?? 0} real users and cannot be undone.
        </Checkbox>

        <Flex gap={3}>
          <Button onClick={handleSend} disabled={!canSend} loading={sending}>
            Send Announcement
          </Button>
          <Button variant="secondary" onClick={saveDraft} disabled={!subject.trim() || htmlContent.trim().length < 10} loading={draftBusy}>
            {draftId ? 'Save changes to draft' : 'Save as draft'}
          </Button>
        </Flex>
      </Flex>

      <Box paddingTop={8}>
        <Divider />
      </Box>

      <Box paddingTop={8} paddingBottom={4}>
        <Typography variant="beta">Past Campaigns</Typography>
      </Box>

      {campaignsLoading ? (
        <Box style={{ display: 'flex', justifyContent: 'center' }} padding={4}>
          <Loader>Loading campaign history…</Loader>
        </Box>
      ) : campaigns.length === 0 ? (
        <Typography textColor="neutral600">No campaigns sent yet.</Typography>
      ) : (
        <Table colCount={4} rowCount={campaigns.length}>
          <Thead>
            <Tr>
              <Th><Typography variant="sigma">Subject</Typography></Th>
              <Th><Typography variant="sigma">Audience</Typography></Th>
              <Th><Typography variant="sigma">Reached</Typography></Th>
              <Th><Typography variant="sigma">Sent</Typography></Th>
            </Tr>
          </Thead>
          <Tbody>
            {campaigns.map((c) => (
              <Tr key={c.id}>
                <Td><Typography>{c.subject}</Typography></Td>
                <Td><Typography>{c.tier ? `${c.tier} tier` : 'All users'}</Typography></Td>
                <Td>
                  <Typography textColor={c.failedCount > 0 ? 'warning600' : undefined}>
                    {c.audienceCount.toLocaleString()}
                    {c.failedCount > 0 ? ` (${c.failedCount} failed)` : ''}
                  </Typography>
                </Td>
                <Td><Typography>{new Date(c.createdAt).toLocaleString()}</Typography></Td>
              </Tr>
            ))}
          </Tbody>
        </Table>
      )}
    </Box>
  );
}
