'use server';

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { safeAdminNext } from '@/lib/auth/redirect';
import { isLocale } from '@/lib/i18n';

/**
 * Saves the admin interface language and returns to the same admin page.
 * @public-action — intentionally unauthenticated: a harmless UI preference that validates its input.
 */
export async function setAdminLocaleAction(formData: FormData): Promise<void> {
  const locale = formData.get('locale');
  if (isLocale(locale)) {
    (await cookies()).set('sv_admin_lang', locale, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/admin',
      maxAge: 60 * 60 * 24 * 365,
    });
  }
  redirect(safeAdminNext(formData.get('next')));
}
