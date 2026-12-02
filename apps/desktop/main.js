// Nexus Link para Windows: uma janela própria para www.nexuslink.art, com
// bandeja, notificações do Windows, seletor de compartilhamento de tela e
// opção de abrir junto com o Windows. O conteúdo vem do site, então toda
// atualização publicada aparece no app sem reinstalar.
const {
  app, BrowserWindow, Tray, Menu, shell, session, desktopCapturer,
  ipcMain, nativeImage, dialog, globalShortcut, net,
} = require('electron');
const path = require('path');
const fs = require('fs');
const { autoUpdater } = require('electron-updater');
const { startGameWatcher } = require('./games');

const APP_URL = 'https://www.nexuslink.art';
const START_URL = `${APP_URL}/app`;
const ALLOWED_HOSTS = new Set(['www.nexuslink.art', 'nexuslink.art']);
const VERSION = app.getVersion();
const MAC = process.platform === 'darwin';
const SISTEMA = MAC ? 'Mac' : 'Windows';

// Um único Nexus aberto: abrir de novo só traz a janela existente para frente
if (!app.requestSingleInstanceLock()) {
  app.quit();
  return;
}

app.setAppUserModelId('art.nexuslink.desktop'); // notificações do Windows com nome/ícone certos
// Identifica o app para o site (notificações ligadas por padrão, textos próprios)
app.userAgentFallback = `${app.userAgentFallback} NexusDesktop/${VERSION}`;
// Chamadas: áudio toca sem exigir clique, e nada é "congelado" com a janela escondida
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');

let win = null;
let tray = null;
let quitting = false;

// ── Tamanho/posição da janela lembrados entre aberturas ──────────
const stateFile = () => path.join(app.getPath('userData'), 'janela.json');
function loadState() {
  try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')); } catch { return { width: 1280, height: 800 }; }
}
function saveState() {
  if (!win || win.isDestroyed()) return;
  try {
    const b = win.getNormalBounds();
    fs.writeFileSync(stateFile(), JSON.stringify({ ...b, maximized: win.isMaximized() }));
  } catch { /* não é crítico */ }
}

// ── Preferências do app (separadas do tamanho da janela) ─────────
const prefsFile = () => path.join(app.getPath('userData'), 'preferencias.json');
function loadPrefs() {
  try { return { mostrarJogo: true, ...JSON.parse(fs.readFileSync(prefsFile(), 'utf8')) }; } catch { return { mostrarJogo: true }; }
}
let prefs = { mostrarJogo: true };
function savePrefs() {
  try { fs.writeFileSync(prefsFile(), JSON.stringify(prefs)); } catch { /* não é crítico */ }
}

// Aceleração de hardware: ligada por padrão. Desligar tira o Nexus da placa de
// vídeo (como no Discord) — ajuda quem perde FPS no jogo. Vale ao reabrir o app.
if (loadPrefs().semAceleracao) app.disableHardwareAcceleration();

// ── "Jogando …" ──────────────────────────────────────────────────
let gameWatcher = null;
// O jogo é sempre detectado (Modo jogo); o NOME só vai para o site, e dali
// para os amigos, com "Mostrar o jogo que estou jogando" ligado.
function sendGame(name) {
  if (!win || win.isDestroyed()) return;
  win.webContents.send('activity:game', prefs.mostrarJogo ? name : null);
  win.webContents.send('game:running', !!name);
  // Com um jogo aberto, o Nexus minimizado, na bandeja ou atrás do jogo para
  // de desenhar a tela e segura os timers (a chamada continua normal: página
  // com áudio/WebRTC não é congelada). Sem jogo, volta ao normal.
  try { win.webContents.setBackgroundThrottling(!!name); } catch { /* janela fechando */ }
}

