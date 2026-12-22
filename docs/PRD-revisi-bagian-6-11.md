# PRD Aplikasi Monitoring Token AI: revisi bagian 6 dan 11

Draf 0.6 (revisi dari draf 0.5). Status: **belum disetujui**. Tanda [asumsi] berarti dipilih penyusun dan perlu dikonfirmasi.

Revisi ini mengganti asumsi "semua berjalan di komputer developer" dengan arsitektur yang disepakati pada 22 Desember 2026: webapp di Vercel dan data di Supabase, dengan pengumpul lokal di komputer developer.

## 6. Arsitektur dan alur data (revisi)

Ada dua bagian. Pengumpul lokal berjalan di komputer developer. Dasbor dan penyimpanan berjalan di layanan cloud.

```
Komputer developer                                  Cloud
┌────────────────────────────────────┐              ┌──────────────────────────────┐
│ Claude desktop / Claude Code       │              │ Vercel: webapp Next.js        │
│  ├─ hook (SessionStart,            │              │  ├─ /dasbor, /isian, /insight │
│  │   UserPromptSubmit, StopFailure)│              │  ├─ /api/ingest   (token)     │
│  └─ OpenTelemetry (token, OTLP/JSON)│              │  ├─ /api/brake-status (token) │
│            │                       │              │  └─ cron retensi 90 hari      │
│            ▼                       │   HTTPS      │            │                  │
│ Pengumpul lokal 127.0.0.1:4318 ────┼─────────────►│            ▼                  │
│  - antrean di memori               │◄── status rem│ Supabase (eu-west-1)          │
│  - kirim tiap 60 detik             │              │  tabel tam_* dengan RLS       │
└────────────────────────────────────┘              └──────────────────────────────┘
Akun Claude (kuota 5 jam dan mingguan) ← hanya dibaca manual oleh developer
```

Alur:

1. Developer membaca persentase kuota di halaman Usage Claude, lalu mengisinya di Isian. Persentase tidak berasal dari hook atau telemetri, karena keduanya tidak memuatnya (hasil uji awal).
2. Hook `StopFailure` dengan jenis `rate_limit` dikirim ke pengumpul lokal. Pengumpul menyimpannya sebagai kejadian kuota habis tanpa jenis kuota. Developer memilih jenisnya di halaman Isian.
3. Claude Code mengirim jumlah token per model lewat OpenTelemetry ke `127.0.0.1:4318` dalam format OTLP/JSON. Log OpenTelemetry tidak diaktifkan.
4. Pengumpul hanya mengirim bidang yang diizinkan (lihat bagian 11) ke `/api/ingest` setiap 60 detik, dengan token bearer. Jika gagal, data ditahan di memori (batas 20.000 item) dan dicoba lagi.
5. Sebelum prompt diproses, hook `UserPromptSubmit` bertanya ke pengumpul apakah rem aktif. Pengumpul menjawab dari cache yang diperbarui tiap menit dari `/api/brake-status`. Jika pengumpul tidak menjawab dalam 800 ms, prompt diteruskan.
6. Dasbor menghitung estimasi dan prediksi di server dari bacaan yang tersimpan. Persentase estimasi diberi label "estimasi" atau "perkiraan awal".

Data yang disimpan di Supabase (tabel `tam_*`):

| Tabel | Isi |
|---|---|
| `tam_quota_reading` | waktu, jenis kuota, persentase, waktu reset, sumber (manual) |
| `tam_usage_event` | waktu, id sesi, nama proyek (tabel terpisah), model, empat jenis token |
| `tam_incident` | waktu habis, jenis kuota (boleh kosong sampai dipilih), waktu reset, waktu lanjut, sumber |
| `tam_project` | nama folder proyek, prioritas |
| `tam_settings` | ambang peringatan, status rem |

Tidak ada tabel untuk akun, email, atau ID akun Claude.

Keterbatasan arsitektur ini:

- Pengumpul harus berjalan di komputer developer. Jika komputer mati, data pemakaian berhenti masuk, dan dasbor hanya menampilkan bacaan manual.
- Notifikasi browser (F6) hanya muncul saat halaman terbuka. Notifikasi saat tab tertutup tidak tersedia di versi ini.
- Rem (F7) hanya bekerja jika pengumpul lokal berjalan dan hook terpasang.
- Pengaturan hook dan telemetri berlaku di seluruh sesi Claude Code di komputer itu, sesuai pengaturan pengguna (`~/.claude/settings.json`).

## 11. Pelindungan data pribadi dan keamanan (revisi)

Aplikasi menyimpan persentase kuota, jumlah token, nama folder proyek, dan kejadian. Aplikasi tidak menyimpan isi prompt, jawaban, token login Claude, email, atau ID akun Claude. UU 27/2022 menjadi dasar kehati-hatian. Pasal rujukannya belum diperiksa pada naskah resmi.

### Klasifikasi, minimisasi, dan retensi

