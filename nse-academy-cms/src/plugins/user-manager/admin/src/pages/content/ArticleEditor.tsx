import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useBlocker, useNavigate, useParams } from 'react-router-dom';
import styled from 'styled-components';
import { Button, Modal } from '@strapi/design-system';
import { Page } from '../../ui/page';
import { Card, CardHead, EmptyState, Row, Segmented, Skeleton, Split, Stack } from '../../ui/primitives';
import { usePalette } from '../../ui/theme';
import { BASE } from '../../sections';
import { errorText, publicUrl, thumbUrl, useBlogApi, useNotify, type ArticleRow } from './api';
import { Area, Field, Input, Select, StatusBadge } from './bits';
import { DropArea, MediaPicker, filesFromClipboard, useFileDrop } from './MediaManager';
import { Preview } from './Preview';
import {
  CATEGORIES,
  EMPTY_DRAFT,
  SITE,
  SNIPPETS,
  TEMPLATE,
  addFaq,
  checks,
  fromApi,
  isoToNairobiInput,
  nairobiLabel,
  nairobiToIso,
  parseImport,
  readTime,
  slugify,
  toApi,
  wordCount,
  type Draft,
  type LinkTargets,
  type MediaFile,
} from './lib';

const Toolbar = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  padding-bottom: 8px;
`;
const Tool = styled.button`
  border: 1px solid ${({ theme }) => theme.colors.neutral200};
  background: ${({ theme }) => theme.colors.neutral0};
  color: ${({ theme }) => theme.colors.neutral800};
  border-radius: 4px;
  padding: 5px 9px;
  font-size: 1.2rem;
  font-weight: 600;
  cursor: pointer;
  &:hover { background: ${({ theme }) => theme.colors.neutral100}; }
  &:focus-visible { outline: 2px solid ${({ theme }) => theme.colors.primary600}; outline-offset: 1px; }
`;
const Panes = styled.div<{ $split: boolean }>`
  display: grid;
  grid-template-columns: ${({ $split }) => ($split ? 'minmax(0, 1fr) minmax(0, 1fr)' : 'minmax(0, 1fr)')};
  gap: 16px;
  @media (max-width: 1300px) { grid-template-columns: minmax(0, 1fr); }
`;
const Cover = styled.button`
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  aspect-ratio: 1200 / 630;
  padding: 0;
  overflow: hidden;
  cursor: pointer;
  border-radius: 8px;
  border: 1px dashed ${({ theme }) => theme.colors.neutral300};
  background: ${({ theme }) => theme.colors.neutral100};
  color: ${({ theme }) => theme.colors.neutral600};
  font-size: 1.3rem;
  text-align: center;
  img { width: 100%; height: 100%; object-fit: cover; }
  &:focus-visible { outline: 2px solid ${({ theme }) => theme.colors.primary600}; outline-offset: 2px; }
