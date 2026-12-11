import { useMemo } from 'react';
import { useFetchClient, useNotification } from '@strapi/strapi/admin';
import type { LinkTargets, MediaFile } from './lib';

// The blog pages use Strapi's own admin endpoints, as the built-in Content Manager and Media Library do, so the same
// roles and permissions apply and no extra server code or key is involved.

const ARTICLES = '/content-manager/collection-types/api::article.article';
export const MAX_UPLOAD_MB = 10;

export interface ArticleRow {
  documentId: string;
  title: string;
  slug: string;
  category: string;
  status: 'draft' | 'published' | 'modified';
  updatedAt: string;
  publishedAt: string | null;
  scheduled_publish_at: string | null;
  cover_image: MediaFile | null;
}

export type ListFilter = 'all' | 'live' | 'scheduled' | 'drafts';

export const errorText = (e: any): string => {
  const error = e?.response?.data?.error;
  const details = error?.details?.errors?.map((d: any) => `${d.path?.join('.') ?? ''} ${d.message}`.trim()).join('; ');
  return details || error?.message || e?.message || 'Something went wrong.';
};

/** The address an uploaded file has for readers of the site. */
export function publicUrl(url: string): string {
  if (/^https?:\/\//.test(url)) return url;
  const backend = String((window as any).strapi?.backendURL ?? '');
  const base = /^https?:\/\//.test(backend) ? backend : window.location.origin;
  return `${base.replace(/\/$/, '')}${url}`;
}

export const thumbUrl = (f: MediaFile) => publicUrl(f.formats?.small?.url ?? f.formats?.thumbnail?.url ?? f.url);

export function useNotify() {
  const { toggleNotification } = useNotification();
  return useMemo(
    () => ({
      ok: (message: string) => toggleNotification({ type: 'success', message }),
      bad: (message: string) => toggleNotification({ type: 'danger', message }),
    }),
    [toggleNotification]
  );
}

export function useBlogApi() {
  const { get, post, put, del } = useFetchClient();

  return useMemo(() => {
    const list = async (opts: { page: number; pageSize: number; filter?: ListFilter; category?: string; search?: string }) => {
      const q = new URLSearchParams({ page: String(opts.page), pageSize: String(opts.pageSize), sort: opts.filter === 'scheduled' ? 'scheduled_publish_at:ASC' : 'updatedAt:DESC' });
      if (opts.filter === 'live') q.set('status', 'published');
      if (opts.filter === 'drafts' || opts.filter === 'scheduled') q.set('hasPublishedVersion', 'false');
      let n = 0;
      if (opts.filter === 'scheduled') q.set(`filters[$and][${n++}][scheduled_publish_at][$notNull]`, 'true');
      if (opts.filter === 'drafts') q.set(`filters[$and][${n++}][scheduled_publish_at][$null]`, 'true');
      if (opts.category) q.set(`filters[$and][${n++}][category][$eq]`, opts.category);
      if (opts.search?.trim()) q.set(`filters[$and][${n++}][title][$containsi]`, opts.search.trim());
      const { data } = await get(`${ARTICLES}?${q}`);
      return data as { results: ArticleRow[]; pagination: { page: number; pageCount: number; total: number } };
    };

    return {
      list,

      /** Every article's slug and when it is (or will be) live, for checking links. */
      async linkTargets(): Promise<{ targets: LinkTargets; rows: ArticleRow[] }> {
        const rows: ArticleRow[] = [];
        for (let page = 1; page <= 30; page++) {
          const data = await list({ page, pageSize: 100 });
          rows.push(...data.results);
          if (page >= data.pagination.pageCount) break;
        }
        const targets: LinkTargets = {};
        for (const r of rows) targets[r.slug] = r.status !== 'draft' ? 0 : r.scheduled_publish_at ? Date.parse(r.scheduled_publish_at) : null;
        return { targets, rows };
      },

      /** The editable version, with whether a version is live. */
      async read(documentId: string) {
        const { data } = await get<any>(`${ARTICLES}/${documentId}`);
        const live = data.data.status !== 'draft' || (data.meta?.availableStatus ?? []).some((v: any) => v.publishedAt);
        return { article: data.data, live, modified: data.data.status === 'modified' };
      },

      async create(body: unknown): Promise<string> {
        const { data } = await post<any>(ARTICLES, body as any);
        return data.data.documentId;
      },
      save: (documentId: string, body: unknown) => put(`${ARTICLES}/${documentId}`, body as any),
      publish: (documentId: string, body: unknown) => post(`${ARTICLES}/${documentId}/actions/publish`, body as any),
      unpublish: (documentId: string) => post(`${ARTICLES}/${documentId}/actions/unpublish`, {}),
      remove: (documentId: string) => del(`${ARTICLES}/${documentId}`),

      // ----- media -----

      async files(opts: { page: number; search?: string }) {
        const q = new URLSearchParams({ page: String(opts.page), pageSize: '36', sort: 'createdAt:DESC', 'filters[$and][0][mime][$startsWith]': 'image/' });
        if (opts.search?.trim()) q.set('filters[$and][1][name][$containsi]', opts.search.trim());
        const { data } = await get(`/upload/files?${q}`);
        return data as { results: MediaFile[]; pagination: { page: number; pageCount: number; total: number } };
      },

      async upload(file: File): Promise<MediaFile> {
        if (!file.type.startsWith('image/')) throw new Error(`${file.name} is not a picture.`);
        if (file.size > MAX_UPLOAD_MB * 1024 * 1024) throw new Error(`${file.name} is larger than ${MAX_UPLOAD_MB} MB. Make it smaller and try again.`);
        const name = file.name || `pasted-${Date.now()}.png`;
        const form = new FormData();
        form.append('files', file, name);
        form.append('fileInfo', JSON.stringify({ name, alternativeText: '', caption: '' }));
        const { data } = await post<any>('/upload', form);
        return data[0] as MediaFile;
      },

      async updateFile(id: number, info: { name: string; alternativeText: string; caption: string }): Promise<MediaFile> {
        const form = new FormData();
        form.append('fileInfo', JSON.stringify(info));
        const { data } = await post<any>(`/upload?id=${id}`, form);
        return data as MediaFile;
      },

      removeFile: (id: number) => del(`/upload/files/${id}`),
    };
  }, [get, post, put, del]);
}
