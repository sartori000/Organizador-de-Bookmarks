// Janela do aplicativo. O programa em si é o server.js, que roda aqui dentro.
import { app, BrowserWindow, Menu, dialog, session, shell } from 'electron';
import os from 'node:os';
import path from 'node:path';
import updater from 'electron-updater';

process.env.SALVOS_DESKTOP = '1';
app.setPath('userData', path.join(process.env.DATA_DIR ?? path.join(os.homedir(), '.salvos'), 'janela'));

if (!app.requestSingleInstanceLock()) app.quit(); // já está aberto: a outra janela vem para a frente
else {
  const { address, events, shutdown, text, update } = await import('./server.js');
  const ready = new Promise((resolve, reject) => { events.once('ready', resolve); events.once('failed', reject); });
  ready.catch(() => {});
  let win;
  const show = () => { if (!win) return; if (win.isMinimized()) win.restore(); win.focus(); };
  const outside = (url) => { if (/^https?:/.test(url)) shell.openExternal(url); };

  app.on('second-instance', show);
  events.on('login', show);
  app.on('window-all-closed', () => app.quit());
  app.on('before-quit', shutdown);

  app.whenReady().then(async () => {
    try { await ready; } catch (err) {
      dialog.showErrorBox('Salvos', err.code === 'EADDRINUSE'
        ? text('O Salvos já está aberto de outro jeito (a janela preta antiga, por exemplo). Feche a outra e abra de novo.')
        : text('Não deu para abrir: {detail}', { detail: err.message }));
      return app.exit(1);
    }
    Menu.setApplicationMenu(null);
    const { defaultSession } = session;
    defaultSession.setUserAgent(defaultSession.getUserAgent().replace(/ (salvos|Electron)\/\S+/gi, ''));
    defaultSession.setPermissionRequestHandler((_, permission, done) => done(permission === 'fullscreen'));

    win = new BrowserWindow({ width: 1440, height: 900, minWidth: 420, minHeight: 500, show: false, backgroundColor: '#0c0c0d', title: 'Salvos' });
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

  /** Procura versão nova no GitHub. Só baixa e instala quando a pessoa clica no botão. */
  function watchUpdates() {
    const { autoUpdater } = updater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    autoUpdater.on('update-available', ({ version }) => { if (update.status !== 'downloading') Object.assign(update, { version, status: 'available' }); });
    autoUpdater.on('download-progress', ({ percent }) => { update.percent = Math.round(percent); });
    autoUpdater.on('error', (err) => console.log('Atualização:', err.message));
    const check = () => { if (!update.status) autoUpdater.checkForUpdates().catch(() => {}); }; // sem internet, tenta na próxima
    events.on('update', async () => {
      if (!['available', 'failed'].includes(update.status)) return;
      Object.assign(update, { status: 'downloading', percent: 0 });
      try {
        await autoUpdater.downloadUpdate();
        update.status = 'installing';
        setTimeout(() => { shutdown(); autoUpdater.quitAndInstall(true, true); }, 1500); // instala em silêncio e abre de novo
      } catch { update.status = 'failed'; }
    });
    check();
    setInterval(check, 3 * 60 * 60_000);
  }
}
