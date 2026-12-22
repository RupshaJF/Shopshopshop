import type { ReactNode } from 'react';
import { AdminShell } from '@/components/admin/admin-shell';
import { getAdminLocale } from '@/features/admin/locale';
import { requireStaff } from '@/lib/auth/guards';
import { getDictionary } from '@/lib/i18n';

export default async function AdminPanelLayout({ children }: { children: ReactNode }) {
  const staff = await requireStaff();
  const locale = await getAdminLocale();
  return (
    <AdminShell staff={staff} locale={locale} dict={getDictionary(locale)}>
      {children}
    </AdminShell>
  );
}