// ── Atualização automática ───────────────────────────────────────
// Procura versão nova na release mais recente do GitHub (latest.yml), baixa
// em segundo plano e instala ao sair do Nexus — ou na hora, se a pessoa
// clicar em "Reiniciar para atualizar". O arquivo baixado só é instalado se
// bater com o sha512 publicado junto.
let updateReady = null; // versão já baixada, esperando reiniciar
function sendUpdate() {
  if (updateReady && win && !win.isDestroyed()) win.webContents.send('update:ready', updateReady);
}
const RELEASE = 'https://github.com/yuripimenta12-eng/nexus-1/releases/latest/download';
function installUpdate() {
  if (!updateReady) return;
  if (MAC) { baixarVersaoMac(); return; }
  quitting = true;
  autoUpdater.quitAndInstall(true, true); // instala em silêncio e reabre o Nexus
}
function setupUpdater() {
  if (!app.isPackaged) return; // rodando pelo código (npm start): nada a atualizar
  // shortcut: o Mac só atualiza sozinho com app assinado pela Apple (conta de desenvolvedor paga);
  // até lá, só avisamos que tem versão nova e a pessoa baixa o .dmg de novo
  if (MAC) {
    const ver = () => verificarVersaoMac().catch(() => { /* sem internet: tenta mais tarde */ });
    setTimeout(ver, 30_000);
    setInterval(ver, 4 * 60 * 60 * 1000);
    return;
  }
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.on('update-downloaded', (info) => {
    updateReady = info.version;
    if (tray) tray.setContextMenu(buildTrayMenu());
    sendUpdate();
    // Sem balão no meio de uma partida: o aviso fica no site e na bandeja
    if (tray && !gameWatcher?.current()) {
      tray.displayBalloon({
        iconType: 'info',
        title: 'Atualização do Nexus pronta',
        content: `A versão ${info.version} entra quando você fechar o Nexus. Para instalar agora: botão direito aqui → "Reiniciar para atualizar".`,
      });
    }
  });
  autoUpdater.on('error', () => { /* sem internet ou GitHub fora: tenta de novo mais tarde */ });
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  setTimeout(check, 30_000); // depois de abrir, para não pesar na inicialização
  setInterval(check, 4 * 60 * 60 * 1000);
}

