// Ponte mínima entre o site e o app: trazer a janela de volta e piscar na barra de tarefas
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('nexusDesktop', {
  isDesktop: true,
  show: () => ipcRenderer.send('app:show'),
  flash: () => ipcRenderer.send('app:flash'),
  // Música: abre a janela de música; a próxima captura de tela pega só o som dela
  musicArm: () => ipcRenderer.invoke('music:arm'),
  // Som de um programa aberto (Spotify) para a call (1.7.0+, só Windows): liga, recebe o PCM
  // (16 bits, 48 kHz, estéreo) e avisa quando o programa fecha
  programaIniciar: () => ipcRenderer.invoke('programa:iniciar'),
  programaParar: () => ipcRenderer.invoke('programa:parar'),
  onProgramaPcm: (cb) => {
    const handler = (_e, dados) => cb(dados);
    ipcRenderer.on('programa:pcm', handler);
    return () => ipcRenderer.removeListener('programa:pcm', handler);
  },
  onProgramaFim: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('programa:fim', handler);
    return () => ipcRenderer.removeListener('programa:fim', handler);
  },
  // Atalhos da chamada com o jogo na frente: registra (ou libera com null) e avisa ao apertar
  setHotkeys: (map) => ipcRenderer.invoke('hotkeys:set', map),
  onHotkey: (cb) => {
    const handler = (_e, action) => { if (action === 'mute' || action === 'deafen') cb(action); };
    ipcRenderer.on('hotkey', handler);
    return () => ipcRenderer.removeListener('hotkey', handler);
  },
  // Atualização do app: versão nova já baixada (ou null), aviso e instalar agora
  getUpdate: () => ipcRenderer.invoke('update:get'),
  onUpdate: (cb) => {
    const handler = (_e, version) => cb(typeof version === 'string' ? version : null);
    ipcRenderer.on('update:ready', handler);
    return () => ipcRenderer.removeListener('update:ready', handler);
  },
  installUpdate: () => ipcRenderer.send('update:install'),
  // "Jogando …": jogo aberto agora (ou null) e aviso quando mudar
  getGame: () => ipcRenderer.invoke('activity:get'),
  onGame: (cb) => {
    const handler = (_e, name) => cb(typeof name === 'string' ? name : null);
    ipcRenderer.on('activity:game', handler);
    return () => ipcRenderer.removeListener('activity:game', handler);
  },
  // Modo jogo (1.6.0+): algum jogo aberto, mesmo sem mostrar o nome
  getGameRunning: () => ipcRenderer.invoke('game:running:get'),
  onGameRunning: (cb) => {
    const handler = (_e, running) => cb(running === true);
    ipcRenderer.on('game:running', handler);
    return () => ipcRenderer.removeListener('game:running', handler);
  },
});
