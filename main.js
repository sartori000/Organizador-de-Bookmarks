// Janela do aplicativo. O programa em si é o server.js, que roda aqui dentro.
import { app, BrowserWindow, Menu, dialog, nativeImage, session, shell } from 'electron';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import updater from 'electron-updater';

process.env.SALVOS_DESKTOP = '1';
process.chdir(os.homedir()); // o navegador aberto por um link herda esta pasta; na do programa, travaria a atualização
app.setPath('userData', path.join(process.env.DATA_DIR ?? path.join(os.homedir(), '.salvos'), 'janela'));

if (!app.requestSingleInstanceLock()) app.quit(); // já está aberto: a outra janela vem para a frente
else {
  const { address, check, desk, events, shutdown, text, update } = await import('./server.js');
  const ready = new Promise((resolve, reject) => { events.once('ready', resolve); events.once('failed', reject); });
  ready.catch(() => {});
  let win;
  const show = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); };
  const outside = (url) => { if (/^https?:/.test(url)) shell.openExternal(url); };

  desk.open = (file, openable) => { if (openable) shell.openPath(file); else shell.showItemInFolder(file); };
  desk.pickFolder = async () => (await dialog.showOpenDialog(win, { title: text('Onde guardar a cópia de segurança'), properties: ['openDirectory', 'createDirectory'] })).filePaths[0] ?? null;
  desk.thumbnail = async (file) => (await nativeImage.createThumbnailFromPath(file, { width: 640, height: 640 })).toPNG();

  app.on('second-instance', show);
  events.on('login', show);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', shutdown);

  app.whenReady().then(async () => {
    try { await ready; } catch (err) {
      dialog.showErrorBox('Bookmarks', err.code === 'EADDRINUSE'
        ? text('O Bookmarks já está aberto de outro jeito (a janela preta antiga, por exemplo). Feche a outra e abra de novo.')
        : text('Não deu para abrir: {detail}', { detail: err.message }));
      return app.exit(1);
    }
    Menu.setApplicationMenu(null);
    const { defaultSession } = session;
    defaultSession.setUserAgent(defaultSession.getUserAgent().replace(/ (salvos|Electron)\/\S+/gi, ''));
    defaultSession.setPermissionRequestHandler((_, permission, done, { mediaTypes, requestingUrl }) => {
      // O microfone é só da página do app, nunca dos posts do X que aparecem dentro dela. A câmera, de ninguém.
      const mic = permission === 'media' && mediaTypes?.length === 1 && mediaTypes[0] === 'audio' && URL.canParse(requestingUrl) && new URL(requestingUrl).origin === address;
      done(permission === 'fullscreen' || mic);
    });

    win = new BrowserWindow({ width: 1440, height: 900, minWidth: 420, minHeight: 500, show: false, backgroundColor: '#0c0c0d', title: 'Bookmarks', webPreferences: { plugins: true } }); // plugins: o leitor de PDF
    win.once('ready-to-show', () => { win.maximize(); win.show(); });
    win.on('closed', () => { win = null; });
    const page = win.webContents;
    // Links e o login do X abrem no navegador da pessoa, onde ela já está conectada.
    page.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
    page.on('will-navigate', (e) => {
      const url = new URL(e.url);
      if (url.origin === address && url.pathname === '/') return;
      e.preventDefault();
      outside(e.url);
    });
    page.on('context-menu', (_, { isEditable, selectionText }) => {
      const items = isEditable
        ? [{ label: text('Recortar'), role: 'cut' }, { label: text('Copiar'), role: 'copy' }, { label: text('Colar'), role: 'paste' }]
        : selectionText.trim() ? [{ label: text('Copiar'), role: 'copy' }] : [];
      if (items.length) Menu.buildFromTemplate(items).popup({ window: win });
    });
    win.loadURL(address);
    watchUpdates();
  });

  /** Abre o instalador e espera ele descompactar a versão nova ao lado desta (ver build/installer.nsh). */
  async function prepare(installer) {
    const folder = `${path.dirname(process.execPath)}-nova`;
    const ready = path.join(folder, 'pronto');
    fs.rmSync(ready, { force: true });
    const child = spawn(installer, ['--updated', '/S', '--force-run'], { detached: true, stdio: 'ignore' });
    let ended = null;
    child.on('error', (err) => { ended = err; });
    child.on('exit', (code) => { ended = new Error(`o instalador parou (${code})`); });
    while (!fs.existsSync(ready)) {
      if (ended) throw ended;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    child.unref();
    // Primeira execução com o app ainda aberto: o antivírus examina o programa agora, e não na hora de reabrir.
    await new Promise((resolve) => {
      const trial = spawn(path.join(folder, path.basename(process.execPath)), ['-e', '0'], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore', timeout: 15_000 });
      trial.on('error', resolve).on('exit', resolve);
    });
  }

  /** Procura versão nova no GitHub. Só baixa e instala quando a pessoa clica no botão. */
  function watchUpdates() {
    const { autoUpdater } = updater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('update-available', ({ version }) => {
      if (update.status !== 'downloading') Object.assign(update, { version, status: 'available' });
      if (check.status === 'checking') check.status = 'found';
    });
    autoUpdater.on('update-not-available', () => { if (check.status === 'checking') check.status = 'latest'; });
    autoUpdater.on('download-progress', ({ percent }) => { update.percent = Math.round(percent); });
    autoUpdater.on('error', (err) => console.log('Atualização:', err.message));
    const look = () => { if (!update.status) autoUpdater.checkForUpdates().catch(() => {}); }; // sem internet, tenta na próxima
    events.on('update', async () => {
      if (!['available', 'failed'].includes(update.status)) return;
      Object.assign(update, { status: 'downloading', percent: 0 });
      try {
        const [installer] = await autoUpdater.downloadUpdate();
        update.status = 'installing';
        await prepare(installer);
        app.quit(); // o instalador estava só esperando isto para trocar a pasta e abrir de novo
      } catch (err) { console.log('Atualização:', err.message); update.status = 'failed'; }
    });
    // O botão "Buscar atualizações" do histórico.
    events.on('check', async () => {
      if (update.status) { check.status = 'found'; return; }
      check.status = 'checking';
      try { await autoUpdater.checkForUpdates(); } catch { check.status = 'offline'; }
      if (check.status === 'checking') check.status = 'latest';
    });
    look();
    setInterval(look, 30 * 60_000);
  }
}
