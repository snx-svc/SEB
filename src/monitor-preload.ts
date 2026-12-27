import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('seb', { send: (type: string, value?: unknown) => ipcRenderer.send('monitor', type, value) });
