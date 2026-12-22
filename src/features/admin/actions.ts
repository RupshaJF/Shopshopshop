'use server';

// @public-action — intentionally unauthenticated: it only stores a UI-language preference and validates its input.

import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { safeAdminNext } from '@/lib/auth/redirect';
import { isLocale } from '@/lib/i18n';

/** Saves the admin interface language (a harmless UI preference — no permission needed) and returns to the same admin page. */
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
