import React, { useState } from 'react';
import { Page } from '../../ui/page';
import { Card } from '../../ui/primitives';
import { MediaManager } from './MediaManager';
import type { MediaFile } from './lib';

export function MediaLibrary() {
  const [selected, setSelected] = useState<MediaFile[]>([]);
  return (
    <Page title="Media library" description="Pictures for articles and social posts. Drag them in, give each a short description, and reuse them anywhere. A featured image looks best at 1200 × 630.">
      <Card>
        <MediaManager selected={selected} onSelect={setSelected} />
      </Card>
    </Page>
  );
}
