import { BrowserWindow, ipcMain, session } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { randomUUID } from 'crypto';
import { Log, seal } from './log';

let win: BrowserWindow | undefined;

export function saveMedia(dir: string, log: Log, kind: 'photo' | 'clip' | 'shot', data: Buffer) {
  if (data.length > 3e6 || log.entries.filter(e => e.type === kind).length >= 20) return;
  const name = `${kind}-${randomUUID()}.${kind === 'clip' ? 'webm' : 'jpg'}`;
  fs.mkdirSync(path.join(dir, 'media'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'media', name), seal(log.key, data), { flush: true });
  log.add(kind, { name });
}

export function closeMonitor() {
  ipcMain.removeAllListeners('monitor');
  win?.destroy(); win = undefined;
}

/** Resolves once camera, mic, models and start photo are ready. */
export function openMonitor(dir: string, log: Log): Promise<void> {
  const w = win = new BrowserWindow({ width: 240, height: 220, x: 20, y: 20, frame: false, focusable: false,
    webPreferences: { preload: path.join(__dirname, 'monitor-preload.js'), sandbox: true,
      contextIsolation: true, backgroundThrottling: false } });
  w.setAlwaysOnTop(true, 'screen-saver');
  const mine = (wc: unknown, p: string) => wc === w.webContents && p === 'media';
  session.defaultSession.setPermissionRequestHandler((wc, p, cb) => cb(mine(wc, p)));
  session.defaultSession.setPermissionCheckHandler((wc, p) => mine(wc, p));
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Camera setup timed out.')), 30000);
    ipcMain.on('monitor', (e, type: string, value: unknown) => {
      if (e.sender !== w.webContents) return;
      if (type === 'ready') { clearTimeout(timer); resolve(); }
      else if (type === 'fail') { clearTimeout(timer); reject(new Error(String(value))); }
      else if (type === 'amber' || type === 'red') log.add(type, String(value).slice(0, 80));
      else if ((type === 'photo' || type === 'clip') && value instanceof Uint8Array)
        saveMedia(dir, log, type, Buffer.from(value));
    });
    w.loadURL('seb://app/src/monitor.html').catch(reject);
  });
}
