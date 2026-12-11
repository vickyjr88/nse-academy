import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Button } from '@strapi/design-system';
import { Page } from '../../ui/page';
import { Card, EmptyState, Row, Segmented, Skeleton, Stack } from '../../ui/primitives';
import { usePalette } from '../../ui/theme';
import { BASE } from '../../sections';
import { errorText, thumbUrl, useBlogApi, type ArticleRow, type ListFilter } from './api';
import { Input, Select, StatusBadge } from './bits';
import { CATEGORIES } from './lib';

const PAGE_SIZE = 20;

export function ArticlesList() {
  const navigate = useNavigate();
  const api = useBlogApi();
  const p = usePalette();
  const [filter, setFilter] = useState<ListFilter>('all');
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ results: ArticleRow[]; pagination: { pageCount: number; total: number } } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const id = ++latest.current;
    try {
      const next = await api.list({ page, pageSize: PAGE_SIZE, filter, category, search });
      if (id === latest.current) {
        setData(next);
        setError(null);
      }
    } catch (e) {
      if (id === latest.current) setError(errorText(e));
    }
  }, [api, page, filter, category, search]);

  useEffect(() => {
    const timer = setTimeout(load, search ? 300 : 0);
    return () => clearTimeout(timer);
  }, [load, search]);

  const change = (apply: () => void) => {
    apply();
    setPage(1);
  };

  return (
    <Page
      title="Articles"
      description="Everything on the blog, including the Forex and Crypto pages. Write, schedule and add pictures here."
      actions={
        <>
          <Button variant="tertiary" onClick={() => navigate(`${BASE}/content/media`)}>Media library</Button>
          <Button onClick={() => navigate(`${BASE}/content/new`)}>New article</Button>
        </>
      }
    >
      <Card>
        <Stack $gap={14}>
          <Row $gap={10} $wrap>
            <Segmented<ListFilter>
              label="Show"
              value={filter}
              onChange={(v) => change(() => setFilter(v))}
              options={[{ value: 'all', label: 'All' }, { value: 'live', label: 'Live' }, { value: 'scheduled', label: 'Scheduled' }, { value: 'drafts', label: 'Drafts' }]}
            />
            <div style={{ width: 200 }}>
              <Select aria-label="Category" value={category} onChange={(e) => change(() => setCategory(e.target.value))}>
                <option value="">All categories</option>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
              </Select>
            </div>
            <div style={{ flex: '1 1 220px', maxWidth: 340 }}>
              <Input aria-label="Search titles" placeholder="Search titles" value={search} onChange={(e) => change(() => setSearch(e.target.value))} />
            </div>
          </Row>

          {error ? (
            <EmptyState title="Could not load the articles">{error}</EmptyState>
          ) : !data ? (
            <Skeleton $h={240} />
          ) : data.results.length === 0 ? (
            <EmptyState title="No articles here">Change the filters, or start a new article.</EmptyState>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
              {data.results.map((r) => (
                <li key={r.documentId} style={{ borderTop: `1px solid ${p.soft}` }}>
                  <Link to={`${BASE}/content/articles/${r.documentId}`} style={{ display: 'flex', gap: 14, alignItems: 'center', padding: '10px 0', textDecoration: 'none' }}>
                    <span style={{ width: 80, height: 42, flexShrink: 0, borderRadius: 6, overflow: 'hidden', background: p.surfaceAlt, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 10, color: p.faint }}>
                      {r.cover_image ? <img src={thumbUrl(r.cover_image)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} /> : 'No image'}
                    </span>
                    <span style={{ minWidth: 0, flex: 1 }}>
                      <span style={{ display: 'block', fontWeight: 600, fontSize: 14, color: p.text }}>{r.title}</span>
                      <span style={{ display: 'block', fontSize: 12, color: p.muted }}>{r.category} · edited {new Date(r.updatedAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}</span>
                    </span>
                    <StatusBadge row={r} />
                  </Link>
                </li>
              ))}
            </ul>
          )}

          {data && data.pagination.pageCount > 1 ? (
            <Row $justify="space-between">
              <span style={{ fontSize: 13, color: p.muted }}>Page {page} of {data.pagination.pageCount} · {data.pagination.total} articles</span>
              <Row $gap={8}>
                <Button size="S" variant="tertiary" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
                <Button size="S" variant="tertiary" disabled={page >= data.pagination.pageCount} onClick={() => setPage(page + 1)}>Next</Button>
              </Row>
            </Row>
          ) : null}
        </Stack>
      </Card>
    </Page>
  );
}
