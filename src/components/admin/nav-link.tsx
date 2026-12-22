'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utilities/cn';

export function NavLink({
  href,
  children,
  orientation,
}: {
  href: string;
  children: ReactNode;
  orientation: 'side' | 'top';
}) {
  const pathname = usePathname();
  const active =
    href === '/admin'
      ? pathname === '/admin'
      : pathname === href || pathname.startsWith(`${href}/`);
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'whitespace-nowrap rounded-md px-3 text-sm font-medium transition-colors duration-150',
        orientation === 'side' ? 'flex h-10 items-center' : 'inline-flex h-9 items-center',
        active ? 'bg-brand-50 text-brand-700' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
      )}
    >
      {children}
    </Link>
  );
}
