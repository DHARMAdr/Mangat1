/* MangaFlow desktop - preload.
   WHY: the site needs to know it runs inside the app (to show "Check for updates" and the version).
   HOW: contextBridge puts a small read-only object called MF_APP on the page.
   IMPROVE: add more app-only functions here (e.g. "save chapter to a folder"). */
const { contextBridge, ipcRenderer } = require('electron');
const pkg = require('./package.json');
contextBridge.exposeInMainWorld('MF_APP', { version: pkg.version, platform: process.platform });

// the Settings buttons call these (see pwa.js): download newer core files / go back to the built-in ones
contextBridge.exposeInMainWorld('MFLiveUpdate', force => ipcRenderer.invoke('mf-live-update', !!force));
contextBridge.exposeInMainWorld('MFLiveReset', () => ipcRenderer.invoke('mf-live-reset'));
