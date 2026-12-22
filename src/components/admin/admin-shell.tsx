import type { ReactNode } from 'react';
import { visibleNav } from '@/features/admin/nav';
import { ROLES } from '@/constants/roles';
import type { StaffContext } from '@/lib/permissions';
import type { Dictionary, Locale } from '@/lib/i18n';
import { AdminLanguageForm } from './language-form';
import { NavLink } from './nav-link';
import { SignOutButton } from './sign-out-button';

/** The frame of every admin page. Cosmetic filtering only: each page authorises itself on the server. */
export function AdminShell({
  staff,
  locale,
  dict,
  children,
}: {
  staff: StaffContext;
  locale: Locale;
  dict: Dictionary;
  children: ReactNode;
}) {
  const nav = visibleNav(staff);
  const role = ROLES[staff.role];
  const who = staff.name || staff.email || staff.uid;

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[15.5rem_1fr]">
      <a
        href="#main"
        className="sr-only rounded-md bg-surface px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:start-3 focus:top-3 focus:z-50"
      >
        {dict.common.skipToContent}
      </a>

      <aside className="hidden border-e border-border bg-surface lg:block">
        <div className="sticky top-0 flex h-dvh flex-col">
          <div className="flex h-15 items-center border-b border-border px-5">
            <span className="text-base font-semibold text-brand-700">{dict.common.appName}</span>
            <span className="ms-2 rounded-sm bg-surface-2 px-1.5 py-0.5 text-xs text-ink-3">
              {dict.admin.title}
            </span>
          </div>
          <nav aria-label={dict.admin.menu} className="flex-1 space-y-1 overflow-y-auto p-3">
            {nav.map((item) => (
              <NavLink key={item.id} href={item.href} orientation="side">
                {item.label[locale]}
              </NavLink>
            ))}
          </nav>
        </div>
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-40 flex h-15 items-center gap-2 border-b border-border bg-surface px-4">
          <span className="text-base font-semibold text-brand-700 lg:hidden">
            {dict.common.appName}
          </span>
          <div className="ms-auto flex items-center gap-1 sm:gap-2">
            <AdminLanguageForm
              current={locale}
              labels={{ bn: dict.common.bangla, en: dict.common.english }}
            />
            <div className="hidden text-end leading-tight sm:block">
              <div className="max-w-48 truncate text-sm font-medium text-ink">{who}</div>
              <div className="text-xs text-ink-3">{locale === 'bn' ? role.bn : role.label}</div>
            </div>
            <SignOutButton label={dict.common.signOut} />
          </div>
        </header>

        <nav
          aria-label={dict.admin.menu}
          className="flex gap-1 overflow-x-auto border-b border-border bg-surface px-3 py-2 lg:hidden"
        >
          {nav.map((item) => (
            <NavLink key={item.id} href={item.href} orientation="top">
              {item.label[locale]}
            </NavLink>
          ))}
        </nav>

        <main id="main" className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {children}
        </main>
      </div>
    </div>
  );
}
