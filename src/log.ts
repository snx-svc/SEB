import { safeStorage } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

export function loadKey(dir: string): Buffer {
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Windows encryption is unavailable.');
  const f = path.join(dir, 'key.bin');
  if (!fs.existsSync(f)) fs.writeFileSync(f, safeStorage.encryptString(randomBytes(32).toString('base64')), { flush: true });
  return Buffer.from(safeStorage.decryptString(fs.readFileSync(f)), 'base64');
}
export function seal(key: Buffer, data: Buffer): Buffer {
  const iv = randomBytes(12), c = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([c.update(data), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}
export function open(key: Buffer, b: Buffer): Buffer {
  const d = createDecipheriv('aes-256-gcm', key, b.subarray(0, 12));
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}

export interface Entry { t: string; type: string; detail?: unknown }

/** Append-only AES-256-GCM log. Each line authenticates the previous line's tag,
 *  so editing or reordering breaks the chain. Cutting off the tail is NOT detected. */
export class Log {
  private prev = 'start';
  last?: Entry;
  readonly key: Buffer;
  readonly id: string;
  readonly entries: Entry[] = [];
  private file: string;

  constructor(dir: string, link: string) {
    this.key = loadKey(dir);
    this.id = createHash('sha256').update(link).digest('hex');
    this.file = path.join(dir, this.id + '.log');
    if (!fs.existsSync(this.file)) return;
    const text = fs.readFileSync(this.file, 'utf8');
    const whole = text.slice(0, text.lastIndexOf('\n') + 1); // drop a half-written line after a power cut
    if (whole !== text) fs.truncateSync(this.file, Buffer.byteLength(whole));
    for (const line of whole.split('\n').filter(Boolean)) {
      const b = Buffer.from(line, 'base64');
      const d = createDecipheriv('aes-256-gcm', this.key, b.subarray(0, 12));
      d.setAAD(Buffer.from(this.prev));
      d.setAuthTag(b.subarray(12, 28));
      this.last = JSON.parse(Buffer.concat([d.update(b.subarray(28)), d.final()]).toString());
      this.entries.push(this.last!);
      this.prev = b.subarray(12, 28).toString('hex');
    }
  }

  add(type: string, detail?: unknown) {
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    c.setAAD(Buffer.from(this.prev));
    this.last = { t: new Date().toISOString(), type, detail };
    this.entries.push(this.last);
    const body = Buffer.concat([c.update(JSON.stringify(this.last)), c.final()]);
    const tag = c.getAuthTag();
    fs.appendFileSync(this.file, Buffer.concat([iv, tag, body]).toString('base64') + '\n', { flush: true });
    this.prev = tag.toString('hex');
  }
}
