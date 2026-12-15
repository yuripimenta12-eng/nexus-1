import { create } from 'zustand';
import { getSocket, joinVoiceRoom, leaveVoiceRoom } from '@/lib/socket';
import { useMediaStore } from '@/stores/media.store';
import { useAuthStore } from '@/stores/auth.store';
import api from '@/lib/api';
import { toast } from '@/components/ui/toaster';
import { LIVE_OPCOES, podeUsarLive, melhorLive, planoAtivo } from '@/lib/planos';
// Só o tipo aqui: o pacote estende AudioWorkletNode, que não existe no servidor (SSR)
import type { GtcrnWorkletNode } from '@sapphi-red/web-noise-suppressor';
import {
  Room,
  RoomEvent,
  LocalParticipant,
  RemoteParticipant,
  Participant,
  Track,
  TrackPublication,
  VideoQuality,
  ConnectionQuality,
  DisconnectReason,
  LocalAudioTrack,
  AudioPresets,
} from 'livekit-client';

export interface VoiceParticipant {
  identity: string;
  userId?: string;
  displayName?: string;
  avatarUrl?: string;
  tracksKey?: string; // nome + faixas publicadas/assinadas (muda quando algo assim muda)
  isSpeaking: boolean;
  micEnabled: boolean;
  camEnabled: boolean;
  screenSharing: boolean;
  connectionQuality: ConnectionQuality;
  // volume do participante LOCAL (só afeta quem está ouvindo)
  localVolume: number;
  // volume da TRANSMISSÃO de tela dele (separado da voz do microfone)
  streamVolume?: number;
  isMutedLocally: boolean;
  participant: Participant;
}

// ── DJ Nexus (bot de música) ─────────────────────────────────────
export const DJ_IDENTITY = 'dj-nexus';
export const DJ_URL = process.env.NEXT_PUBLIC_DJ_URL || 'https://dj.nexuslink.art';
export interface DjTrack {
  id: string; title: string; duration: number; url: string; thumbnail: string | null;
  uploader: string; requestedBy: string; positionSec?: number;
}
export interface DjState {
  connected: boolean; paused: boolean; current: DjTrack | null; queue: DjTrack[];
  error: string | null; listeners: number; version?: number;
}
export type DjCommand = 'play' | 'skip' | 'pause' | 'resume' | 'stop' | 'remove' | 'leave';

interface VoiceStore {
  room: Room | null;
  // token LiveKit desta sessão (autentica os comandos ao DJ)
  livekitToken: string | null;
  djState: DjState | null;
  djBusy: boolean;
  djSummon: () => Promise<void>;
  djCommand: (cmd: DjCommand, payload?: { query?: string; id?: string }) => Promise<{ recibo?: string }>;
  roomName: string | null;
  voiceRoomId: string | null;
  serverId: string | null;
  participants: Map<string, VoiceParticipant>;
  localMicEnabled: boolean;
  localCamEnabled: boolean;
  localScreenSharing: boolean;
  // O que o cargo permite transmitir nesta sala (vem do token do servidor)
  canSpeak: boolean;
  canVideo: boolean;
  isConnected: boolean;
  // true enquanto o LiveKit tenta retomar a conexão sozinho (internet piscou)
  reconnecting: boolean;
  isConnecting: boolean;
  quality: ConnectionQuality;
  error: string | null;
  // Preenchido quando a transmissão de tela termina SEM o usuário clicar em
  // "Parar tela" — a página observa isto e mostra o motivo num toast.
  liveEndedNotice: string | null;
  clearLiveEndedNotice: () => void;

  connect: (url: string, token: string, voiceRoomId: string, roomName: string, serverId?: string,
    perms?: { speak?: boolean; video?: boolean }) => Promise<void>;
  disconnect: () => Promise<void>;
  toggleMic: () => Promise<void>;
  toggleCam: () => Promise<void>;
  startScreenShare: (opcaoId?: string) => Promise<void>;
  stopScreenShare: () => Promise<void>;
  localMusicSharing: boolean;
  startTabMusic: (fonte?: 'programa') => Promise<void>;
  stopTabMusic: () => Promise<void>;
  setParticipantVolume: (identity: string, volume: number) => void;
  setStreamVolume: (identity: string, volume: number) => void;
  toggleMuteLocally: (identity: string) => void;
  /** Cargo com a restrição "Volume mínimo de 10%": não dá para silenciar nem baixar a voz de ninguém abaixo de 10%. */
  volumeTravado: boolean;
  setVolumeTravado: (travado: boolean) => void;
  updateParticipant: (p: Participant) => void;

  // ── Configurações de mídia aplicadas ao vivo ──
  isDeafened: boolean;
  toggleDeafen: () => void;
  // Modo reunião: silencia as VOZES da call (só para mim), mantendo o áudio da live
  isStreamFocus: boolean;
  toggleStreamFocus: () => void;
  // Transmissões que EU escolhi assistir (o áudio delas toca em qualquer tela)
  watching: Set<string>;
  setWatching: (next: Set<string>) => void;
  setInputVolume: (volume: number) => void;
  applyOutputVolume: () => void;
  switchAudioInput: (deviceId: string) => Promise<void>;
  switchAudioOutput: (deviceId: string) => Promise<void>;
  switchVideoInput: (deviceId: string) => Promise<void>;
}

// Pipeline WebAudio do microfone: getUserMedia → filtro grave → supressão de
// ruído com IA (GTCRN) → portão de ruído → GainNode → track publicado.
// Permite controlar o ganho de entrada (0–200%) em tempo real.
interface MicPipeline {
  ctx: AudioContext;
  raw: MediaStream;
  gain: GainNode;
  processed: MediaStreamTrack;
  ia: GtcrnWorkletNode | null;
}

let micPipeline: MicPipeline | null = null;

// Supressão de ruído com IA (GTCRN, @sapphi-red/web-noise-suppressor 0.4.1):
// tira teclado, mouse, ventilador, cliques e barulho de fundo, deixando a voz.
// Os arquivos ficam em public/ruido (copiados do pacote; trocar junto se atualizar a versão).
const IA_WASM = '/ruido/gtcrn-0.4.1.wasm';
const IA_WORKLET = '/ruido/gtcrn-0.4.1.js';
let iaBinario: Promise<ArrayBuffer> | null = null;
const pacoteIA = () => import('@sapphi-red/web-noise-suppressor');
const carregarIA = () => (iaBinario ??= pacoteIA().then(m => m.loadGtcrn({ url: IA_WASM })).catch(e => { iaBinario = null; throw e; }));

