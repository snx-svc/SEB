import { contextBridge, ipcRenderer } from 'electron';
contextBridge.exposeInMainWorld('seb', { start: (link: string, roll: string, practice: boolean) => ipcRenderer.invoke('start', link, roll, practice) });
