import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { AdminLanguageForm } from '@/components/admin/language-form';
import { Card } from '@/components/ui/card';
import { AdminLoginForm } from '@/features/authentication/admin-login-form';
import { getAdminLocale } from '@/features/admin/locale';
import { resolveAdminAccess } from '@/lib/auth/guards';
import { safeAdminNext } from '@/lib/auth/redirect';
import { getDictionary } from '@/lib/i18n';

export async function generateMetadata(): Promise<Metadata> {
  return { title: getDictionary(await getAdminLocale()).admin.login.title };
}

const first = (v: string | string[] | undefined): string | undefined =>
  Array.isArray(v) ? v[0] : v;

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const next = safeAdminNext(first(params['next']));

  // Already signed in as active staff: go straight to where they were headed.
  if ((await resolveAdminAccess(null)).kind === 'ok') redirect(next);

  const locale = await getAdminLocale();
  const dict = getDictionary(locale);
  const notice = first(params['reason']) === 'revoked' ? dict.admin.login.errors.revoked : null;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-5 flex items-center justify-between">
        <span className="text-lg font-semibold text-brand-700">{dict.common.appName}</span>
        <AdminLanguageForm
          current={locale}
          labels={{ bn: dict.common.bangla, en: dict.common.english }}
        />
      </div>
      <Card className="space-y-5 p-6 sm:p-7">
        <div className="space-y-1">
          <h1 className="text-xl font-semibold text-ink">{dict.admin.login.title}</h1>
          <p className="text-sm text-ink-2">{dict.admin.login.subtitle}</p>
        </div>
        <AdminLoginForm labels={dict.admin.login} next={next} notice={notice} />
      </Card>
    </main>
  );
}
