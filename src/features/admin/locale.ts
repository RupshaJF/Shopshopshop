import 'server-only';
import { cookies } from 'next/headers';
import { DEFAULT_LOCALE, isLocale, type Locale } from '@/lib/i18n';

export const ADMIN_LOCALE_COOKIE = 'sv_admin_lang';

/** The admin panel has no language in its URL (it is never cached or indexed); the staff member's choice lives in a cookie. */
export async function getAdminLocale(): Promise<Locale> {
  const value = (await cookies()).get(ADMIN_LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}
