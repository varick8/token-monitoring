// Logo Token AI Monitor: lencana biru dengan ikon grafik batang, sesuai mockup.
export function LogoMark({ className = 'h-9 w-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden="true">
      <defs>
        <linearGradient id="tam-g" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#3b82f6" />
          <stop offset="1" stopColor="#1d4ed8" />
        </linearGradient>
      </defs>
      <path d="M20 2 36 11v18L20 38 4 29V11z" fill="url(#tam-g)" />
      <rect x="11" y="21" width="4" height="9" rx="1" fill="#fff" />
      <rect x="18" y="16" width="4" height="14" rx="1" fill="#fff" />
      <rect x="25" y="11" width="4" height="19" rx="1" fill="#fff" />
    </svg>
  );
}

export function Wordmark({ className = '' }: { className?: string }) {
  return (
    <span className={`flex items-center gap-2 font-semibold text-slate-900 ${className}`}>
      <LogoMark className="h-7 w-7" />
      Token AI Monitor
    </span>
  );
}
