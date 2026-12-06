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

async function checkUpdates() {
  try {
    const r = await fetch('https://api.github.com/repos/DHARMAdr/Mangat1/releases/latest', { headers: { Accept: 'application/vnd.github+json' } });
    const j = await r.json();
    const num = s => String(s).replace(/^\D+/, '').split('.').map(Number);
    const a = num(j.tag_name), b = num(pkg.version);
    const newer = a[0] > b[0] || (a[0] === b[0] && (a[1] > b[1] || (a[1] === b[1] && (a[2] || 0) > (b[2] || 0))));
    if (newer) { const c = await dialog.showMessageBox(win, { message: 'New version ' + j.tag_name + ' is available.', buttons: ['Open download page', 'Later'] }); if (c.response === 0) shell.openExternal(j.html_url); }
    else dialog.showMessageBox(win, { message: 'You have the newest version (' + pkg.version + ').' });
  } catch (e) { dialog.showMessageBox(win, { message: 'Could not check for updates: ' + e.message }); }
}

function createWindow(link) {
  win = new BrowserWindow({ width: 1100, height: 850, backgroundColor: '#ffffff', webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false } });
  // links that leave the site (not our own files) open in the normal browser
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'MangaFlow', submenu: [{ label: 'Check for updates', click: checkUpdates },
      { label: 'Update site files now', click: async () => { const r = await liveUpdate(false); dialog.showMessageBox(win, { message: r.message }); } }, { label: 'Reload', role: 'reload' }, { label: 'Full screen', role: 'togglefullscreen' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }
  ]));
  openSite(link);
}

// only one window: a second start just hands its link to the first one
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); const l = linkFrom(argv); if (l) openSite(l); } });
  app.whenReady().then(() => { createWindow(linkFrom(process.argv)); setTimeout(() => liveUpdate(false), 5000); });   // quiet check a few seconds after start
  app.on('window-all-closed', () => app.quit());
}