// ── Mac: aviso de versão nova (lê a versão publicada em latest-mac.yml) ──
const versaoMaior = (a, b) => {
  const x = a.split('.').map(Number), y = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
  return false;
};
async function verificarVersaoMac() {
  const r = await net.fetch(`${RELEASE}/latest-mac.yml`, { cache: 'no-store' });
  if (!r.ok) return;
  const nova = /^version:\s*['"]?([\d.]+)/m.exec(await r.text())?.[1];
  if (!nova || !versaoMaior(nova, VERSION) || nova === updateReady) return;
  updateReady = nova;
  if (tray) tray.setContextMenu(buildTrayMenu());
  sendUpdate();
}
async function baixarVersaoMac() {
  shell.openExternal(`${RELEASE}/Nexus-Link-Mac.dmg`);
  await dialog.showMessageBox({
    type: 'info',
    title: 'Nexus Link',
    message: `Baixando a versão ${updateReady}`,
    detail: 'Quando terminar: saia do Nexus (Cmd+Q), abra o arquivo baixado e arraste o Nexus Link para a pasta Aplicativos, substituindo o antigo. Sua conta e suas conversas continuam.',
    buttons: ['Ok'],
  });
}

// Só https: com http, um link "http://nexuslink.art" numa mensagem carregava,
// na janela com a ponte do app, uma página que alguém na mesma rede podia trocar
const isAllowed = (url) => {
  try { const u = new URL(url); return u.protocol === 'https:' && !u.port && ALLOWED_HOSTS.has(u.hostname); } catch { return false; }
};
const OFFLINE_URL = require('url').pathToFileURL(path.join(__dirname, 'offline.html')).href;
// Pedidos da ponte só valem vindos da página do Nexus (janela principal, https)
const fromNexus = (e) => !!win && e.sender === win.webContents && isAllowed(e.senderFrame?.url || '');

function iconPath(name) {
  return path.join(__dirname, 'assets', name);
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
  win.flashFrame(false);
}

function createWindow() {
  const st = loadState();
  win = new BrowserWindow({
    x: st.x, y: st.y, width: st.width || 1280, height: st.height || 800,
    minWidth: 900, minHeight: 600,
    title: 'Nexus Link',
    icon: iconPath('icon.png'),
    backgroundColor: '#0a0713',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // chamada e mensagens seguem com a janela minimizada/na bandeja
      spellcheck: true,
    },
  });
  if (st.maximized) win.maximize();
  // No Mac, sem o menu Editar, Cmd+C / Cmd+V / Cmd+A param de funcionar nos campos de texto
  Menu.setApplicationMenu(MAC ? Menu.buildFromTemplate([
    { role: 'appMenu', label: 'Nexus Link' }, { role: 'editMenu', label: 'Editar' }, { role: 'windowMenu', label: 'Janela' },
  ]) : null);

  const startHidden = process.argv.includes('--oculto') || (MAC && app.getLoginItemSettings().wasOpenedAtLogin);
  win.once('ready-to-show', () => { if (!startHidden) win.show(); });

  win.loadURL(START_URL);

  // Sem internet / site fora do ar: tela própria com "Tentar de novo"
  win.webContents.on('did-fail-load', (_e, code, _desc, url, isMainFrame) => {
    if (!isMainFrame || code === -3) return; // -3 = navegação cancelada (normal)
    win.loadFile(path.join(__dirname, 'offline.html'), { query: { volta: url || START_URL } });
  });

  // Links para fora do Nexus abrem no navegador padrão
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isAllowed(url)) { win.loadURL(url); return { action: 'deny' }; }
    if (/^https?:/i.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  // Redirecionamento no meio do caminho passa pela mesma regra
  win.webContents.on('will-redirect', (e, url, _inPlace, isMainFrame) => {
    if (isMainFrame && !isAllowed(url)) e.preventDefault();
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (url.split('?')[0] === OFFLINE_URL || isAllowed(url)) return;
    e.preventDefault();
    if (/^https?:/i.test(url)) shell.openExternal(url);
  });

  // Notificações da página: clicar traz a janela de volta (mesmo se estiver na bandeja)
  win.webContents.on('did-finish-load', () => {
    sendUpdate(); // página recarregou: repete o aviso de atualização pronta
    win.webContents.executeJavaScript(`(() => {
      const N = window.Notification;
      if (!N || N.__nexus || !window.nexusDesktop) return;
      function W(title, opts) {
        const n = new N(title, opts);
        window.nexusDesktop.flash();
        n.addEventListener('click', () => window.nexusDesktop.show());
        return n;
      }
      W.prototype = N.prototype;
      Object.defineProperty(W, 'permission', { get: () => N.permission });
      W.requestPermission = (...a) => N.requestPermission(...a);
      W.__nexus = true;
      window.Notification = W;
    })();`).catch(() => {});
  });

  // Atalhos: F5/Ctrl+R recarrega, Ctrl +/-/0 zoom
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    const ctrl = input.control || input.meta;
    if (input.key === 'F5' || (ctrl && input.key.toLowerCase() === 'r')) { win.webContents.reload(); e.preventDefault(); }
    else if (ctrl && (input.key === '=' || input.key === '+')) { win.webContents.setZoomLevel(win.webContents.getZoomLevel() + 0.5); e.preventDefault(); }
    else if (ctrl && input.key === '-') { win.webContents.setZoomLevel(win.webContents.getZoomLevel() - 0.5); e.preventDefault(); }
    else if (ctrl && input.key === '0') { win.webContents.setZoomLevel(0); e.preventDefault(); }
  });

  win.on('focus', () => win.flashFrame(false));
  win.on('resize', saveState);
  win.on('move', saveState);

  // Fechar a janela = esconder na bandeja (como o Discord). Sair de vez pelo menu da bandeja.
  win.on('close', (e) => {
    saveState();
    if (!quitting) {
      e.preventDefault();
      win.hide();
      avisarBandejaUmaVez();
    }
  });
}

// Na primeira vez que a janela vai para a bandeja, explica onde o Nexus foi parar
function avisarBandejaUmaVez() {
  const flag = path.join(app.getPath('userData'), 'bandeja-avisada');
  if (fs.existsSync(flag) || !tray) return;
  try { fs.writeFileSync(flag, '1'); } catch { /* ok */ }
  tray.displayBalloon({
    iconType: 'info',
    title: 'O Nexus continua aberto',
    content: 'Ele fica aqui na bandeja para você receber mensagens. Para sair, clique com o botão direito no ícone → Sair.',
  });
}

