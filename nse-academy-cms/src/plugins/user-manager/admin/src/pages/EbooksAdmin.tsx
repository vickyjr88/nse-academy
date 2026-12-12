import React, { useCallback, useEffect, useState } from 'react';
import { Button, SingleSelectOption, Typography } from '@strapi/design-system';
import { LSingleSelect, LTextInput, LTextarea, Pill, adminFetch, kes } from './_ops';
import { Page } from '../ui/page';
import { Card, CardHead, Grid, Row, Stack } from '../ui/primitives';

interface Ebook {
  id: string;
  title: string;
  description: string;
  priceKes: number;
  compareAtPriceKes: number | null;
  coverUrl: string | null;
  courseDocumentId: string | null;
  playProductId: string | null;
  includedInIntermediary: boolean;
  includedInPremium: boolean;
  active: boolean;
  onSale: boolean;
  dexterProductId: string | null;
  fileName: string | null;
  fileSize: number | null;
  sold: number;
  revenueKes: number;
}
interface Course { documentId: string; title: string }

type Form = {
  title: string;
  description: string;
  priceKes: string;
  compareAtPriceKes: string;
  coverUrl: string;
  courseDocumentId: string;
  playProductId: string;
  includedInIntermediary: boolean;
  includedInPremium: boolean;
  active: boolean;
};

const NO_COURSE = 'none';

const formOf = (b?: Ebook): Form => ({
  title: b?.title ?? '',
  description: b?.description ?? '',
  priceKes: b ? String(b.priceKes) : '',
  compareAtPriceKes: b?.compareAtPriceKes ? String(b.compareAtPriceKes) : '',
  coverUrl: b?.coverUrl ?? '',
  courseDocumentId: b?.courseDocumentId ?? NO_COURSE,
  playProductId: b?.playProductId ?? '',
  includedInIntermediary: b?.includedInIntermediary ?? false,
  includedInPremium: b?.includedInPremium ?? false,
  active: b?.active ?? false,
});

const body = (f: Form) =>
  JSON.stringify({
    title: f.title.trim(),
    description: f.description,
    priceKes: Number(f.priceKes),
    compareAtPriceKes: f.compareAtPriceKes ? Number(f.compareAtPriceKes) : null,
    coverUrl: f.coverUrl.trim() || null,
    courseDocumentId: f.courseDocumentId === NO_COURSE ? null : f.courseDocumentId,
    playProductId: f.playProductId.trim() || null,
    includedInIntermediary: f.includedInIntermediary,
    includedInPremium: f.includedInPremium,
    active: f.active,
  });

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) {
  return (
    <label style={{ display: 'inline-flex', gap: 8, alignItems: 'center', cursor: 'pointer' }}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <Typography>{label}</Typography>
    </label>
  );
}

