'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { Wordmark, LogoMark } from '@/components/logo';
import { IconDashboard, IconHistory, IconBell, IconInsight, IconSettings } from '@/components/icons';

const items = [
  { href: '/dashboard', label: 'Dashboard', Icon: IconDashboard },
  { href: '/usage', label: 'Isian', Icon: IconHistory },
  { href: '/insights', label: 'Insight', Icon: IconInsight },
  { href: '/settings', label: 'Pengaturan', Icon: IconSettings },
];

// Sidebar di desktop, bilah atas dan bawah di mobile. `footer` berisi info pengguna dan tombol keluar.
export function Nav({ footer }: { footer: ReactNode }) {
  const path = usePathname();
  const active = (href: string) => path === href || path.startsWith(`${href}/`);

  return (
    <>
      <aside className="hidden w-60 shrink-0 flex-col border-r border-slate-200 bg-white px-4 py-6 md:flex">
        <div className="mb-8 px-2">
          <Wordmark />
        </div>
        <nav className="flex flex-1 flex-col gap-1">
          {items.map(({ href, label, Icon }) => (
            <Link
              key={href}
              href={href}
              className={`flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm ${
                active(href) ? 'bg-blue-50 font-medium text-blue-700' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              <Icon />
              {label}
            </Link>
          ))}
        </nav>
        {footer}
      </aside>

      <header className="flex items-center justify-between border-b border-slate-200 bg-white px-4 py-3 md:hidden">
        <Link href="/dashboard" className="flex items-center gap-2 font-semibold text-slate-900">
          <LogoMark className="h-7 w-7" />
          Token AI Monitor
        </Link>
        <IconBell className="text-slate-500" />
      </header>

      <nav className="fixed inset-x-0 bottom-0 z-10 grid grid-cols-4 border-t border-slate-200 bg-white md:hidden">
        {items.map(({ href, label, Icon }) => (
          <Link
            key={href}
            href={href}
            className={`flex flex-col items-center gap-1 py-2.5 text-xs ${active(href) ? 'font-semibold text-blue-700' : 'text-slate-500'}`}
          >
            <Icon />
            {label}
          </Link>
        ))}
      </nav>
    </>
  );
}
