import { notFound } from 'next/navigation';
import { getDictionary, isLocale } from '@/lib/i18n';

export default async function StoreHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  const dict = getDictionary(locale);
  return (
    <section className="mx-auto w-full max-w-3xl px-4 py-20 text-center">
      <h1 className="text-3xl font-semibold text-ink">{dict.store.buildingTitle}</h1>
      <p className="mx-auto mt-3 max-w-xl text-ink-2">{dict.store.buildingBody}</p>
    </section>
  );
}
