# Token AI Monitor

Webapp untuk memantau sisa kuota Claude (sesi 5 jam dan mingguan), memperkirakan jam habis, dan membantu mengatur pekerjaan. Bisa dipakai di desktop maupun mobile. Dasar fitur mengikuti `PRD Aplikasi Monitoring Token AI` (draf 0.5).

## Stack

- Next.js 16 (App Router, TypeScript), Tailwind CSS
- Supabase: Auth (email dan kata sandi) dan Postgres di project `frkhczftdphjmvlswrwr`. Semua tabel berawalan `tam_` dan dilindungi RLS.
- Vercel: hosting dan Vercel Cron (retensi data harian)

## Fitur (sesuai PRD bagian 5)

| Kode | Fitur | Status |
|---|---|---|
| F1 | Isian dan estimasi kuota | Ada. Bacaan asli dan estimasi diberi label berbeda. |
| F2 | Pencatatan token dari telemetri | Endpoint `POST /api/ingest` sudah ada. Pengumpul lokal belum dibuat. |
| F3 | Dasbor sisa kuota (WIB) | Ada. Bacaan lebih dari 8 jam diminta diisi ulang. |
| F4 | Pengaturan ambang, prioritas proyek, isian manual | Ada. Nilai di luar 0-100 ditolak. |
| F5 | Prediksi waktu habis | Ada. Di bawah 14 hari data diberi label "perkiraan awal". |
| F6 | Peringatan desktop | Ada lewat Notification API. Hanya muncul saat halaman terbuka. |
| F7 | Rem otomatis | Pengaturan disimpan. Penahanan prompt dilakukan pengumpul lokal (belum dibuat). |
| F8 | Rincian penyebab per proyek, model, dan jam | Ada di menu Insight, dari data telemetri. |
| F9 | Ekspor CSV dan hapus data | Ada. Sel CSV dinetralkan dari rumus. Retensi 90 hari berjalan via cron. |

Fitur F10 sampai F12 tidak dikerjakan (sesuai PRD, hanya jika waktu tersisa).

## Menjalankan lokal

```bash
npm install
cp .env.example .env.local   # isi nilainya
npm run dev
npm test                     # uji logika prediksi dan CSV
npm run typecheck
```

## Variabel lingkungan

| Nama | Keterangan |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `https://frkhczftdphjmvlswrwr.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` | Publishable key Supabase (boleh di klien) |
| `SUPABASE_SECRET_KEY` | Secret key Supabase. Hanya server. Jangan diberi prefiks `NEXT_PUBLIC_`. |
| `INGEST_TOKEN` | Token acak (minimal 32 karakter) untuk pengumpul lokal |
| `INGEST_USER_ID` | `auth.users.id` akun pemilik data |
| `CRON_SECRET` | Rahasia acak untuk `/api/cron/retention` |

## Menyiapkan Supabase (sekali)

1. Skema sudah diterapkan dari `supabase/migrations/0001_tam_init_schema.sql`.
2. Di Authentication > Providers, matikan pendaftaran publik (sign-up). Aplikasi ini untuk satu akun.
3. Buat satu pengguna di Authentication > Users, lalu salin ID-nya ke `INGEST_USER_ID`.

## Deploy ke Vercel

1. Import repo `varick8/token-monitoring` di Vercel. Branch produksi sebaiknya `main` setelah PR digabung.
2. Isi enam variabel di atas di Project Settings > Environment Variables.
3. Deploy. `vercel.json` mendaftarkan cron retensi harian (00.00 WIB).
4. Cek koneksi database di `https://<domain>/api/health`. Respons `{"ok":true,"db":"ok"}` berarti tersambung.

## Kontrak endpoint ingest

`POST /api/ingest` dengan header `Authorization: Bearer <INGEST_TOKEN>`.

```json
{
  "usage": [
    { "session_id": "abc", "project_name": "klien-a", "model": "claude-x",
      "input_tokens": 120, "output_tokens": 45, "cache_read_tokens": 900, "cache_write_tokens": 0,
      "occurred_at": "2026-12-22T07:30:00Z" }
  ],
  "incidents": [
    { "quota_type": "5h", "exhausted_at": "2026-12-22T07:31:00Z", "reset_at": "2026-12-22T10:00:00Z", "project_name": "klien-a" }
  ]
}
```

Maksimal 500 item per jenis. Satu item yang tidak valid membatalkan seluruh kiriman. Persentase kuota sengaja tidak lewat ingest, karena hook tidak membawa persentase (PRD bagian 11). Isi prompt, jawaban, dan token login tidak diterima.

## Catatan perbedaan dengan PRD

