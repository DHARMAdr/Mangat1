/* MangaFlow desktop - main process.
   WHY: shows the site (a copy stored inside the app, so the page itself opens offline) in its own window.
   HOW: loads www/index.html from disk. Manga pages still come from the internet through the same Cloudflare proxy as the website.
        A link can be given to the app (command line: MangaFlow.exe "https://site/chapter-5/", or by pasting it in the search bar) and opens in reading mode.
   IMPROVE: register the app as the handler of a "mangaflow://" link so a browser can send links to it. */
const { app, BrowserWindow, Menu, shell, dialog } = require('electron');
const path = require('path');
const pkg = require('./package.json');
let win;

// find a web address in the command line (the Share / "open with" way on a PC)
function linkFrom(argv) { return (argv || []).find(a => /^https?:\/\//i.test(a)) || null; }

function openSite(link) {
  const opts = link ? { search: 'url=' + encodeURIComponent(link) } : {};
  win.loadFile(path.join(__dirname, 'www', 'index.html'), opts);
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
    { label: 'MangaFlow', submenu: [{ label: 'Check for updates', click: checkUpdates }, { label: 'Reload', role: 'reload' }, { label: 'Full screen', role: 'togglefullscreen' }, { type: 'separator' }, { role: 'quit' }] },
    { label: 'Edit', submenu: [{ role: 'undo' }, { role: 'redo' }, { type: 'separator' }, { role: 'cut' }, { role: 'copy' }, { role: 'paste' }, { role: 'selectAll' }] }
  ]));
  openSite(link);
}

// only one window: a second start just hands its link to the first one
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, argv) => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); const l = linkFrom(argv); if (l) openSite(l); } });
  app.whenReady().then(() => createWindow(linkFrom(process.argv)));
  app.on('window-all-closed', () => app.quit());
}