async function buildAndPublishMic(room: Room): Promise<void> {
  const ms = useMediaStore.getState();
  const ctx = new AudioContext();
  // Contexto pode nascer "suspended" (política de autoplay) = mic mudo sem erro.
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});

  // A IA só roda em 48kHz/16kHz (o padrão do Windows é 48kHz). Qualquer falha
  // cai na supressão do próprio navegador: nunca deixa ninguém sem microfone.
  let ia: GtcrnWorkletNode | null = null;
  if (ms.noiseSuppression && (ctx as any).audioWorklet && (ctx.sampleRate === 48000 || ctx.sampleRate === 16000)) {
    try {
      const [bin] = await Promise.all([carregarIA(), ctx.audioWorklet.addModule(IA_WORKLET)]);
      const { GtcrnWorkletNode } = await pacoteIA();
      ia = new GtcrnWorkletNode(ctx, { maxChannels: 1, wasmBinary: bin });
      // Mono na entrada: a IA só limpa o 1º canal; com mic estéreo o 2º saía mudo
      // e quem ouvia escutava a pessoa só de um lado do fone
      ia.channelCount = 1; ia.channelCountMode = 'explicit'; ia.channelInterpretation = 'speakers';
    } catch { ia = null; }
  }

  let raw: MediaStream;
  try {
    raw = await navigator.mediaDevices.getUserMedia({
      audio: {
        deviceId: ms.audioInputId ? { exact: ms.audioInputId } : undefined,
        echoCancellation: ms.echoCancellation,
        // Com a IA ligada, a do navegador sai (as duas juntas deixam a voz "metálica")
        noiseSuppression: ia ? false : ms.noiseSuppression,
        autoGainControl: ms.autoGainControl,
        channelCount: 1,
      },
    });
  } catch (e) {
    ia?.destroy(); ctx.close().catch(() => {});
    throw e;
  }
  const src = ctx.createMediaStreamSource(raw);
  const gain = ctx.createGain();
  gain.gain.value = ms.inputVolume / 100;
  // Voz sai em mono: toca igual nos dois lados do fone de quem ouve
  const dst = ctx.createMediaStreamDestination();
  dst.channelCount = 1; dst.channelCountMode = 'explicit'; dst.channelInterpretation = 'speakers';

  // Filtro passa-alta: remove zumbido grave de energia/ventilador (< 85Hz)
  const highpass = ctx.createBiquadFilter();
  highpass.type = 'highpass';
  highpass.frequency.value = 85;
  src.connect(highpass);
  let ultimo: AudioNode = highpass;
  if (ia) { highpass.connect(ia); ultimo = ia; }

  // Portão de ruído na THREAD DE ÁUDIO (AudioWorklet): funciona igual com a
  // aba em segundo plano/minimizada. A versão antiga usava requestAnimationFrame,
  // que o Chrome congela em abas ocultas — o mic ficava mudo "do nada" até relogar.
  // Qualquer falha aqui cai no caminho direto (sem portão): nunca muta ninguém.
  let ligouGate = false;
  if (ms.noiseGate && (ctx as any).audioWorklet) {
    try {
      const codigo = `
        class NexusGate extends AudioWorkletProcessor {
          constructor() { super(); this.gain = 1; this.segurarAte = 0; this.piso = 0.004; this.acima = 0; }
          process(inputs, outputs) {
            const inp = inputs[0], out = outputs[0];
            if (!inp || !inp[0] || !out || !out[0]) return true;
            const ch0 = inp[0];
            let sum = 0;
            for (let i = 0; i < ch0.length; i++) sum += ch0[i] * ch0[i];
            const rms = Math.sqrt(sum / ch0.length);
            // Aprende o barulho do ambiente: desce rápido, sobe devagar (a fala não "vira" piso)
            this.piso = rms < this.piso ? this.piso * 0.9 + rms * 0.1 : this.piso * 0.9995 + rms * 0.0005;
            // Abre só bem acima do ambiente (~ -38dB no mínimo): voz de quem está longe
            // e o que sobrou de barulho ficam de fora
            const limiar = Math.max(0.012, this.piso * 3.5);
            // Precisa de ~8ms seguidos acima do limiar: estalo curto (tecla, clique) não abre
            this.acima = rms > limiar ? this.acima + 1 : 0;
            if (this.acima >= 3) this.segurarAte = currentTime + 0.35;
            const alvo = currentTime < this.segurarAte ? 1 : 0;
            // abre rápido (~30ms, não come o começo da palavra), fecha suave (~250ms)
            const passo = alvo > this.gain ? 0.3 : 0.05;
            this.gain += (alvo - this.gain) * passo;
            for (let c = 0; c < inp.length; c++) {
              const ic = inp[c], oc = out[c] || out[0];
              for (let i = 0; i < ic.length; i++) oc[i] = ic[i] * this.gain;
            }
            return true;
          }
        }
        registerProcessor('nexus-gate', NexusGate);
      `;
      const blobUrl = URL.createObjectURL(new Blob([codigo], { type: 'application/javascript' }));
      await ctx.audioWorklet.addModule(blobUrl);
      URL.revokeObjectURL(blobUrl);

      const gateNode = new AudioWorkletNode(ctx, 'nexus-gate', { channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1] });
      ultimo.connect(gateNode);
      gateNode.connect(gain);
      ligouGate = true;
    } catch {
      ligouGate = false; // navegador sem suporte ou erro no worklet — segue sem portão
    }
  }
  if (!ligouGate) {
    ultimo.connect(gain);
  }

  gain.connect(dst);
  const processed = dst.stream.getAudioTracks()[0];

  await room.localParticipant.publishTrack(processed, {
    source: Track.Source.Microphone,
  });
  micPipeline = { ctx, raw, gain, processed, ia };
  aplicarRetorno();
}

async function teardownMic(room: Room | null): Promise<void> {
  if (room && micPipeline) {
    const pub = room.localParticipant.getTrackPublication(Track.Source.Microphone);
    if (pub?.track) {
      try { room.localParticipant.unpublishTrack(pub.track as any, true); } catch { /* ok */ }
    }
  }
  micPipeline?.raw.getTracks().forEach(t => t.stop());
  micPipeline?.processed.stop();
  micPipeline?.ia?.destroy();
  micPipeline?.ctx.close().catch(() => {});
  micPipeline = null;
  aplicarRetorno();
}

// Aplica volume final (individual × global) em um elemento <audio>
// Silenciar tudo (deafen): zera a saída da chamada sem perder os volumes
let deafened = false;

// Retorno: a pessoa ouve a própria voz no fone. Para soar "na hora", sai do mic CRU por um
// contexto próprio com o menor buffer possível: não passa pela IA de ruído nem pelo portão
// (cada um soma atraso) e não divide o buffer de saída com o pipeline que vai para a sala.
let retorno: { ctx: AudioContext; gain: GainNode } | null = null;
function aplicarRetorno() {
  const ligado = !!micPipeline && useMediaStore.getState().retorno && !deafened;
  if (!ligado || !micPipeline) {
    retorno?.ctx.close().catch(() => {});
    retorno = null;
    return;
  }
  if (retorno) return;
  try {
    const ms = useMediaStore.getState();
    const ctx = new AudioContext({ latencyHint: 0 }); // 0 = o menor buffer que a placa de som aceita
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    if (ms.audioOutputId) (ctx as any).setSinkId?.(ms.audioOutputId)?.catch?.(() => {});
    const gain = ctx.createGain();
    gain.gain.value = ms.inputVolume / 100;
    ctx.createMediaStreamSource(micPipeline.raw).connect(gain);
    gain.connect(ctx.destination);
    retorno = { ctx, gain };
  } catch { retorno = null; /* sem retorno: a call segue normal */ }
}
useMediaStore.subscribe((s, antes) => { if (s.retorno !== antes.retorno) aplicarRetorno(); });
// ── Música de uma aba ────────────────────────────────────────────
// Transmite SÓ o áudio de uma aba do navegador (YouTube, Spotify Web…) —
// ou, no app de PC, da janela de música — como "áudio de transmissão".
// Diferente do som de uma live, a música toca para todos sem precisar
// "assistir" e cada ouvinte ajusta o volume dela separado da voz.
export const MUSIC_TRACK_NAME = 'musica-aba';
let musicStream: MediaStream | null = null;
let musicTrack: LocalAudioTrack | null = null;
// App de PC: o Electron DESVIA o som da janela capturada (ela fica muda para
// quem transmite). Este player devolve o som para o próprio usuário ouvir.
let musicMonitor: HTMLAudioElement | null = null;

