import { app, BrowserWindow, clipboard, dialog, ipcMain, Menu, net, protocol, desktopCapturer, screen, session } from 'electron';
import { spawn, ChildProcessWithoutNullStreams } from 'child_process';
import { createInterface } from 'readline';
import * as fs from 'fs';
import * as path from 'path';
import { isApproved } from './policy';
import { Log } from './log';
import { openMonitor, closeMonitor, saveMedia } from './monitor';
import { enqueue, flushQueue } from './upload';
import { pathToFileURL } from 'url';

const root = path.join(__dirname, '..');
const { approvedHosts, serverUrl, uploadKey } = JSON.parse(fs.readFileSync(path.join(root, 'config.json'), 'utf8'));
type Hit = { pid: number; name: string; reason: string };
let setup: BrowserWindow, helper: ChildProcessWithoutNullStreams | undefined;
let pending: ((h: Hit[] | null) => void) | undefined;

function startHelper() {
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'helper', 'SebHelper.exe')
    : path.join(root, 'helper', 'bin', 'publish', 'SebHelper.exe');
  helper = spawn(exe, [String(process.pid)], { windowsHide: true });
  const gone = () => { helper = undefined; pending?.(null); };
  helper.on('error', gone).on('exit', gone);
  helper.stdin.on('error', gone);
  createInterface({ input: helper.stdout }).on('line', l => {
    try { pending?.(JSON.parse(l)); } catch { pending?.(null); }
  });
}

/** null means the check could not run, which is never treated as clean. */
function scan(): Promise<Hit[] | null> {
  if (!helper || pending) return Promise.resolve(null);
  return new Promise(resolve => {
    const timer = setTimeout(() => pending?.(null), 3000);
    pending = h => { clearTimeout(timer); pending = undefined; resolve(h); };
    helper!.stdin.write('scan\n');
  });
}

let running = false;
protocol.registerSchemesAsPrivileged([{ scheme: 'seb', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }]);
const flush = () => flushQueue(app.getPath('userData'), serverUrl, uploadKey);

async function startExam(link: string, roll: string, practice: boolean): Promise<string | null> {
  if (running) return 'A test is already open.';
  if (!/^[\w-]{1,30}$/.test(roll)) return 'Enter your roll number (letters, digits, hyphens).';
  if (!isApproved(link, approvedHosts)) return 'Use the HTTPS test link from an approved site.';
  if (screen.getAllDisplays().length > 1) return 'Disconnect the second display, then try again.';
  const hits = await scan();
  if (!hits) return 'The window check could not run. Restart the app.';
  if (hits.length) return 'Close these apps, then try again: ' + [...new Set(hits.map(h => h.name))].join(', ');
  running = true;
  try {
    const log = new Log(app.getPath('userData'), link);
    if (log.last?.type === 'finished') { running = false; return 'This link was already used on this laptop.'; }
    await openMonitor(app.getPath('userData'), log);
    openExam(link, log, roll, practice);
  }
  catch (e) { closeMonitor(); running = false; return 'Could not start: ' + (e as Error).message; }
  return null;
}

function openExam(link: string, log: Log, roll: string, practice: boolean) {
  helper?.stdin.write('lock\n');
  log.add(log.last ? 'resumed' : 'started', { link, lastSeen: log.last?.t });
  clipboard.clear();

  // In-memory partition: no cookies or cache left behind.
  const ses = session.fromPartition('exam');
  ses.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  ses.on('will-download', e => e.preventDefault());
  ses.webRequest.onBeforeRequest((d, cb) => {
    const nav = d.resourceType === 'mainFrame' || d.resourceType === 'subFrame';
    const cancel = nav && !isApproved(d.url, approvedHosts);
    if (cancel) log.add('blocked-navigation', new URL(d.url).hostname);
    cb({ cancel });
  });

  // No preload: the remote site gets no bridge into the app.
  const win = new BrowserWindow({ kiosk: true, alwaysOnTop: true,
    webPreferences: { session: ses, sandbox: true, contextIsolation: true, nodeIntegration: false, devTools: false } });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isApproved(url, approvedHosts)) void win.loadURL(url);
    return { action: 'deny' };
  });

  let asking = false, losses = 0, ended = false;
  const ask = async (message: string, buttons: string[]) => {
    asking = true;
    const r = await dialog.showMessageBox(win, { type: 'warning', message, buttons, defaultId: 0, cancelId: 0 });
    asking = false;
    return r.response;
  };
  win.on('blur', () => { if (!asking) {
    log.add('focus-lost', ++losses);
    if (losses === 3) log.add('red', 'repeated focus loss');
    void desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1280, height: 720 } })
      .then(([src]) => src && saveMedia(app.getPath('userData'), log, 'shot', src.thumbnail.toJPEG(60)));
  } });
  win.on('focus', () => {
    if (!asking && losses) void ask(`You left the test window. This was recorded (${losses}).`, ['Return to test']);
  });

  const end = async () => {
    if (!ended && !asking && await ask('End the test?', ['Keep working', 'End test']) === 1) {
      ended = true;
      log.add('finished', win.webContents.getURL());
      win.destroy();
      if (!practice) { enqueue(app.getPath('userData'), log, roll, link); void flush(); }
    }
  };
  win.on('close', e => { e.preventDefault(); void end(); });
  win.webContents.on('before-input-event', (e, i) => {
    if (i.control && i.shift && i.key.toLowerCase() === 'e') { e.preventDefault(); void end(); }
  });

  const covers: BrowserWindow[] = [];
  const cover = (_e: unknown, d: Electron.Display) => {
    log.add('display-added', d.bounds);
    const c = new BrowserWindow({ ...d.bounds, frame: false, alwaysOnTop: true, focusable: false, backgroundColor: '#000' });
    c.setBounds(d.bounds); covers.push(c);
  };
  screen.on('display-added', cover);

  const seen = new Set<string>();
  const timer = setInterval(async () => {
    const hits = await scan();
    if (ended) return;
    for (const h of hits ?? [{ pid: 0, name: 'helper', reason: 'check-failed' }]) {
      const id = `${h.pid}:${h.reason}`;
      if (!seen.has(id)) { seen.add(id); log.add('suspicious-window', h); }
    }
  }, 5000);

  win.on('closed', () => {
    clearInterval(timer); screen.off('display-added', cover);
    covers.forEach(c => c.destroy()); closeMonitor(); helper?.stdin.write('unlock\n'); clipboard.clear();
    ses.webRequest.onBeforeRequest(null); ses.removeAllListeners('will-download');
    void ses.clearStorageData(); running = false;
  });
  void win.loadURL(link).catch(() => log.add('load-failed'));
}

if (!app.requestSingleInstanceLock()) app.quit();
else app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  startHelper();
  protocol.handle('seb', r => {
    const p = path.join(root, decodeURIComponent(new URL(r.url).pathname));
    return p.startsWith(root + path.sep) ? net.fetch(pathToFileURL(p).toString()) : new Response(null, { status: 403 });
  });
  void flush(); setInterval(flush, 60000);
  setup = new BrowserWindow({ width: 560, height: 520,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true } });
  setup.webContents.on('will-navigate', e => e.preventDefault());
  setup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  void setup.loadFile(path.join(root, 'src', 'index.html'));
  ipcMain.handle('start', (e, link: unknown, roll: unknown, practice: unknown) =>
    e.sender === setup.webContents && typeof link === 'string' ? startExam(link.trim(), String(roll).trim(), practice === true) : 'Request refused.');
});
app.on('window-all-closed', () => { helper?.kill(); app.quit(); });
