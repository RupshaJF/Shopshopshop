import type { Metadata } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Card } from '@/components/ui/card';
import { getAdminLocale } from '@/features/admin/locale';
import { resolveAdminAccess } from '@/lib/auth/guards';
import { getDictionary } from '@/lib/i18n';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getAdminLocale()).admin.forbidden.title };
}

export default async function AdminForbiddenPage() {
  // Only a signed-in staff member can land here; anyone else goes to the sign-in page.
  if ((await resolveAdminAccess(null)).kind !== 'ok') redirect('/admin/login');
  const dict = getDictionary(await getAdminLocale());
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <Card className="space-y-3 p-6 text-center">
        <h1 className="text-xl font-semibold text-ink">{dict.admin.forbidden.title}</h1>
        <p className="text-sm text-ink-2">{dict.admin.forbidden.body}</p>
        <Link
          href="/admin"
          className="mx-auto inline-flex h-11 items-center rounded-md bg-brand-600 px-4 text-sm font-medium text-on-brand transition-colors duration-150 hover:bg-brand-700"
        >
          {dict.admin.forbidden.back}
        </Link>
      </Card>
    </main>
  );
}