function startMusicMonitor(track: MediaStreamTrack) {
  try {
    const el = new Audio();
    el.srcObject = new MediaStream([track]);
    el.autoplay = true;
    const sinkId = useMediaStore.getState().audioOutputId;
    if (sinkId) (el as any).setSinkId?.(sinkId)?.catch?.(() => {});
    el.play().catch(() => { /* toca no próximo gesto */ });
    musicMonitor = el;
  } catch { /* sem retorno local: os outros continuam ouvindo */ }
}

// ── Som de um programa aberto no PC (Spotify) ─────────────────────
// O app de PC (1.7.0+) manda o PCM do Spotify (16 bits, 48 kHz, estéreo). Um AudioWorklet toca
// esse som num MediaStream, que vai para a call igual à música de aba. O Spotify segue tocando
// normal para quem transmite (o Windows não desvia o som), então não precisa de retorno.
let desligarPrograma: (() => void) | null = null;
const WORKLET_PROGRAMA = `
class NexusPrograma extends AudioWorkletProcessor {
  constructor() {
    super();
    this.fila = []; this.pos = 0; this.frames = 0; this.tocando = false;
    this.port.onmessage = (e) => {
      this.fila.push(e.data); this.frames += e.data.length / 2;
      // Mais de ~250 ms guardados: joga fora o mais antigo para o atraso não crescer
      while (this.frames > 12000 && this.fila.length > 1) {
        this.frames -= (this.fila[0].length - this.pos) / 2;
        this.fila.shift(); this.pos = 0;
      }
    };
  }
  process(_inp, out) {
    const L = out[0][0], R = out[0][1] || L;
    // Espera juntar ~50 ms antes de tocar (e de novo depois de cada falta de som)
    if (!this.tocando) { if (this.frames < 2400) return true; this.tocando = true; }
    for (let k = 0; k < L.length; k++) {
      const b = this.fila[0];
      if (!b) { this.tocando = false; L[k] = 0; R[k] = 0; continue; }
      L[k] = b[this.pos] / 32768; R[k] = b[this.pos + 1] / 32768;
      this.pos += 2; this.frames--;
      if (this.pos >= b.length) { this.fila.shift(); this.pos = 0; }
    }
    return true;
  }
}
registerProcessor('nexus-programa', NexusPrograma);
`;

