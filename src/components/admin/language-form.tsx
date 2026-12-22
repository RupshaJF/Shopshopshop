'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import { setAdminLocaleAction } from '@/features/admin/actions';
import type { Locale } from '@/lib/i18n';

/** Switches the admin interface language. A real form + Server Action, so it works without client-side state. */
export function AdminLanguageForm({
  current,
  labels,
}: {
  current: Locale;
  labels: Record<Locale, string>;
}) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const other: Locale = current === 'bn' ? 'en' : 'bn';
  return (
    <form action={setAdminLocaleAction}>
      <input type="hidden" name="locale" value={other} />
      <input type="hidden" name="next" value={search ? `${pathname}?${search}` : pathname} />
      <button
        type="submit"
        lang={other}
        className="h-9 rounded-md px-3 text-sm font-medium text-ink-2 transition-colors duration-150 hover:bg-surface-2 hover:text-ink"
      >
        {labels[other]}
      </button>
    </form>
  );
}
