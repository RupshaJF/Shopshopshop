import type { ReactNode } from 'react';
import { cn } from '@/lib/utilities/cn';

type Tone = 'info' | 'success' | 'warning' | 'danger';

const TONES: Record<Tone, string> = {
  info: 'border-info-bd bg-info-bg text-info',
  success: 'border-success-bd bg-success-bg text-success',
  warning: 'border-warning-bd bg-warning-bg text-warning',
  danger: 'border-danger-bd bg-danger-bg text-danger',
};

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      role={tone === 'danger' || tone === 'warning' ? 'alert' : 'status'}
      className={cn('rounded-md border px-3 py-2.5 text-sm', TONES[tone], className)}
    >
      {children}
    </div>
  );
}