function abrirComWindows() {
  return app.getLoginItemSettings({ args: ['--oculto'] }).openAtLogin;
}

function buildTrayMenu() {
  return Menu.buildFromTemplate([
    ...(updateReady ? [{ label: MAC ? `Baixar a versão nova (${updateReady})` : `Reiniciar para atualizar (versão ${updateReady})`, click: installUpdate }] : []),
    { label: 'Abrir o Nexus', click: showWindow },
    { type: 'separator' },
    {
      label: `Abrir junto com o ${SISTEMA}`,
      type: 'checkbox',
      checked: abrirComWindows(),
      click: (item) => {
        app.setLoginItemSettings({ openAtLogin: item.checked, args: ['--oculto'] });
      },
    },
    {
      label: 'Mostrar o jogo que estou jogando',
      type: 'checkbox',
      checked: prefs.mostrarJogo,
      click: (item) => {
        prefs.mostrarJogo = item.checked;
        savePrefs();
        sendGame(gameWatcher?.current() ?? null);
      },
    },
    {
      label: 'Aceleração de hardware (desligue se o jogo perder FPS)',
      type: 'checkbox',
      checked: !prefs.semAceleracao,
      click: async (item) => {
        prefs.semAceleracao = !item.checked;
        savePrefs();
        const { response } = await dialog.showMessageBox({
          type: 'question',
          title: 'Nexus Link',
          message: 'Reiniciar o Nexus agora para aplicar?',
          detail: 'Se estiver numa chamada, você sai e volta em alguns segundos.',
          buttons: ['Reiniciar agora', 'Depois'],
          defaultId: 0,
          cancelId: 1,
        });
        if (response === 0) { quitting = true; app.relaunch(); app.quit(); }
      },
    },
    { label: 'Recarregar', click: () => { showWindow(); win.loadURL(START_URL); } },
    { type: 'separator' },
    { label: `Nexus Link ${VERSION}`, enabled: false },
    { label: 'Sair', click: () => { quitting = true; app.quit(); } },
  ]);
}

function createTray() {
  // Barra de menus do Mac: silhueta "Template" (o macOS pinta de preto ou branco conforme o tema;
  // o arquivo @2x é carregado sozinho nas telas Retina)
  const img = nativeImage.createFromPath(iconPath(MAC ? 'trayTemplate.png' : 'tray.png'));
  if (MAC) img.setTemplateImage(true);
  tray = new Tray(img);
  tray.setToolTip('Nexus Link');
  tray.setContextMenu(buildTrayMenu());
  tray.on('click', showWindow);
  tray.on('double-click', showWindow);
}

// ── Permissões: microfone, câmera, notificações, tela — só para o Nexus ──
function setupPermissions() {
  const ses = session.defaultSession;
  const allowed = new Set(['media', 'notifications', 'display-capture', 'clipboard-sanitized-write', 'clipboard-read', 'fullscreen', 'speaker-selection']);
  ses.setPermissionRequestHandler((wc, permission, cb, details) => {
    cb(isAllowed(details.requestingUrl || wc.getURL()) && allowed.has(permission));
  });
  ses.setPermissionCheckHandler((_wc, permission, origin) => isAllowed(origin) && allowed.has(permission));

  // Compartilhar tela: abre o seletor do Nexus (telas e janelas, com prévia).
  // Exceção: "música" armada pelo site → captura só a janela de música do app.
  ses.setDisplayMediaRequestHandler(async (request, callback) => {
    if (musicArmedUntil > Date.now() && musicWin && !musicWin.isDestroyed()) {
      musicArmedUntil = 0;
      const frame = musicWin.webContents.mainFrame;
      return callback({ video: frame, audio: frame });
    }
    try {
      const sources = await desktopCapturer.getSources({
        types: ['screen', 'window'],
        thumbnailSize: { width: 320, height: 180 },
        fetchWindowIcons: true,
      });
      const choice = await openPicker(sources);
      if (!choice) return callback({});
      const source = sources.find(s => s.id === choice.id);
      if (!source) return callback({});
      // Som do computador junto com a tela: o Electron só consegue capturar no Windows
      callback(choice.audio && !MAC ? { video: source, audio: 'loopback' } : { video: source });
    } catch {
      callback({});
    }
  });
}

