#!/usr/bin/env node
// Status line Claude Code. Claude Code mengirim JSON ke stdin. Hanya rate_limits yang diteruskan ke pengumpul lokal,
// bagian lain (path, model, sesi) tidak dikirim. Jika pengumpul tidak jalan, status line tetap tampil.
import fs from 'node:fs';
import { loadConfig } from './config.mjs';

let payload = {};
try {
  payload = JSON.parse(fs.readFileSync(0, 'utf8'));
} catch {
  payload = {};
}

try {
  const cfg = loadConfig();
  await fetch(`http://127.0.0.1:${cfg.port}/statusline`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.localToken}` },
    body: JSON.stringify({ rate_limits: payload.rate_limits ?? null }),
    signal: AbortSignal.timeout(800),
  });
} catch {
  // pengumpul belum jalan atau konfigurasi belum ada: lewati
}

const rl = payload.rate_limits ?? {};
const parts = [];
if (rl.five_hour && Number.isFinite(Number(rl.five_hour.used_percentage))) {
  parts.push(`5j ${Math.round(Number(rl.five_hour.used_percentage))}%`);
}
if (rl.seven_day && Number.isFinite(Number(rl.seven_day.used_percentage))) {
  parts.push(`mingguan ${Math.round(Number(rl.seven_day.used_percentage))}%`);
}
process.stdout.write(parts.length ? `Token: ${parts.join(' · ')}` : 'Token AI Monitor');
