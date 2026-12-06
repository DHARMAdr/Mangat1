/* MangaFlow APP - automatic core-file updates from GitHub (Android app).
   WHY: the app holds a copy of the site files; this keeps that copy equal to the Mangat1 repository without building a new app.
   HOW: 1) ask GitHub for the newest commit of Mangat1 (one small request); 2) if it is different from the one we saved, list the core files of the repo and download them into the cache
        "mf-live" (the app's service worker serves from it first); 3) only when EVERY file arrived, switch over (save the commit id) and tell the person to restart.
        A failed download changes nothing, so the app can never end up half updated.
   IMPROVE: download only the files that changed (compare file ids), and verify a file's size before use. */
(function () {
  const REPO = 'DHARMAdr/Mangat1', BRANCH = 'main', LIVE = 'mf-live', KEY = 'mfLiveSha';
  const SKIP = /^(worker\.js|accounts-worker\.js|sw\.js|_headers|googledb.*|.*\.md|.*\.txt|.*\.zip)$/;     // server code, notes and packages are not part of the app
  // GitHub's raw server labels everything text/plain; stylesheets and scripts need the right label, so it is set from the file ending
  const TYPES = { html: 'text/html', js: 'text/javascript', css: 'text/css', webmanifest: 'application/manifest+json', json: 'application/json', png: 'image/png', jpg: 'image/jpeg', svg: 'image/svg+xml', ico: 'image/x-icon', wasm: 'application/wasm' };
  const typeOf = p => TYPES[(p.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
  const get = k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch { /* ignore */ } };

  // Returns {state:'same'|'updated'|'error', message}. force=true re-downloads even when the commit is the same.
  window.MFLiveUpdate = async function (force) {
    if (!('caches' in window) || !navigator.serviceWorker) return { state: 'error', message: 'This phone cannot store updates.' };
    try {
      const c = await (await fetch('https://api.github.com/repos/' + REPO + '/commits/' + BRANCH, { headers: { Accept: 'application/vnd.github+json' } })).json();
      if (!c || !c.sha) throw new Error('GitHub gave no answer');
      if (!force && c.sha === get(KEY)) return { state: 'same', message: 'Core files are already the newest.' };
      const tree = await (await fetch('https://api.github.com/repos/' + REPO + '/git/trees/' + c.sha + '?recursive=1')).json();
      const files = (tree.tree || []).filter(t => t.type === 'blob' && !/^(apps|\.github)\//.test(t.path) && !SKIP.test(t.path.split('/').pop()) && /\.(html|js|css|webmanifest|png|json|wasm|traineddata|gz|svg|ico|jpg)$/i.test(t.path));
      if (!files.length) throw new Error('no files listed');
      const stage = [];                                                                  // download everything first, keep it in memory
      for (const f of files) {
        const r = await fetch('https://raw.githubusercontent.com/' + REPO + '/' + c.sha + '/' + f.path.split('/').map(encodeURIComponent).join('/'));
        if (!r.ok) throw new Error(f.path + ' -> ' + r.status);
        stage.push([f.path, new Response(await r.blob(), { headers: { 'Content-Type': typeOf(f.path) } })]);
      }
      await caches.delete(LIVE);                                                         // switch over only now: everything arrived
      const cache = await caches.open(LIVE);
      for (const [p, resp] of stage) {
        // the repository's index.html does not know about this updater: add its <script> line, or the next start would have no updater any more
        if (p === 'index.html') { let t = await resp.text(); if (!/live-update\.js/.test(t)) t = t.replace('</body>', '<script src="live-update.js"></script></body>'); await cache.put(location.origin + '/' + p, new Response(t, { headers: { 'Content-Type': 'text/html' } })); }
        else await cache.put(location.origin + '/' + p, resp);
      }
      const idx = await cache.match(location.origin + '/index.html'); if (idx) await cache.put(location.origin + '/', idx.clone());   // the start address shows the new index too
      set(KEY, c.sha);
      return { state: 'updated', message: 'Updated (' + files.length + ' files). Close the app fully and open it again to use the new version.' };
    } catch (e) { return { state: 'error', message: 'Could not update: ' + (e && e.message || e) }; }
  };
  // "Use the built-in version again" if an update ever misbehaves
  window.MFLiveReset = async function () { try { await caches.delete(LIVE); set(KEY, ''); } catch { /* ignore */ } return { state: 'updated', message: 'Built-in version restored. Close and reopen the app.' }; };

  // quiet check at start (at most once every 6 hours); the person is told only when something changed
  window.addEventListener('load', () => setTimeout(async () => {
    const last = +get('mfLiveAt') || 0; if (Date.now() - last < 6 * 3600e3) return;
    set('mfLiveAt', String(Date.now()));
    const r = await window.MFLiveUpdate(false);
    if (r.state === 'updated') { try { alert(r.message); } catch { /* ignore */ } }
  }, 4000));
})();