function openPicker(sources) {
  return new Promise((resolve) => {
    const picker = new BrowserWindow({
      parent: win, modal: true, width: 760, height: 560, resizable: false,
      title: 'Compartilhar tela', backgroundColor: '#120d1c', autoHideMenuBar: true,
      webPreferences: { preload: path.join(__dirname, 'picker-preload.js'), contextIsolation: true, sandbox: true },
    });
    let done = false;
    const finish = (v) => { if (done) return; done = true; resolve(v); if (!picker.isDestroyed()) picker.close(); };
    const onChoose = (_e, v) => finish(v);
    ipcMain.once('picker:choose', onChoose);
    picker.on('closed', () => { ipcMain.removeListener('picker:choose', onChoose); finish(null); });
    picker.loadFile(path.join(__dirname, 'picker.html'));
    picker.webContents.once('did-finish-load', () => {
      picker.webContents.send('picker:sources', sources.map(s => ({
        id: s.id,
        name: s.name,
        screen: s.id.startsWith('screen:'),
        thumb: s.thumbnail.toDataURL(),
        icon: s.appIcon ? s.appIcon.toDataURL() : null,
      })));
    });
  });
}

// ── Janela de música (YouTube etc.) ─────────────────────────────
// O que tocar nela vai para a call como "música de aba": o Electron captura
// o áudio SÓ desta janela, então as vozes da conversa não voltam (sem eco).
let musicWin = null;
let musicArmedUntil = 0;

function openMusicWindow() {
  if (musicWin && !musicWin.isDestroyed()) {
    if (musicWin.isMinimized()) musicWin.restore();
    musicWin.show();
    return musicWin;
  }
  musicWin = new BrowserWindow({
    width: 1100, height: 720, minWidth: 480, minHeight: 360,
    title: 'Nexus — Música (o som desta janela vai para a call)',
    icon: iconPath('icon.png'),
    backgroundColor: '#0f0f0f',
    autoHideMenuBar: true,
    webPreferences: {
      partition: 'persist:musica', // sessão própria: cookies do YouTube ficam separados do Nexus
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false, // continua tocando minimizada
    },
  });
  // User agent de Chrome comum: sem "Electron", o YouTube trata como navegador normal
  musicWin.webContents.setUserAgent(
    app.userAgentFallback.replace(/\s*Electron\/\S+/, '').replace(/\s*NexusDesktop\/\S+/, '').replace(/\s*nexus-desktop\/\S+/, ''),
  );
  musicWin.webContents.session.setPermissionRequestHandler((_wc, permission, cb) => cb(permission === 'fullscreen'));
  // Links que abririam nova janela abrem nesta mesma
  musicWin.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) musicWin.loadURL(url);
    return { action: 'deny' };
  });
  musicWin.on('page-title-updated', (e, title) => {
    e.preventDefault();
    musicWin.setTitle(`🎵 ${title} — tocando na call do Nexus`);
  });
  musicWin.on('closed', () => { musicWin = null; });
  musicWin.loadURL('https://www.youtube.com');
  return musicWin;
}

