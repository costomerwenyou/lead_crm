import { contextBridge, ipcRenderer } from 'electron';

// Context bridge — only safe, explicitly listed methods reach the renderer.
// nodeIntegration is disabled; renderer has no direct Node.js access.
// ponytail: minimal surface; add specific methods as renderer needs them (Phase 4+: auth, session)
contextBridge.exposeInMainWorld('crm', {
  getVersion: (): Promise<string> => ipcRenderer.invoke('app:version'),
});
