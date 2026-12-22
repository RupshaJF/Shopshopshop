/**
 * Storefront languages. Bengali is the default and lives at the unprefixed URLs, so every existing legacy URL
 * (`/product/…`, `/category/…`, `/page/…`) stays valid; English lives under `/en/…`.
 */
export const LOCALES = ['bn', 'en'] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = 'bn';

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** `/en/shop` → `{ locale: 'en', path: '/shop' }`; `/shop` → `{ locale: 'bn', path: '/shop' }`. Only a whole first segment counts as a prefix. */
export function stripLocalePrefix(pathname: string): { locale: Locale; path: string } {
  const [, first = '', ...rest] = pathname.split('/');
  if (first !== DEFAULT_LOCALE && isLocale(first)) {
    const path = `/${rest.join('/')}`;
    return { locale: first, path };
  }
  return { locale: DEFAULT_LOCALE, path: pathname === '' ? '/' : pathname };
}

/** The public URL of `path` in `locale` (`/` → `/en` for English, because `/en/` would be a second URL for the same page). */
export function localizePath(path: string, locale: Locale): string {
  const clean = path.startsWith('/') ? path : `/${path}`;
  if (locale === DEFAULT_LOCALE) return clean;
  return clean === '/' ? `/${locale}` : `/${locale}${clean}`;
}
