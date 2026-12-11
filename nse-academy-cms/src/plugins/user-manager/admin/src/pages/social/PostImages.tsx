import React, { useState } from 'react';
import { Button } from '@strapi/design-system';
import { usePalette } from '../../ui/theme';
import { Row, Stack } from '../../ui/primitives';
import { errorText, publicUrl, useBlogApi } from '../content/api';
import { DropArea, MediaPicker, useFileDrop } from '../content/MediaManager';
import { Input } from '../content/bits';
import type { Notify } from './types';

/** The pictures of a social post: dropped in, chosen from the media library, or given as a public link. */
export function PostImages({ urls, onChange, notify }: { urls: string[]; onChange: (update: (urls: string[]) => string[]) => void; notify: Notify }) {
  const p = usePalette();
  const api = useBlogApi();
  const [picking, setPicking] = useState(false);
  const [link, setLink] = useState('');
  const [uploading, setUploading] = useState(false);

  const add = (more: string[]) => onChange((have) => [...have, ...more.filter((u) => !have.includes(u))]);

  const drop = useFileDrop(async (files) => {
    setUploading(true);
    for (const file of files) {
      try {
        add([publicUrl((await api.upload(file)).url)]);
      } catch (e) {
        notify(errorText(e), true);
      }
    }
    setUploading(false);
  });

  const addLink = () => {
    const url = link.trim();
    if (!/^https?:\/\/\S+$/.test(url)) return notify('A picture link must start with http:// or https://', true);
    add([url]);
    setLink('');
  };

  return (
    <div>
      <div style={{ fontSize: 12, fontWeight: 600, paddingBottom: 4, color: p.text }}>Pictures (optional)</div>
      <DropArea $over={drop.over} {...drop.handlers}>
        <Stack $gap={10} style={{ border: `1px dashed ${p.border}`, borderRadius: 8, padding: 12 }}>
          {urls.length > 0 && (
            <Row $gap={10} $wrap>
              {urls.map((u) => (
                <div key={u} style={{ width: 110 }}>
                  <img src={u} alt="" title={u} style={{ width: 110, height: 80, objectFit: 'cover', borderRadius: 6, background: p.surfaceAlt, display: 'block' }} />
                  <Button size="S" variant="ghost" onClick={() => onChange((have) => have.filter((x) => x !== u))}>Remove</Button>
                </div>
              ))}
            </Row>
          )}
          <Row $gap={10} $wrap>
            <Button size="S" variant="secondary" loading={uploading} onClick={() => setPicking(true)}>Add pictures</Button>
            <span style={{ fontSize: 12, color: p.muted }}>{drop.over ? 'Drop to upload' : 'or drag them here, or add a public link:'}</span>
            <div style={{ flex: '1 1 200px' }}>
              <Input aria-label="Picture link" placeholder="https://…" value={link} onChange={(e) => setLink(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addLink(); } }} />
            </div>
            <Button size="S" variant="tertiary" disabled={!link.trim()} onClick={addLink}>Add link</Button>
          </Row>
        </Stack>
      </DropArea>
      {picking ? <MediaPicker title="Pictures for the post" multiple useLabel="Add" onPick={(files) => add(files.map((f) => publicUrl(f.url)))} onClose={() => setPicking(false)} /> : null}
    </div>
  );
}
