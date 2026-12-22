'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';

const items = [
  { href: '/dashboard', label: 'Dasbor' },
  { href: '/usage', label: 'Isian' },
  { href: '/insights', label: 'Insight' },
  { href: '/settings', label: 'Pengaturan' },
];

// Sidebar di desktop, bilah bawah di mobile. `footer` adalah tombol keluar dari Server Component.
export function Nav({ footer }: { footer: ReactNode }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <>
      <aside className="hidden w-56 shrink-0 flex-col border-r border-slate-200 bg-white p-4 md:flex">
        <div className="mb-6 px-2 font-semibold text-blue-700">Token AI Monitor</div>
        <nav className="flex flex-1 flex-col gap-1">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              className={`rounded-lg px-3 py-2 text-sm ${
                active(i.href) ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {i.label}
            </Link>
          ))}
        </nav>
        {footer}
      </aside>

      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
        <span className="font-semibold text-blue-700">Token AI Monitor</span>
        {footer}
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-slate-200 bg-white md:hidden">
        {items.map((i) => (
          <Link
            key={i.href}
            href={i.href}
            className={`py-3 text-center text-xs ${active(i.href) ? 'font-semibold text-blue-700' : 'text-slate-500'}`}
          >
            {i.label}
          </Link>
        ))}
      </nav>
    </>
  );
}