function Editor({ book, courses, onSaved, onClose }: { book?: Ebook; courses: Course[]; onSaved: (message: string, id: string) => void; onClose: () => void }) {
  const [form, setForm] = useState<Form>(() => formOf(book));
  const [file, setFile] = useState<File | null>(null);
  const [dexterId, setDexterId] = useState(book?.dexterProductId ?? '');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setForm((f) => ({ ...f, [key]: value }));
  const text = (key: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => set(key, e.target.value as never);

  async function run(label: string, work: () => Promise<{ message: string; id: string }>) {
    setBusy(label);
    setError(null);
    try {
      const done = await work();
      onSaved(done.message, done.id);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(null);
    }
  }

  const save = () =>
    run('save', async () => {
      const saved = book
        ? await adminFetch<{ id: string }>(`/admin/ebooks/${book.id}`, { method: 'PUT', body: body(form) })
        : await adminFetch<{ id: string }>('/admin/ebooks', { method: 'POST', body: body(form) });
      return { message: `Saved "${form.title.trim()}".`, id: saved.id };
    });

  const upload = () =>
    run('upload', async () => {
      const data = new FormData();
      data.append('file', file!);
      await adminFetch(`/admin/ebooks/${book!.id}/file`, { method: 'POST', body: data });
      return { message: `Uploaded ${file!.name}.`, id: book!.id };
    });

  const copy = () =>
    run('copy', async () => {
      const done = await adminFetch<{ fileName: string }>(`/admin/ebooks/${book!.id}/import-dexter`, {
        method: 'POST',
        body: JSON.stringify(dexterId.trim() ? { dexterProductId: dexterId.trim() } : {}),
      });
      return { message: `Copied ${done.fileName} into our storage.`, id: book!.id };
    });

  const ready = form.title.trim().length > 0 && Number(form.priceKes) >= 1;

  return (
    <Card>
      <CardHead
        title={book ? book.title : 'New ebook or add-on'}
        hint="Choose a course to make this an add-on: one payment opens the course and the ebook."
        right={<Button variant="tertiary" size="S" onClick={onClose}>Close</Button>}
      />
      <Stack $gap={14}>
        <LTextInput label="Title" value={form.title} onChange={text('title')} />
        <LTextarea label="Description shown to buyers" value={form.description} onChange={text('description')} />
        <Grid $min={200}>
          <LTextInput label="Price (KSh)" type="number" value={form.priceKes} onChange={text('priceKes')} />
          <LTextInput label="Crossed-out price (optional)" type="number" value={form.compareAtPriceKes} onChange={text('compareAtPriceKes')} />
          <LSingleSelect label="Course this unlocks" value={form.courseDocumentId} onChange={(v: string) => set('courseDocumentId', v)}>
            <SingleSelectOption value={NO_COURSE}>None (ebook only)</SingleSelectOption>
            {courses.map((c) => <SingleSelectOption key={c.documentId} value={c.documentId}>{c.title}</SingleSelectOption>)}
          </LSingleSelect>
        </Grid>
        <LTextInput label="Cover image address (https, optional)" value={form.coverUrl} onChange={text('coverUrl')} />
        <LTextInput label="Google Play product ID (optional)" value={form.playProductId} onChange={text('playProductId')} />
        <Typography variant="pi" textColor="neutral600">
          To sell this inside the Android app, create a one-time product with this exact ID in Play Console and set its price there.
          Without it, the app lists the book but offers no way to buy it.
        </Typography>
        <Row $gap={24} $wrap>
          <Check label="Included with Intermediary" checked={form.includedInIntermediary} onChange={(v) => set('includedInIntermediary', v)} />
          <Check label="Included with Premium" checked={form.includedInPremium} onChange={(v) => set('includedInPremium', v)} />
          <Check label="On sale" checked={form.active} onChange={(v) => set('active', v)} />
        </Row>
        <Row $gap={12}>
          <Button onClick={save} disabled={!ready} loading={busy === 'save'}>Save</Button>
          {error && <Typography textColor="danger600">{error}</Typography>}
        </Row>

        {book ? (
          <Stack $gap={10} style={{ borderTop: '1px solid rgba(128,128,128,0.25)', paddingTop: 14 }}>
            <Typography fontWeight="bold">The file</Typography>
            <Typography textColor="neutral600">
              {book.fileName
                ? `${book.fileName} (${((book.fileSize ?? 0) / 1024 / 1024).toFixed(1)} MB), stored with us.`
                : book.dexterProductId
                  ? 'Still delivered from Dexter. Copy it here or upload it to stop depending on Dexter.'
                  : 'No file yet. Upload one before putting this on sale.'}
            </Typography>
            <Row $gap={12} $wrap>
              <input aria-label="PDF or EPUB file" type="file" accept=".pdf,.epub,application/pdf,application/epub+zip" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              <Button variant="secondary" size="S" disabled={!file} loading={busy === 'upload'} onClick={upload}>Upload (30 MB at most)</Button>
            </Row>
            <Row $gap={12} $wrap $align="flex-end">
              <div style={{ flex: '1 1 320px' }}>
                <LTextInput label="Dexter product ID" value={dexterId} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setDexterId(e.target.value)} />
              </div>
              <Button variant="secondary" size="S" disabled={!dexterId.trim()} loading={busy === 'copy'} onClick={copy}>Copy file from Dexter</Button>
            </Row>
          </Stack>
        ) : (
          <Typography textColor="neutral600">Save it first, then upload the file and put it on sale.</Typography>
        )}
      </Stack>
    </Card>
  );
}

export function EbooksAdmin() {
  const [books, setBooks] = useState<Ebook[] | null>(null);
  const [courses, setCourses] = useState<Course[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setBooks(await adminFetch<Ebook[]>('/admin/ebooks'));
      setError(null);
    } catch (e: any) {
      setError(e.message);
    }
    try {
      setCourses(await adminFetch<Course[]>('/admin/ebooks/courses'));
    } catch {
      setCourses([]);
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const saved = async (text: string, id: string) => {
    setMessage(text);
    await load();
    setOpen(id);
  };

  const editing = books?.find((b) => b.id === open);

  return (
    <Page
      title="Ebooks & add-ons"
      description="Everything sold one-off. A book linked to a course is an add-on. Mark a course as an add-on in Content Manager (Course, is_addon) before linking it."
      actions={<Button onClick={() => { setOpen('new'); setMessage(null); }}>Add a book</Button>}
    >
      {error && <Typography textColor="danger600">Could not load: {error}</Typography>}
      {message && <Typography textColor="success600">{message}</Typography>}
      {open === 'new' && <Editor key="new" courses={courses} onSaved={saved} onClose={() => setOpen(null)} />}
      {editing && <Editor key={`${editing.id}:${editing.fileName ?? ''}`} book={editing} courses={courses} onSaved={saved} onClose={() => setOpen(null)} />}
      {books?.map((b) => (
        <Card key={b.id} $pad={16}>
          <Row $justify="space-between" $gap={12} $wrap>
            <div style={{ minWidth: 0 }}>
              <Typography fontWeight="bold">{b.title}</Typography>
              <br />
              <Typography variant="pi" textColor="neutral600">
                {kes(b.priceKes)} · {b.sold} sold · {kes(b.revenueKes)}
                {b.courseDocumentId ? ` · add-on: ${courses.find((c) => c.documentId === b.courseDocumentId)?.title ?? 'course'}` : ''}
              </Typography>
            </div>
            <Row $gap={8}>
              <Pill kind={b.onSale ? 'ok' : 'warn'}>{b.onSale ? 'on sale' : 'not on sale'}</Pill>
              <Pill kind={b.fileName ? 'ok' : 'neutral'}>{b.fileName ? 'file with us' : b.dexterProductId ? 'file on Dexter' : 'no file'}</Pill>
              <Button size="S" variant="tertiary" onClick={() => { setOpen(b.id); setMessage(null); }}>Edit</Button>
            </Row>
          </Row>
        </Card>
      ))}
    </Page>
  );
}
