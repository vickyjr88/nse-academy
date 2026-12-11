import React, { useCallback, useEffect, useRef, useState } from 'react';
import styled, { css } from 'styled-components';
import { Button, Modal, TextInput } from '@strapi/design-system';
import { Upload } from '@strapi/icons';
import { EmptyState, Row, Skeleton, Stack } from '../../ui/primitives';
import { usePalette } from '../../ui/theme';
import { MAX_UPLOAD_MB, errorText, publicUrl, thumbUrl, useBlogApi, useNotify } from './api';
import type { MediaFile } from './lib';

// ---------------------------------------------------------------------------
// Drag and drop
// ---------------------------------------------------------------------------

const carriesFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files');

/** Handlers for an area that accepts dropped files, and whether files are over it now. */
export function useFileDrop(onFiles: (files: File[]) => void) {
  const [over, setOver] = useState(false);
  const depth = useRef(0); // dragenter and dragleave fire for every child element
  const handlers = {
    onDragEnter: (e: React.DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      depth.current += 1;
      setOver(true);
    },
    onDragOver: (e: React.DragEvent) => {
      if (carriesFiles(e)) e.preventDefault();
    },
    onDragLeave: (e: React.DragEvent) => {
      if (!carriesFiles(e)) return;
      depth.current = Math.max(0, depth.current - 1);
      if (depth.current === 0) setOver(false);
    },
    onDrop: (e: React.DragEvent) => {
      if (!carriesFiles(e)) return;
      e.preventDefault();
      e.stopPropagation();
      depth.current = 0;
      setOver(false);
      onFiles(Array.from(e.dataTransfer.files));
    },
  };
  return { over, handlers };
}

export const DropArea = styled.div<{ $over: boolean }>`
  position: relative;
  border-radius: 10px;
  outline: 2px dashed transparent;
  outline-offset: 4px;
  ${({ $over, theme }) =>
    $over &&
    css`
      outline-color: ${theme.colors.primary600};
      background: ${theme.colors.primary100};
    `}
`;

export const filesFromClipboard = (e: ClipboardEvent | React.ClipboardEvent) => Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));

// ---------------------------------------------------------------------------
// The library
// ---------------------------------------------------------------------------

const Layout = styled.div<{ $details: boolean }>`
  display: grid;
  grid-template-columns: ${({ $details }) => ($details ? 'minmax(0, 1fr) 280px' : 'minmax(0, 1fr)')};
  gap: 16px;
  align-items: start;
  @media (max-width: 800px) {
    grid-template-columns: minmax(0, 1fr);
  }
`;

const Tiles = styled.ul`
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(120px, 1fr));
  gap: 10px;
`;

const Tile = styled.button<{ $on: boolean }>`
  display: block;
  width: 100%;
  padding: 0;
  cursor: pointer;
  border-radius: 8px;
  overflow: hidden;
  background: ${({ theme }) => theme.colors.neutral100};
  border: 2px solid ${({ $on, theme }) => ($on ? theme.colors.primary600 : theme.colors.neutral150)};
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary600};
    outline-offset: 2px;
  }
  img {
    display: block;
    width: 100%;
    aspect-ratio: 4 / 3;
    object-fit: contain;
  }
  span {
    display: block;
    padding: 6px 8px;
    font-size: 1.1rem;
    text-align: left;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
    color: ${({ theme }) => theme.colors.neutral700};
    background: ${({ theme }) => theme.colors.neutral0};
  }
`;

const Label = styled.label`
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 1.2rem;
  font-weight: 600;
  color: ${({ theme }) => theme.colors.neutral800};
`;

interface Job {
  key: string;
  name: string;
  error?: string;
}

