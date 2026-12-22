import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-bengali';
import '@/styles/globals.css';
import { getDictionary, isLocale, LOCALES } from '@/lib/i18n';

/**
 * Root layout of the customer-facing application (storefront + account). Bengali is served from the unprefixed URLs (src/proxy.ts
 * rewrites `/shop` → `/bn/shop`), English from `/en/…`. Only these two locales exist; any other first segment is a 404.
 */
export const dynamicParams = false;

export function generateStaticParams(): { locale: string }[] {
  return LOCALES.map((locale) => ({ locale }));
}

/** Flip to `true` when the storefront pages are complete (Phase 4) — until then search engines must not index the placeholder. */
const STOREFRONT_READY_FOR_INDEXING = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ locale: string }>;
}): Promise<Metadata> {
  const { locale } = await params;
  if (!isLocale(locale)) return {};
  const dict = getDictionary(locale);
  return {
    title: { default: dict.common.appName, template: `%s · ${dict.common.appName}` },
    robots: STOREFRONT_READY_FOR_INDEXING
      ? { index: true, follow: true }
      : { index: false, follow: false },
  };
}

export default async function StoreRootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}
