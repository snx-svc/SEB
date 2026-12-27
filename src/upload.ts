import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { Log, loadKey, seal, open as unseal } from './log';

export function enqueue(dir: string, log: Log, roll: string, link: string) {
  const media = log.entries.flatMap(e => {
    const name = (e.detail as { name?: string } | undefined)?.name;
    if (!name || !['photo', 'clip', 'shot'].includes(e.type)) return [];
    return [{ name, data: unseal(log.key, fs.readFileSync(path.join(dir, 'media', name))).toString('base64') }];
  });
  const id = randomUUID(), q = path.join(dir, 'queue');
  fs.mkdirSync(q, { recursive: true });
  fs.writeFileSync(path.join(q, id), seal(log.key, Buffer.from(JSON.stringify({ id, roll, link, events: log.entries, media }))), { flush: true });
}

let busy = false;
export async function flushQueue(dir: string, server: string, key: string) {
  const q = path.join(dir, 'queue');
  if (busy || !server.startsWith('https://') || !fs.existsSync(q)) return;
  busy = true;
  try {
    for (const f of fs.readdirSync(q)) {
      const body = unseal(loadKey(dir), fs.readFileSync(path.join(q, f))).toString();
      const r = await fetch(server + '/api/sessions', { method: 'POST', body, redirect: 'error',
        headers: { 'content-type': 'application/json', 'x-upload-key': key }, signal: AbortSignal.timeout(60000) });
      if (r.ok) fs.unlinkSync(path.join(q, f));
    }
  } catch { /* offline: retried later */ } finally { busy = false; }
}