| Data | Klasifikasi | Perlakuan | Retensi |
|---|---|---|---|
| Email atau ID akun Claude | Tidak diambil | Kolom `account`, `user.email`, dan `organization.id` dari telemetri dibuang di pengumpul. Pengumpul hanya membaca `session.id`, `model`, `type`, dan nilai token. | - |
| ID sesi | Data pribadi umum (terkait pekerjaan) | Disimpan apa adanya, hanya untuk memetakan ke proyek | 90 hari |
| Rincian pemakaian dan kuota | Data pribadi, karena terhubung ke pengguna | Dibaca hanya oleh pemilik akun (RLS) | 90 hari |
| Nama folder proyek | Dapat memuat nama klien | Hanya nama folder terakhir dari `cwd`, bukan path lengkap. Dapat diganti nama samaran di pengaturan. | 90 hari sejak pemakaian terakhir |
| Ringkasan harian | Tanpa identitas akun | Dipakai untuk tren | 12 bulan [asumsi], belum diimplementasikan |
| Isi prompt dan jawaban | Dapat memuat data pribadi apa pun | Tidak diminta, tidak dikirim. Hook `UserPromptSubmit` hanya meneruskan bidang tertentu ke pengumpul. OTel log dimatikan. | Tidak disimpan |
| Token login Claude | Rahasia | Tidak pernah dibaca | Tidak disimpan |
| Token ingest dan token lokal | Rahasia | Disimpan hanya di Vercel (ENV) dan di `~/.token-monitor/config.json` di komputer developer. Tidak di repo atau log. | Sampai diganti |

Penghapusan retensi berjalan otomatis setiap hari lewat Vercel Cron (00.00 WIB). Retensi 90 hari berlaku untuk `tam_usage_event` dan `tam_quota_reading`. Kejadian (`tam_incident`) belum punya retensi otomatis dan perlu diputuskan.

### Kebijakan dan peran

- **Tujuan pemrosesan:** memantau kuota dan menemukan penyebab pemakaian. Data tidak dipakai untuk menilai kinerja orang.
- **Dasar pemrosesan:** [isi]. Data pribadi developer sendiri, dengan persetujuan developer sebagai pemilik akun.
- **Pengendali data:** developer, yang juga subjek data.
- **Prosesor:** Supabase (penyimpanan, region eu-west-1) dan Vercel (hosting dan cron). Keduanya menerima data hanya sebatas yang tercantum di tabel di atas.
- **Kontak permintaan data:** [isi].
- **Akses:** satu akun Supabase dan satu akun Vercel milik developer. Tidak ada akun tambahan.

### Prosedur

1. **Pengumpulan.** Daftar data yang dicatat ditampilkan di halaman Pengaturan. Developer menyetujuinya sebelum pengumpul dinyalakan.
2. **Permintaan akses atau hapus.** Ekspor atau hapus lewat Pengaturan > Data (F9), lalu catat tanggal penyelesaiannya. Penghapusan semua data juga menghapus baris di Supabase, bukan hanya di tampilan.
3. **Insiden.** Matikan pengumpul di komputer developer dan hapus token ingest di Vercel. Catat data yang terdampak dan beri tahu pihak yang wajib diberi tahu sesuai UU 27/2022.

### Pihak ketiga

- Anthropic menerima prompt dari Claude Code seperti sebelum aplikasi ini ada. Aplikasi tidak mengirim data tambahan ke Anthropic.
- Telemetri OpenTelemetry hanya diarahkan ke pengumpul di `127.0.0.1`. Dari sana, data yang diizinkan dikirim ke Vercel dan Supabase lewat HTTPS. Tidak ada layanan analitik lain.
- Notifikasi Telegram (F11) belum boleh ditambahkan sebelum isinya dipastikan tanpa identitas.

### Kontrol keamanan (revisi)

| Ancaman | Kontrol | Uji |
|---|---|---|
| Akses dari jaringan | Pengumpul hanya mendengar di 127.0.0.1 dan memeriksa header Host. Endpoint ingest dan rem di Vercel memakai bearer token. | Akses dari host lain ditolak 403 (belum diuji). Kiriman tanpa token ditolak 401 (diuji). |
| Proses lain mengirim data palsu | Token lokal acak untuk pengumpul. Token ingest terpisah dan dibandingkan dengan `timingSafeEqual`. | Kiriman dengan token salah ditolak (diuji). |
| Rahasia bocor | Token hanya di ENV Vercel dan `~/.token-monitor/config.json`. Tidak ada di repo. Secret key Supabase tidak pernah dipakai di klien. | Pemeriksaan pencarian rahasia di repo sebelum rilis (belum dilakukan). |
| Isi prompt terkirim lewat hook | Hook hanya meneruskan `hook_event_name`, `session_id`, `cwd`, dan `error`. Pengumpul membuang sisanya. | Uji `sanitizeHook` dan uji integrasi: prompt tidak muncul di kiriman (diuji). |
| Prompt atau jawaban terkirim lewat OTel | `OTEL_LOG_USER_PROMPTS` tidak diatur, log OTel dimatikan. | Kiriman OTel hanya berisi metrik token (diuji). |
| Input berbahaya | Validasi panjang dan tipe di `/api/ingest`. Ekspor CSV menetralkan rumus. Semua render memakai escape React. | Uji `csvCell` (diuji). |
| Komputer hilang | Enkripsi disk sistem operasi. Token dapat diganti di Vercel. | Periksa status enkripsi sebelum rilis. |

Catatan: di versi ini tidak ada kontrol RLS yang dibatasi per perangkat. Satu akun Supabase dipakai untuk satu pengguna. Jika nanti ada lebih dari satu pengguna, perlu audit RLS ulang.

## Perubahan dari draf 0.5 yang perlu disetujui

1. Data disimpan di Supabase dan dilayani dari Vercel, bukan di komputer developer.
2. Stack diganti dari Python, FastAPI, SQLite, dan HTMX menjadi Next.js dan Supabase.
3. Pengumpul lokal ditulis dalam Node.js tanpa dependensi (`collector/`), bukan Python.
4. Kejadian dari hook boleh tanpa jenis kuota sampai developer memilihnya.
5. Kriteria uji ST5 (60 detik) dan ST6 (p95 300 ms) belum diukur dengan Claude Code sungguhan. Yang sudah diuji hanya logika dan integrasi lokal.
