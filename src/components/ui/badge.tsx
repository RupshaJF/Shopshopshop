import type { ReactNode } from 'react';
import { cn } from '@/lib/utilities/cn';

type Tone = 'neutral' | 'info' | 'success' | 'warning' | 'danger';

const TONES: Record<Tone, string> = {
  neutral: 'border-border bg-surface-2 text-ink-2',
  info: 'border-info-bd bg-info-bg text-info',
  success: 'border-success-bd bg-success-bg text-success',
  warning: 'border-warning-bd bg-warning-bg text-warning',
  danger: 'border-danger-bd bg-danger-bg text-danger',
};

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium',
        TONES[tone],
      )}
    >
      {children}
    </span>
  );
}
