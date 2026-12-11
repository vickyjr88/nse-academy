import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import styled from 'styled-components';
import { publicUrl } from './api';
import type { Draft } from './lib';

// The same markdown engine as the website, so tables and links come out the way readers will see them.
const Paper = styled.article`
  font-size: 1.5rem;
  line-height: 1.7;
  color: ${({ theme }) => theme.colors.neutral800};
  overflow-wrap: anywhere;
  h1 { font-size: 2.6rem; line-height: 1.2; margin: 0 0 12px; }
  h2 { font-size: 2rem; line-height: 1.3; margin: 28px 0 8px; }
  h3 { font-size: 1.65rem; margin: 20px 0 6px; }
  p, ul, ol, blockquote, table { margin: 0 0 14px; }
  ul { list-style: disc; padding-left: 22px; }
  ol { list-style: decimal; padding-left: 22px; }
  a { color: ${({ theme }) => theme.colors.primary600}; }
  strong { font-weight: 700; }
  em { font-style: italic; }
  img { max-width: 100%; height: auto; border-radius: 8px; }
  blockquote { border-left: 4px solid ${({ theme }) => theme.colors.primary600}; padding: 2px 14px; background: ${({ theme }) => theme.colors.primary100}; }
  table { border-collapse: collapse; width: 100%; display: block; overflow-x: auto; }
  th, td { border: 1px solid ${({ theme }) => theme.colors.neutral200}; padding: 6px 10px; text-align: left; }
  th { background: ${({ theme }) => theme.colors.neutral100}; font-weight: 700; }
  code { background: ${({ theme }) => theme.colors.neutral100}; padding: 1px 4px; border-radius: 4px; }
`;

export function Preview({ draft }: { draft: Draft }) {
  return (
    <Paper aria-label="Preview">
      {draft.cover_image ? (
        <img src={publicUrl(draft.cover_image.url)} alt={draft.cover_image.alternativeText ?? ''} style={{ width: '100%', aspectRatio: '1200 / 630', objectFit: 'cover', marginBottom: 16 }} />
      ) : null}
      <h1>{draft.title || 'Untitled'}</h1>
      <ReactMarkdown remarkPlugins={[remarkGfm]}>{draft.body}</ReactMarkdown>
    </Paper>
  );
}
