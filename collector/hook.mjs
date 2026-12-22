// Dipanggil oleh hook Claude Code. Bersifat fail-open: jika pengumpul tidak menjawab dalam 800 ms, prompt diteruskan.
// Exit 2 hanya untuk menahan prompt saat rem aktif dan proyeknya berprioritas rendah.
import { loadConfig } from './config.mjs';

let raw = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) raw += chunk;

async function main() {
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    return 0;
  }
  // Kirim hanya bidang yang dibutuhkan. Prompt tidak ikut dikirim ke pengumpul.
  const minimal = {
    hook_event_name: payload.hook_event_name,
    session_id: payload.session_id,
    cwd: payload.cwd,
    error: payload.error,
    error_type: payload.error_type,
  };
  try {
    const cfg = loadConfig();
    const r = await fetch(`http://127.0.0.1:${cfg.port}/hook`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${cfg.localToken}` },
      body: JSON.stringify(minimal),
      signal: AbortSignal.timeout(800),
    });
    const d = await r.json();
    if (d.block) {
      process.stderr.write(`${d.message}\n`);
      return 2;
    }
  } catch {
    // Pengumpul mati atau config belum ada: jangan ganggu Claude Code.
  }
  return 0;
}

process.exitCode = await main();
