'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LOCALES, localizePath, stripLocalePrefix, type Locale } from '@/lib/i18n/config';
import { cn } from '@/lib/utilities/cn';

/** A plain link to the same page in the other language (`/shop` ⇄ `/en/shop`) — works without JavaScript state and is crawlable. */
export function LanguageSwitch({ label, names }: { label: string; names: Record<Locale, string> }) {
  const { locale, path } = stripLocalePrefix(usePathname());
  return (
    <nav aria-label={label} className="flex items-center gap-1">
      {LOCALES.map((l) => (
        <Link
          key={l}
          href={localizePath(path, l)}
          hrefLang={l}
          lang={l}
          aria-current={l === locale ? 'true' : undefined}
          className={cn(
            'inline-flex h-9 items-center rounded-md px-3 text-sm font-medium transition-colors duration-150',
            l === locale
              ? 'bg-brand-50 text-brand-700'
              : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
          )}
        >
          {names[l]}
        </Link>
      ))}
    </nav>
  );
}
