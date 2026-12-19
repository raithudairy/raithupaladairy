import { useState } from 'react';
import { getIstMonth } from '@raithupaladairy/shared';
import AdminLayout from '../components/AdminLayout';

export default function AdminPlaceholderPage({
  title,
  phase,
  description,
}: {
  title: string;
  phase: string;
  description: string;
}) {
  const [month, setMonth] = useState(getIstMonth());

  return (
    <AdminLayout title={title} month={month} onMonthChange={setMonth}>
      <main className="max-w-5xl w-full mx-auto px-gutter-md lg:px-gutter-xl py-gutter-lg">
        <article className="bg-surface-container-lowest rounded-lg p-gutter-xl border border-outline-variant shadow-sm flex flex-col gap-gutter-sm">
          <span className="self-start px-3 py-1 rounded-full bg-accent-container text-on-accent-container font-label text-label-sm">
            {phase}
          </span>
          <h2 className="font-headline text-headline-sm text-on-surface">{title}</h2>
          <p className="font-body text-body-lg text-on-surface-variant">{description}</p>
        </article>
      </main>
    </AdminLayout>
  );
}
