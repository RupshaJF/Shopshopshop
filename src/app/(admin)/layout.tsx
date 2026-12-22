import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import '@fontsource-variable/noto-sans-bengali';
import '@/styles/globals.css';
import { getAdminLocale } from '@/features/admin/locale';

/** Root layout of the admin application: its own <html>, its own bundle, never indexed. */
export const metadata: Metadata = {
  title: { default: 'Shop Verse — Admin', template: '%s · Shop Verse Admin' },
  robots: { index: false, follow: false },
};

export default async function AdminRootLayout({ children }: { children: ReactNode }) {
  const locale = await getAdminLocale();
  return (
    <html lang={locale}>
      <body>{children}</body>
    </html>
  );
}
