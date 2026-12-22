import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Konfigurasi ada di luar repo: ~/.token-monitor/config.json (atau lokasi dari TM_CONFIG).
export function configPath() {
  return process.env.TM_CONFIG ?? path.join(os.homedir(), '.token-monitor', 'config.json');
}

export function loadConfig() {
  const file = configPath();
  const c = JSON.parse(fs.readFileSync(file, 'utf8'));
  for (const k of ['appUrl', 'ingestToken', 'localToken']) {
    if (typeof c[k] !== 'string' || c[k].trim() === '') throw new Error(`"${k}" kosong di ${file}`);
  }
  return {
    port: 4318,
    flushSeconds: 60,
    ...c,
    appUrl: c.appUrl.replace(/\/$/, ''),
  };
}
