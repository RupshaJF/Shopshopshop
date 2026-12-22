import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import { LanguageSwitch } from '@/components/store/language-switch';
import { getDictionary, isLocale, localizePath } from '@/lib/i18n';

export default async function StoreLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);

  return (
    <div className="flex min-h-dvh flex-col">
      <a
        href="#main"
        className="sr-only rounded-md bg-surface px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50"
      >
        {dict.common.skipToContent}
      </a>
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4">
          <Link href={localizePath('/', locale)} className="text-lg font-semibold text-brand-700">
            {dict.common.appName}
          </Link>
          <LanguageSwitch
            label={dict.common.language}
            names={{ bn: dict.common.bangla, en: dict.common.english }}
          />
        </div>
      </header>
      <main id="main" className="flex-1">
        {children}
      </main>
      <footer className="border-t border-border bg-surface">
        <div className="mx-auto w-full max-w-6xl px-4 py-5 text-sm text-ink-3">
          © {dict.common.appName}
        </div>
      </footer>
    </div>
  );
}
