/* MangaFlow desktop - main process.
   WHY: shows the site (a copy stored inside the app, so the page itself opens offline) in its own window.
   HOW: loads www/index.html from disk. Manga pages still come from the internet through the same Cloudflare proxy as the website.
        A link can be given to the app (command line: MangaFlow.exe "https://site/chapter-5/", or by pasting it in the search bar) and opens in reading mode.
   IMPROVE: register the app as the handler of a "mangaflow://" link so a browser can send links to it. */
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const { ipcMain } = require('electron');
const pkg = require('./package.json');
let win;

// ---- AUTOMATIC CORE-FILE UPDATES (round 79) ------------------------------------------------------------------------------------------
// WHY: the app keeps a copy of the site; this keeps that copy equal to the Mangat1 repository without building a new app.
// HOW: ask GitHub for the newest commit; if it differs from the saved one, download every core file into <user data>/live; only when ALL arrived, save the commit id.
//      The window opens <user data>/live/index.html when a finished update exists, else the copy built into the app (www).
// IMPROVE: download only changed files; show progress.
const REPO = 'DHARMAdr/Mangat1';
const SKIP = /^(worker\.js|accounts-worker\.js|sw\.js|_headers|googledb.*|.*\.md|.*\.txt|.*\.zip)$/;
const liveDir = () => path.join(app.getPath('userData'), 'live');
const liveOk = () => fs.existsSync(path.join(liveDir(), 'index.html')) && fs.existsSync(path.join(liveDir(), '.sha'));
async function liveUpdate(force) {
  try {
    const hdr = { Accept: 'application/vnd.github+json', 'User-Agent': 'MangaFlow-app' };
    const c = await (await fetch('https://api.github.com/repos/' + REPO + '/commits/main', { headers: hdr })).json();
    if (!c.sha) throw new Error('GitHub gave no answer');
    const have = fs.existsSync(path.join(liveDir(), '.sha')) ? fs.readFileSync(path.join(liveDir(), '.sha'), 'utf8') : '';
    if (!force && have === c.sha) return { state: 'same', message: 'Core files are already the newest.' };
    const tree = await (await fetch('https://api.github.com/repos/' + REPO + '/git/trees/' + c.sha + '?recursive=1', { headers: hdr })).json();
    const files = (tree.tree || []).filter(t => t.type === 'blob' && !/^(apps|\.github)\//.test(t.path) && !SKIP.test(t.path.split('/').pop()) && /\.(html|js|css|webmanifest|png|json|wasm|traineddata|gz|svg|ico|jpg)$/i.test(t.path));
    if (!files.length) throw new Error('no files listed');
    const tmp = liveDir() + '.tmp'; fs.rmSync(tmp, { recursive: true, force: true });
    for (const f of files) {
      const r = await fetch('https://raw.githubusercontent.com/' + REPO + '/' + c.sha + '/' + f.path.split('/').map(encodeURIComponent).join('/'));
      if (!r.ok) throw new Error(f.path + ' -> ' + r.status);
      const dest = path.join(tmp, f.path); fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, Buffer.from(await r.arrayBuffer()));
    }
    fs.writeFileSync(path.join(tmp, '.sha'), c.sha);
    fs.rmSync(liveDir(), { recursive: true, force: true }); fs.renameSync(tmp, liveDir());      // switch over only now: everything arrived
    return { state: 'updated', message: 'Updated (' + files.length + ' files). Restart the app to use the new version.' };
  } catch (e) { return { state: 'error', message: 'Could not update: ' + (e && e.message || e) }; }
}
function liveReset() { fs.rmSync(liveDir(), { recursive: true, force: true }); return { state: 'updated', message: 'Built-in version restored. Restart the app.' }; }
ipcMain.handle('mf-live-update', (_e, force) => liveUpdate(!!force));
ipcMain.handle('mf-live-reset', () => liveReset());

// find a web address in the command line (the Share / "open with" way on a PC)
function linkFrom(argv) { return (argv || []).find(a => /^https?:\/\//i.test(a)) || null; }

function openSite(link) {
  const opts = link ? { search: 'url=' + encodeURIComponent(link) } : {};
  const root = liveOk() ? liveDir() : path.join(__dirname, 'www');        // newer downloaded files first, built-in copy as the fallback
  win.loadFile(path.join(root, 'index.html'), opts);
}

// (The "Check for updates" button now lives in the site's own Settings window - see pwa.js - so no menu entry is needed.)

// ---- SERVER ORIGIN FIX (round 80) -------------------------------------------------------------------------------------------------------
// WHY: the page of the PC app is a local file (file://). The browser engine sends "Origin: null" or "Origin: file://" with every request to your Cloudflare servers, which only
//      accept your website's address, so the app showed "Could not reach the accounts server". HOW: for requests to *.workers.dev ONLY, the app (a) sends your website's address as the
//      origin, so the server accepts it exactly like from the website, and (b) tells the page the answer is allowed (the server's reply names the website, the page is a file).
//      Nothing else is changed: manga sites and public proxies are untouched. IMPROVE: read SITE_ORIGIN from a setting if the website ever moves.
const SITE_ORIGIN = 'https://dharmadr.github.io';
const SERVER_URLS = process.env.MF_TEST_SERVER ? [process.env.MF_TEST_SERVER] : ['https://*.workers.dev/*'];
function fixServerOrigin(ses) {
  ses.webRequest.onBeforeSendHeaders({ urls: SERVER_URLS }, (d, cb) => { const h = d.requestHeaders; h['Origin'] = SITE_ORIGIN; cb({ requestHeaders: h }); });
  ses.webRequest.onHeadersReceived({ urls: SERVER_URLS }, (d, cb) => {
    const h = d.responseHeaders || {};
    Object.keys(h).forEach(k => { if (/^access-control-allow-origin$/i.test(k)) delete h[k]; });
    h['Access-Control-Allow-Origin'] = ['*'];
    cb({ responseHeaders: h });
  });
}

function createWindow(link) {
  fixServerOrigin(require('electron').session.defaultSession);
  win = new BrowserWindow({ width: 1100, height: 850, backgroundColor: '#ffffff', autoHideMenuBar: true, webPreferences: { additionalArguments: ['--mf-version=' + pkg.version], preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  // links that leave the site (not our own files) open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  // ROUND 80: NO menu bar (File / Edit / View). WHY: it looked bad and "Check for updates" now lives in the site's own Settings window. HOW: Windows/Linux get no menu at all (copy and paste
  //   still work with Ctrl+C / Ctrl+V). The Mac needs a tiny Edit menu for Cmd+C / Cmd+V to work, so only that is kept. IMPROVE: add a keyboard shortcut F11 for full screen.
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([{ label: 'MangaFlow', submenu: [{ role: 'quit' }] }, { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }]));
  else Menu.setApplicationMenu(null);
  win.setMenuBarVisibility(false);
  win.webContents.on('before-input-event', (e, input) => { if (input.type === 'keyDown' && input.key === 'F11') win.setFullScreen(!win.isFullScreen()); });
  openSite(link);
}

// only one window: a second start just hands its link to the first one
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); const l = linkFrom(argv); if (l) openSite(l); } });
  app.whenReady().then(() => { createWindow(linkFrom(process.argv)); setTimeout(() => liveUpdate(false), 5000); });   // quiet check a few seconds after start
  app.on('window-all-closed', () => app.quit());
}
