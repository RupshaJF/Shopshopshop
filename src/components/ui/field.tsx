import type { InputHTMLAttributes, ReactNode } from 'react';
import { cn } from '@/lib/utilities/cn';

export function Field({
  id,
  label,
  error,
  hint,
  children,
}: {
  id: string;
  label: string;
  error?: string | null;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-ink">
        {label}
      </label>
      {children}
      {hint && !error ? <p className="text-xs text-ink-3">{hint}</p> : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export function Input({
  className,
  invalid,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { invalid?: boolean }) {
  return (
    <input
      aria-invalid={invalid || undefined}
      className={cn(
        'h-11 w-full rounded-md border bg-surface px-3 text-sm text-ink placeholder:text-ink-3',
        'transition-colors duration-150 disabled:cursor-not-allowed disabled:bg-surface-2 disabled:opacity-70',
        invalid ? 'border-danger' : 'border-border-strong hover:border-ink-3',
        className,
      )}
      {...rest}
    />
  );
}