// ── Som de um programa aberto (Spotify) para a call ──────────────
// bin/captura-som.exe (nativo/captura-som.cs) usa o "process loopback" do Windows: pega só o
// som do Spotify, sem as vozes da call. O PCM vai para o site, que publica como música.
let capturaSom = null;
function pararCapturaSom() {
  const p = capturaSom;
  capturaSom = null;
  if (p) { try { p.stdin.end(); p.kill(); } catch { /* já saiu */ } }
}
ipcMain.handle('programa:iniciar', (e) => {
  if (!fromNexus(e)) return { erro: 'NEGADO' };
  if (process.platform !== 'win32') return { erro: 'SO_WINDOWS' };
  pararCapturaSom();
  const exe = app.isPackaged ? path.join(process.resourcesPath, 'captura-som.exe') : path.join(__dirname, 'bin', 'captura-som.exe');
  const wc = e.sender;
  return new Promise((resolve) => {
    let respondeu = false;
    const responder = (v) => { if (!respondeu) { respondeu = true; resolve(v); } };
    let p;
    try {
      p = require('child_process').spawn(exe, ['Spotify'], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    } catch { return responder({ erro: 'SEM_SUPORTE' }); }
    capturaSom = p;
    p.stderr.on('data', (d) => {
      const t = String(d);
      if (t.startsWith('OK')) responder({ ok: true });
      else if (t.includes('NAO_ACHEI')) responder({ erro: 'NAO_ACHEI' });
      else responder({ erro: 'SEM_SUPORTE' });
    });
    p.stdout.on('data', (chunk) => { if (capturaSom === p && !wc.isDestroyed()) wc.send('programa:pcm', chunk); });
    p.on('error', () => responder({ erro: 'SEM_SUPORTE' }));
    p.on('exit', () => {
      responder({ erro: 'SEM_SUPORTE' });
      // Só avisa se ainda era a captura atual (parar/religar não derruba a nova)
      if (capturaSom === p) { capturaSom = null; if (!wc.isDestroyed()) wc.send('programa:fim'); }
    });
  });
});
ipcMain.handle('programa:parar', (e) => { if (fromNexus(e)) pararCapturaSom(); });

// O site pede "música": abre/mostra a janela e marca que a PRÓXIMA captura é dela
ipcMain.handle('music:arm', (e) => {
  if (!fromNexus(e)) return false;
  openMusicWindow();
  musicArmedUntil = Date.now() + 15000;
  return true;
});

// Atalhos da chamada (silenciar/ensurdecer) valendo com o jogo em primeiro plano.
// O site registra só durante a chamada e manda null ao sair — a tecla volta ao normal.
ipcMain.handle('hotkeys:set', (e, map) => {
  if (!fromNexus(e)) return { mute: false, deafen: false };
  globalShortcut.unregisterAll();
  const ok = { mute: false, deafen: false };
  for (const action of ['mute', 'deafen']) {
    const accel = map && typeof map[action] === 'string' ? map[action].slice(0, 40) : null;
    if (!accel) continue;
    try {
      ok[action] = globalShortcut.register(accel, () => {
        if (win && !win.isDestroyed()) win.webContents.send('hotkey', action);
      });
    } catch { ok[action] = false; } // tecla inválida ou já usada por outro programa
  }
  return ok;
});

// Atualização: o site pergunta se já tem versão baixada e pede para instalar
ipcMain.handle('update:get', () => updateReady);
ipcMain.on('update:install', (e) => { if (fromNexus(e)) installUpdate(); });

// O site pergunta o jogo atual (ao abrir/recarregar a página)
ipcMain.handle('activity:get', () => (prefs.mostrarJogo ? gameWatcher?.current() ?? null : null));
// Modo jogo: tem jogo aberto agora? (vale mesmo sem mostrar o nome)
ipcMain.handle('game:running:get', () => !!gameWatcher?.current());

ipcMain.on('app:show', showWindow);
ipcMain.on('app:flash', () => { if (win && !win.isFocused()) win.flashFrame(true); });

app.on('second-instance', showWindow);
app.on('activate', showWindow); // Mac: clicar no ícone do Dock traz a janela de volta
app.on('before-quit', () => { quitting = true; saveState(); pararCapturaSom(); });
app.on('will-quit', () => globalShortcut.unregisterAll());

app.whenReady().then(() => {
  prefs = loadPrefs();
  setupPermissions();
  createWindow();
  createTray();
  gameWatcher = startGameWatcher(sendGame, () => true);
  setupUpdater();
});

app.on('window-all-closed', () => { /* continua na bandeja */ });

process.on('uncaughtException', (err) => {
  dialog.showErrorBox('Nexus Link', `Ocorreu um erro inesperado:\n${err && err.message}`);
});