`;

type View = 'write' | 'split' | 'preview';
type Picker = null | 'cover' | 'body' | 'link';

const today = () => new Date().toLocaleDateString('en-GB', { timeZone: 'Africa/Nairobi', day: 'numeric', month: 'long', year: 'numeric' });

function LinkPicker({ rows, onPick, onClose }: { rows: ArticleRow[]; onPick: (row: ArticleRow) => void; onClose: () => void }) {
  const [term, setTerm] = useState('');
  const found = rows.filter((r) => r.title.toLowerCase().includes(term.trim().toLowerCase())).slice(0, 30);
  return (
    <Modal.Root open onOpenChange={(open: boolean) => !open && onClose()}>
      <Modal.Content>
        <Modal.Header>
          <Modal.Title>Link to another article</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <Stack $gap={10}>
            <Input autoFocus aria-label="Search articles" placeholder="Search by title" value={term} onChange={(e) => setTerm(e.target.value)} />
            <Stack $gap={4}>
              {found.length === 0 ? <EmptyState title="No article has that title" /> : null}
              {found.map((r) => (
                <Row key={r.documentId} $justify="space-between" $gap={10}>
                  <Tool type="button" style={{ flex: 1, textAlign: 'left' }} onClick={() => onPick(r)}>{r.title}</Tool>
                  <StatusBadge row={r} />
                </Row>
              ))}
            </Stack>
          </Stack>
        </Modal.Body>
      </Modal.Content>
    </Modal.Root>
  );
}

export function ArticleEditor() {
  const { documentId } = useParams();
  const navigate = useNavigate();
  const api = useBlogApi();
  const notify = useNotify();
  const p = usePalette();

  const [draft, setDraft] = useState<Draft | null>(null);
  const [saved, setSaved] = useState<string>('');
  const [live, setLive] = useState(false);
  const [modified, setModified] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [view, setView] = useState<View>('write');
  const [picker, setPicker] = useState<Picker>(null);
  const [links, setLinks] = useState<{ targets: LinkTargets; rows: ArticleRow[] } | null>(null);
  const [when, setWhen] = useState(''); // the schedule box, in Nairobi time
  const [slugEdited, setSlugEdited] = useState(Boolean(documentId));

  const body = useRef<HTMLTextAreaElement>(null);
  const importInput = useRef<HTMLInputElement>(null);
  const loadedId = useRef<string | null | undefined>(null);
  const leaving = useRef(false);

  const current = useRef<Draft | null>(null);
  current.current = draft;

  const snapshot = (d: Draft) => JSON.stringify(toApi(d));
  const dirty = draft !== null && snapshot(draft) !== saved;

  const adopt = useCallback((d: Draft) => {
    setDraft(d);
    setSaved(snapshot(d));
    setWhen(isoToNairobiInput(d.scheduled_publish_at));
  }, []);

  const load = useCallback(
    async (id: string) => {
      const found = await api.read(id);
      adopt(fromApi(found.article));
      setLive(found.live);
      setModified(found.modified);
    },
    [api, adopt]
  );

  useEffect(() => {
    if (loadedId.current === documentId) return;
    loadedId.current = documentId;
    setLoadError(null);
    leaving.current = false;
    if (documentId) {
      load(documentId).catch((e) => setLoadError(errorText(e)));
    } else {
      adopt(EMPTY_DRAFT);
      setLive(false);
      setModified(false);
      setSlugEdited(false);
    }
  }, [documentId, load, adopt]);

  useEffect(() => {
    api.linkTargets().then(setLinks).catch(() => setLinks(null));
  }, [api]);

  // Warn before unsaved work is lost: closing the tab, or moving to another admin page.
  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const blocker = useBlocker(useCallback(() => dirty && !leaving.current, [dirty]));
  useEffect(() => {
    if (blocker.state !== 'blocked') return;
    if (window.confirm('Leave without saving your changes?')) blocker.proceed();
    else blocker.reset();
  }, [blocker]);

  const set = useCallback((patch: Partial<Draft>) => setDraft((d) => (d ? { ...d, ...patch } : d)), []);

  const setTitle = (title: string) => set(slugEdited || live ? { title } : { title, slug: slugify(title) });

  /** Puts text where the cursor is (or around the selection) and keeps the cursor there. */
  const insert = useCallback((before: string, after = '', placeholder = '', block = false) => {
    const el = body.current;
    setDraft((d) => {
      if (!d) return d;
      const start = el ? el.selectionStart : d.body.length;
      const end = el ? el.selectionEnd : d.body.length;
      const head = d.body.slice(0, start);
      const middle = d.body.slice(start, end) || placeholder;
      const tail = d.body.slice(end);
      const lead = block && head && !head.endsWith('\n\n') ? (head.endsWith('\n') ? '\n' : '\n\n') : '';
      const trail = block && !tail.startsWith('\n\n') ? (tail.startsWith('\n') ? '\n' : '\n\n') : '';
      const next = `${head}${lead}${before}${middle}${after}${trail}${tail}`;
      const from = head.length + lead.length + before.length;
      requestAnimationFrame(() => {
        el?.focus();
        el?.setSelectionRange(from, from + middle.length);
      });
      return { ...d, body: next };
    });
  }, []);

  const insertImages = useCallback(
    (files: MediaFile[]) => {
      const text = files.map((f) => `![${(f.alternativeText ?? '').replace(/[[\]]/g, '') || f.name.replace(/\.[a-z0-9]+$/i, '')}](${publicUrl(f.url).replace(/ /g, '%20')})`).join('\n\n');
      insert(text, '', '', true);
    },
    [insert]
  );

  const importFile = async (file: File) => {
    const found = parseImport(await file.text());
    const d = current.current;
    if (!d) return;
    if (d.body.trim() && !window.confirm(`Replace what you have written with the contents of ${file.name}?`)) return;
    // A publish time in the file only fills the schedule box: nothing is scheduled until "Schedule" is pressed.
    const { scheduled_publish_at: at, ...content } = found;
    const slug = live ? d.slug : found.slug ?? (slugEdited ? d.slug : slugify(found.title ?? d.title));
    set({ ...content, slug });
    if (found.slug && !live) setSlugEdited(true);
    if (at && !live) {
      setWhen(isoToNairobiInput(at));
      notify.ok(`The file asks to publish on ${nairobiLabel(at)}. Press Schedule to confirm.`);
    }
  };

  const uploadThen = useCallback(
    async (files: File[], use: (uploaded: MediaFile[]) => void) => {
      const done: MediaFile[] = [];
      setBusy('upload');
      for (const file of files) {
        try {
          done.push(await api.upload(file));
        } catch (e) {
          notify.bad(errorText(e));
        }
      }
      setBusy(null);
      if (done.length) use(done);
    },
    [api, notify]
  );

  const bodyDrop = useFileDrop((files) => {
    const text = files.find((f) => /\.(md|markdown)$/i.test(f.name));
    if (text) importFile(text);
    else uploadThen(files, insertImages);
  });
  const coverDrop = useFileDrop((files) => uploadThen(files.slice(0, 1), ([f]) => set({ cover_image: f })));

  const report = useMemo(() => (draft ? checks(draft, links?.targets ?? null) : []), [draft, links]);
  const blocking = report.filter((c) => c.level === 'block');

  type Action = 'save' | 'publish' | 'schedule' | 'unschedule';

  const run = useCallback(
    async (action: Action) => {
      if (!draft || busy) return;
      const next: Draft = { ...draft };
      if (action === 'publish' || action === 'unschedule') next.scheduled_publish_at = null;
      if (action === 'schedule') {
        const at = nairobiToIso(when);
        if (!at || Date.parse(at) <= Date.now()) return notify.bad('Choose a date and time in the future.');
        next.scheduled_publish_at = at;
      }
      if (!next.title.trim() || !next.slug.trim()) return notify.bad('Add a title and a web address first.');
      if ((action === 'publish' || action === 'schedule') && !next.body.trim()) return notify.bad('Write the article first.');

      setBusy(action);
      try {
        const data = toApi(next);
        let id = documentId;
        if (!id) {
          id = await api.create(data);
          if (action === 'publish') await api.publish(id, data);
        } else if (action === 'publish') {
          await api.publish(id, data);
        } else {
          await api.save(id, data);
        }
        if (!documentId) {
          leaving.current = true;
          loadedId.current = id;
          navigate(`${BASE}/content/articles/${id}`, { replace: true });
          setSlugEdited(true);
        }
        await load(id);
        leaving.current = false;
        notify.ok(
          action === 'publish'
            ? 'Published. The website shows it within a minute.'
            : action === 'schedule'
              ? `Scheduled for ${nairobiLabel(next.scheduled_publish_at!)}.`
              : action === 'unschedule'
                ? 'Schedule cancelled. It stays a draft.'
                : live
                  ? 'Changes saved. Readers still see the published version.'
                  : 'Draft saved.'
        );
        api.linkTargets().then(setLinks).catch(() => undefined);
      } catch (e) {
        notify.bad(errorText(e));
      } finally {
        setBusy(null);
      }
    },
    [draft, busy, when, documentId, api, notify, navigate, load, live]
  );

  const unpublish = async () => {
    if (!documentId || !window.confirm('Take this article off the website? It stays here as a draft.')) return;
    setBusy('unpublish');
    try {
      await api.unpublish(documentId);
      await load(documentId);
      notify.ok('Unpublished.');
    } catch (e) {
      notify.bad(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  const remove = async () => {
    if (!documentId || !window.confirm(`Delete "${draft?.title}" for good? This cannot be undone.`)) return;
    setBusy('delete');
    try {
      await api.remove(documentId);
      leaving.current = true;
      notify.ok('Article deleted.');
      navigate(`${BASE}/content`);
    } catch (e) {
      notify.bad(errorText(e));
      setBusy(null);
    }
  };

  // Ctrl+S or Cmd+S saves.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        run('save');
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [run]);

  const back = <Button variant="tertiary" onClick={() => navigate(`${BASE}/content`)}>All articles</Button>;

  if (loadError) return <Page title="Article" actions={back}><Card><EmptyState title="Could not open the article">{loadError}</EmptyState></Card></Page>;
  if (!draft) return <Page title="Article" actions={back}><Skeleton $h={320} /></Page>;

  const status = live ? (modified || dirty ? 'modified' : 'published') : 'draft';
  const excerptLength = draft.excerpt.trim().length;

  return (
    <Page
      title={documentId ? 'Edit article' : 'New article'}
      description={
        <>
          <StatusBadge row={{ status: status as ArticleRow['status'], scheduled_publish_at: live ? null : draft.scheduled_publish_at }} />
          {dirty ? <span style={{ marginLeft: 10, color: p.warning }}>Unsaved changes</span> : null}
        </>
      }
      actions={
        <>
          {back}
          {live ? <Button variant="tertiary" onClick={() => window.open(`${SITE}/blog/${draft.slug}`, '_blank', 'noopener')}>View on site</Button> : null}
          <Button variant="secondary" loading={busy === 'save'} disabled={!!busy || !dirty} onClick={() => run('save')}>{live ? 'Save without publishing' : 'Save draft'}</Button>
          <Button loading={busy === 'publish'} disabled={!!busy || blocking.length > 0 || (live && !dirty && !modified)} onClick={() => run('publish')}>{live ? 'Update live article' : 'Publish now'}</Button>
        </>
      }
    >
      <Split $ratio="minmax(0, 2.4fr) minmax(260px, 1fr)">
        <Stack $gap={16}>
          <Card>
            <Stack $gap={14}>
              <Field label="Title">
                <Input value={draft.title} onChange={(e) => setTitle(e.target.value)} placeholder="What the reader is looking for" style={{ fontSize: '2rem', fontWeight: 700 }} />
              </Field>
              <Field label="Web address" hint={live ? 'Changing the address of a live article breaks links to it.' : `${SITE}/blog/${draft.slug || '…'}`}>
                <Input value={draft.slug} onChange={(e) => { setSlugEdited(true); set({ slug: e.target.value }); }} />
              </Field>
              <Field label="Excerpt" hint={`${excerptLength}/160 characters. Shown in lists, search results and shares.`}>
                <Area rows={2} value={draft.excerpt} onChange={(e) => set({ excerpt: e.target.value })} />
              </Field>
            </Stack>
          </Card>

          <Card>
            {/* Wraps on a phone, where the heading and the view buttons cannot share a line. */}
            <Row $justify="space-between" $align="flex-start" $gap={12} $wrap style={{ marginBottom: 14 }}>
              <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                <h2 style={{ margin: 0, fontSize: 14, fontWeight: 600, color: p.text }}>Article</h2>
                <div style={{ fontSize: 12, color: p.muted, marginTop: 4 }}>
                  {wordCount(draft.body)} words · {draft.read_time_minutes ?? readTime(draft.body)} min read. Drag pictures or a .md file onto the text box.
                </div>
              </div>
              <Segmented<View> label="View" value={view} onChange={setView} options={[{ value: 'write', label: 'Write' }, { value: 'split', label: 'Side by side' }, { value: 'preview', label: 'Preview' }]} />
            </Row>
            {view !== 'preview' ? (
              <Toolbar role="toolbar" aria-label="Formatting">
                <Tool type="button" onClick={() => insert('## ', '', 'Section heading', true)}>H2</Tool>
                <Tool type="button" onClick={() => insert('### ', '', 'Sub-heading', true)}>H3</Tool>
                <Tool type="button" onClick={() => insert('**', '**', 'bold')}><b>B</b></Tool>
                <Tool type="button" onClick={() => insert('*', '*', 'italic')}><i>I</i></Tool>
                <Tool type="button" onClick={() => insert('- ', '', 'List item', true)}>List</Tool>
                <Tool type="button" onClick={() => insert('> ', '', 'Quote', true)}>Quote</Tool>
                <Tool type="button" onClick={() => insert(SNIPPETS.table, '', '', true)}>Table</Tool>
                <Tool type="button" onClick={() => insert('[', '](https://)', 'link text')}>Link</Tool>
                <Tool type="button" onClick={() => setPicker('link')}>Link an article</Tool>
                <Tool type="button" onClick={() => setPicker('body')}>Picture</Tool>
                <Tool type="button" onClick={() => insert(SNIPPETS.shortAnswer, '', '', true)}>Short answer</Tool>
                <Tool type="button" onClick={() => set({ body: addFaq(draft.body) })}>FAQ question</Tool>
                <Tool type="button" onClick={() => insert(SNIPPETS.sources, '', '', true)}>Sources</Tool>
                <Tool type="button" onClick={() => insert(SNIPPETS.note.replace('DATE', today()), '', '', true)}>Education note</Tool>
                {!draft.body.trim() ? <Tool type="button" onClick={() => set({ body: TEMPLATE(today()) })}>Start from a template</Tool> : null}
                <Tool type="button" onClick={() => importInput.current?.click()}>Import .md</Tool>
                <input
                  ref={importInput}
                  type="file"
                  accept=".md,.markdown,text/markdown"
                  hidden
                  aria-label="Choose a markdown file"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) importFile(file);
                    e.target.value = '';
                  }}
                />
              </Toolbar>
            ) : null}
            <Panes $split={view === 'split'}>
              {view !== 'preview' ? (
                <DropArea $over={bodyDrop.over} {...bodyDrop.handlers}>
                  <Area
                    ref={body}
                    aria-label="Article text (Markdown)"
                    rows={26}
                    value={draft.body}
                    placeholder="Write in Markdown. Use ## for section headings."
                    style={{ fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: '1.3rem' }}
                    onChange={(e) => set({ body: e.target.value })}
                    onPaste={(e) => {
                      const pasted = filesFromClipboard(e);
                      if (!pasted.length) return;
                      e.preventDefault();
                      uploadThen(pasted, insertImages);
                    }}
                  />
                  {busy === 'upload' ? <div aria-live="polite" style={{ fontSize: 12, color: p.muted }}>Uploading…</div> : null}
                </DropArea>
              ) : null}
              {view !== 'write' ? <div style={{ maxHeight: view === 'split' ? 640 : undefined, overflow: 'auto' }}><Preview draft={draft} /></div> : null}
            </Panes>
          </Card>
        </Stack>

        <Stack $gap={16}>
          <Card $pad={16}>
            <CardHead title="Featured image" hint="Shown at the top of the article, in the blog list and when shared. 1200 × 630 is best." />
            <DropArea $over={coverDrop.over} {...coverDrop.handlers}>
              <Stack $gap={8}>
                <Cover type="button" onClick={() => setPicker('cover')} aria-label={draft.cover_image ? 'Change the featured image' : 'Set the featured image'}>
                  {draft.cover_image ? <img src={thumbUrl(draft.cover_image)} alt={draft.cover_image.alternativeText ?? ''} /> : <span>{coverDrop.over ? 'Drop to set as featured image' : 'Drop a picture here, or click to choose'}</span>}
                </Cover>
                <Row $gap={8} $wrap>
                  <Button size="S" variant="secondary" onClick={() => setPicker('cover')}>{draft.cover_image ? 'Change' : 'Choose image'}</Button>
                  {draft.cover_image ? <Button size="S" variant="tertiary" onClick={() => set({ cover_image: null })}>Remove</Button> : null}
                </Row>
              </Stack>
            </DropArea>
          </Card>

          <Card $pad={16}>
            <CardHead title="Schedule" hint={live ? 'This article is already live, so there is nothing to schedule.' : 'Publishes by itself within five minutes of the time you set. Nairobi time.'} />
            {!live ? (
              <Stack $gap={8}>
                <Input type="datetime-local" aria-label="Publish date and time (Nairobi)" value={when} onChange={(e) => setWhen(e.target.value)} />
                <Row $gap={8} $wrap>
                  <Button size="S" loading={busy === 'schedule'} disabled={!!busy || !when || blocking.length > 0} onClick={() => run('schedule')}>{draft.scheduled_publish_at ? 'Change schedule' : 'Schedule'}</Button>
                  {draft.scheduled_publish_at ? <Button size="S" variant="tertiary" loading={busy === 'unschedule'} disabled={!!busy} onClick={() => run('unschedule')}>Cancel schedule</Button> : null}
                </Row>
              </Stack>
            ) : (
              <Button size="S" variant="danger-light" loading={busy === 'unpublish'} disabled={!!busy} onClick={unpublish}>Unpublish</Button>
            )}
          </Card>

          <Card $pad={16}>
            <CardHead title="Before you publish" />
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: 8 }}>
              {report.map((c) => (
                <li key={c.text} style={{ display: 'flex', gap: 8, fontSize: 13, color: p.text }}>
                  <span aria-hidden style={{ color: c.level === 'ok' ? p.success : c.level === 'warn' ? p.warning : p.danger, fontWeight: 700 }}>{c.level === 'ok' ? '✓' : c.level === 'warn' ? '!' : '✕'}</span>
                  <span><span style={{ position: 'absolute', width: 1, height: 1, overflow: 'hidden', clip: 'rect(0 0 0 0)' }}>{c.level === 'ok' ? 'Done: ' : c.level === 'warn' ? 'Suggestion: ' : 'Required: '}</span>{c.text}</span>
                </li>
              ))}
            </ul>
          </Card>

          <Card $pad={16}>
            <CardHead title="Organise" />
            <Stack $gap={12}>
              <Field label="Category" hint={draft.category === 'Forex' || draft.category === 'Crypto' || draft.category === 'Derivatives' ? `Also listed on the ${SITE.replace('https://', '')}/${draft.category.toLowerCase()} page.` : undefined}>
                <Select value={draft.category} onChange={(e) => set({ category: e.target.value })}>
                  {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                </Select>
              </Field>
              <Field label="Tags" hint="Separate with commas.">
                <Input value={draft.tags} onChange={(e) => set({ tags: e.target.value })} />
              </Field>
              <Field label="Author">
                <Input value={draft.author_name} onChange={(e) => set({ author_name: e.target.value })} />
              </Field>
              <Field label="Minutes to read" hint="Leave empty to work it out from the length.">
                <Input type="number" min={1} value={draft.read_time_minutes ?? ''} placeholder={String(readTime(draft.body))} onChange={(e) => set({ read_time_minutes: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value))) })} />
              </Field>
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: p.text }}>
                <input type="checkbox" checked={draft.is_premium} onChange={(e) => set({ is_premium: e.target.checked })} />
                Marked as premium
              </label>
            </Stack>
          </Card>

          <Card $pad={16}>
            <details>
              <summary style={{ cursor: 'pointer', fontWeight: 600, color: p.text, fontSize: 14 }}>Sponsorship and more</summary>
              <Stack $gap={12} style={{ marginTop: 12 }}>
                <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13, color: p.text }}>
                  <input type="checkbox" checked={draft.is_sponsored} onChange={(e) => set({ is_sponsored: e.target.checked })} />
                  Sponsored article
                </label>
                {draft.is_sponsored ? (
                  <>
                    <Field label="Sponsor name"><Input value={draft.sponsor_name} onChange={(e) => set({ sponsor_name: e.target.value })} /></Field>
                    <Field label="Sponsor logo address"><Input value={draft.sponsor_logo_url} onChange={(e) => set({ sponsor_logo_url: e.target.value })} /></Field>
                    <Field label="Sponsor website"><Input value={draft.sponsor_url} onChange={(e) => set({ sponsor_url: e.target.value })} /></Field>
                    <Field label="Sponsor button text"><Input value={draft.sponsor_cta} onChange={(e) => set({ sponsor_cta: e.target.value })} /></Field>
                  </>
                ) : null}
                <Field label="Investor types" hint="Separate with commas."><Input value={draft.investor_types} onChange={(e) => set({ investor_types: e.target.value })} /></Field>
                <Field label="Share image address" hint="Only if sharing should show a different picture from the featured image."><Input value={draft.og_image_url} onChange={(e) => set({ og_image_url: e.target.value })} /></Field>
                {documentId ? <div><Button size="S" variant="danger-light" disabled={!!busy} onClick={remove}>Delete article</Button></div> : null}
              </Stack>
            </details>
          </Card>
        </Stack>
      </Split>

      {picker === 'cover' ? <MediaPicker title="Featured image" useLabel="Set as featured image" onPick={([f]) => set({ cover_image: f })} onClose={() => setPicker(null)} /> : null}
      {picker === 'body' ? <MediaPicker title="Add pictures to the article" multiple useLabel="Insert" onPick={insertImages} onClose={() => setPicker(null)} /> : null}
      {picker === 'link' ? (
        <LinkPicker
          rows={(links?.rows ?? []).filter((r) => r.documentId !== documentId)}
          onClose={() => setPicker(null)}
          onPick={(r) => {
            setPicker(null);
            insert('[', `](/blog/${r.slug})`, r.title);
          }}
        />
      ) : null}
    </Page>
  );
}