function Details({ file, onSaved, onDeleted }: { file: MediaFile; onSaved: (f: MediaFile) => void; onDeleted: (id: number) => void }) {
  const p = usePalette();
  const api = useBlogApi();
  const notify = useNotify();
  const [name, setName] = useState(file.name);
  const [alt, setAlt] = useState(file.alternativeText ?? '');
  const [caption, setCaption] = useState(file.caption ?? '');
  const [busy, setBusy] = useState(false);
  const dirty = name !== file.name || alt !== (file.alternativeText ?? '') || caption !== (file.caption ?? '');

  const save = async () => {
    setBusy(true);
    try {
      onSaved(await api.updateFile(file.id, { name: name.trim() || file.name, alternativeText: alt.trim(), caption: caption.trim() }));
      notify.ok('Image details saved.');
    } catch (e) {
      notify.bad(errorText(e));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm(`Delete "${file.name}" for good? Any article or page that uses it will lose the picture.`)) return;
    setBusy(true);
    try {
      await api.removeFile(file.id);
      onDeleted(file.id);
      notify.ok('Image deleted.');
    } catch (e) {
      notify.bad(errorText(e));
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl(file.url));
      notify.ok('Link copied.');
    } catch {
      window.prompt('Copy the link', publicUrl(file.url));
    }
  };

  return (
    <Stack $gap={10} aria-label="Image details" role="group">
      <img src={thumbUrl(file)} alt={file.alternativeText ?? ''} style={{ width: '100%', maxHeight: 200, objectFit: 'contain', borderRadius: 8, background: p.surfaceAlt }} />
      <div style={{ fontSize: 12, color: p.muted }}>
        {file.width && file.height ? `${file.width} × ${file.height} · ` : ''}
        {file.size >= 1024 ? `${(file.size / 1024).toFixed(1)} MB` : `${Math.round(file.size)} KB`}
      </div>
      <Label>
        Description (alt text)
        <TextInput name="alt" value={alt} placeholder="What the picture shows" onChange={(e: React.ChangeEvent<HTMLInputElement>) => setAlt(e.target.value)} />
      </Label>
      <Label>
        File name
        <TextInput name="name" value={name} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setName(e.target.value)} />
      </Label>
      <Label>
        Caption (optional)
        <TextInput name="caption" value={caption} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setCaption(e.target.value)} />
      </Label>
      <Row $gap={8} $wrap>
        <Button size="S" disabled={!dirty} loading={busy} onClick={save}>Save details</Button>
        <Button size="S" variant="tertiary" onClick={copy}>Copy link</Button>
        <Button size="S" variant="danger-light" disabled={busy} onClick={remove}>Delete</Button>
      </Row>
    </Stack>
  );
}

