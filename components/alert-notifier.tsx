'use client';

import { useEffect, useState } from 'react';

export interface NotifiableAlert {
  key: string;
  title: string;
  body: string;
}

const STORAGE_KEY = 'tam-notified-keys';

// Notifikasi desktop/mobile lewat Notification API. Hanya berfungsi selama halaman web terbuka.
export function AlertNotifier({ alerts }: { alerts: NotifiableAlert[] }) {
  const [perm, setPerm] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    setPerm(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }, []);

  useEffect(() => {
    if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    let seen: string[] = [];
    try {
      seen = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
    } catch {
      seen = [];
    }
    const fresh = alerts.filter((a) => !seen.includes(a.key));
    for (const a of fresh) {
      try {
        new Notification(a.title, { body: a.body });
      } catch {
        // Beberapa browser mobile tidak mengizinkan konstruktor; lewati saja.
      }
    }
    localStorage.setItem(STORAGE_KEY, JSON.stringify([...seen, ...fresh.map((a) => a.key)].slice(-200)));
  }, [alerts]);

  if (perm === 'unsupported' || perm === 'granted') return null;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-blue-50 p-3 text-sm">
      <span className="text-blue-900">Aktifkan notifikasi browser. Notifikasi hanya muncul saat halaman ini terbuka.</span>
      <button
        type="button"
        disabled={perm === 'denied'}
        onClick={async () => setPerm(await Notification.requestPermission())}
        className="rounded-lg bg-blue-600 px-3 py-1.5 text-white disabled:opacity-50"
      >
        {perm === 'denied' ? 'Diblokir di browser' : 'Aktifkan'}
      </button>
    </div>
  );
}