async function streamDoPrograma(desktop: any, aoFechar: () => void): Promise<MediaStream> {
  const r = await desktop.programaIniciar();
  if (!r?.ok) {
    throw new Error(r?.erro === 'NAO_ACHEI'
      ? 'Abra o Spotify no computador antes.'
      : 'Não consegui pegar o som do Spotify neste Windows (precisa do Windows 10 versão 2004 ou mais novo).');
  }
  const ctx = new AudioContext({ sampleRate: 48000 });
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  let node: AudioWorkletNode;
  try {
    const url = URL.createObjectURL(new Blob([WORKLET_PROGRAMA], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    node = new AudioWorkletNode(ctx, 'nexus-programa', { numberOfInputs: 0, outputChannelCount: [2] });
  } catch (e) {
    desktop.programaParar(); ctx.close().catch(() => {});
    throw e;
  }
  const dst = ctx.createMediaStreamDestination();
  dst.channelCount = 2;
  node.connect(dst);

  // Pedaços do stdout podem cortar uma amostra no meio: guarda a sobra para o próximo
  let sobra = new Uint8Array(0);
  const tirarPcm = desktop.onProgramaPcm((dados: Uint8Array) => {
    const tudo = new Uint8Array(sobra.length + dados.length);
    tudo.set(sobra); tudo.set(dados, sobra.length);
    const util = tudo.length - (tudo.length % 4); // 4 bytes = 1 frame estéreo
    sobra = tudo.slice(util);
    if (!util) return;
    const amostras = new Int16Array(tudo.buffer.slice(0, util));
    node.port.postMessage(amostras, [amostras.buffer]);
  });
  const tirarFim = desktop.onProgramaFim(aoFechar);
  desligarPrograma = () => {
    tirarPcm(); tirarFim();
    desktop.programaParar();
    ctx.close().catch(() => {});
  };
  return dst.stream;
}

function releaseMusicCapture() {
  desligarPrograma?.();
  desligarPrograma = null;
  if (musicMonitor) {
    try { musicMonitor.pause(); musicMonitor.srcObject = null; } catch { /* ok */ }
    musicMonitor = null;
  }
  musicStream?.getTracks().forEach(t => { try { t.stop(); } catch { /* ok */ } });
  musicStream = null;
  musicTrack = null;
}

// Modo reunião: zera só a voz dos microfones; o áudio de transmissão segue normal
let streamFocus = false;

// Restrição de cargo "Volume mínimo de 10%" (espelha o estado volumeTravado)
const VOLUME_MINIMO = 10;
let volumeTravado = false;

// true enquanto o PRÓPRIO usuário clica em "Parar tela" — diferencia o
// encerramento intencional de quedas externas (barrinha do Chrome, janela
// fechada, desconexão), que merecem um aviso com o motivo.
let stoppingShareByUser = false;

// Traduz o motivo de desconexão do LiveKit para o usuário
function disconnectReasonText(reason?: DisconnectReason): string {
  switch (reason) {
    case DisconnectReason.DUPLICATE_IDENTITY:
      return 'Você entrou nesta sala em outra aba ou dispositivo — esta conexão foi encerrada.';
    case DisconnectReason.PARTICIPANT_REMOVED:
      return 'Você foi removido da sala por um moderador.';
    case DisconnectReason.ROOM_DELETED:
      return 'A sala foi encerrada.';
    case DisconnectReason.SERVER_SHUTDOWN:
      return 'O servidor de voz reiniciou. Entre novamente.';
    default:
      return 'A conexão com a sala caiu. Entre novamente.';
  }
}

function effectiveVolume(localVolume: number, mutedLocally: boolean, travar: boolean): number {
  if (deafened) return 0; // ensurdecer aparece para todos na sala, então continua liberado
  let out = useMediaStore.getState().outputVolume;
  if (travar) {
    localVolume = Math.max(VOLUME_MINIMO, localVolume);
    out = Math.max(VOLUME_MINIMO, out);
  } else if (mutedLocally) return 0;
  // Teto de 1.0: sem WebAudio, o volume vai direto no <audio> (el.volume),
  // que o navegador limita em 100% — valores maiores lançariam exceção.
  return Math.min(1, (localVolume / 100) * (out / 100));
}

// ── Reforço acima de 100% SÓ para áudio de transmissão de tela ──────────
// A voz do microfone nunca passa por aqui (evita o problema de eco/AEC do
// Chrome com WebAudio). Acima de 100%, o <audio> da track é zerado e o som
// sai por um GainNode dedicado; em 100% ou menos, tudo volta ao caminho normal.
const streamBoosts = new Map<string, { src: MediaStreamAudioSourceNode; gain: GainNode }>();
let boostCtx: AudioContext | null = null;

function removeStreamBoost(sid: string) {
  const b = streamBoosts.get(sid);
  if (!b) return;
  try { b.src.disconnect(); b.gain.disconnect(); } catch { /* já desconectado */ }
  streamBoosts.delete(sid);
}

function applyStreamBoost(track: any, sid: string, gainValue: number): boolean {
  try {
    if (!track?.mediaStreamTrack) return false;
    if (!boostCtx) boostCtx = new AudioContext();
    if (boostCtx.state === 'suspended') boostCtx.resume().catch(() => {});
    let b = streamBoosts.get(sid);
    if (!b) {
      const src = boostCtx.createMediaStreamSource(new MediaStream([track.mediaStreamTrack]));
      const gain = boostCtx.createGain();
      src.connect(gain);
      gain.connect(boostCtx.destination);
      b = { src, gain };
      streamBoosts.set(sid, b);
    }
    b.gain.gain.value = gainValue;
    return true;
  } catch {
    return false;
  }
}

// Volume que eu escolhi para cada pessoa (voz, live e "silenciar para mim"): fica salvo neste
// aparelho e volta quando ela sai e entra de novo na call (antes voltava sempre a 100%).
const CHAVE_VOLUMES = 'nexus_volumes_pessoas';
type VolumeSalvo = { v?: number; s?: number; m?: boolean };
let volumesSalvos: Record<string, VolumeSalvo> = (() => {
  try { return JSON.parse(localStorage.getItem(CHAVE_VOLUMES) || '{}') || {}; } catch { return {}; }
})();
function lembrarVolume(identity: string, mudanca: VolumeSalvo) {
  const novo = { ...volumesSalvos[identity], ...mudanca };
  // Tudo no padrão (100%, sem silenciar): não precisa guardar
  if ((novo.v ?? 100) === 100 && (novo.s ?? 100) === 100 && !novo.m) delete volumesSalvos[identity];
  else volumesSalvos[identity] = novo;
  try { localStorage.setItem(CHAVE_VOLUMES, JSON.stringify(volumesSalvos)); } catch { /* sem espaço ou modo privado */ }
}

// Som de live só desce do servidor para quem está assistindo: quem não assiste não gasta
// internet nem processador com ele (a música de aba continua indo para todos)
function sincronizarSomDasLives(room: Room | null, watching: Set<string>) {
  room?.remoteParticipants.forEach((p) => p.trackPublications.forEach((pub) => {
    if (pub.source !== Track.Source.ScreenShareAudio || pub.trackName === MUSIC_TRACK_NAME) return;
    const quer = watching.has(p.identity);
    if (pub.isDesired !== quer) pub.setSubscribed(quer);
  }));
}

// O reforço toca direto na saída de som, sem passar pelo <audio> — então só pode existir
// para live que eu estou assistindo (ou música de aba, que toca para todos)
function podeTocarLive(p: { participant?: Participant }, pub: { trackName?: string }) {
  return pub.trackName === MUSIC_TRACK_NAME || useVoiceStore.getState().watching.has(p.participant?.identity ?? '');
}

// Aplica o volume nas tracks de áudio do participante via API do LiveKit
// (track.setVolume ajusta os <audio> anexados e re-aplica sozinho quando a
// track é re-anexada — mais confiável que mexer em el.volume por fora).
// Voz (microfone) e transmissão de tela têm volumes SEPARADOS.
function applyVolumeToTracks(p: { participant?: Participant; localVolume?: number; streamVolume?: number; isMutedLocally?: boolean }) {
  if (!p.participant) return;
  // Modo reunião: vozes zeradas (o áudio da live abaixo continua normal)
  const isDj = p.participant.identity === DJ_IDENTITY;
  // A trava de volume vale para as vozes, não para a música do DJ
  const micVol = (streamFocus && !isDj && !volumeTravado) ? 0 : effectiveVolume(p.localVolume ?? 100, !!p.isMutedLocally, volumeTravado && !isDj);
  // Transmissão pode passar de 100% (até 120) — sem teto aqui; o excedente
  // sai pelo GainNode dedicado em applyStreamBoost.
  const out = useMediaStore.getState().outputVolume;
  const streamRaw = (!!p.isMutedLocally || deafened)
    ? 0
    : ((p.streamVolume ?? 100) / 100) * (out / 100);
  p.participant.trackPublications.forEach((pub) => {
    const track: any = pub.track;
    if (pub.kind === Track.Kind.Audio && track?.setVolume) {
      const isScreen = pub.source === Track.Source.ScreenShareAudio;
      try {
        if (!isScreen) {
          track.setVolume(micVol);
        } else if (streamRaw > 1 && podeTocarLive(p, pub) && applyStreamBoost(track, pub.trackSid, streamRaw)) {
          track.setVolume(0); // toca só pelo amplificador, sem duplicar o som
        } else {
          removeStreamBoost(pub.trackSid);
          track.setVolume(Math.min(1, streamRaw));
        }
      } catch { /* track ainda não pronta */ }
    }
  });
}

// Quem transmite com a internet oscilando não percebe que a live trava para quem assiste:
// avisa no máximo a cada 2 min, só enquanto está transmitindo.
let ultimoAvisoLive = 0;
function avisarLiveInstavel(transmitindo: boolean) {
  if (!transmitindo || Date.now() - ultimoAvisoLive < 120_000) return;
  ultimoAvisoLive = Date.now();
  toast('Sua internet está instável e a live pode travar para quem assiste. Tente uma qualidade menor ou use cabo em vez de Wi-Fi.', 'info');
}

export const useVoiceStore = create<VoiceStore>((set, get) => ({
  room: null,
  livekitToken: null,
  djState: null,
  djBusy: false,
  djSummon: async () => {
    const token = get().livekitToken;
    if (!token) throw new Error('Entre na sala primeiro.');
    set({ djBusy: true });
    try {
      const res = await fetch(`${DJ_URL}/summon`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` }, body: '{}',
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'DJ indisponível no momento.');
      set({ djState: data });
    } finally { set({ djBusy: false }); }
  },
  djCommand: async (cmd, payload = {}) => {
    const token = get().livekitToken;
    if (!token) throw new Error('Entre na sala primeiro.');
    set({ djBusy: true });
    try {
      const res = await fetch(`${DJ_URL}/command`, {
        method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
        body: JSON.stringify({ cmd, ...payload }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data?.message || 'O DJ não respondeu.');
      if (data?.state) set({ djState: data.state });
      else if (cmd === 'leave') set({ djState: null });
      return data;
    } finally { set({ djBusy: false }); }
  },
  roomName: null,
  voiceRoomId: null,
  serverId: null,
  participants: new Map(),
  localMicEnabled: true,
  canSpeak: true,
  canVideo: true,
  localCamEnabled: false,
  localScreenSharing: false,
  localMusicSharing: false,
  isConnected: false,
  isConnecting: false,
  reconnecting: false,
  quality: ConnectionQuality.Unknown,
  error: null,
  liveEndedNotice: null,
  clearLiveEndedNotice: () => set({ liveEndedNotice: null }),

  connect: async (url, token, voiceRoomId, roomName, serverId, perms) => {
    // Trocar de sala SEM sair da anterior deixava um "fantasma" conectado
    // na sala antiga (aparecia em 2-3 calls ao mesmo tempo).
    if (get().room) {
      try { await get().disconnect(); } catch { /* segue para a nova sala */ }
    }
    set({
      isConnecting: true, error: null,
      canSpeak: perms?.speak !== false,
      canVideo: perms?.video !== false,
    });

    try {
      const ms = useMediaStore.getState();
      const room = new Room({
        adaptiveStream: true,       // qualidade adaptativa
        dynacast: true,             // simulcast dinâmico
        // NÃO usar webAudioMix: no Chrome, áudio tocado via WebAudio escapa
        // do cancelamento de eco (crbug 40252911) — na prática, vozes
        // duplicadas e delay para todo mundo. Com a reprodução direta nos
        // <audio>, o AEC funciona; o custo é o volume por pessoa limitar
        // em 100% (el.volume não amplifica acima de 1.0).
        videoCaptureDefaults: {
          deviceId: ms.videoInputId || undefined,
          resolution: { width: 1280, height: 720, frameRate: 30 },
        },
        // Câmera em H.264, como a tela: Mac e a maioria dos PCs codificam/decodificam no chip de
        // vídeo, sem gastar o processador (o VP8 padrão roda no processador — pesa com jogo aberto)
        publishDefaults: { videoCodec: 'h264' },
        audioCaptureDefaults: {
          deviceId: ms.audioInputId || undefined,
          echoCancellation: ms.echoCancellation,
          noiseSuppression: ms.noiseSuppression,
          autoGainControl: ms.autoGainControl,
        },
      });

      // ── Eventos da Room ──────────────────────────────────────
      room.on(RoomEvent.ParticipantConnected, (p: RemoteParticipant) => {
        get().updateParticipant(p);
      });

      room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
        set((state) => {
          const next = new Map(state.participants);
          next.delete(p.identity);
          return { participants: next };
        });
        // quem transmitia saiu: desliga o reforço de volume da live dele
        get().applyOutputVolume();
      });

      room.on(RoomEvent.TrackPublished, (pub, p) => {
        get().updateParticipant(p);
        sincronizarSomDasLives(room, get().watching);
      });
      room.on(RoomEvent.TrackUnpublished, (pub, p) => {
        get().updateParticipant(p);
        get().applyOutputVolume(); // solta o reforço de volume da live que acabou
      });
      room.on(RoomEvent.TrackSubscribed, (_, pub, p) => get().updateParticipant(p));
      room.on(RoomEvent.TrackUnsubscribed, (_, pub, p) => get().updateParticipant(p));
      // Microfone/câmera ligados e desligados (o ícone de mic mudo depende disso)
      room.on(RoomEvent.TrackMuted, (_, p) => get().updateParticipant(p));
      room.on(RoomEvent.TrackUnmuted, (_, p) => get().updateParticipant(p));
      room.on(RoomEvent.ParticipantNameChanged, (_, p) => get().updateParticipant(p));

      // Chega várias vezes por segundo numa conversa: só troca quem mudou de
      // "falando" para "calado" (ou o contrário). Recriar todo mundo a cada
      // evento redesenhava a tela inteira — CPU/placa de vídeo roubadas do jogo.
      room.on(RoomEvent.ActiveSpeakersChanged, (speakers: Participant[]) => {
        const speakingSet = new Set(speakers.map(s => s.identity));
        set((state) => {
          let next: Map<string, VoiceParticipant> | null = null;
          state.participants.forEach((p, key) => {
            const falando = speakingSet.has(key);
            if (p.isSpeaking === falando) return;
            if (!next) next = new Map(state.participants);
            next.set(key, { ...p, isSpeaking: falando });
          });
          return next ? { participants: next } : state;
        });
      });

      room.on(RoomEvent.ConnectionQualityChanged, (quality: ConnectionQuality, p: Participant) => {
        if (p.identity === room.localParticipant.identity) {
          set({ quality });
          if (quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost) avisarLiveInstavel(get().localScreenSharing);
        }
        get().updateParticipant(p);
      });

      room.on(RoomEvent.LocalTrackPublished, () => {
        const lp = room.localParticipant;
        set({
          localMicEnabled: lp.isMicrophoneEnabled,
          localCamEnabled: lp.isCameraEnabled,
          localScreenSharing: lp.isScreenShareEnabled,
        });
        // Atualiza também o participante local no map — sem isto a própria
        // live não aparecia na grade (quem transmitia não via a prévia).
        get().updateParticipant(lp);
      });

      room.on(RoomEvent.LocalTrackUnpublished, (pub) => {
        const lp = room.localParticipant;
        // Live caiu sem o usuário clicar em "Parar tela"? Avisa o motivo.
        if (pub?.source === Track.Source.ScreenShare && !stoppingShareByUser) {
          const ended = pub.track?.mediaStreamTrack?.readyState === 'ended';
          console.warn('[nexus-live] screen share unpublicada sem ação do usuário; track ended =', ended);
          set({
            liveEndedNotice: ended
              ? 'Sua transmissão foi encerrada pelo navegador — a janela compartilhada foi fechada ou você clicou em "Parar compartilhamento" na barra do Chrome.'
              : 'Sua transmissão de tela foi interrompida (queda de conexão de voz). Clique em "Compartilhar tela" para retomar.',
          });
        }
        set({
          localMicEnabled: lp.isMicrophoneEnabled,
          localCamEnabled: lp.isCameraEnabled,
          localScreenSharing: lp.isScreenShareEnabled,
        });
        get().updateParticipant(lp);
      });

      // Internet piscou: o LiveKit tenta retomar sozinho — avisa a UI em vez de "cair"
      room.on(RoomEvent.Reconnecting, () => set({ reconnecting: true }));
      room.on(RoomEvent.Reconnected, () => {
        set({ reconnecting: false });
        avisarLiveInstavel(get().localScreenSharing);
        // Re-sincroniza participantes e volumes após a retomada
        room.remoteParticipants.forEach((p) => get().updateParticipant(p));
        get().updateParticipant(room.localParticipant);
        get().applyOutputVolume();
      });

      room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
        console.warn('[nexus-live] Room desconectada, reason =', reason);
        teardownMic(null);
        streamBoosts.forEach((_, sid) => removeStreamBoost(sid));
        // Saída intencional (botão sair / troca de sala) não é erro
        const intentional = reason === DisconnectReason.CLIENT_INITIATED;
        set({
          isConnected: false,
          reconnecting: false,
          room: null,
          participants: new Map(),
          localScreenSharing: false,
          // Mostra o motivo real na tela de erro (com botão "Tentar novamente")
          error: intentional ? null : disconnectReasonText(reason),
        });
      });

      // Estado do DJ Nexus (fila/música atual) chega pelo canal de dados
      room.on(RoomEvent.DataReceived, (payload, participant, _kind, topic) => {
        if (topic !== 'dj-state' || participant?.identity !== DJ_IDENTITY) return;
        try { set({ djState: JSON.parse(new TextDecoder().decode(payload)) }); } catch { /* ignora */ }
      });
      // DJ saiu da sala → some o painel
      room.on(RoomEvent.ParticipantDisconnected, (p: RemoteParticipant) => {
        if (p.identity === DJ_IDENTITY) set({ djState: null });
      });

      // Conecta ao LiveKit
      await room.connect(url, token, {
        autoSubscribe: true,
      });

      // Adiciona participantes já presentes
      const initParticipants = new Map<string, VoiceParticipant>();
      room.remoteParticipants.forEach((p) => {
        initParticipants.set(p.identity, buildParticipant(p));
      });
      // Adiciona participante local
      initParticipants.set(
        room.localParticipant.identity,
        buildParticipant(room.localParticipant),
      );

      set({
        room,
        livekitToken: token,
        roomName,
        voiceRoomId,
        serverId: serverId ?? null,
        participants: initParticipants,
        isConnected: true,
        isConnecting: false,
        localMicEnabled: room.localParticipant.isMicrophoneEnabled,
        localCamEnabled: room.localParticipant.isCameraEnabled,
        localScreenSharing: room.localParticipant.isScreenShareEnabled,
      });
      // Lives que já estavam no ar: o som só desce depois que eu clicar em assistir
      sincronizarSomDasLives(room, get().watching);

      // Anuncia presença via Socket.IO ANTES do microfone: o prompt de
      // permissão do navegador pode ficar pendente por tempo indeterminado
      // e não pode segurar a entrada na sala (chat/presença).
      try {
        // Chamada de DM ("dm:<id>") não é sala de servidor: sem presença por socket
        if (!voiceRoomId.startsWith("dm:")) joinVoiceRoom(voiceRoomId, serverId);
      } catch { /* socket indisponível não impede a chamada */ }

      // Ativa microfone automaticamente; sem permissão, entra como ouvinte
      if (!get().canSpeak) {
        set({ localMicEnabled: false, liveEndedNotice: 'Seu cargo não permite falar neste servidor — você está só ouvindo.' });
      } else {
        try {
          await buildAndPublishMic(room);
          set({ localMicEnabled: true });
        } catch {
          set({ localMicEnabled: false });
        }
      }

    } catch (err: any) {
      set({ isConnecting: false, error: err.message });
      throw err;
    }
  },

  disconnect: async () => {
    const { room, voiceRoomId, serverId } = get();
    await teardownMic(room);
    releaseMusicCapture(); // encerra a captura da aba de música (some a barra "compartilhando")
    if (room) {
      await room.disconnect();
    }
    if (voiceRoomId && !voiceRoomId.startsWith("dm:")) {
      try {
        leaveVoiceRoom();
      } catch { /* ok */ }
    }
    // Desliga os amplificadores de transmissão (>100%) para não vazar nós órfãos
    streamBoosts.forEach((_, sid) => removeStreamBoost(sid));
    // Limpa o estado "ensurdecido" no servidor ao sair da sala
    if (deafened && voiceRoomId && !voiceRoomId.startsWith("dm:")) {
      try { getSocket().emit('voice:deafen', { voiceRoomId, serverId: get().serverId, deafened: false }); } catch { /* ok */ }
    }
    deafened = false;
    streamFocus = false;
    volumeTravado = false;
    set({
      isDeafened: false,
      isStreamFocus: false,
      volumeTravado: false,
      watching: new Set<string>(),
      room: null,
      livekitToken: null,
      djState: null,
      roomName: null,
      voiceRoomId: null,
      serverId: null,
      participants: new Map(),
      isConnected: false,
      localMicEnabled: false,
      localCamEnabled: false,
      localScreenSharing: false,
      localMusicSharing: false,
    });
  },

  toggleMic: async () => {
    const { room, localMicEnabled } = get();
    if (!room) return;
    if (!localMicEnabled && !get().canSpeak) {
      set({ liveEndedNotice: 'Seu cargo não permite falar neste servidor — você está só ouvindo.' });
      return;
    }
    try {
      if (localMicEnabled) {
        await teardownMic(room);
        set({ localMicEnabled: false });
      } else {
        await buildAndPublishMic(room);
        set({ localMicEnabled: true });
      }
    } catch {
      // Permissão negada ou dispositivo indisponível — mantém estado real
      set({ localMicEnabled: !!micPipeline });
    }
    // Avisa as sidebars do servidor (ícone de mic mutado ao lado do nome)
    const { voiceRoomId, serverId } = get() as any;
    if (voiceRoomId && serverId) {
      try {
        getSocket().emit('voice:live', { voiceRoomId, serverId });
      } catch { /* socket fora do ar — o polling da sidebar corrige */ }
    }
  },

  toggleCam: async () => {
    const { room } = get();
    if (!room) return;
    const newState = !room.localParticipant.isCameraEnabled;
    if (newState && !get().canVideo) {
      set({ liveEndedNotice: 'Seu cargo não permite câmera nem transmitir a tela neste servidor.' });
      return;
    }
    try {
      await room.localParticipant.setCameraEnabled(newState);
      set({ localCamEnabled: newState });
    } catch {
      set({ localCamEnabled: room.localParticipant.isCameraEnabled });
    }
  },

  startScreenShare: async (opcaoId?: string) => {
    const { room } = get();
    if (!room) return;
    if (get().localMusicSharing) {
      throw new Error('Pare a música da aba antes de transmitir a tela.');
    }
    if (!get().canVideo) throw new Error('Seu cargo não permite câmera nem transmitir a tela neste servidor.');
    // Quem transmite escolhe a qualidade entre as que o plano dele libera
    // (lib/planos.ts: Grátis 480p 24/30, Nexus+ 720p 24/30, Pro 1080p 30/60).
    // Lê o plano atual do servidor: o app pode estar aberto desde antes de ganhar o plano
    await Promise.race([
      api.get('/auth/me').then(r => { if (r.data?.id) useAuthStore.getState().setUser(r.data); }),
      new Promise(r => setTimeout(r, 3000)),
    ]).catch(() => {});
    const plano = planoAtivo(useAuthStore.getState().user);
    const pedida = LIVE_OPCOES.find(o => o.id === opcaoId);
    // Opção acima do plano (ou plano que venceu) cai para a melhor do plano
    const opts = pedida && podeUsarLive(plano, pedida) ? pedida : melhorLive(plano);
    // Uma camada só, sempre: com uma cópia menor junto, quem assiste ficava
    // trocando entre 1080 e 720 conforme a internet (a live "oscilava").

    await room.localParticipant.setScreenShareEnabled(
      true,
      {
        resolution: { width: opts.width, height: opts.height, frameRate: opts.frameRate },
        audio: true, // captura áudio do sistema quando suportado
        // Sempre "movimento": as lives são quase sempre jogo/vídeo. Com "detail"
        // (texto) o navegador descarta quadros para manter cada um nítido — a
        // live de jogo em 720p30 caía para ~8 fps.
        contentHint: 'motion',
      },
      {
        // O bitrate vai nas opções de PUBLICAÇÃO — antes ia junto da resolução
        // e era ignorado: toda live saía no encoding padrão (mais baixo).
        screenShareEncoding: { maxBitrate: opts.maxBitrate, maxFramerate: opts.frameRate },
        // H.264 usa o codificador da placa de vídeo (NVIDIA/AMD/Intel); o VP8
        // padrão codifica no processador e engasgava em 1080p60.
        videoCodec: 'h264',
        backupCodec: false,
        // Resolução travada: com "manter o FPS" o navegador cortava a imagem pela
        // metade quando o PC/internet apertava (1080 virava 540 e ficava oscilando).
        degradationPreference: 'maintain-resolution',
        simulcast: false,
      },
    );
    // Trava a captura no tamanho e no FPS escolhidos (nem acima, nem tentando outro)
    const pubTela = room.localParticipant.getTrackPublication(Track.Source.ScreenShare);
    const tela = pubTela?.track?.mediaStreamTrack;
    await tela?.applyConstraints({ width: { max: opts.width }, height: { max: opts.height }, frameRate: { ideal: opts.frameRate, max: opts.frameRate } }).catch(() => {});
    // E o envio: sem reduzir a imagem e, onde o navegador permite, sem adaptar nada
    // (nem resolução nem FPS). Navegador sem esse modo fica no "manter a resolução".
    const sender: RTCRtpSender | undefined = (pubTela?.track as any)?.sender;
    if (sender) {
      const travar = async (modo: string) => {
        const pr = sender.getParameters();
        (pr as any).degradationPreference = modo;
        pr.encodings?.forEach(e => { e.scaleResolutionDownBy = 1; e.maxFramerate = opts.frameRate; e.maxBitrate = opts.maxBitrate; });
        await sender.setParameters(pr);
      };
      await travar('maintain-framerate-and-resolution').catch(() => travar('maintain-resolution')).catch(() => {});
    }

    set({ localScreenSharing: true, liveEndedNotice: null });
  },

  stopScreenShare: async () => {
    const { room } = get();
    if (!room) return;

    stoppingShareByUser = true;
    try {
      await room.localParticipant.setScreenShareEnabled(false);
    } finally {
      stoppingShareByUser = false;
    }
    set({ localScreenSharing: false });
  },

  startTabMusic: async (fonte) => {
    const { room, localScreenSharing, localMusicSharing } = get();
    if (!room || localMusicSharing) return;
    if (!get().canVideo) throw new Error("Seu cargo não permite transmitir neste servidor.");
    // Uma "fonte de áudio de transmissão" por vez: a live já leva o som dela
    if (localScreenSharing) {
      throw new Error('Pare a transmissão de tela antes (ou marque "Compartilhar áudio" na própria live).');
    }

    const desktop = (typeof window !== 'undefined' ? (window as any).nexusDesktop : null);
    const doPrograma = fonte === 'programa' && !!desktop?.programaIniciar;
    // App de PC: abre a janela de música do Nexus e captura o som SÓ dela
    if (!doPrograma && desktop?.musicArm) await desktop.musicArm();

    // Chrome só entrega som de ABA junto com vídeo; o vídeo fica parado e não é publicado
    const stream: MediaStream = doPrograma
      ? await streamDoPrograma(desktop, () => { get().stopTabMusic().catch(() => {}); })
      : await (navigator.mediaDevices as any).getDisplayMedia({
      video: { displaySurface: 'browser', width: { max: 320 }, height: { max: 180 }, frameRate: { max: 1 } },
      audio: {
        echoCancellation: false, noiseSuppression: false, autoGainControl: false,
        channelCount: 2, sampleRate: 48000, suppressLocalAudioPlayback: false,
      },
      preferCurrentTab: false,
      selfBrowserSurface: 'exclude',   // não oferece a própria aba do Nexus
      systemAudio: 'exclude',          // som do sistema levaria as vozes da call junto (eco)
      monitorTypeSurfaces: 'exclude',  // só abas/janelas, nada de tela inteira
      surfaceSwitching: 'include',     // dá para trocar de aba sem parar
    });

    const audio = stream.getAudioTracks()[0];
    if (!audio) {
      stream.getTracks().forEach(t => t.stop());
      throw new Error('SEM_AUDIO');
    }

    musicStream = stream;
    musicTrack = new LocalAudioTrack(audio, undefined, true);
    try {
      await room.localParticipant.publishTrack(musicTrack, {
        source: Track.Source.ScreenShareAudio,
        name: MUSIC_TRACK_NAME,
        audioPreset: AudioPresets.musicHighQualityStereo,
        forceStereo: true,
        dtx: false, // silêncios curtos da música não viram "buracos"
        red: false,
      });
    } catch (e) {
      releaseMusicCapture();
      throw e;
    }

    // No app de PC a janela de música fica muda ao ser capturada: devolve o som
    // para quem está transmitindo (no navegador a aba continua tocando sozinha)
    if (!doPrograma && desktop?.musicArm) startMusicMonitor(audio);

    // Fechou a aba/janela ou clicou "Parar compartilhamento" na barra do Chrome
    const onEnded = () => { get().stopTabMusic().catch(() => {}); };
    audio.addEventListener('ended', onEnded);
    stream.getVideoTracks().forEach(v => v.addEventListener('ended', onEnded));

    set({ localMusicSharing: true });
  },

  stopTabMusic: async () => {
    const { room } = get();
    const track = musicTrack;
    releaseMusicCapture();
    if (room && track) {
      try { await room.localParticipant.unpublishTrack(track, true); } catch { /* já saiu */ }
    }
    set({ localMusicSharing: false });
  },

  setParticipantVolume: (identity, volume) => {
    if (volumeTravado && identity !== DJ_IDENTITY) volume = Math.max(VOLUME_MINIMO, volume);
    set((state) => {
      const next = new Map(state.participants);
      const p = next.get(identity);
      if (p) {
        const updated = { ...p, localVolume: volume };
        applyVolumeToTracks(updated); // individual × saída global, via gainNode
        lembrarVolume(identity, { v: volume });
        next.set(identity, updated);
      }
      return { participants: next };
    });
  },

  // Volume da TRANSMISSÃO de tela de alguém (só para mim)
  setStreamVolume: (identity: string, volume: number) => {
    volume = Math.max(0, Math.min(120, volume)); // transmissão vai até 120%
    set((state) => {
      const next = new Map(state.participants);
      const p = next.get(identity);
      if (p) {
        const updated = { ...p, streamVolume: volume };
        applyVolumeToTracks(updated);
        lembrarVolume(identity, { s: volume });
        next.set(identity, updated);
      }
      return { participants: next };
    });
  },

  toggleMuteLocally: (identity) => {
    if (volumeTravado && identity !== DJ_IDENTITY) return;
    set((state) => {
      const next = new Map(state.participants);
      const p = next.get(identity);
      if (p) {
        const updated = { ...p, isMutedLocally: !p.isMutedLocally };
        applyVolumeToTracks(updated);
        lembrarVolume(identity, { m: updated.isMutedLocally });
        next.set(identity, updated);
      }
      return { participants: next };
    });
  },

  // ── Configurações de mídia aplicadas ao vivo ─────────────────
  isDeafened: false,

  toggleDeafen: () => {
    deafened = !deafened;
    set({ isDeafened: deafened });
    get().applyOutputVolume();
    aplicarRetorno();
    // Avisa a sala e as sidebars (ícone de fone mutado ao lado do nome)
    const { voiceRoomId, serverId } = get() as any;
    if (voiceRoomId && serverId) {
      try {
        getSocket().emit('voice:deafen', { voiceRoomId, serverId, deafened });
      } catch { /* sem socket agora — o polling corrige depois */ }
    }
  },

  volumeTravado: false,
  setVolumeTravado: (travado) => {
    if (travado === volumeTravado) return;
    volumeTravado = travado;
    const next = new Map(get().participants);
    next.forEach((p, id) => {
      // Quem estava silenciado ou abaixo de 10% sobe para o mínimo (só as vozes, não o DJ)
      const ajustar = travado && id !== DJ_IDENTITY && (p.isMutedLocally || (p.localVolume ?? 100) < VOLUME_MINIMO);
      const q = ajustar ? { ...p, isMutedLocally: false, localVolume: Math.max(VOLUME_MINIMO, p.localVolume ?? 100) } : p;
      if (ajustar) lembrarVolume(id, { v: q.localVolume, m: false });
      applyVolumeToTracks(q);
      next.set(id, q);
    });
    set({ volumeTravado: travado, participants: next });
  },

  isStreamFocus: false,
  watching: new Set<string>(),
  setWatching: (watching: Set<string>) => {
    set({ watching });
    get().applyOutputVolume(); // liga/desliga o reforço de volume das lives
    sincronizarSomDasLives(get().room, watching);
  },

  toggleStreamFocus: () => {
    streamFocus = !streamFocus;
    set({ isStreamFocus: streamFocus });
    get().applyOutputVolume();
  },

  setInputVolume: (volume) => {
    useMediaStore.getState().setInputVolume(volume);
    if (micPipeline) micPipeline.gain.gain.value = volume / 100;
    if (retorno) retorno.gain.gain.value = volume / 100;
  },

  applyOutputVolume: () => {
    const { participants } = get();
    participants.forEach((p) => applyVolumeToTracks(p));
    // Reforço preso numa faixa que não existe mais (live acabou / deixei de assistir)
    const vivas = new Set<string>();
    participants.forEach((p) => p.participant?.trackPublications.forEach((pub) => { if (pub.track) vivas.add(pub.trackSid); }));
    streamBoosts.forEach((_, sid) => { if (!vivas.has(sid)) removeStreamBoost(sid); });
  },

  switchAudioInput: async (deviceId) => {
    useMediaStore.getState().setAudioInputId(deviceId);
    const { room, localMicEnabled } = get();
    if (room && localMicEnabled && get().canSpeak) {
      // Reconstrói o pipeline do microfone com o novo dispositivo
      await teardownMic(room);
      try {
        await buildAndPublishMic(room);
        set({ localMicEnabled: true });
      } catch {
        set({ localMicEnabled: false });
      }
    }
  },

  switchAudioOutput: async (deviceId) => {
    useMediaStore.getState().setAudioOutputId(deviceId);
    (retorno?.ctx as any)?.setSinkId?.(deviceId || '')?.catch?.(() => {});
    const { room } = get();
    // Com webAudioMix o som sai pelo AudioContext — o switchActiveDevice do
    // LiveKit troca o sinkId do contexto E dos elementos (workaround Chrome).
    if (room && deviceId) {
      try {
        await room.switchActiveDevice('audiooutput', deviceId);
        return;
      } catch { /* cai no fallback abaixo */ }
    }
    const els = document.querySelectorAll<HTMLAudioElement>('audio[data-lk-identity]');
    for (const el of Array.from(els)) {
      try {
        await (el as any).setSinkId(deviceId || '');
      } catch { /* navegador sem suporte a setSinkId */ }
    }
  },

  switchVideoInput: async (deviceId) => {
    useMediaStore.getState().setVideoInputId(deviceId);
    const { room } = get();
    if (room && room.localParticipant.isCameraEnabled && deviceId) {
      try {
        await room.switchActiveDevice('videoinput', deviceId);
      } catch { /* dispositivo indisponível */ }
    }
  },

  // Helper interno (não exposto pelo tipo mas usado pelos callbacks)
  updateParticipant: (p: Participant) => {
    set((state) => {
      const existing = state.participants.get(p.identity);
      const built = buildParticipant(p);
      // Nada que apareça na tela mudou (ex.: qualidade da conexão igual):
      // não acorda os componentes da chamada à toa
      if (existing && existing.participant === p &&
          existing.isSpeaking === built.isSpeaking && existing.micEnabled === built.micEnabled &&
          existing.camEnabled === built.camEnabled && existing.screenSharing === built.screenSharing &&
          existing.connectionQuality === built.connectionQuality && existing.tracksKey === built.tracksKey) {
        return state;
      }
      const next = new Map(state.participants);
      next.set(p.identity, {
        ...built,
        localVolume: existing?.localVolume ?? built.localVolume,
        streamVolume: existing?.streamVolume ?? built.streamVolume,
        isMutedLocally: existing?.isMutedLocally ?? built.isMutedLocally,
      });
      return { participants: next };
    });
  },
} as any));

// ── Helper ────────────────────────────────────────────────────
function buildParticipant(p: Participant): VoiceParticipant {
  const hasCam = Array.from(p.trackPublications.values()).some(
    pub => pub.source === Track.Source.Camera && !pub.isMuted,
  );
  const hasScreen = Array.from(p.trackPublications.values()).some(
    pub => pub.source === Track.Source.ScreenShare,
  );

  return {
    identity: p.identity,
    // Muda quando entra/sai/é assinada uma faixa (o player de áudio usa isso)
    tracksKey: (p.name || '') + '#' + Array.from(p.trackPublications.values())
      .map(pub => `${pub.trackSid}:${pub.isSubscribed ? 1 : 0}:${pub.isMuted ? 1 : 0}`).join('|'),
    isSpeaking: p.isSpeaking,
    micEnabled: p.isMicrophoneEnabled,
    camEnabled: hasCam,
    screenSharing: hasScreen,
    connectionQuality: p.connectionQuality,
    localVolume: volumesSalvos[p.identity]?.v ?? 100,
    streamVolume: volumesSalvos[p.identity]?.s ?? 100,
    isMutedLocally: volumesSalvos[p.identity]?.m ?? false,
    participant: p,
  };
}