export function MediaManager({ selected, onSelect, onActivate, multiple = false }: { selected: MediaFile[]; onSelect: (files: MediaFile[]) => void; onActivate?: (file: MediaFile) => void; multiple?: boolean }) {
  const p = usePalette();
  const api = useBlogApi();
  const notify = useNotify();
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<MediaFile[] | null>(null);
  const [page, setPage] = useState(1);
  const [pageCount, setPageCount] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [jobs, setJobs] = useState<Job[]>([]);
  const [focus, setFocus] = useState<number | null>(selected[0]?.id ?? null);
  const latest = useRef(0);
  const details = useRef<HTMLDivElement>(null);
  const chosen = useRef(selected);
  chosen.current = selected;

  const load = useCallback(
    async (nextPage: number, term: string) => {
      const id = ++latest.current;
      try {
        const data = await api.files({ page: nextPage, search: term });
        if (id !== latest.current) return;
        setFiles((have) => (nextPage === 1 ? data.results : [...(have ?? []), ...data.results.filter((f) => !have?.some((h) => h.id === f.id))]));
        setPage(nextPage);
        setPageCount(data.pagination.pageCount);
        setTotal(data.pagination.total);
      } catch (e) {
        if (id === latest.current) {
          setFiles((have) => have ?? []);
          notify.bad(errorText(e));
        }
      }
    },
    [api, notify]
  );

  useEffect(() => {
    const timer = setTimeout(() => load(1, search), search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [search, load]);

  const upload = useCallback(
    async (incoming: File[]) => {
      for (const file of incoming) {
        const key = `${file.name}-${file.size}-${Math.random()}`;
        setJobs((j) => [...j, { key, name: file.name || 'Pasted image' }]);
        try {
          const saved = await api.upload(file);
          setFiles((have) => [saved, ...(have ?? [])]);
          setTotal((t) => t + 1);
          setFocus(saved.id);
          const next = multiple ? [...chosen.current, saved] : [saved];
          chosen.current = next;
          onSelect(next);
          setJobs((j) => j.filter((x) => x.key !== key));
        } catch (e) {
          setJobs((j) => j.map((x) => (x.key === key ? { ...x, error: errorText(e) } : x)));
        }
      }
    },
    [api, multiple, onSelect]
  );

  const drop = useFileDrop(upload);

  // Pasting a screenshot or copied picture uploads it.
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const pasted = filesFromClipboard(e);
      if (!pasted.length) return;
      e.preventDefault();
      upload(pasted);
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [upload]);

  const pick = (file: MediaFile) => {
    setFocus(file.id);
    const on = chosen.current.some((f) => f.id === file.id);
    const next = multiple ? (on ? chosen.current.filter((f) => f.id !== file.id) : [...chosen.current, file]) : [file];
    chosen.current = next;
    onSelect(next);
    // On a narrow screen the details sit below the pictures: bring them into view when choosing one.
    if (!multiple && window.innerWidth <= 800) requestAnimationFrame(() => details.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  };

  const focused = files?.find((f) => f.id === focus) ?? null;

  return (
    <DropArea $over={drop.over} {...drop.handlers} data-testid="media-drop">
      <Stack $gap={14}>
        <Row $gap={10} $wrap $justify="space-between">
          <div style={{ flex: '1 1 220px', maxWidth: 360 }}>
            <TextInput aria-label="Search images by name" placeholder="Search by name" value={search} onChange={(e: React.ChangeEvent<HTMLInputElement>) => setSearch(e.target.value)} />
          </div>
          <Row $gap={10}>
            <span style={{ fontSize: 12, color: p.muted }}>{drop.over ? 'Drop to upload' : `Drag pictures here or paste them. Up to ${MAX_UPLOAD_MB} MB each.`}</span>
            <Button startIcon={<Upload />} onClick={() => input.current?.click()}>Upload</Button>
            <input
              ref={input}
              type="file"
              accept="image/*"
              multiple
              hidden
              aria-label="Choose pictures to upload"
              onChange={(e) => {
                upload(Array.from(e.target.files ?? []));
                e.target.value = '';
              }}
            />
          </Row>
        </Row>

        {jobs.length > 0 && (
          <Stack $gap={4} aria-live="polite">
            {jobs.map((j) => (
              <Row key={j.key} $gap={8} style={{ fontSize: 13, color: j.error ? p.danger : p.muted }}>
                <span>{j.error ?? `Uploading ${j.name}…`}</span>
                {j.error ? <Button size="S" variant="ghost" onClick={() => setJobs((all) => all.filter((x) => x.key !== j.key))}>Dismiss</Button> : null}
              </Row>
            ))}
          </Stack>
        )}

        <Layout $details={Boolean(focused)}>
          <Stack $gap={12}>
            {files === null ? (
              <Skeleton $h={180} />
            ) : files.length === 0 ? (
              <EmptyState title={search ? 'No picture has that name' : 'No pictures yet'}>{search ? 'Try a shorter search.' : 'Drag one in, paste it, or press Upload.'}</EmptyState>
            ) : (
              <Tiles>
                {files.map((f) => (
                  <li key={f.id}>
                    <Tile
                      type="button"
                      $on={selected.some((s) => s.id === f.id)}
                      aria-pressed={selected.some((s) => s.id === f.id)}
                      onClick={() => pick(f)}
                      onDoubleClick={() => onActivate?.(f)}
                      title={f.name}
                    >
                      <img src={thumbUrl(f)} alt={f.alternativeText ?? ''} loading="lazy" />
                      <span>{f.name}</span>
                    </Tile>
                  </li>
                ))}
              </Tiles>
            )}
            {files && page < pageCount ? (
              <Row $justify="center">
                <Button variant="tertiary" onClick={() => load(page + 1, search)}>Show more ({total - files.length} left)</Button>
              </Row>
            ) : null}
          </Stack>
          {focused ? (
            <div ref={details}>
              <Details
                key={focused.id}
                file={focused}
                onSaved={(saved) => {
                  setFiles((have) => (have ?? []).map((f) => (f.id === saved.id ? saved : f)));
                  onSelect(chosen.current.map((f) => (f.id === saved.id ? saved : f)));
                }}
                onDeleted={(id) => {
                  setFiles((have) => (have ?? []).filter((f) => f.id !== id));
                  setTotal((t) => t - 1);
                  setFocus(null);
                  onSelect(chosen.current.filter((f) => f.id !== id));
                }}
              />
            </div>
          ) : null}
        </Layout>
      </Stack>
    </DropArea>
  );
}

/** The library in a window, to choose one picture (or several). */
export function MediaPicker({ title, multiple = false, useLabel = 'Use this image', onPick, onClose }: { title: string; multiple?: boolean; useLabel?: string; onPick: (files: MediaFile[]) => void; onClose: () => void }) {
  const [selected, setSelected] = useState<MediaFile[]>([]);
  const use = (files: MediaFile[]) => {
    onPick(files);
    onClose();
  };
  return (
    <Modal.Root open onOpenChange={(open: boolean) => !open && onClose()}>
      <Modal.Content style={{ width: 'min(1080px, 94vw)', maxWidth: '94vw' }}>
        <Modal.Header>
          <Modal.Title>{title}</Modal.Title>
        </Modal.Header>
        <Modal.Body>
          <MediaManager selected={selected} onSelect={setSelected} multiple={multiple} onActivate={multiple ? undefined : (f) => use([f])} />
        </Modal.Body>
        <Modal.Footer>
          <Button variant="tertiary" onClick={onClose}>Cancel</Button>
          <Button disabled={selected.length === 0} onClick={() => use(selected)}>
            {multiple && selected.length > 1 ? `Use ${selected.length} images` : useLabel}
          </Button>
        </Modal.Footer>
      </Modal.Content>
    </Modal.Root>
  );
}