- PRD menyebut data tetap di komputer developer dan tidak dikirim ke layanan luar. Versi ini menyimpan data di Supabase dan melayaninya dari Vercel, sesuai permintaan. Keputusan ini perlu disetujui dan PRD bagian 6 dan 11 perlu direvisi.
- Stack berubah dari Python, FastAPI, SQLite, dan HTMX menjadi Next.js dan Supabase.
- Belum ada pengumpul lokal (hook dan OpenTelemetry Claude Code). Tanpa itu, data pemakaian dan kejadian otomatis belum masuk.
- Notifikasi browser tidak muncul saat tab tertutup.
- Akurasi prediksi belum diuji dengan backtest (ST3 dan ST4). Itu butuh data nyata minimal 14 hari.

## Pengumpul lokal (hook dan OpenTelemetry Claude Code)

Pengumpul berjalan di komputer developer, hanya di `127.0.0.1`. Butuh Node.js 22 atau lebih baru. Tidak ada dependensi tambahan.

1. Buat `%USERPROFILE%\.token-monitor\config.json` (Windows) atau `~/.token-monitor/config.json` dari `collector/config.example.json`. Isi `appUrl` dengan domain Vercel, `ingestToken` dengan nilai `INGEST_TOKEN`, dan `localToken` dengan nilai acak lain. Jangan commit berkas ini.
2. Jalankan pengumpul: `node collector/server.mjs`. Biarkan berjalan. Cek dengan `http://127.0.0.1:4318/health`.
3. Tambahkan ke `~/.claude/settings.json` (lokasi `hook.mjs` sesuaikan dengan folder repo di komputer Anda):

```json
{
  "env": {
    "CLAUDE_CODE_ENABLE_TELEMETRY": "1",
    "OTEL_METRICS_EXPORTER": "otlp",
    "OTEL_LOGS_EXPORTER": "none",
    "OTEL_EXPORTER_OTLP_PROTOCOL": "http/json",
    "OTEL_EXPORTER_OTLP_ENDPOINT": "http://127.0.0.1:4318",
    "OTEL_EXPORTER_OTLP_HEADERS": "Authorization=Bearer <localToken>",
    "OTEL_LOG_USER_PROMPTS": "0"
  },
  "hooks": {
    "SessionStart": [
      { "hooks": [ { "type": "command", "command": "node C:/Kerja/token-monitoring/collector/hook.mjs", "timeout": 2 } ] }
    ],
    "UserPromptSubmit": [
      { "hooks": [ { "type": "command", "command": "node C:/Kerja/token-monitoring/collector/hook.mjs", "timeout": 2 } ] }
    ],
    "StopFailure": [
      { "matcher": "rate_limit", "hooks": [ { "type": "command", "command": "node C:/Kerja/token-monitoring/collector/hook.mjs", "timeout": 2 } ] }
    ]
  }
}
```

4. Persentase kuota otomatis (opsional, hanya pelanggan Pro/Max). Tambahkan `statusLine` ke `~/.claude/settings.json`. Jika sudah ada `statusLine` lain, jangan ditimpa. Pilih salah satu dan gabungkan secara manual:

```json
{
  "statusLine": { "type": "command", "command": "node C:/Kerja/token-monitoring/collector/statusline.mjs" }
}
```

Script ini meneruskan hanya `rate_limits` (persentase dan waktu reset 5 jam dan mingguan) ke pengumpul. Bacaan yang sama tidak dikirim ulang dalam 5 menit kecuali berubah. Bacaan muncul setelah respons API pertama tiap sesi. Jika pengumpul tidak jalan, status line tetap tampil tanpa error.

Catatan:
- Berkas `settings.json` yang sudah ada harus digabung, jangan ditimpa. Simpan cadangannya dulu.
- Pengaturan ini berlaku untuk semua sesi Claude Code di komputer itu.
- Pengumpul menerima metrik OTLP/JSON. Jika Claude Code mengirim protobuf, pengumpul menjawab 400. Periksa `OTEL_EXPORTER_OTLP_PROTOCOL`.
- Pembatalan: hapus blok `env` dan `hooks` yang ditambahkan, lalu hentikan pengumpul.

Uji: `npm test` menjalankan uji logika dan uji integrasi pengumpul dengan penerima tiruan.

Keterbatasan yang belum diuji: bidang `rate_limits` pada status line belum diuji dengan Claude Code sungguhan di Windows.

Keterbatasan yang belum diuji: format `StopFailure` dideteksi dengan mencari teks `rate_limit` di payload hook, karena dokumentasi belum memastikan nama bidang jenis galat. Uji dengan kejadian sungguhan sebelum mengandalkannya.
