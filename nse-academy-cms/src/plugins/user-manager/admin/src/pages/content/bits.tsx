import React from 'react';
import styled from 'styled-components';
import { Badge } from '../../ui/primitives';
import { nairobiLabel } from './lib';
import type { ArticleRow } from './api';

export function StatusBadge({ row }: { row: Pick<ArticleRow, 'status' | 'scheduled_publish_at'> }) {
  if (row.status === 'published') return <Badge tone="success">Live</Badge>;
  if (row.status === 'modified') return <Badge tone="warning">Live, with unpublished changes</Badge>;
  if (row.scheduled_publish_at) return <Badge tone="primary">Scheduled: {nairobiLabel(row.scheduled_publish_at)}</Badge>;
  return <Badge>Draft</Badge>;
}

/** A form field with a visible label that is also the control's accessible name. */
export function Field({ label, hint, children }: { label: string; hint?: React.ReactNode; children: React.ReactNode }) {
  return (
    <FieldWrap>
      <span className="label">{label}</span>
      {children}
      {hint ? <span className="hint">{hint}</span> : null}
    </FieldWrap>
  );
}

const FieldWrap = styled.label`
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  .label {
    font-size: 1.2rem;
    font-weight: 600;
    color: ${({ theme }) => theme.colors.neutral800};
  }
  .hint {
    font-size: 1.2rem;
    color: ${({ theme }) => theme.colors.neutral600};
  }
`;

const control = `
  width: 100%;
  box-sizing: border-box;
  border-radius: 4px;
  padding: 8px 12px;
  font: inherit;
  font-size: 1.4rem;
`;

export const Input = styled.input`
  ${control}
  background: ${({ theme }) => theme.colors.neutral0};
  color: ${({ theme }) => theme.colors.neutral800};
  border: 1px solid ${({ theme }) => theme.colors.neutral200};
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary600};
    outline-offset: -1px;
  }
`;

export const Select = styled.select`
  ${control}
  background: ${({ theme }) => theme.colors.neutral0};
  color: ${({ theme }) => theme.colors.neutral800};
  border: 1px solid ${({ theme }) => theme.colors.neutral200};
`;

export const Area = styled.textarea`
  ${control}
  resize: vertical;
  line-height: 1.55;
  background: ${({ theme }) => theme.colors.neutral0};
  color: ${({ theme }) => theme.colors.neutral800};
  border: 1px solid ${({ theme }) => theme.colors.neutral200};
  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.primary600};
    outline-offset: -1px;
  }
`;
