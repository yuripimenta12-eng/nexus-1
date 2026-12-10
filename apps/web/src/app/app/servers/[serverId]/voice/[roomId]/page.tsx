'use client';

import { PlacaIdentidade } from '@/components/nex/placa-identidade';
import { FundoTema } from '@/components/nex/fundo-tema';
import { AnelDeVoz } from '@/components/voice/anel-de-voz';
import { StardustButton } from '@/components/ui/stardust-button';
import { memo, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useParams, useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Mic, MicOff, Video, VideoOff, Monitor,
  PhoneOff, Volume2, VolumeX, Maximize2, Minimize2,
  WifiOff, ShieldCheck, UserPlus, Users, Sliders, Trophy,
  MessageSquare, PhoneMissed, UserX, Ban, Copy, ChevronDown, ShieldOff,
  MessageCircle, Send, Headphones, Settings, ChevronRight,
  Eye, EyeOff, Play, HelpCircle, MonitorSpeaker, Music, X, Gamepad2,
} from 'lucide-react';
import { DjPanel, useAnyTabMusic } from '@/components/voice/dj-panel';
import { DJ_IDENTITY, MUSIC_TRACK_NAME } from '@/stores/voice.store';
import {
  Track,
  ConnectionQuality,
  Participant,
  LocalParticipant,
} from 'livekit-client';
import { useVoiceStore } from '@/stores/voice.store';
import { useMediaStore } from '@/stores/media.store';
import { useAuthStore } from '@/stores/auth.store';
import { cn, getInitials } from '@/lib/utils';
import { getSocket } from '@/lib/socket';
import { playCallJoin, playCallLeave, playLiveStart, playLiveEnd, playSomEntrada } from '@/lib/sounds';
import { Avatar } from '@/components/ui/avatar';
import { MobileMenuButton } from '@/components/layout/mobile-menu-button';
import api from '@/lib/api';
import { useServerPerms } from '@/lib/perms';
import { useUnidos } from '@/components/games/unidos/unidos.store';
import { DockArea, DockItem } from '@/components/voice/dock-hover';
import { PainelPlacar, registrarEventoPlacar } from '@/components/voice/placar';
import { Relogio } from '@/components/voice/relogio';
import { corSegura, capaSegura } from '@/lib/seguro';
import { Interruptor } from '@/components/ui/interruptor';
import { HeadphoneOff, MicOff3D } from '@/components/ui/fone-mutado';
import { VoosDoQuadro, QuadroTremendo, BotaoPiscar, PainelReacoes, AvisoPiscada } from '@/components/voice/reacoes';
import { Smile, Ear } from 'lucide-react';
import { marcarEntrouNaVoz } from '@/components/servers/primeiros-passos';
import { Moldura, NomeComItens } from '@/components/nex/itens-visuais';
import { corNomeDe, planoAtivo, LIVE_OPCOES, podeUsarLive, melhorLive } from '@/lib/planos';
import Link from 'next/link';
import { abrirJanelaFlutuante, suportaJanelaFlutuante } from '@/lib/janela-flutuante';
import { useEscutarEscolhas, PainelEscolhas, CartoesEscolhas, useEscolhas } from '@/components/voice/escolhas';
import { Vote } from 'lucide-react';
import { PictureInPicture2 } from 'lucide-react';
import { Lock as Cadeado } from 'lucide-react';
import { useEscutarZoeiras, ZoeirasDoQuadro, BotaoZoeira, BotaoEscudo, AvisoZoeira, useApelido } from '@/components/voice/zoeiras';

// Gradientes por participante (paleta da referência nexus-call)
const AVATAR_GRADIENTS: [string, string][] = [
  ['#ff7620', '#6d27d9'],
  ['#bc4cff', '#3d1c82'],
  ['#17a9cf', '#2f427c'],
  ['#ff558d', '#7b2dac'],
  ['#ffb02e', '#c2410c'],
  ['#42e6a4', '#0f766e'],
];

const CARD_GLOWS = ['#2b1a3c', '#332216', '#132934', '#2c1832', '#33270f', '#12312a'];

function hashIdentity(identity: string): number {
  let h = 0;
  for (let i = 0; i < identity.length; i++) h = (h * 31 + identity.charCodeAt(i)) >>> 0;
  return h;
}

function gradientFor(identity: string): [string, string] {
  return AVATAR_GRADIENTS[hashIdentity(identity) % AVATAR_GRADIENTS.length];
}

function glowFor(identity: string): string {
  return CARD_GLOWS[hashIdentity(identity) % CARD_GLOWS.length];
}

interface MetaMembro {
  role: string; mutedBy: boolean; roles: { id: string; name: string; color: string; hoist: boolean; position: number }[]; avatarUrl?: string | null;
  moldura?: string | null; icone?: string | null; placa?: string | null; somEntrada?: string | null; corNome?: string | null; identidade?: string | null;
}

export default function VoicePage() {
  const params = useParams();
  const router = useRouter();
  const roomId = params.roomId as string;
  const serverId = params.serverId as string;
  const { can: canDo } = useServerPerms(serverId);
  const { user } = useAuthStore();

  const {
    connect, disconnect, isConnected, isConnecting, error,
    localMicEnabled, localCamEnabled, localScreenSharing,
    toggleMic, toggleCam, startScreenShare, stopScreenShare,
    participants, quality, voiceRoomId, roomName,
    isDeafened, toggleDeafen,
    isStreamFocus, toggleStreamFocus,
    liveEndedNotice, clearLiveEndedNotice,
    reconnecting,
  } = useVoiceStore();
  const retorno = useMediaStore(s => s.retorno);
  const voiceRoom = useVoiceStore(s => s.room);

  const [focusedParticipant, setFocusedParticipant] = useState<string | null>(null);
  // Assistir é opt-in: transmissões que EU escolhi assistir (vive no store
  // para o áudio global continuar tocando fora desta página)
  const watching = useVoiceStore(s => s.watching);
  const setWatching = useVoiceStore(s => s.setWatching);
  // Audiência de cada transmissor: streamerId -> ids de quem assiste
  const [watchers, setWatchers] = useState<Record<string, string[]>>({});
  // Quem está em "modo reunião" (ouvindo só a live) — para o triângulo azul
  const [focusModeUsers, setFocusModeUsers] = useState<Set<string>>(new Set());
  // Quem está com o fone mutado (ensurdecido) — para o ícone vermelho
  const [deafenedUsers, setDeafenedUsers] = useState<Set<string>>(new Set());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const stageRef = useRef<HTMLDivElement>(null);
  // Webcam ampliada durante uma live: clicou na miniatura de quem tem câmera,
  // o telão mostra a câmera; clicar na live (miniatura ou telão) volta ao stream.
  const [focusedCam, setFocusedCam] = useState<string | null>(null);

  // Tela cheia DE VERDADE (API do navegador), com fallback para o modo CSS
  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await (stageRef.current || document.documentElement).requestFullscreen();
      }
    } catch {
      setIsFullscreen(v => !v);
    }
  };

  useEffect(() => {
    const onFs = () => setIsFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  // Se a pessoa da webcam ampliada sair/desligar a câmera, volta pra live
  useEffect(() => {
    if (!focusedCam) return;
    const p = participants.get(focusedCam);
    if (!p || !p.camEnabled) setFocusedCam(null);
  }, [participants, focusedCam]);

  // Modo cinema: em tela cheia, topo e controles somem quando o mouse para
  const [uiVisible, setUiVisible] = useState(true);
  const uiTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!isFullscreen) { setUiVisible(true); return; }
    const el = stageRef.current;
    if (!el) return;
    const wake = () => {
      setUiVisible(true);
      if (uiTimer.current) clearTimeout(uiTimer.current);
      uiTimer.current = setTimeout(() => setUiVisible(false), 2600);
    };
    wake();
    el.addEventListener('mousemove', wake);
    return () => {
      el.removeEventListener('mousemove', wake);
      if (uiTimer.current) clearTimeout(uiTimer.current);
    };
  }, [isFullscreen]);
  const [panelOpen, setPanelOpen] = useState(false); // painel lateral no celular
  // Celulares (iPhone e Android) não permitem compartilhar tela pelo navegador:
  // o botão só aparece onde a função existe (computador).
  const [canShareScreen, setCanShareScreen] = useState(true);
  useEffect(() => {
    setCanShareScreen(!!(navigator.mediaDevices && (navigator.mediaDevices as any).getDisplayMedia));
  }, []);
  // Janela flutuante só onde o navegador permite (no iPhone, por exemplo, não)
  const [temPip, setTemPip] = useState(false);
  useEffect(() => { setTemPip(suportaJanelaFlutuante()); }, []);
  const [audioPopover, setAudioPopover] = useState(false); // popover de áudio rápido
  const unidosSala = useUnidos(s => s.sala);
  const unidosPartida = useUnidos(s => s.partida);
  const unidosErro = useUnidos(s => s.erro);
  const [djPanel, setDjPanel] = useState(false);           // painel do DJ Nexus (bot de música)
  const [reacoesAberto, setReacoesAberto] = useState(false); // bandeja de emojis voando
  const [escolhasAberto, setEscolhasAberto] = useState(false); // par ou ímpar e votação
  const votacaoRolando = useEscolhas(s => !!s.votacao && !s.votacao.encerrada);
  useEscutarZoeiras(roomId);
  useEscutarEscolhas(isConnected && voiceRoomId === roomId ? roomId : undefined, isConnected);
  useEffect(() => { if (serverId) marcarEntrouNaVoz(serverId); }, [serverId]);
  const tabMusicOn = useAnyTabMusic();                     // alguém transmitindo música de uma aba
  const djState = useVoiceStore(s => s.djState);
  const djInRoom = participants.has(DJ_IDENTITY);
  const [joinError, setJoinError] = useState<string | null>(null);
  const [isJoining, setIsJoining] = useState(false);
  const [sideTab, setSideTab] = useState<'people' | 'chat' | 'audio' | 'placar'>('people');

  // ── Chat efêmero da sala (vive só enquanto a chamada dura) ────
  interface CallChatMsg { userId: string; content: string; ts: number; }
  const [chatMessages, setChatMessages] = useState<CallChatMsg[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatUnread, setChatUnread] = useState(0);
  const chatEndRef = useRef<HTMLDivElement>(null);
  const sideTabRef = useRef(sideTab);
  sideTabRef.current = sideTab;

  useEffect(() => {
    const socket = getSocket();
    const onChat = (msg: CallChatMsg) => {
      setChatMessages(prev => [...prev.slice(-199), msg]);
      if (sideTabRef.current !== 'chat') setChatUnread(n => n + 1);
      setTimeout(() => chatEndRef.current?.scrollIntoView({ behavior: 'smooth' }), 50);
    };
    socket.on('voice:chat', onChat);

    // Audiência das transmissões: quem começou/parou de assistir quem
    const onWatch = ({ userId, targetUserId, watching: w }: { userId: string; targetUserId: string; watching: boolean }) => {
      setWatchers(prev => {
        const cur = new Set(prev[targetUserId] || []);
        if (w) cur.add(userId); else cur.delete(userId);
        return { ...prev, [targetUserId]: Array.from(cur) };
      });
    };
    // Modo reunião: quem ligou/desligou (para mostrar o triângulo azul)
    const onFocus = ({ userId, focused }: { userId: string; focused: boolean }) => {
      setFocusModeUsers(prev => {
        const next = new Set(prev);
        if (focused) next.add(userId); else next.delete(userId);
        return next;
      });
    };
    // Fone mutado (ensurdecido): liga/desliga o ícone vermelho
    const onDeafen = ({ userId, deafened }: { userId: string; deafened: boolean }) => {
      setDeafenedUsers(prev => {
        const next = new Set(prev);
        if (deafened) next.add(userId); else next.delete(userId);
        return next;
      });
    };
    // Alguém entrou: re-anuncia meus estados para o recém-chegado ver os selos
    const onJoined = () => {
      const s = useVoiceStore.getState();
      if (s.isDeafened) socket.emit('voice:deafen', { voiceRoomId: roomId, serverId, deafened: true });
      if (s.isStreamFocus) socket.emit('voice:focus', { voiceRoomId: roomId, focused: true });
    };
    // Quem sai da sala deixa de contar como espectador
    const onLeft = ({ userId }: { userId: string }) => {
      setWatchers(prev => {
        const next: Record<string, string[]> = {};
        for (const k of Object.keys(prev)) next[k] = prev[k].filter(id => id !== userId);
        return next;
      });
      setFocusModeUsers(prev => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
      setDeafenedUsers(prev => {
        const next = new Set(prev);
        next.delete(userId);
        return next;
      });
    };
    socket.on('voice:watch', onWatch);
    socket.on('voice:focus', onFocus);
    socket.on('voice:deafen', onDeafen);
    socket.on('voice:user_joined', onJoined);
    socket.on('voice:user_left', onLeft);
    return () => {
      socket.off('voice:chat', onChat);
      socket.off('voice:watch', onWatch);
      socket.off('voice:focus', onFocus);
      socket.off('voice:deafen', onDeafen);
      socket.off('voice:user_joined', onJoined);
      socket.off('voice:user_left', onLeft);
    };
  }, [roomId]);

  // Começa/para de assistir uma transmissão (e avisa a sala)
  const toggleWatch = (identity: string) => {
    const now = !watching.has(identity);
    if (now && liveBlocked) {
      notify('Seu cargo bloqueia assistir transmissões neste servidor');
      return;
    }
    {
      const next = new Set(watching);
      if (now) next.add(identity); else next.delete(identity);
      setWatching(next);
    }
    getSocket().emit('voice:watch', { voiceRoomId: roomId, targetUserId: identity, watching: now });
    if (!now && focusedParticipant === identity) setFocusedParticipant(null);
  };

  // Se o transmissor parar a live, limpa o "assistindo" dela — com 90 segundos de folga: se a
  // internet dele piscou e a live voltou, quem assistia continua assistindo sem clicar de novo
  const livesNoAr = Array.from(participants.values()).filter(p => p.screenSharing).map(p => p.identity).sort().join(',');
  useEffect(() => {
    const sharing = new Set(livesNoAr ? livesNoAr.split(',') : []);
    const t = setTimeout(() => {
      const cur = useVoiceStore.getState().watching;
      const next = new Set(Array.from(cur).filter(id => sharing.has(id)));
      if (next.size !== cur.size) setWatching(next);
    }, 90_000);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [livesNoAr]);

  // ── Sons de interface ─────────────────────────────────────────
  // Entrou/saiu alguém da call e início/fim de live, por diferença de
  // estado entre renders. Silencioso quando você está em "Silenciar tudo".
  const prevIdsRef = useRef<Set<string> | null>(null);
  const prevSharersRef = useRef<Set<string> | null>(null);
  const metaRef = useRef<Record<string, MetaMembro>>({}); // membersMeta mais recente (som de entrada)

  useEffect(() => {
    if (!isConnected) return;
    const ids = new Set(Array.from(participants.keys()));
    const sharers = new Set(
      Array.from(participants.values()).filter(p => p.screenSharing).map(p => p.identity),
    );

    if (prevIdsRef.current === null) {
      // Primeira renderização conectado = VOCÊ acabou de entrar
      if (ids.size > 0) {
        if (!isDeafened) playCallJoin();
        prevIdsRef.current = ids;
        prevSharersRef.current = sharers;
      }
      return;
    }

    if (!isDeafened) {
      const antes = prevIdsRef.current;
      const novos = Array.from(ids).filter(id => !antes.has(id));
      // Quem tem som de entrada da loja Nex toca o dele; os outros, o som padrão
      if (novos.length) {
        const comSom = novos.find(id => metaRef.current[id]?.somEntrada);
        if (!comSom || !playSomEntrada(metaRef.current[comSom]?.somEntrada)) playCallJoin();
      }
      if (Array.from(antes).some(id => !ids.has(id))) playCallLeave();

      const antesLive = prevSharersRef.current ?? new Set<string>();
      if (Array.from(sharers).some(id => !antesLive.has(id))) playLiveStart();
      if (Array.from(antesLive).some(id => !sharers.has(id))) playLiveEnd();
    }

    prevIdsRef.current = ids;
    prevSharersRef.current = sharers;
  }, [participants, isConnected, isDeafened]);

  const sendChat = () => {
    const content = chatInput.trim();
    if (!content) return;
    getSocket().emit('voice:chat', { voiceRoomId: roomId, content });
    setChatInput('');
  };

  const chatNameFor = (id: string) => {
    const p = participants.get(id);
    return p?.participant?.name || (id === user?.id ? 'Você' : id.slice(0, 8));
  };
  const [toast, setToast] = useState<string | null>(null);

  // Cargos dos membros (moderação + agrupamento por cargo no painel Pessoas)
  interface CustomRole { id: string; name: string; color: string; hoist: boolean; position: number; }
  const [membersMeta, setMembersMeta] = useState<Record<string, MetaMembro>>({});
  const [expandedMember, setExpandedMember] = useState<string | null>(null);

  // Foto, moldura e nome de quem está na call: recarrega quando alguém entra/sai/abre live,
  // ao voltar para a janela e a cada 45 s (antes era só ao abrir a página e ficava a foto velha)
  const [versaoMembros, setVersaoMembros] = useState(0);
  useEffect(() => {
    if (!serverId) return;
    const recarregar = () => setVersaoMembros(v => v + 1);
    const s = getSocket();
    s.on('voice:presence', recarregar);
    window.addEventListener('focus', recarregar);
    const t = setInterval(recarregar, 45_000);
    return () => { s.off('voice:presence', recarregar); window.removeEventListener('focus', recarregar); clearInterval(t); };
  }, [serverId]);

  useEffect(() => {
    if (!serverId) return;
    api.get(`/servers/${serverId}/members`)
      .then(({ data }) => {
        const map: Record<string, MetaMembro> = {};
        data.forEach((m: any) => {
          const pf = m.user?.profile;
          map[m.userId] = { role: m.role, mutedBy: m.mutedBy, roles: m.roles || [], avatarUrl: pf?.avatarUrl || null,
            moldura: pf?.moldura || null, icone: pf?.icone || null, placa: pf?.placa || null, somEntrada: pf?.somEntrada || null, corNome: corNomeDe(m.user), identidade: pf?.identidade || null };
        });
        metaRef.current = map;
        setMembersMeta(map);
      })
      .catch(() => {});
  }, [serverId, versaoMembros]);

  const ROLE_RANK: Record<string, number> = { OWNER: 0, ADMIN: 1, MODERATOR: 2, MEMBER: 3 };
  const myRole = membersMeta[user?.id || '']?.role || 'MEMBER';
  // Restrição: algum cargo meu carrega "Bloqueio de Live stream"?
  const liveBlocked = (membersMeta[user?.id || '']?.roles || [])
    .some((r: any) => typeof r.permissions === 'string' && r.permissions.includes('block_watch_streams'));
  // Restrição: algum cargo meu carrega "Volume mínimo de 10%"? (dono e ADM nunca ficam travados)
  const volumeTravado = myRole !== 'OWNER' && myRole !== 'ADMIN' && (membersMeta[user?.id || '']?.roles || [])
    .some((r: any) => typeof r.permissions === 'string' && r.permissions.includes('limit_volume'));
  useEffect(() => { useVoiceStore.getState().setVolumeTravado(volumeTravado); }, [volumeTravado]);

  // Se o bloqueio chegar com uma live aberta, fecha tudo na hora
  useEffect(() => {
    if (liveBlocked && watching.size > 0) {
      watching.forEach(id =>
        getSocket().emit('voice:watch', { voiceRoomId: roomId, targetUserId: id, watching: false }));
      setWatching(new Set());
      setFocusedParticipant(null);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveBlocked]);
  const canModerate = myRole === 'OWNER' || myRole === 'ADMIN' || myRole === 'MODERATOR';
  const canModerateTarget = (identity: string) =>
    canModerate && identity !== user?.id &&
    (ROLE_RANK[membersMeta[identity]?.role || 'MEMBER'] > ROLE_RANK[myRole]);

  function notify(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2200);
  }

  // UNidos: erro ao abrir/entrar (com a mesa fechada) e aviso de mesa nova
  useEffect(() => {
    if (!unidosErro || useUnidos.getState().aberta) return;
    notify(unidosErro);
    useUnidos.getState().limparErro();
  }, [unidosErro]);
  const mesaAvisada = useRef<string | null>(null);
  useEffect(() => {
    if (!unidosSala || unidosSala.status !== 'lobby' || unidosPartida || mesaAvisada.current === unidosSala.id) return;
    mesaAvisada.current = unidosSala.id;
    notify(`🎮 ${unidosSala.hostNome} abriu uma mesa de UNidos — toque no controle para entrar`);
  }, [unidosSala, unidosPartida]);

  // Live caiu sem o usuário pedir → mostra o motivo por mais tempo
  useEffect(() => {
    if (!liveEndedNotice) return;
    setToast(liveEndedNotice);
    const t = setTimeout(() => { setToast(null); clearLiveEndedNotice(); }, 8000);
    return () => clearTimeout(t);
  }, [liveEndedNotice, clearLiveEndedNotice]);

  function friendlyError(msg: string): string {
    if (msg?.includes('invalid api key') || msg?.includes('invalid API key')) {
      return 'Credenciais de voz inválidas. Contate o administrador do servidor.';
    }
    if (msg?.includes('not found') || msg?.includes('404')) {
      return 'Sala de voz não encontrada.';
    }
    if (msg?.includes('forbidden') || msg?.includes('403')) {
      return 'Você não tem permissão para entrar nesta sala.';
    }
    if (msg?.includes('network') || msg?.includes('timeout') || msg?.includes('timed out')) {
      return 'Erro de rede. Verifique sua conexão e tente novamente.';
    }
    return msg || 'Erro desconhecido ao conectar.';
  }

  const joinRoom = async () => {
    if (isConnected && voiceRoomId === roomId) return;
    setJoinError(null);
    setIsJoining(true);
    try {
      const { data } = await api.post(`/voice/rooms/${roomId}/join`);
      await connect(data.livekitUrl, data.token, roomId, data.voiceRoom.name, serverId, data.permissions);
    } catch (err: any) {
      const msg = err?.response?.data?.message || err?.message || 'Erro ao conectar';
      setJoinError(friendlyError(msg));
    } finally {
      setIsJoining(false);
    }
  };

  // ── Pré-lobby: só entra na sala quando o usuário clicar ───────
  // Já conectado nesta sala (voltou para ela, ou foi movido para cá): sem pré-lobby
  const [inLobby, setInLobby] = useState(() => {
    const s = useVoiceStore.getState();
    return !(s.isConnected && s.voiceRoomId === roomId);
  });
  const [lobbyInfo, setLobbyInfo] = useState<{ name: string; people: { id: string; displayName: string; avatarUrl: string | null }[] } | null>(null);

  useEffect(() => {
    if (!inLobby || !serverId) return;
    let alive = true;
    const load = async () => {
      try {
        const [srv, pres] = await Promise.all([
          api.get(`/servers/${serverId}`),
          api.get(`/voice/servers/${serverId}/presence`),
        ]);
        if (!alive) return;
        const room = (srv.data.voiceRooms || []).find((r: any) => r.id === roomId);
        setLobbyInfo({ name: room?.name || 'Sala de Voz', people: pres.data?.[roomId] || [] });
      } catch { /* mostra lobby genérico */ }
    };
    load();
    const t = setInterval(load, 8000);
    return () => { alive = false; clearInterval(t); };
  }, [inLobby, serverId, roomId]);

  useEffect(() => {
    if (!inLobby) joinRoom();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, inLobby]);

  const handleLeave = async () => {
    playCallLeave();
    await api.post(`/voice/rooms/${roomId}/leave`).catch(() => {});
    await disconnect();
    router.push(`/app/servers/${serverId}`);
  };

  // Qualidade da live escolhida (fica salva neste aparelho)
  // Posição do menu na tela (a barra de controles rola de lado e cortaria um menu dentro dela)
  const [menuLive, setMenuLive] = useState<{ x: number; base: number } | null>(null);
  const botaoLiveRef = useRef<HTMLButtonElement>(null);
  const [opcaoLive, setOpcaoLive] = useState<string | null>(null);
  useEffect(() => { try { setOpcaoLive(localStorage.getItem('nx-live-qualidade')); } catch {} }, []);
  const planoLive = planoAtivo(user);
  const opcaoLiveAtual = LIVE_OPCOES.find(o => o.id === opcaoLive && podeUsarLive(planoLive, o)) ?? melhorLive(planoLive);

  const handleScreenShare = async (opcaoId?: string) => {
    try {
      if (localScreenSharing) {
        await stopScreenShare();
      } else {
        await startScreenShare(opcaoId);
        registrarEventoPlacar('live');
        // Chrome só captura som de Aba ou Tela inteira (com a caixa marcada).
        // Se a live nasceu muda, avisa o streamer NA HORA — antes era silêncio
        // e ninguém entendia por que a live estava sem áudio.
        const lp = useVoiceStore.getState().room?.localParticipant;
        const temAudio = lp && Array.from(lp.trackPublications.values())
          .some((pub: any) => pub.source === Track.Source.ScreenShareAudio);
        if (!temAudio) {
          notify('🔇 Sua live está SEM áudio! Para ter som: compartilhe uma ABA ou a TELA INTEIRA e marque "Compartilhar áudio" na janela do Chrome.');
        }
      }
      // Avisa as sidebars do servidor para atualizarem o selo LIVE na hora
      getSocket().emit('voice:live', { voiceRoomId: roomId, serverId });
    } catch (e: any) {
      // Antes o erro era engolido e o botão parecia "morto"
      if (e?.name === 'NotAllowedError') {
        notify('Compartilhamento cancelado ou bloqueado. Se você não cancelou, verifique a permissão de captura de tela do navegador/sistema.');
      } else if (e?.name === 'NotReadableError' || e?.name === 'AbortError') {
        notify('Não foi possível capturar a tela — outro programa pode estar bloqueando. Tente de novo ou escolha outra janela/aba.');
      } else {
        notify(`Erro ao compartilhar: ${e?.message || 'tente novamente'}`);
      }
    }
  };

  // Live sem faixa de áudio (streamer compartilhou Janela, ou não marcou a caixinha)
  const streamSemAudio = (p: any) =>
    p?.screenSharing && p?.participant && !Array.from(p.participant.trackPublications.values())
      .some((pub: any) => pub.source === Track.Source.ScreenShareAudio);

  const handleInvite = async () => {
    try {
      const { data } = await api.post(`/invites/servers/${serverId}`, { expiresInHours: 168 });
      await navigator.clipboard.writeText(`${window.location.origin}/invite/${data.code}`);
      notify('Link de convite copiado!');
    } catch {
      await navigator.clipboard.writeText(window.location.href).catch(() => {});
      notify('Link da sala copiado!');
    }
  };

  // ── Moderação a partir da chamada ────────────────────────────
  const modMute = async (identity: string, muted: boolean) => {
    try {
      await api.patch(`/moderation/servers/${serverId}/mute/${identity}`, { muted });
      setMembersMeta(prev => ({ ...prev, [identity]: { ...prev[identity], mutedBy: muted } }));
      notify(muted ? 'Silenciado no servidor' : 'Microfone liberado no servidor');
    } catch (e: any) {
      notify(e?.response?.data?.message || 'Sem permissão');
    }
  };

  const modVoiceKick = async (identity: string) => {
    try {
      await api.post(`/voice/rooms/${roomId}/kick/${identity}`);
      notify('Participante desconectado da sala');
    } catch (e: any) {
      notify(e?.response?.data?.message || 'Sem permissão');
    }
  };

  const modKick = async (identity: string) => {
    try {
      await api.post(`/moderation/servers/${serverId}/kick/${identity}`, {});
      notify('Membro expulso do servidor');
    } catch (e: any) {
      notify(e?.response?.data?.message || 'Sem permissão');
    }
  };

  const modBan = async (identity: string) => {
    try {
      await api.post(`/moderation/servers/${serverId}/ban/${identity}`, {});
      notify('Membro banido do servidor');
    } catch (e: any) {
      notify(e?.response?.data?.message || 'Sem permissão');
    }
  };

  const participantsList = Array.from(participants.values());
  const screenSharers = participantsList.filter(p => p.screenSharing);
  // A live só vira tela cheia quando o usuário CLICA nela (estilo Discord),
  // e só depois de escolher assistir (a própria prévia é sempre liberada).
  const primaryScreenSharer = focusedParticipant
    ? participantsList.find(p =>
        p.identity === focusedParticipant &&
        p.screenSharing &&
        (p.participant instanceof LocalParticipant || watching.has(p.identity)))
    : undefined;
  // Webcam ampliada (válida tanto na live expandida quanto na grade de lives)
  const focusedCamP = focusedCam ? participantsList.find(pp => pp.identity === focusedCam) : null;
  const showCam = !!(focusedCamP && focusedCamP.camEnabled);

  // Janela flutuante: a live fica por cima do jogo (Picture-in-Picture)
  const flutuar = (part: Participant) => {
    const t = Array.from(part.trackPublications.values()).find(pub => pub.source === Track.Source.ScreenShare && pub.track)?.track;
    if (!t) return;
    abrirJanelaFlutuante(t).catch(() => notify('Não deu para abrir a janela flutuante. Tente de novo.'));
  };

  if (inLobby) {
    return (
      <div className="relative flex-1 flex items-center justify-center nx-stage-bg p-4">
        <MobileMenuButton className="absolute top-3 left-3" />
        <motion.div
          initial={{ opacity: 0, y: 14 }}
          animate={{ opacity: 1, y: 0 }}
          className="nx-lobby relative w-full max-w-sm rounded-3xl p-8 pt-28 text-center"
        >
          {/* Mascote saindo do topo do cartão */}
          <div aria-hidden className="absolute left-1/2 -top-24 w-[210px] -translate-x-1/2 pointer-events-none">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/mascote-voz.webp" alt="" draggable={false}
              className="nx-flutuar w-full select-none drop-shadow-[0_18px_30px_rgba(122,44,255,0.45)]" />
          </div>

          {/* Ícone com ondas de som saindo */}
          <div className="relative w-16 h-16 mx-auto mb-4">
            <span aria-hidden className="nx-onda absolute inset-0 rounded-2xl border-2 border-[#a35cff]" />
            <span aria-hidden className="nx-onda absolute inset-0 rounded-2xl border-2 border-[#ff8a3d]" style={{ animationDelay: '0.8s' }} />
            <div className="relative w-16 h-16 rounded-2xl grid place-items-center bg-gradient-to-br from-[#3a1a5c] to-[#22142f] text-[#d6a8ff] border border-[#7842a0]/60 shadow-[0_8px_24px_rgba(122,44,255,0.35)]">
              <Volume2 className="w-7 h-7" />
            </div>
          </div>
          <h1 className="text-white text-xl font-bold">{lobbyInfo?.name || 'Sala de Voz'}</h1>

          {lobbyInfo && lobbyInfo.people.length > 0 ? (
            <>
              <p className="inline-flex items-center gap-1.5 mt-2 px-2.5 py-1 rounded-full bg-[#42e6a4]/10 text-[#7ef0c2] text-xs font-bold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#42e6a4] animate-pulse" />
                {lobbyInfo.people.length} pessoa{lobbyInfo.people.length !== 1 ? 's' : ''} na sala agora
              </p>
              <div className="flex justify-center -space-x-3 mt-4">
                {lobbyInfo.people.slice(0, 5).map((p, i) => (
                  <motion.div key={p.id} title={p.displayName}
                    initial={{ opacity: 0, y: 8, scale: 0.8 }} animate={{ opacity: 1, y: 0, scale: 1 }}
                    transition={{ delay: 0.15 + i * 0.07, type: 'spring', stiffness: 300, damping: 20 }}
                    className="relative ring-[3px] ring-[var(--th-panel)] rounded-full">
                    <Avatar src={p.avatarUrl} name={p.displayName} size="md" />
                    <span className="absolute bottom-0 right-0 w-3 h-3 rounded-full bg-[#42e6a4] ring-2 ring-[var(--th-panel)]" />
                  </motion.div>
                ))}
                {lobbyInfo.people.length > 5 && (
                  <span className="w-10 h-10 rounded-full bg-[var(--th-panel-2)] text-[#d1c6da] text-xs font-bold
                                   grid place-items-center ring-[3px] ring-[var(--th-panel)]">
                    +{lobbyInfo.people.length - 5}
                  </span>
                )}
              </div>
              <p className="text-[#92879f] text-xs mt-2 truncate">
                {lobbyInfo.people.slice(0, 3).map(p => p.displayName).join(', ')}{lobbyInfo.people.length > 3 ? ' e mais' : ''}
              </p>
            </>
          ) : (
            <p className="text-[#92879f] text-sm mt-1">A sala está vazia — seja o primeiro!</p>
          )}

          <StardustButton onClick={() => setInLobby(false)} className="mt-6">
            Entrar na chamada
          </StardustButton>
          <button
            onClick={() => router.push(`/app/servers/${serverId}`)}
            className="w-full mt-2 py-2.5 rounded-2xl text-[#a99cb8] hover:text-white text-sm font-medium transition-colors"
          >
            Voltar
          </button>
          <p className="text-[#8a8095] text-[11px] mt-4">
            🎙️ O microfone é opcional — sem permissão, você entra só ouvindo.
          </p>
        </motion.div>
      </div>
    );
  }

  if (isConnecting || isJoining) {
    return (
      <div className="relative flex-1 flex items-center justify-center bg-[var(--th-bg)]">
        <MobileMenuButton className="absolute top-3 left-3" />
        <div className="text-center">
          <div className="w-12 h-12 border-2 border-accent border-t-transparent rounded-full animate-spin mx-auto mb-4" />
          <p className="text-white font-medium">Conectando à sala...</p>
          <p className="text-muted text-sm mt-1">Aguarde enquanto configuramos sua conexão</p>
        </div>
      </div>
    );
  }

  const displayError = joinError || error;

  if (displayError) {
    return (
      <div className="relative flex-1 flex items-center justify-center bg-[var(--th-bg)] p-4">
        <MobileMenuButton className="absolute top-3 left-3" />
        <div className="text-center max-w-sm">
          <div className="w-16 h-16 rounded-full bg-destructive/10 flex items-center justify-center mx-auto mb-4">
            <WifiOff className="w-8 h-8 text-destructive" />
          </div>
          <h3 className="text-white font-semibold mb-2">Erro na conexão</h3>
          <p className="text-muted text-sm mb-6">{displayError}</p>
          <div className="flex gap-3 justify-center">
            <button
              onClick={() => { setJoinError(null); joinRoom(); }}
              className="px-4 py-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors"
            >
              Tentar novamente
            </button>
            <button onClick={() => router.push(`/app/servers/${serverId}`)} className="btn-ghost">
              Voltar ao servidor
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      ref={stageRef}
      className={cn(
        'relative isolate flex flex-col nx-stage-bg',
        // min-h-0: sem ele o palco crescia com a grade e empurrava os controles para fora da tela
        isFullscreen ? 'fixed inset-0 z-50 bg-[#0a0713]' : 'flex-1 min-h-0',
        isFullscreen && !uiVisible && 'cursor-none',
      )}
    >
      {!isFullscreen && <FundoTema />}
      {/* Áudio remoto: tocado pelo GlobalCallAudio no layout do app
          (continua tocando ao navegar para chat/configurações) */}

      {/* Quem transmite: aviso quando o PC ou a internet estão no limite
          (fica dentro do palco para aparecer também em tela cheia) */}

      <div className="flex-1 flex overflow-hidden">
        {/* Palco */}
        <div data-nx-palco className="flex-1 flex flex-col min-w-0 min-h-0 relative">
          <AvisoPiscada />
          <AvisoZoeira />
          <CartoesEscolhas nomeDe={chatNameFor} />
          {/* Topbar (em tela cheia vira overlay flutuante que some com o mouse parado) */}
          <div className={cn(
            'h-[60px] md:h-[70px] flex items-center px-3 md:px-5 border-b border-[var(--th-line-2)] bg-[var(--th-rail)] backdrop-blur-md shrink-0',
            isFullscreen && 'absolute top-0 left-0 right-0 z-30 bg-black/55 border-transparent transition-all duration-300',
            isFullscreen && !uiVisible && 'opacity-0 -translate-y-3 pointer-events-none',
          )}>
            {!isFullscreen && <MobileMenuButton />}
            <div className="hidden sm:grid w-[38px] h-[38px] place-items-center rounded-xl bg-[#22142f] text-[#c887ff] mr-3">
              <Volume2 className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h1 className="text-white text-[15px] font-semibold truncate">{roomName || 'Sala de Voz'}</h1>
              <p className="text-[#92879f] text-[11px]">
                {participantsList.length} participante{participantsList.length !== 1 ? 's' : ''}
              </p>
            </div>
            {/* Retorno claro para quem está transmitindo */}
            {localScreenSharing && (
              <span
                title={(watchers[user?.id || ''] || []).filter(id => participants.has(id)).length
                  ? `Assistindo: ${(watchers[user?.id || ''] || []).filter(id => participants.has(id)).map(id => participants.get(id)?.participant.name || id.slice(0, 8)).join(', ')}`
                  : 'Ninguém assistindo ainda'}
                className="ml-auto flex items-center gap-1.5 text-white text-[11px] font-black uppercase tracking-wide
                               bg-[#ed4245] rounded-full px-3 py-1.5 shadow-[0_0_14px_#ed424577]"
              >
                <span className="w-2 h-2 rounded-full bg-white animate-pulse" />
                Você está ao vivo
                <span className="flex items-center gap-1 normal-case font-bold bg-black/25 rounded-full px-2 py-0.5">
                  <Eye className="w-3 h-3" />
                  {(watchers[user?.id || ''] || []).filter(id => participants.has(id)).length}
                </span>
              </span>
            )}
            {reconnecting ? (
              <span className={cn(
                'flex items-center gap-1.5 text-[#ffce73] text-[11px] border border-[#6b5426] rounded-full px-2.5 py-1.5 animate-pulse',
                localScreenSharing ? 'ml-2' : 'ml-auto',
              )}>
                <WifiOff className="w-3 h-3" /> Reconectando...
              </span>
            ) : (
              <span className={cn(
                'hidden sm:flex items-center gap-1.5 text-[#8bdcb9] text-[11px] border border-[#26523f] rounded-full px-2.5 py-1.5',
                localScreenSharing ? 'ml-2' : 'ml-auto',
              )}>
                <ShieldCheck className="w-3 h-3" /> Conexão protegida
              </span>
            )}
            <CallTimer connected={isConnected} />
            {/* Abre o painel Pessoas/Chat/Áudio no celular */}
            <button
              onClick={() => { setPanelOpen(true); setChatUnread(0); }}
              className="lg:hidden relative ml-1 sm:ml-2 text-muted hover:text-white p-2.5 sm:p-1.5 rounded-lg transition-colors"
              title="Pessoas e chat"
            >
              <Users className="w-4 h-4" />
              {chatUnread > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-3.5 h-3.5 rounded-full bg-orange text-white
                                 text-[8px] font-black grid place-items-center">
                  {chatUnread > 9 ? '+' : chatUnread}
                </span>
              )}
            </button>
            <button
              onClick={toggleFullscreen}
              className="ml-0.5 sm:ml-2 text-muted hover:text-white p-2.5 sm:p-1.5 rounded-lg transition-colors"
              title={isFullscreen ? 'Sair da tela cheia (Esc)' : 'Tela cheia'}
            >
              {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
            </button>
          </div>

          {/* Área principal */}
          {primaryScreenSharer ? (
            /* ── Live em tela cheia (o usuário clicou para expandir) ── */
            /* O vídeo ocupa a área toda (w-full h-full): com max-w/max-h ele ficava do
               tamanho da imagem recebida e a qualidade adaptativa, vendo um vídeo
               pequeno, pedia ainda menos (268p) — a live encolhia no meio, cercada de preto. */
            <div className="group flex-1 relative bg-black overflow-hidden">
              <VoosDoQuadro identity="*" />
              <div
                className={cn('absolute inset-0 flex items-center justify-center', showCam ? 'cursor-pointer' : 'cursor-zoom-out')}
                onClick={() => (showCam ? setFocusedCam(null) : setFocusedParticipant(null))}
                title={showCam ? 'Clique para voltar à live' : 'Clique para voltar à grade'}
              >
                {showCam ? (
                  <VideoTrackRenderer
                    participant={focusedCamP!.participant}
                    source={Track.Source.Camera}
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <VideoTrackRenderer
                    participant={primaryScreenSharer.participant}
                    source={Track.Source.ScreenShare}
                    className="w-full h-full object-contain"
                  />
                )}
              </div>
              <div className="absolute bottom-3 left-3 flex items-center gap-2 text-white text-xs bg-[#09070d]/75 backdrop-blur px-2.5 py-1.5 rounded-lg font-semibold pointer-events-none">
                {showCam ? (
                  <>
                    <Video className="w-3.5 h-3.5 text-[#8bdcb9]" />
                    {focusedCamP!.participant.name || focusedCamP!.identity}
                    <span className="text-[#92879f] font-normal">· webcam (a live continua tocando)</span>
                  </>
                ) : (
                  <>
                    <LiveBadge />
                    <Monitor className="w-3.5 h-3.5 text-[#c887ff]" />
                    {primaryScreenSharer.participant.name || primaryScreenSharer.identity}
                    {streamSemAudio(primaryScreenSharer) && (
                      <span className="text-[#ffce73] font-normal" title="O transmissor compartilhou uma janela (sem som) ou não marcou 'Compartilhar áudio'">
                        · 🔇 sem áudio
                      </span>
                    )}
                  </>
                )}
              </div>
              <div className="absolute top-3 left-3 flex items-center gap-2">
                <button
                  onClick={() => setFocusedParticipant(null)}
                  className="flex items-center gap-1.5 text-white text-xs font-bold
                             bg-[#09070d]/75 backdrop-blur px-3 py-1.5 rounded-lg hover:bg-[#1c1128] transition-colors"
                >
                  <Minimize2 className="w-3.5 h-3.5" />
                  {screenSharers.length > 1 ? `Todas as lives (${screenSharers.length})` : 'Voltar à grade'}
                </button>
                {primaryScreenSharer.participant instanceof LocalParticipant ? (
                  (() => {
                    const audience = (watchers[primaryScreenSharer.identity] || []).filter(id => participants.has(id));
                    return (
                      <span
                        title={audience.length
                          ? `Assistindo: ${audience.map(id => participants.get(id)?.participant.name || id.slice(0, 8)).join(', ')}`
                          : 'Ninguém assistindo ainda'}
                        className="flex items-center gap-1.5 text-white text-xs font-bold bg-[#09070d]/75 backdrop-blur px-3 py-1.5 rounded-lg"
                      >
                        <Eye className="w-3.5 h-3.5 text-[#8bdcb9]" /> {audience.length} assistindo
                      </span>
                    );
                  })()
                ) : (
                  <button
                    onClick={() => toggleWatch(primaryScreenSharer.identity)}
                    className="flex items-center gap-1.5 text-white text-xs font-bold
                               bg-[#09070d]/75 hover:bg-[#3a1216] backdrop-blur px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <EyeOff className="w-3.5 h-3.5" /> Parar de assistir
                  </button>
                )}
                {temPip && !(primaryScreenSharer.participant instanceof LocalParticipant) && (
                  <button
                    onClick={() => flutuar(primaryScreenSharer.participant)}
                    title="A live vira uma janelinha que fica por cima do jogo e de qualquer programa"
                    className="flex items-center gap-1.5 text-white text-xs font-bold
                               bg-[#7a2cff]/85 hover:bg-[#7a2cff] backdrop-blur px-3 py-1.5 rounded-lg transition-colors"
                  >
                    <PictureInPicture2 className="w-3.5 h-3.5" /> Janela flutuante
                  </button>
                )}
              </div>

              {/* Volume da transmissão focada (só para mim) — hover */}
              {!(primaryScreenSharer.participant instanceof LocalParticipant) && (
                <div
                  onClick={(e) => e.stopPropagation()}
                  className="absolute bottom-3 right-3 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity
                             flex items-center gap-2 bg-[#09070d]/85 backdrop-blur px-3 py-2 rounded-xl"
                  title="Volume desta transmissão (só para você)"
                >
                  <Volume2 className="w-4 h-4 text-[#c887ff]" />
                  <input
                    type="range" min={0} max={120}
                    value={(primaryScreenSharer as any).streamVolume ?? 100}
                    onChange={(e) => useVoiceStore.getState().setStreamVolume(primaryScreenSharer.identity, Number(e.target.value))}
                    className="w-32 accent-[#7a2cff]"
                  />
                  <span className="text-white text-[11px] font-bold tabular-nums w-8 text-right">
                    {(primaryScreenSharer as any).streamVolume ?? 100}%
                  </span>
                </div>
              )}

              {/* Outras lives */}
              {screenSharers.length > 1 && (
                <div className="absolute bottom-16 right-3 flex gap-2">
                  {screenSharers
                    .filter(p => p.identity !== primaryScreenSharer?.identity)
                    .map(p => {
                      const thumbLocal = p.participant instanceof LocalParticipant;
                      const thumbWatching = thumbLocal || watching.has(p.identity);
                      const [t1, t2] = gradientFor(p.identity);
                      return (
                        <button
                          key={p.identity}
                          onClick={() => {
                            if (!thumbWatching) toggleWatch(p.identity);
                            setFocusedParticipant(p.identity);
                          }}
                          title={thumbWatching ? 'Focar esta live' : 'Assistir esta live'}
                          className="relative w-32 h-20 rounded-lg overflow-hidden bg-black border-2 border-[var(--th-line-2)] hover:border-accent transition-colors"
                        >
                          {thumbWatching ? (
                            <VideoTrackRenderer
                              participant={p.participant}
                              source={Track.Source.ScreenShare}
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div
                              className="w-full h-full grid place-items-center"
                              style={{ background: `linear-gradient(145deg, ${t1}44, #0d0912)` }}
                            >
                              <Play className="w-5 h-5 text-white fill-current" />
                            </div>
                          )}
                          <span className="absolute top-1 right-1"><LiveBadge small /></span>
                          <div className="absolute bottom-1 left-1 text-white text-[10px] bg-black/60 px-1 rounded">
                            {p.participant.name || p.identity}
                          </div>
                        </button>
                      );
                    })}
                </div>
              )}

              {/* Mini câmeras */}
              <div className="absolute top-3 right-3 flex flex-col gap-2">
                {participantsList.filter(p => p.camEnabled).slice(0, 4).map(p => (
                  <button
                    key={p.identity}
                    onClick={() => setFocusedCam(focusedCam === p.identity ? null : p.identity)}
                    title={focusedCam === p.identity ? 'Voltar para a live' : `Ampliar a webcam de ${p.participant.name || p.identity}`}
                    className={cn(
                      'w-28 h-20 rounded-lg overflow-hidden bg-[#14101a] border-2 cursor-pointer hover:border-[#c887ff] transition-colors',
                      focusedCam === p.identity ? 'border-orange'
                        : p.isSpeaking ? 'border-[#8f42ff]' : 'border-[var(--th-line-2)]',
                    )}
                  >
                    <VideoTrackRenderer
                      participant={p.participant}
                      source={Track.Source.Camera}
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            </div>
          ) : screenSharers.length > 0 ? (
            /* ── Grade de lives: todas visíveis ao mesmo tempo ── */
            <div className="flex-1 flex flex-col min-h-0 relative">
              <VoosDoQuadro identity="*" />
              <div className="flex-1 overflow-auto p-[14px]">
                {showCam ? (
                  /* Webcam ampliada — clique para voltar às lives */
                  <div
                    className="relative h-full rounded-2xl overflow-hidden bg-black cursor-pointer"
                    onClick={() => setFocusedCam(null)}
                    title="Clique para voltar para a live"
                  >
                    <VideoTrackRenderer
                      participant={focusedCamP!.participant}
                      source={Track.Source.Camera}
                      className="absolute inset-0 w-full h-full object-contain"
                    />
                    <div className="absolute bottom-3 left-3 flex items-center gap-2 text-white text-xs bg-[#09070d]/75 backdrop-blur px-2.5 py-1.5 rounded-lg font-semibold pointer-events-none">
                      <Video className="w-3.5 h-3.5 text-[#8bdcb9]" />
                      {focusedCamP!.participant.name || focusedCamP!.identity}
                      <span className="text-[#92879f] font-normal">· webcam (a live continua tocando)</span>
                    </div>
                  </div>
                ) : (
                <div className={cn(
                  'grid gap-3 h-full content-stretch',
                  screenSharers.length === 1 && 'grid-cols-1',
                  screenSharers.length === 2 && 'grid-cols-1 sm:grid-cols-2',
                  screenSharers.length >= 3 && screenSharers.length <= 4 && 'grid-cols-1 sm:grid-cols-2',
                  screenSharers.length > 4 && 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3',
                )}>
                  {screenSharers.map(p => {
                    const isLocal = p.participant instanceof LocalParticipant;
                    const isWatching = isLocal || watching.has(p.identity);
                    const [g1, g2] = gradientFor(p.identity);
                    // Audiência desta transmissão (só quem ainda está na sala)
                    const audience = (watchers[p.identity] || []).filter(id => participants.has(id));
                    const audienceNames = audience
                      .map(id => participants.get(id)?.participant.name || id.slice(0, 8))
                      .join(', ');

                    if (!isWatching) {
                      /* Capa: o vídeo/áudio NÃO carrega até você aceitar */
                      return (
                        <button
                          key={p.identity}
                          onClick={() => toggleWatch(p.identity)}
                          className="group relative rounded-2xl overflow-hidden border-2 text-left min-h-[180px]
                                     border-[var(--th-line-2)] hover:border-[#ed4245] transition-colors"
                          style={{ background: `radial-gradient(circle at 30% 20%, ${g1}33, transparent 60%), #0d0912` }}
                        >
                          <span className="absolute top-2.5 right-2.5"><LiveBadge /></span>
                          <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                            {membersMeta[p.identity]?.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={membersMeta[p.identity]!.avatarUrl!}
                                alt=""
                                draggable={false}
                                className="w-16 h-16 rounded-2xl object-cover select-none"
                              />
                            ) : (
                              <div
                                className="w-16 h-16 rounded-2xl grid place-items-center font-black text-xl text-white"
                                style={{ background: `linear-gradient(145deg, ${g1}, ${g2})` }}
                              >
                                {getInitials(p.participant.name || p.identity)}
                              </div>
                            )}
                            <p className="text-white text-sm font-semibold">
                              {p.participant.name || p.identity} está transmitindo
                            </p>
                            {liveBlocked ? (
                              <>
                                <span className="flex items-center gap-2 text-[#c9c2d2] text-xs font-black uppercase tracking-wide
                                                 bg-[#3a3344] rounded-xl px-4 py-2.5 cursor-not-allowed">
                                  🔒 Transmissão bloqueada
                                </span>
                                <span className="text-[#8a8095] text-[11px]">
                                  Seu cargo impede assistir ou ouvir lives neste servidor
                                </span>
                              </>
                            ) : (
                              <>
                                <span className="flex items-center gap-2 text-white text-xs font-black uppercase tracking-wide
                                                 bg-[#ed4245] group-hover:bg-[#c73438] rounded-xl px-4 py-2.5 transition-colors
                                                 shadow-[0_8px_24px_#ed424544]">
                                  <Play className="w-4 h-4 fill-current" /> Assistir transmissão
                                </span>
                                <span className="text-[#8a8095] text-[11px]">
                                  O vídeo e o áudio só carregam se você assistir
                                </span>
                              </>
                            )}
                          </div>
                        </button>
                      );
                    }

                    return (
                      <button
                        key={p.identity}
                        onClick={() => setFocusedParticipant(p.identity)}
                        title="Clique para expandir"
                        className={cn(
                          'group relative rounded-2xl overflow-hidden bg-black border-2 text-left min-h-[180px]',
                          'border-[var(--th-line-2)] hover:border-[#ed4245] transition-colors',
                          p.isSpeaking && 'border-[#8f42ff]',
                        )}
                      >
                        <VideoTrackRenderer
                          participant={p.participant}
                          source={Track.Source.ScreenShare}
                          className="absolute inset-0 w-full h-full object-contain"
                        />
                        <span className="absolute top-2.5 right-2.5 flex items-center gap-1.5">
                          {streamSemAudio(p) && (
                            <span
                              title="O transmissor compartilhou uma janela (sem som) ou não marcou 'Compartilhar áudio'"
                              className="text-[#ffce73] text-[10px] font-bold bg-[#09070d]/80 backdrop-blur px-2 py-1 rounded-lg"
                            >
                              🔇 sem áudio
                            </span>
                          )}
                          <LiveBadge />
                        </span>

                        {/* Transmissor vê a audiência; espectador pode sair da live */}
                        {isLocal ? (
                          <span
                            title={audience.length ? `Assistindo: ${audienceNames}` : 'Ninguém assistindo ainda'}
                            className="absolute top-2.5 left-2.5 flex items-center gap-1.5 text-white text-[11px] font-bold
                                       bg-[#09070d]/80 backdrop-blur px-2.5 py-1.5 rounded-lg"
                          >
                            <Eye className="w-3.5 h-3.5 text-[#8bdcb9]" />
                            {audience.length} assistindo
                          </span>
                        ) : (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.stopPropagation(); toggleWatch(p.identity); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); toggleWatch(p.identity); } }}
                            title="Parar de assistir"
                            className="absolute top-2.5 left-2.5 flex items-center gap-1.5 text-white text-[11px] font-bold
                                       bg-[#09070d]/80 hover:bg-[#3a1216] backdrop-blur px-2.5 py-1.5 rounded-lg transition-colors"
                          >
                            <EyeOff className="w-3.5 h-3.5" /> Parar de assistir
                          </span>
                        )}
                        {!isLocal && temPip && (
                          <span
                            role="button"
                            tabIndex={0}
                            onClick={(e) => { e.stopPropagation(); flutuar(p.participant); }}
                            onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); flutuar(p.participant); } }}
                            title="Janela flutuante: a live fica por cima do jogo"
                            className="absolute top-11 left-2.5 flex items-center gap-1.5 text-white text-[11px] font-bold
                                       bg-[#7a2cff]/85 hover:bg-[#7a2cff] backdrop-blur px-2.5 py-1.5 rounded-lg transition-colors"
                          >
                            <PictureInPicture2 className="w-3.5 h-3.5" /> Janela flutuante
                          </span>
                        )}

                        <div className="absolute bottom-2.5 left-2.5 flex items-center gap-1.5 text-white text-xs
                                        bg-[#09070d]/75 backdrop-blur px-2 py-1 rounded-lg font-semibold">
                          <Monitor className="w-3.5 h-3.5 text-[#c887ff]" />
                          {isLocal ? 'Sua tela (prévia)' : (p.participant.name || p.identity)}
                        </div>
                        <div className="absolute inset-0 grid place-items-center opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                          <span className="flex items-center gap-1.5 text-white text-xs font-bold bg-black/60 backdrop-blur px-3 py-2 rounded-xl">
                            <Maximize2 className="w-3.5 h-3.5" /> Expandir
                          </span>
                        </div>

                        {/* Volume da transmissão (só para mim) — aparece no hover */}
                        {!isLocal && (
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute bottom-2.5 right-2.5 opacity-0 group-hover:opacity-100 [@media(hover:none)]:opacity-100 transition-opacity
                                       flex items-center gap-2 bg-[#09070d]/85 backdrop-blur px-2.5 py-1.5 rounded-lg cursor-default"
                            title="Volume desta transmissão (só para você)"
                          >
                            <Volume2 className="w-3.5 h-3.5 text-[#c887ff]" />
                            <input
                              type="range" min={0} max={120}
                              value={(p as any).streamVolume ?? 100}
                              onChange={(e) => useVoiceStore.getState().setStreamVolume(p.identity, Number(e.target.value))}
                              className="w-24 accent-[#7a2cff]"
                            />
                            <span className="text-white text-[10px] font-bold tabular-nums w-7 text-right">
                              {(p as any).streamVolume ?? 100}%
                            </span>
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>
                )}
              </div>

              {/* Faixa de participantes (câmeras/avatares) — clique numa webcam para ampliá-la */}
              <div className="shrink-0 flex gap-2 px-[14px] pb-3 overflow-x-auto">
                {participantsList.map(p => (
                  <div
                    key={p.identity}
                    onClick={() => {
                      // com webcam (até quem transmite): amplia/volta; sem webcam, a miniatura da live volta ao stream
                      if (p.camEnabled) setFocusedCam(focusedCam === p.identity ? null : p.identity);
                      else if (p.screenSharing) setFocusedCam(null);
                    }}
                    title={p.camEnabled ? (focusedCam === p.identity ? 'Voltar para a live' : `Ampliar a webcam de ${p.participant.name || p.identity}`)
                      : p.screenSharing ? 'Voltar para a live'
                      : undefined}
                    className={cn(
                      'group/quadro relative w-32 h-20 shrink-0 rounded-xl overflow-hidden bg-[#14101a] border-2 transition-colors',
                      (p.camEnabled || p.screenSharing) && 'cursor-pointer hover:border-[#c887ff]',
                      focusedCam === p.identity ? 'border-orange shadow-[0_0_12px_rgba(255,106,0,0.4)]'
                        : p.isSpeaking ? 'border-[#8f42ff]' : 'border-[var(--th-line-2)]',
                    )}
                  >
                    {p.camEnabled ? (
                      <VideoTrackRenderer
                        participant={p.participant}
                        source={Track.Source.Camera}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full grid place-items-center pb-2">
                        <span className="relative w-9 h-9">
                          <Moldura id={membersMeta[p.identity]?.moldura} espessura={3} />
                          {membersMeta[p.identity]?.avatarUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={membersMeta[p.identity]!.avatarUrl!}
                              alt=""
                              draggable={false}
                              className="w-9 h-9 rounded-full object-cover select-none"
                            />
                          ) : (
                            <div
                              className="w-9 h-9 rounded-full grid place-items-center font-black text-[11px] text-white"
                              style={{ background: `linear-gradient(145deg, ${gradientFor(p.identity)[0]}, ${gradientFor(p.identity)[1]})` }}
                            >
                              {getInitials(p.participant.name || p.identity)}
                            </div>
                          )}
                        </span>
                      </div>
                    )}
                    <div className="absolute bottom-1 left-1 flex items-center gap-1 text-white text-[9px] bg-black/60 px-1 rounded max-w-[90%]">
                      <span className="truncate">{p.participant.name || p.identity}</span>
                      {p.screenSharing && <LiveBadge tiny />}
                      {focusModeUsers.has(p.identity) && <FocusBadge small />}
                    </div>
                    {/* Piscar também durante a live (aqui o quadro grande não aparece) */}
                    {p.identity !== user?.id && p.identity !== DJ_IDENTITY && (
                      <BotaoPiscar identity={p.identity} nome={p.participant.name || p.identity} pequeno />
                    )}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            /* Grid de participantes */
            <div className="flex-1 overflow-auto p-[18px]">
              {/* Grade que se ajusta ao número de pessoas: lado a lado, sem
                  quadros gigantes vazios (3 pessoas = 3 colunas, 4 = 2×2...) */}
              <div className={cn(
                'grid gap-3 min-h-full content-center mx-auto',
                participantsList.length === 1 && 'grid-cols-1 max-w-3xl',
                participantsList.length === 2 && 'grid-cols-1 sm:grid-cols-2 max-w-5xl',
                participantsList.length === 3 && 'grid-cols-1 sm:grid-cols-3 max-w-6xl',
                participantsList.length === 4 && 'grid-cols-1 sm:grid-cols-2 max-w-5xl',
                participantsList.length > 4 && participantsList.length <= 6 && 'grid-cols-2 md:grid-cols-3',
                participantsList.length > 6 && 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4',
              )}>
                <AnimatePresence mode="popLayout">
                  {participantsList.map(p => (
                    <motion.div
                      key={p.identity}
                      layout
                      initial={{ opacity: 0, scale: 0.88 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.88 }}
                      transition={{ duration: 0.22, ease: 'easeOut' }}
                      // Proporção do quadro conforme o número de pessoas: cabem
                      // todos na tela sem quadros altos e finos
                      className={cn('min-h-0', tileAspect(participantsList.length))}
                    >
                      <QuadroTremendo identity={p.identity}>
                        <ParticipantTile
                          voiceParticipant={p}
                          avatarUrl={membersMeta[p.identity]?.avatarUrl}
                          moldura={membersMeta[p.identity]?.moldura}
                          icone={membersMeta[p.identity]?.icone}
                          placa={membersMeta[p.identity]?.placa}
                          corNome={membersMeta[p.identity]?.corNome}
                          inFocusMode={focusModeUsers.has(p.identity)}
                          isDeafenedUser={deafenedUsers.has(p.identity)}
                        />
                      </QuadroTremendo>
                    </motion.div>
                  ))}
                </AnimatePresence>
              </div>
            </div>
          )}

          {/* Controles (em tela cheia viram overlay flutuante que some com o mouse parado) */}
          <div className={cn(
            // Rolagem horizontal DE VERDADE quando não cabe: o miolo usa mx-auto + min-w-max
            // (com justify-center puro, os botões das pontas ficavam cortados e inalcançáveis)
            'h-[68px] sm:h-[84px] flex items-center gap-1.5 border-t border-[var(--th-line-2)] bg-[var(--th-rail)] shrink-0 px-2 sm:px-3',
            isFullscreen && 'absolute bottom-0 left-0 right-0 z-30 bg-black/55 border-transparent transition-all duration-300',
            isFullscreen && !uiVisible && 'opacity-0 translate-y-3 pointer-events-none',
          )}>
           <div className="flex-1 min-w-0 overflow-x-auto nx-no-scrollbar">
           <div className="mx-auto w-max flex items-center gap-1.5 sm:gap-2.5">
            <ControlButton
              onClick={toggleMic}
              danger={!localMicEnabled}
              title={localMicEnabled ? 'Desativar microfone' : 'Ativar microfone'}
            >
              {localMicEnabled ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
            </ControlButton>

            <ControlButton
              onClick={toggleDeafen}
              danger={isDeafened}
              title={isDeafened ? 'Reativar áudio da chamada' : 'Silenciar tudo (não ouvir ninguém)'}
            >
              {isDeafened ? <VolumeX className="w-5 h-5" /> : <Headphones className="w-5 h-5" />}
            </ControlButton>

            {/* Retorno: ouvir a própria voz no fone (para não gritar) */}
            <ControlButton
              onClick={() => useMediaStore.getState().setRetorno(!retorno)}
              active={retorno}
              title={retorno ? 'Parar de ouvir minha voz' : 'Ouvir minha voz no fone (retorno)'}
            >
              <Ear className="w-5 h-5" />
            </ControlButton>

            {/* Reações: emojis que voam do seu quadro para todo mundo ver */}
            <div className="relative">
              <ControlButton
                onClick={() => setReacoesAberto(v => !v)}
                active={reacoesAberto}
                title="Reagir com um emoji (voa do seu quadro)"
              >
                <Smile className="w-5 h-5" />
              </ControlButton>
              <AnimatePresence>
                {reacoesAberto && <PainelReacoes onClose={() => setReacoesAberto(false)} />}
              </AnimatePresence>
            </div>

            {/* Modo reunião: silencia as vozes, mantém só o áudio da live (aparece quando há live) */}
            {screenSharers.length > 0 && (
              <ControlButton
                onClick={() => {
                  const ligando = !isStreamFocus;
                  toggleStreamFocus();
                  getSocket().emit('voice:focus', { voiceRoomId: roomId, focused: ligando });
                  if (user?.id) {
                    setFocusModeUsers(prev => {
                      const next = new Set(prev);
                      if (ligando) next.add(user.id); else next.delete(user.id);
                      return next;
                    });
                  }
                  notify(ligando
                    ? '🎧 Modo reunião: ouvindo só o áudio da live'
                    : 'Vozes da chamada reativadas');
                }}
                active={isStreamFocus}
                title={isStreamFocus
                  ? 'Voltar a ouvir as vozes da chamada'
                  : 'Modo reunião: silenciar as vozes e ouvir só a live'}
              >
                <MonitorSpeaker className="w-5 h-5" />
              </ControlButton>
            )}

            {/* UNidos: jogo de cartas da chamada */}
            <ControlButton
              onClick={() => { const u = useUnidos.getState(); if (u.partida) u.setAberta(true); else u.entrarMesa(); }}
              active={!!unidosSala}
              title={unidosSala ? (unidosSala.status === 'lobby' ? `Entrar na mesa de UNidos de ${unidosSala.hostNome}` : unidosSala.status === 'fim' ? 'Entrar na mesa de UNidos (revanche)' : 'Mesa de UNidos rolando') : 'Jogar UNidos com quem está na chamada'}
            >
              <span className="relative">
                <Gamepad2 className="w-5 h-5" />
                {unidosSala && !unidosPartida && (
                  <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-[#ff6a00] animate-pulse" />
                )}
              </span>
            </ControlButton>

            {/* Par ou ímpar e votação: para a call decidir jogo, mapa ou o que for */}
            <div className="relative">
              <ControlButton
                onClick={() => setEscolhasAberto(v => !v)}
                active={escolhasAberto || votacaoRolando}
                title="Par ou ímpar e votação (para decidir o jogo ou o que for)"
              >
                <span className="relative">
                  <Vote className="w-5 h-5" />
                  {votacaoRolando && <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-[#7a2cff] animate-pulse" />}
                </span>
              </ControlButton>
              <AnimatePresence>
                {escolhasAberto && (
                  <PainelEscolhas
                    onClose={() => setEscolhasAberto(false)}
                    pessoas={participantsList
                      .filter(p => p.identity !== user?.id && p.identity !== DJ_IDENTITY)
                      .map(p => ({ id: p.identity, nome: p.participant.name || p.identity.slice(0, 8) }))}
                  />
                )}
              </AnimatePresence>
            </div>

            {/* DJ Nexus: bot de música (YouTube/SoundCloud) que entra na call */}
            <div className="relative">
              <ControlButton
                onClick={() => setDjPanel(v => !v)}
                active={djPanel || djInRoom || tabMusicOn}
                title={tabMusicOn
                  ? 'Música tocando na call (clique para volume ou parar)'
                  : djInRoom
                  ? (djState?.current ? `DJ: ${djState.current.title}` : 'DJ Nexus está na sala')
                  : 'Música: toque do seu navegador ou peça ao DJ Nexus'}
              >
                <span className="relative">
                  <Music className="w-5 h-5" />
                  {((djInRoom && djState?.current && !djState.paused) || tabMusicOn) && (
                    <span className="absolute -top-1 -right-1.5 w-2 h-2 rounded-full bg-[#ff6a00] animate-pulse" />
                  )}
                </span>
              </ControlButton>
              <AnimatePresence>
                {djPanel && (
                  <DjPanel onClose={() => setDjPanel(false)} notify={notify} />
                )}
              </AnimatePresence>
            </div>

            {/* Áudio rápido: dispositivo de saída + volume geral */}
            <div className="relative">
              <ControlButton
                onClick={() => setAudioPopover(v => !v)}
                active={audioPopover}
                title="Áudio da chamada"
              >
                <Volume2 className="w-5 h-5" />
              </ControlButton>
              <AnimatePresence>
                {audioPopover && (
                  <QuickAudioPopover onClose={() => setAudioPopover(false)} />
                )}
              </AnimatePresence>
            </div>

            <ControlButton
              onClick={toggleCam}
              active={localCamEnabled}
              title={localCamEnabled ? 'Desativar câmera' : 'Ativar câmera'}
            >
              {localCamEnabled ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
            </ControlButton>

            {(canShareScreen || localScreenSharing) && (
            <div className="relative">
            {menuLive && !localScreenSharing && createPortal(
              <>
                <div className="fixed inset-0 z-[90]" onClick={() => setMenuLive(null)} />
                <div role="menu" aria-label="Qualidade da live"
                  className="fixed z-[91] w-[270px] -translate-x-1/2 rounded-2xl border border-[var(--th-line-2)] bg-[#140f1e] p-2.5 shadow-[0_18px_50px_rgba(0,0,0,0.6)]"
                  style={{ left: menuLive.x, bottom: menuLive.base }}>
                  <p className="px-1 pb-1 text-[11px] font-black uppercase tracking-[1.5px] text-[#ffb070]">Qualidade da live</p>
                  {(['gratis', 'mais', 'pro'] as const).map(pl => (
                    <div key={pl} className="mt-1.5">
                      <p className="px-1 pb-1 text-[10px] font-black text-[#8d82a0]">{pl === 'gratis' ? 'Grátis' : pl === 'mais' ? 'Nexus+' : 'Nexus Pro'}</p>
                      <div className="grid grid-cols-2 gap-1.5">
                        {LIVE_OPCOES.filter(o => o.plano === pl).map(o => {
                          const ok = podeUsarLive(planoLive, o), atual = o.id === opcaoLiveAtual.id;
                          return (
                            <button key={o.id} role="menuitem" disabled={!ok}
                              onClick={() => { try { localStorage.setItem('nx-live-qualidade', o.id); } catch {} setOpcaoLive(o.id); setMenuLive(null); handleScreenShare(o.id); }}
                              className={cn('h-12 rounded-xl border text-left px-2.5 flex flex-col justify-center transition-colors',
                                !ok ? 'border-white/5 bg-black/20 text-[#5d5370] cursor-not-allowed'
                                  : atual ? 'border-[#ff8a3d] bg-[#2a1830] text-white' : 'border-white/10 bg-white/5 text-[#e6dff0] hover:border-[#7842a0] hover:bg-[#21152c]')}>
                              <b className="text-sm leading-none flex items-center gap-1">{o.height}p {!ok && <Cadeado className="w-3 h-3" />}</b>
                              <span className="text-[11px] mt-1 opacity-80">{o.frameRate} fps</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                  <p className="mt-2 px-1 text-[10px] leading-snug text-[#8d82a0]">A live fica travada no FPS escolhido. 1080p 60fps pede um PC e uma internet bons.</p>
                  {planoLive !== 'pro' && (
                    <Link href="/app/planos" className="mt-1.5 block text-center text-[11px] font-black text-[#c9a6ff] hover:text-white">Liberar mais qualidade nos planos</Link>
                  )}
                </div>
              </>,
              // Em tela cheia só o elemento em tela cheia aparece
              document.fullscreenElement ?? document.body,
            )}
            <button
              ref={botaoLiveRef}
              onClick={() => {
                if (localScreenSharing) { handleScreenShare(); return; }
                if (menuLive) { setMenuLive(null); return; }
                const r = botaoLiveRef.current!.getBoundingClientRect();
                // Centraliza no botão sem passar da borda da tela (145 = metade do menu + folga)
                const x = Math.min(window.innerWidth - 145, Math.max(145, r.left + r.width / 2));
                setMenuLive({ x, base: window.innerHeight - r.top + 10 });
              }}
              aria-haspopup={!localScreenSharing ? 'menu' : undefined}
              title={localScreenSharing ? 'Parar compartilhamento' : 'Compartilhar tela'}
              className={cn(
                'nx-plastico h-12 px-4 rounded-[15px] border text-xs font-extrabold flex items-center gap-2 transition-all',
                'hover:-translate-y-0.5 active:scale-95',
                localScreenSharing
                  ? 'nx-plastico-ativo'
                  : 'bg-[var(--th-panel-2)] text-[#d1c6da] border-[var(--th-line-2)] hover:border-[#7842a0] hover:bg-[#21152c]',
              )}
            >
              <Monitor className="w-[17px] h-[17px]" />
              <span className="hidden md:inline">{localScreenSharing ? 'Parar tela' : 'Compartilhar tela'}</span>
              {!localScreenSharing && <span className="hidden md:inline text-[10px] font-black text-[#ffb070]">{opcaoLiveAtual.height}p{opcaoLiveAtual.frameRate}</span>}
            </button>
            </div>
            )}


            {/* Dica: jogos em "Tela cheia" exclusiva não aparecem na lista de janelas */}
            {canShareScreen && !localScreenSharing && (
              <div className="relative group/dica hidden md:block">
                <button
                  type="button"
                  aria-label="Dica sobre compartilhar jogos"
                  className="w-7 h-12 flex items-center justify-center text-[#8a7f98] hover:text-white transition-colors cursor-help"
                >
                  <HelpCircle className="w-4 h-4" />
                </button>
                <div className="absolute bottom-14 left-1/2 -translate-x-1/2 w-72 rounded-xl border border-[var(--th-line-2)]
                                bg-[#14101a] p-3 text-left shadow-2xl opacity-0 pointer-events-none
                                group-hover/dica:opacity-100 transition-opacity z-50">
                  <b className="block text-white text-xs mb-1">🎮 Seu jogo não aparece na lista?</b>
                  <p className="text-[#b3a8bf] text-[11px] leading-relaxed">
                    Jogos em <b className="text-white">"Tela cheia"</b> não aparecem como janela. Nas opções de
                    vídeo do jogo, troque para <b className="text-orange">"Tela cheia sem bordas"</b> (borderless)
                    — ou compartilhe a <b className="text-white">tela inteira</b>.
                  </p>
                </div>
              </div>
            )}

            <button
              onClick={handleLeave}
              title="Sair da chamada"
              aria-label="Sair da chamada"
              className="nx-plastico nx-plastico-perigo hidden sm:flex w-[66px] h-12 rounded-[15px] border text-white
                         items-center justify-center transition-all hover:-translate-y-0.5 active:scale-95 ml-2"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
           </div>
           </div>
            {/* Celular: desligar SEMPRE visível, fora da área que rola */}
            <button
              onClick={handleLeave}
              title="Sair da chamada"
              aria-label="Sair da chamada"
              className="nx-plastico nx-plastico-perigo sm:hidden shrink-0 w-[56px] h-11 rounded-[14px] border text-white
                         flex items-center justify-center transition-all active:scale-95"
            >
              <PhoneOff className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Fundo escurecido atrás do painel (só mobile) */}
        {panelOpen && (
          <div className="lg:hidden fixed inset-0 bg-black/60 z-40" onClick={() => setPanelOpen(false)} />
        )}

        {/* Painel lateral: fixo no desktop, gaveta pela direita no celular.
            Em tela cheia ele some — o vídeo ocupa o monitor inteiro. */}
        {!isFullscreen && (
        <aside className={cn(
          'flex-col border-l border-[var(--th-line-2)] bg-[var(--th-side)] shrink-0',
          'lg:flex lg:static lg:w-[280px] lg:z-auto lg:shadow-none',
          panelOpen
            ? 'flex fixed inset-y-0 right-0 z-50 w-[min(340px,88vw)] shadow-2xl nx-safe-top nx-safe-bottom'
            : 'hidden',
        )}>
          <DockArea eixo="x" className="h-[60px] lg:h-[70px] flex items-end px-2 border-b border-[var(--th-line-2)] shrink-0">
            <button
              onClick={() => setSideTab('people')}
              className={cn(
                'h-[45px] flex-auto px-1 font-extrabold text-[13px] whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors',
                sideTab === 'people' ? 'text-white border-b-2 border-orange' : 'text-[#81758d] hover:text-white',
              )}
            >
              <DockItem className="flex items-center gap-1" escala={1.1} y={-3} x={1}>
                <Users className="w-3.5 h-3.5" /> Pessoas · {participantsList.length}
              </DockItem>
            </button>
            <button
              onClick={() => { setSideTab('chat'); setChatUnread(0); }}
              className={cn(
                'relative h-[45px] flex-auto px-1 font-extrabold text-[13px] whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors',
                sideTab === 'chat' ? 'text-white border-b-2 border-orange' : 'text-[#81758d] hover:text-white',
              )}
            >
              <DockItem className="flex items-center gap-1" escala={1.1} y={-3} x={1}>
                <MessageCircle className="w-3.5 h-3.5" /> Chat
              </DockItem>
              {chatUnread > 0 && sideTab !== 'chat' && (
                <span className="absolute top-1 right-1 min-w-[16px] h-4 px-1 rounded-full bg-orange text-white
                                 text-[9px] font-black grid place-items-center">
                  {chatUnread > 9 ? '9+' : chatUnread}
                </span>
              )}
            </button>
            <button
              onClick={() => setSideTab('audio')}
              className={cn(
                'h-[45px] flex-auto px-1 font-extrabold text-[13px] whitespace-nowrap flex items-center justify-center gap-1.5 transition-colors',
                sideTab === 'audio' ? 'text-white border-b-2 border-orange' : 'text-[#81758d] hover:text-white',
              )}
            >
              <DockItem className="flex items-center gap-1" escala={1.1} y={-3} x={1}>
                <Sliders className="w-3.5 h-3.5" /> Áudio
              </DockItem>
            </button>
            <button
              onClick={() => setSideTab('placar')}
              title="Placar e conquistas"
              aria-label="Placar e conquistas"
              className={cn(
                'h-[45px] w-10 shrink-0 flex items-center justify-center transition-colors',
                sideTab === 'placar' ? 'text-white border-b-2 border-orange' : 'text-[#81758d] hover:text-white',
              )}
            >
              <DockItem escala={1.15} y={-3} x={1}>
                <Trophy className="w-4 h-4" />
              </DockItem>
            </button>
            {/* Fechar a gaveta (celular) */}
            <button
              onClick={() => setPanelOpen(false)}
              aria-label="Fechar painel"
              title="Fechar painel"
              className="lg:hidden h-[45px] w-10 shrink-0 grid place-items-center text-[#a99cb8] hover:text-white"
            >
              <X className="w-5 h-5" />
            </button>
          </DockArea>

          {sideTab === 'people' ? (
            <div className="flex-1 overflow-y-auto p-4 flex flex-col">
              <h3 className="text-[11px] text-[#786e83] uppercase tracking-[1.2px] font-bold mb-3">
                Na chamada agora
              </h3>
              <DockArea eixo="y">
              {(() => {
              const renderRow = (p: any) => {
                const [c1, c2] = gradientFor(p.identity);
                const isMe = p.participant instanceof LocalParticipant;
                const expanded = expandedMember === p.identity;
                const role = membersMeta[p.identity]?.role;
                const serverMuted = membersMeta[p.identity]?.mutedBy;
                const topRole = (membersMeta[p.identity]?.roles || [])[0];
                return (
                  <div key={p.identity} className={cn('rounded-xl transition-colors', expanded && 'bg-[var(--th-panel-2)] border border-[var(--th-line-2)]')}>
                    <DockItem x={5} y={-1} alcance={80}>
                    <button
                      onClick={() => setExpandedMember(expanded ? null : p.identity)}
                      className="relative isolate w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-[var(--th-panel-2)] text-left"
                    >
                      <PlacaIdentidade id={membersMeta[p.identity]?.identidade} />
                      <DockItem className="shrink-0" escala={1.18} alcance={70}>
                      <span className="relative block w-9 h-9">
                      <Moldura id={membersMeta[p.identity]?.moldura} espessura={2} />
                      {membersMeta[p.identity]?.avatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={membersMeta[p.identity]!.avatarUrl!}
                          alt=""
                          draggable={false}
                          className="w-9 h-9 rounded-full object-cover select-none shrink-0"
                        />
                      ) : (
                        <div
                          className="w-9 h-9 rounded-full grid place-items-center font-black text-[11px] text-white shrink-0"
                          style={{ background: `linear-gradient(145deg, ${c1}, ${c2})` }}
                        >
                          {getInitials(p.participant.name || p.identity)}
                        </div>
                      )}
                      </span>
                      </DockItem>
                      <div className="min-w-0 flex-1">
                        <b
                          className="block text-xs truncate"
                          style={{ color: topRole && topRole.color !== '#99aab5' ? topRole.color : '#fff' }}
                        >
                          {p.participant.name || p.identity}{isMe ? ' (você)' : ''}
                          {role && role !== 'MEMBER' && (
                            <span className="ml-1.5 text-[9px] font-extrabold text-[#d3a8ef]">
                              {role === 'OWNER' ? '👑' : role === 'ADMIN' ? '🛡️' : '⚖️'}
                            </span>
                          )}
                          {p.screenSharing && <span className="ml-1.5 align-middle"><LiveBadge small /></span>}
                          {focusModeUsers.has(p.identity) && <span className="ml-1.5"><FocusBadge small /></span>}
                          {!p.micEnabled && <MicOff3D className="w-4 h-4 ml-1.5 align-middle" aria-label="Microfone mutado" />}
                          {deafenedUsers.has(p.identity) && <HeadphoneOff className="w-4 h-4 ml-1 align-middle" aria-label="Fone mutado" />}
                        </b>
                        <small className={cn('text-[10px]', serverMuted ? 'text-destructive' : 'text-[#92879f]')}>
                          {serverMuted ? 'Silenciado no servidor'
                            : p.isSpeaking ? 'Falando...'
                            : p.micEnabled ? 'Conectado' : 'Microfone desligado'}
                        </small>
                      </div>
                      <span className={cn(
                        'w-[7px] h-[7px] rounded-full shrink-0',
                        p.isSpeaking ? 'bg-success shadow-[0_0_8px_#42e6a4]' : p.micEnabled ? 'bg-success/60' : 'bg-[#5c5468]',
                      )} />
                      <ChevronDown className={cn('w-3.5 h-3.5 text-[#8a8095] shrink-0 transition-transform', expanded && 'rotate-180')} />
                    </button>
                    </DockItem>

                    {/* Ações do participante */}
                    <AnimatePresence>
                      {expanded && (
                        <motion.div
                          initial={{ opacity: 0, height: 0 }}
                          animate={{ opacity: 1, height: 'auto' }}
                          exit={{ opacity: 0, height: 0 }}
                          className="overflow-hidden"
                        >
                          <div className="px-2.5 pb-2.5 pt-1 space-y-1">
                            {!isMe && (
                              <>
                                <MenuAction
                                  icon={<MessageSquare className="w-3.5 h-3.5" />}
                                  label="Enviar mensagem"
                                  onClick={() => router.push(`/app/dms/${p.identity}`)}
                                />
                                {/* Volume individual */}
                                <div className="px-2 py-1.5">
                                  <div className="flex items-center justify-between mb-1">
                                    <small className="text-[10px] text-[#92879f] font-bold uppercase tracking-wider">Volume do usuário</small>
                                    <span className="text-[10px] text-white font-black tabular-nums">
                                      {p.isMutedLocally ? 0 : Math.min(100, p.localVolume ?? 100)}%
                                    </span>
                                  </div>
                                  <input
                                    type="range" min={0} max={100}
                                    value={p.isMutedLocally ? 0 : Math.min(100, p.localVolume ?? 100)}
                                    disabled={p.isMutedLocally}
                                    onChange={(e) => useVoiceStore.getState().setParticipantVolume(p.identity, Number(e.target.value))}
                                    className="nx-range"
                                    style={{ ['--fill' as any]: `${p.isMutedLocally ? 0 : Math.min(100, p.localVolume ?? 100)}%` }}
                                  />
                                </div>
                                {!volumeTravado && <MenuAction
                                  icon={p.isMutedLocally ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
                                  label={p.isMutedLocally ? 'Reativar áudio para mim' : 'Silenciar para mim'}
                                  onClick={() => useVoiceStore.getState().toggleMuteLocally(p.identity)}
                                />}
                                <MenuAction
                                  icon={<ShieldOff className="w-3.5 h-3.5" />}
                                  label="Bloquear usuário"
                                  danger
                                  onClick={async () => {
                                    try {
                                      await api.post(`/moderation/block/${p.identity}`);
                                      notify('Usuário bloqueado — gerencie em Privacidade & Segurança');
                                    } catch {
                                      notify('Não foi possível bloquear');
                                    }
                                  }}
                                />
                              </>
                            )}

                            {canModerateTarget(p.identity) && (
                              <>
                                <div className="border-t border-[var(--th-line-2)] my-1.5" />
                                <p className="px-2 text-[9px] text-[#786e83] font-extrabold uppercase tracking-wider">Moderação</p>
                                <MenuAction
                                  icon={serverMuted ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
                                  label={serverMuted ? 'Liberar microfone no servidor' : 'Silenciar no servidor'}
                                  danger={!serverMuted}
                                  onClick={() => modMute(p.identity, !serverMuted)}
                                />
                                <MenuAction
                                  icon={<PhoneMissed className="w-3.5 h-3.5" />}
                                  label="Desconectar da sala"
                                  danger
                                  onClick={() => modVoiceKick(p.identity)}
                                />
                                <MenuAction
                                  icon={<UserX className="w-3.5 h-3.5" />}
                                  label="Expulsar do servidor"
                                  danger
                                  onClick={() => modKick(p.identity)}
                                />
                                <MenuAction
                                  icon={<Ban className="w-3.5 h-3.5" />}
                                  label="Banir do servidor"
                                  danger
                                  onClick={() => modBan(p.identity)}
                                />
                              </>
                            )}

                            <MenuAction
                              icon={<Copy className="w-3.5 h-3.5" />}
                              label="Copiar ID do usuário"
                              onClick={() => { navigator.clipboard.writeText(p.identity); notify('ID copiado'); }}
                            />
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              };

              // ── Agrupamento por cargo (estilo Discord) ──────────
              // Quem tem um cargo com "Exibir separadamente" (hoist)
              // aparece na seção do cargo mais alto; o resto fica junto.
              const byRole = new Map<string, { role: CustomRole; list: any[] }>();
              const rest: any[] = [];
              participantsList.forEach((p: any) => {
                const hoisted = (membersMeta[p.identity]?.roles || []).find(r => r.hoist);
                if (hoisted) {
                  if (!byRole.has(hoisted.id)) byRole.set(hoisted.id, { role: hoisted, list: [] });
                  byRole.get(hoisted.id)!.list.push(p);
                } else {
                  rest.push(p);
                }
              });
              const groups = Array.from(byRole.values()).sort((a, b) => b.role.position - a.role.position);

              return (
                <>
                  {groups.map(g => (
                    <div key={g.role.id} className="mb-3">
                      <p
                        className="flex items-center gap-1.5 text-[10px] font-extrabold uppercase tracking-[1.2px] mb-1.5 px-1"
                        style={{ color: g.role.color !== '#99aab5' ? g.role.color : '#786e83' }}
                      >
                        <span className="w-2 h-2 rounded-full" style={{ background: corSegura(g.role.color) }} />
                        {g.role.name} — {g.list.length}
                      </p>
                      {g.list.map(renderRow)}
                    </div>
                  ))}
                  {rest.length > 0 && groups.length > 0 && (
                    <p className="text-[10px] text-[#786e83] font-extrabold uppercase tracking-[1.2px] mb-1.5 px-1">
                      Conectados — {rest.length}
                    </p>
                  )}
                  {rest.map(renderRow)}
                </>
              );
              })()}
              </DockArea>

              {canDo('create_invite') && <motion.button
                onClick={handleInvite}
                whileHover={{ y: -3, x: 3 }}
                whileTap={{ scale: 0.97 }}
                transition={{ type: 'spring', stiffness: 400, damping: 15 }}
                className="w-full mt-4 border border-dashed border-[#4d3560] rounded-[13px] p-3 text-[#b99dcf]
                           text-sm text-center bg-[var(--th-panel-2)] hover:border-accent hover:text-white transition-colors
                           flex items-center justify-center gap-2"
              >
                <UserPlus className="w-4 h-4" /> Convidar amigos
              </motion.button>}

              {/* Mascote segurando a logo, preso ao pé do painel, com luz pulsando atrás */}
              <div className="relative mt-auto pt-10 pb-1 flex flex-col items-center pointer-events-none">
                <div
                  className="nx-blob"
                  style={{ width: 200, height: 200, left: '50%', top: '55%', transform: 'translate(-50%,-50%)', background: 'rgba(122,44,255,0.38)' }}
                />
                <div
                  className="nx-blob"
                  style={{ width: 130, height: 130, left: '32%', top: '75%', transform: 'translate(-50%,-50%)', background: 'rgba(255,106,0,0.25)', animationDelay: '2.2s' }}
                />
                <Relogio className="relative mb-3" />
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src="/mascote-call.webp"
                  aria-hidden
                  alt=""
                  draggable={false}
                  className="relative h-[190px] w-auto select-none"
                  style={{ filter: 'drop-shadow(0 12px 30px rgba(122,44,255,0.45))' }}
                />
              </div>
            </div>
          ) : sideTab === 'chat' ? (
            <div className="flex-1 flex flex-col min-h-0">
              <div className="flex-1 overflow-y-auto p-3 space-y-2">
                {chatMessages.length === 0 && (
                  <p className="text-[#786e83] text-xs text-center py-8">
                    Converse por texto sem sair da chamada.
                    <br />As mensagens somem quando a sala esvazia.
                  </p>
                )}
                {chatMessages.map((m, i) => {
                  const mine = m.userId === user?.id;
                  const [c1, c2] = gradientFor(m.userId);
                  const prevSame = i > 0 && chatMessages[i - 1].userId === m.userId;
                  return (
                    <div key={`${m.ts}-${i}`} className={cn('flex gap-2', prevSame && '-mt-1')}>
                      {!prevSame ? (
                        membersMeta[m.userId]?.avatarUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={membersMeta[m.userId]!.avatarUrl!}
                            alt=""
                            draggable={false}
                            className="w-7 h-7 rounded-lg object-cover select-none shrink-0 mt-0.5"
                          />
                        ) : (
                          <div
                            className="w-7 h-7 rounded-lg grid place-items-center font-black text-[9px] text-white shrink-0 mt-0.5"
                            style={{ background: `linear-gradient(145deg, ${c1}, ${c2})` }}
                          >
                            {getInitials(chatNameFor(m.userId))}
                          </div>
                        )
                      ) : (
                        <div className="w-7 shrink-0" />
                      )}
                      <div className="min-w-0">
                        {!prevSame && (
                          <b className={cn('block text-[11px]', mine ? 'text-orange' : 'text-[#d3a8ef]')}>
                            {chatNameFor(m.userId)}
                          </b>
                        )}
                        <p className="text-[#d2cadb] text-xs leading-relaxed break-words bg-[var(--th-panel-2)]
                                      rounded-lg px-2.5 py-1.5 inline-block max-w-full">
                          {m.content}
                        </p>
                      </div>
                    </div>
                  );
                })}
                <div ref={chatEndRef} />
              </div>

              <div className="p-3 border-t border-[var(--th-line-2)] shrink-0">
                <div className="flex items-center gap-2 bg-[var(--th-panel-2)] border border-[var(--th-line-2)]
                                rounded-xl px-3 py-2 focus-within:border-accent transition-colors">
                  <input
                    value={chatInput}
                    onChange={(e) => setChatInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') sendChat(); }}
                    placeholder="Mensagem para a sala..."
                    maxLength={1000}
                    className="flex-1 bg-transparent text-white text-xs focus:outline-none placeholder:text-[#786e83]"
                  />
                  <button
                    onClick={sendChat}
                    disabled={!chatInput.trim()}
                    className={cn(
                      'w-7 h-7 rounded-lg grid place-items-center transition-all active:scale-95 shrink-0',
                      chatInput.trim()
                        ? 'nx-btn bg-gradient-to-br from-orange to-accent text-white'
                        : 'text-[#786e83]',
                    )}
                  >
                    <Send className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : sideTab === 'placar' ? (
            <PainelPlacar serverId={serverId} />
          ) : (
            <VoiceAudioPanel membersMeta={membersMeta} />
          )}
        </aside>
        )}
      </div>

      {/* Toast */}
      <AnimatePresence>
        {toast && (
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 24 }}
            className="fixed inset-x-0 mx-auto w-fit max-w-[calc(100vw-24px)] text-center bottom-[84px] sm:bottom-[100px] z-50 px-4 py-2.5 rounded-xl
                       bg-[#1a1024] border border-[#6f36a1] text-white text-sm shadow-2xl"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

// ── Popover de áudio rápido (dispositivo de saída + volume geral) ─
function QuickAudioPopover({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const ms = useMediaStore();
  const { switchAudioOutput, applyOutputVolume, isDeafened, toggleDeafen } = useVoiceStore();
  const [speakers, setSpeakers] = useState<{ deviceId: string; label: string }[]>([]);

  useEffect(() => {
    navigator.mediaDevices?.enumerateDevices?.()
      .then(devices => {
        setSpeakers(
          devices
            .filter(d => d.kind === 'audiooutput' && d.deviceId && d.deviceId !== 'default')
            .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Saída ${i + 1}` })),
        );
      })
      .catch(() => {});
  }, []);

  return (
    <>
      {/* clique fora fecha */}
      <div className="fixed inset-0 z-40" onClick={onClose} />
      <motion.div
        initial={{ opacity: 0, y: 8, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.15 }}
        className="fixed bottom-[80px] sm:bottom-[100px] inset-x-0 mx-auto z-50 w-[min(280px,calc(100vw-24px))]
                   bg-[var(--th-panel-2)] border border-[var(--th-line-2)] rounded-2xl shadow-2xl p-4"
      >
        {/* Dispositivo de saída */}
        <label className="block">
          <b className="block text-white text-sm mb-0.5">Dispositivo de saída</b>
          <div className="flex items-center gap-1 text-[#92879f]">
            <select
              value={ms.audioOutputId}
              onChange={(e) => switchAudioOutput(e.target.value)}
              className="flex-1 bg-transparent text-xs focus:outline-none cursor-pointer py-1
                         [&>option]:bg-[var(--th-panel-2)] text-[#b8b0cc]"
            >
              <option value="">Padrão do sistema</option>
              {speakers.map(s => (
                <option key={s.deviceId} value={s.deviceId}>{s.label}</option>
              ))}
            </select>
            <ChevronRight className="w-3.5 h-3.5 shrink-0" />
          </div>
        </label>

        <div className="h-px bg-[var(--th-line-2)] my-3" />

        {/* Volume de saída */}
        <div>
          <div className="flex items-center justify-between mb-2">
            <b className="text-white text-sm">Volume de saída</b>
            <span className="text-[10px] font-black tabular-nums px-1.5 py-0.5 rounded-full text-white
                             bg-gradient-to-r from-orange to-accent">
              {isDeafened ? 0 : ms.outputVolume}%
            </span>
          </div>
          <input
            type="range" min={0} max={100}
            value={isDeafened ? 0 : ms.outputVolume}
            disabled={isDeafened}
            onChange={(e) => { ms.setOutputVolume(Math.max(useVoiceStore.getState().volumeTravado ? 10 : 0, Number(e.target.value))); applyOutputVolume(); }}
            className="nx-range"
            style={{ ['--fill' as any]: `${isDeafened ? 0 : ms.outputVolume}%` }}
          />
        </div>

        {/* Silenciar tudo */}
        <button
          onClick={toggleDeafen}
          className={cn(
            'w-full mt-3 flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold transition-colors',
            isDeafened
              ? 'bg-destructive/15 text-destructive'
              : 'text-[#cfc6dd] hover:bg-[#21152c] hover:text-white',
          )}
        >
          {isDeafened ? <VolumeX className="w-4 h-4" /> : <Headphones className="w-4 h-4" />}
          {isDeafened ? 'Reativar áudio da chamada' : 'Silenciar toda a chamada'}
        </button>

        {/* Retorno: ouvir a própria voz no fone */}
        <div className="mt-1 flex items-center gap-2.5 px-2.5 py-2">
          <span className="min-w-0 flex-1">
            <b className="block text-white text-xs">Ouvir minha voz</b>
            <small className="block text-[10px] text-[#92879f] leading-snug">Retorno no fone, para não gritar</small>
          </span>
          <Interruptor ligado={ms.retorno} onChange={ms.setRetorno} tamanho="sm" rotulo="Ouvir minha voz (retorno)" />
        </div>

        <div className="h-px bg-[var(--th-line-2)] my-3" />

        {/* Configurações completas */}
        <button
          onClick={() => router.push('/app/me/settings?section=voice')}
          className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-xl text-xs font-bold
                     text-[#cfc6dd] hover:bg-[#21152c] hover:text-white transition-colors"
        >
          <Settings className="w-4 h-4" /> Configurações de voz
        </button>
      </motion.div>
    </>
  );
}

// ── Item de ação no menu do participante ─────────────────────────
function MenuAction({
  icon, label, onClick, danger,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-xs font-medium text-left transition-colors',
        danger
          ? 'text-[#ff8598] hover:bg-destructive/15 hover:text-destructive'
          : 'text-[#cfc6dd] hover:bg-[#21152c] hover:text-white',
      )}
    >
      {icon} {label}
    </button>
  );
}

// ── Timer da chamada ──────────────────────────────────────────────
function CallTimer({ connected }: { connected: boolean }) {
  const [seconds, setSeconds] = useState(0);

  useEffect(() => {
    if (!connected) { setSeconds(0); return; }
    const t = setInterval(() => setSeconds(s => s + 1), 1000);
    return () => clearInterval(t);
  }, [connected]);

  const h = String(Math.floor(seconds / 3600)).padStart(2, '0');
  const m = String(Math.floor((seconds % 3600) / 60)).padStart(2, '0');
  const s = String(seconds % 60).padStart(2, '0');

  return (
    <span className="ml-2.5 px-2.5 py-1.5 text-[#b4a7c0] bg-[var(--th-panel-2)] rounded-full text-[11px] tabular-nums">
      {h}:{m}:{s}
    </span>
  );
}

// ── Painel de áudio: volume e mute local por participante ────────
function VoiceAudioPanel({ membersMeta }: { membersMeta: Record<string, MetaMembro> }) {
  const { participants, room, setParticipantVolume, toggleMuteLocally, volumeTravado } = useVoiceStore();
  const localIdentity = room?.localParticipant.identity;
  const remotes = Array.from(participants.values()).filter(p => p.identity !== localIdentity);

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-3">
      <h3 className="text-[11px] text-[#786e83] uppercase tracking-[1.2px] font-bold mb-1">
        Áudio dos participantes
      </h3>

      {remotes.length === 0 && (
        <p className="text-[#92879f] text-xs text-center py-6">
          Ninguém mais na chamada ainda.
        </p>
      )}

      {remotes.map((p: any) => {
        const [c1, c2] = gradientFor(p.identity);
        return (
          <div key={p.identity} className="bg-[var(--th-panel)] border border-[var(--th-line)] rounded-xl p-3">
            <div className="flex items-center gap-2 mb-2">
              <span className="relative w-8 h-8 shrink-0">
                <Moldura id={membersMeta[p.identity]?.moldura} espessura={2} />
                {membersMeta[p.identity]?.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={membersMeta[p.identity]!.avatarUrl!} alt="" draggable={false} className="w-8 h-8 rounded-full object-cover select-none" />
                ) : (
                  <div className="w-8 h-8 rounded-full grid place-items-center font-black text-[10px] text-white"
                    style={{ background: `linear-gradient(145deg, ${c1}, ${c2})` }}>
                    {getInitials(p.participant.name || p.identity)}
                  </div>
                )}
              </span>
              <span className="text-white text-sm font-medium truncate flex-1">
                {p.participant.name || p.identity}
              </span>
              {!(volumeTravado && p.identity !== DJ_IDENTITY) && <button
                onClick={() => toggleMuteLocally(p.identity)}
                title={p.isMutedLocally ? 'Reativar áudio para mim' : 'Silenciar para mim'}
                className={cn(
                  'w-7 h-7 rounded-md flex items-center justify-center transition-colors',
                  p.isMutedLocally
                    ? 'bg-destructive/10 text-destructive hover:bg-destructive hover:text-white'
                    : 'text-muted hover:text-white hover:bg-[#21152c]',
                )}
              >
                {p.isMutedLocally ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="range"
                min={0}
                max={100}
                value={p.isMutedLocally ? 0 : Math.min(100, p.localVolume ?? 100)}
                disabled={p.isMutedLocally}
                onChange={(e) => setParticipantVolume(p.identity, Number(e.target.value))}
                className="flex-1 accent-[#7a2cff] disabled:opacity-40"
              />
              <span className="text-muted text-xs w-10 text-right tabular-nums">
                {p.isMutedLocally ? '0' : Math.min(100, p.localVolume ?? 100)}%
              </span>
            </div>
          </div>
        );
      })}
    </div>
  );
}

// ── Selo do modo reunião (triângulo azul: ouvindo só a live) ─────
function FocusBadge({ small }: { small?: boolean }) {
  return (
    <span
      title="Em modo reunião: ouvindo só o áudio da live"
      className="inline-block align-middle"
      style={{
        width: small ? 8 : 10,
        height: small ? 8 : 10,
        clipPath: 'polygon(50% 0%, 100% 100%, 0% 100%)',
        background: '#3b9dff',
        filter: 'drop-shadow(0 0 6px #3b9dffaa)',
      }}
    />
  );
}

// ── Selo LIVE (transmitindo a tela) ──────────────────────────────
function LiveBadge({ small, tiny }: { small?: boolean; tiny?: boolean }) {
  return (
    <span className={cn(
      'inline-flex items-center font-black uppercase tracking-wide text-white bg-[#ed4245] rounded',
      'shadow-[0_0_10px_#ed424588]',
      tiny ? 'text-[7px] px-1 py-0' : small ? 'text-[8px] px-1 py-[1px]' : 'text-[10px] px-1.5 py-0.5',
    )}>
      Live
    </span>
  );
}

// ── Renderizador de vídeo bruto (sem @livekit/components-react) ──
function VideoTrackRenderer({
  participant,
  source,
  className,
}: {
  participant: Participant;
  source: Track.Source;
  className?: string;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);

  const pub = Array.from(participant.trackPublications.values()).find(
    p => p.source === source && p.track,
  );
  const track = pub?.track ?? null;

  useEffect(() => {
    const el = videoRef.current;
    if (!track || !el) return;

    track.attach(el);
    return () => {
      track.detach(el);
    };
  }, [track]);

  if (!track) return null;

  return (
    <video
      ref={videoRef}
      autoPlay
      playsInline
      muted // vídeo é sempre mudo; áudio é tratado pelo AudioRenderer
      className={className}
    />
  );
}

function tileAspect(count: number): string {
  if (count <= 1) return 'aspect-video';
  if (count === 2) return 'aspect-[4/3] sm:aspect-[4/5] lg:aspect-[1/1]';
  if (count === 3) return 'aspect-[4/3] sm:aspect-[4/5]';
  if (count === 4) return 'aspect-video';
  return 'aspect-[4/3]';
}

// ── Tile de participante ──────────────────────────────────────────
// memo: com a lista de participantes reaproveitando quem não mudou, só o
// quadro de quem começou/parou de falar é redesenhado
const ParticipantTile = memo(function ParticipantTile({ voiceParticipant, avatarUrl, inFocusMode, isDeafenedUser, moldura, icone, placa, corNome }: {
  voiceParticipant: any; avatarUrl?: string | null; inFocusMode?: boolean; isDeafenedUser?: boolean;
  moldura?: string | null; icone?: string | null; placa?: string | null; corNome?: string | null;
}) {
  const hasCam = voiceParticipant.camEnabled;
  const identity = voiceParticipant.identity;
  const name = voiceParticipant.participant.name || identity;
  const [c1, c2] = gradientFor(identity);
  const glow = glowFor(identity);
  const speaking = voiceParticipant.isSpeaking;
  const djState = useVoiceStore(s => s.djState);
  const localIdentity = useVoiceStore(s => s.room?.localParticipant?.identity);
  const apelido = useApelido(identity);

  // Tile do DJ Nexus (bot de música): ícone de música + faixa tocando
  if (identity === DJ_IDENTITY) {
    const cur = djState?.current;
    const playing = !!cur && !djState?.paused;
    return (
      <motion.div
        initial={{ opacity: 0, scale: 0.96 }}
        animate={{ opacity: 1, scale: 1 }}
        className={cn(
          'relative h-full rounded-[19px] overflow-hidden min-h-[190px] border transition-all duration-300',
          playing ? 'border-[#ff6a00]/70 shadow-[0_0_32px_rgba(255,106,0,0.18)]' : 'border-[var(--th-line-2)]',
        )}
        style={{ background: 'radial-gradient(circle at 50% 38%, rgba(122,44,255,0.25) 0, #14101a 55%, #100c15 100%)' }}
      >
        <div className="absolute inset-0 grid place-content-center text-center px-4">
          {capaSegura(cur?.thumbnail) ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={capaSegura(cur.thumbnail)!} alt="" draggable={false}
                 className={cn('w-[82px] h-[82px] mx-auto rounded-[28px] object-cover select-none shadow-[0_12px_30px_rgba(0,0,0,0.45)]',
                   playing && 'ring-1 ring-[#ff9a4d] ring-offset-4 ring-offset-transparent')} />
          ) : (
            <div className="w-[82px] h-[82px] mx-auto grid place-items-center rounded-[28px] text-white shadow-[0_12px_30px_rgba(0,0,0,0.45)]"
                 style={{ background: 'linear-gradient(145deg, #ff6a00, #7a2cff)' }}>
              <Music className="w-9 h-9" />
            </div>
          )}
          <div className="mt-3 text-[11px] text-[#c9bfd6] max-w-[220px] mx-auto truncate">
            {cur ? cur.title : 'Esperando música...'}
          </div>
          {/* Barras de "tocando" */}
          <div className={cn('h-7 mt-1 flex items-center justify-center gap-[3px] transition-opacity', playing ? 'opacity-100' : 'opacity-20')}>
            {[0, 1, 2, 3, 4, 5, 6].map(i => (
              <span key={i} className="block w-[3px] h-[5px] rounded"
                    style={{ background: 'linear-gradient(#ff6a00, #7a2cff)',
                             animation: playing ? 'nx-voice 0.72s ease-in-out infinite' : 'none',
                             animationDelay: `${[0, 0.12, 0.24, 0.36, 0.24, 0.12, 0][i]}s` }} />
            ))}
          </div>
        </div>
        {playing && (
          <span className="absolute right-3 top-3 px-2.5 py-1 rounded-full bg-[#100b16]/85 border border-[#a0522d]
                           text-[#ffb070] text-[9px] uppercase tracking-wider font-black">
            Tocando
          </span>
        )}
        <div className="absolute left-3 bottom-3 flex items-center gap-2 px-2.5 py-1.5 rounded-[10px]
                        bg-[#09070d]/75 backdrop-blur font-bold text-white text-sm">
          <Music className="w-3 h-3 text-[#ffb070]" />
          <span className="truncate max-w-[140px]">{name}</span>
        </div>
      </motion.div>
    );
  }

  // Está transmitindo música de uma aba? (selo no nome)
  const playingMusic = Array.from(voiceParticipant.participant.trackPublications.values())
    .some((pub: any) => pub.trackName === MUSIC_TRACK_NAME);
  const micOff = !voiceParticipant.micEnabled;
  const souEu = localIdentity === identity;

  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.85, y: 10 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      transition={{ type: 'spring', stiffness: 260, damping: 20 }}
      className={cn(
        'group/quadro relative h-full rounded-[19px] overflow-hidden min-h-[190px] border transition-all duration-300',
        speaking
          ? 'border-[#ff8a3d]/70 shadow-[0_0_32px_rgba(122,44,255,0.25)]'
          : 'border-[var(--th-line-2)]',
      )}
      style={{ background: `radial-gradient(circle at 50% 38%, ${glow} 0, #14101a 53%, #100c15 100%)` }}
    >
      {hasCam ? (
        <VideoTrackRenderer
          participant={voiceParticipant.participant}
          source={Track.Source.Camera}
          className="absolute inset-0 w-full h-full object-cover"
        />
      ) : (
        <>
          {/* Fundo: a própria foto (ou as cores da pessoa) bem desfocada */}
          <div
            aria-hidden
            className="nx-desfoque absolute -inset-6 bg-cover bg-center scale-110"
            style={avatarUrl
              ? { backgroundImage: `url(${avatarUrl})`, filter: 'blur(26px) saturate(1.35) brightness(0.5)' }
              : { background: `linear-gradient(145deg, ${c1}, ${c2})`, filter: 'blur(40px) brightness(0.45)' }}
          />
          <div aria-hidden className="absolute inset-0 bg-gradient-to-b from-transparent via-transparent to-[#05030a]/85" />

          <div className="absolute inset-0 grid place-content-center">
            {/* Anel: gradiente laranja→roxo pulsando quando fala */}
            <div
              className={cn(
                'relative isolate rounded-full p-[4px] transition-all duration-300',
                speaking ? 'bg-gradient-to-br from-[#ff6a00] to-[#7a2cff]' : 'bg-white/10',
              )}
              style={speaking ? { animation: 'nx-fala 1.1s ease-out infinite' } : undefined}
            >
              <span className="absolute inset-0 -z-10"><AnelDeVoz participant={voiceParticipant.participant} ativo={speaking && !micOff} /></span>
              <Moldura id={moldura} espessura={5} />
              {avatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={avatarUrl}
                  alt=""
                  draggable={false}
                  className="w-[clamp(84px,9vw,120px)] h-[clamp(84px,9vw,120px)] rounded-full object-cover select-none border-[3px] border-[#0a0713] bg-[#1d1428]"
                />
              ) : (
                <div
                  className="w-[clamp(84px,9vw,120px)] h-[clamp(84px,9vw,120px)] rounded-full grid place-items-center text-[clamp(26px,3vw,38px)] font-black text-white border-[3px] border-[#0a0713]"
                  style={{ background: `linear-gradient(145deg, ${c1}, ${c2})` }}
                >
                  {getInitials(name)}
                </div>
              )}
            </div>
          </div>
        </>
      )}

      <VoosDoQuadro identity={identity} />
      <ZoeirasDoQuadro identity={identity} />
      {!souEu && <BotaoPiscar identity={identity} nome={name} />}
      {!souEu && <BotaoZoeira identity={identity} nome={name} />}
      {souEu && <BotaoEscudo />}

      {/* Canto superior: barrinhas de quem fala / selo de microfone desligado */}
      {speaking && !micOff && (
        <span aria-label="Falando" className="absolute right-3 top-3 flex items-end gap-[2px] h-[14px]">
          {[0, 0.15, 0.3, 0.45].map(d => (
            <i key={d} className="block w-[3px] rounded-sm bg-[#ffb070]"
               style={{ height: 3, animation: 'nx-eq 0.9s ease-in-out infinite', animationDelay: `${d}s` }} />
          ))}
        </span>
      )}
      {micOff && (
        <span title="Microfone desligado"
              className="absolute right-3 top-3 w-8 h-8 rounded-[10px] bg-black/45 backdrop-blur border border-white/10 grid place-items-center">
          <MicOff3D className="w-5 h-5" />
        </span>
      )}

      {/* Nameplate */}
      <div className="absolute left-3 bottom-3 flex items-center gap-2 px-2.5 py-1.5 rounded-[10px]
                      bg-[#09070d]/70 backdrop-blur font-bold text-white text-sm max-w-[calc(100%-56px)]">
        <NomeComItens nome={apelido ? `🏷️ ${apelido}` : name} icone={icone} placa={placa} corNome={apelido ? null : corNome} className="max-w-[180px]" />
        {speaking && <span className="text-[11px] font-semibold text-[#ffb070] shrink-0">falando</span>}
        {playingMusic && (
          <span className="flex items-center gap-1 text-[11px] font-semibold text-[#c9a6ff] shrink-0">
            <Music className="w-3 h-3" /> música
          </span>
        )}
        {inFocusMode && <FocusBadge small />}
        {isDeafenedUser && <HeadphoneOff className="w-5 h-5" aria-label="Fone mutado" />}
        {voiceParticipant.screenSharing && (
          <span className="flex items-center gap-1">
            <Monitor className="w-3 h-3 text-[#c887ff]" />
            <LiveBadge tiny />
          </span>
        )}
      </div>

      {/* Qualidade de rede */}
      <span className="absolute right-3.5 bottom-3.5">
        <ConnectionQualityBars quality={voiceParticipant.connectionQuality} />
      </span>
    </motion.div>
  );
});

function ConnectionQualityBars({ quality }: { quality: ConnectionQuality }) {
  const color = {
    [ConnectionQuality.Excellent]: '#4ce0a2',
    [ConnectionQuality.Good]: '#4ce0a2',
    [ConnectionQuality.Poor]: '#f59e0b',
    [ConnectionQuality.Lost]: '#ff405b',
    [ConnectionQuality.Unknown]: '#5c5468',
  }[quality] || '#5c5468';

  const active = {
    [ConnectionQuality.Excellent]: 3,
    [ConnectionQuality.Good]: 2,
    [ConnectionQuality.Poor]: 1,
    [ConnectionQuality.Lost]: 0,
    [ConnectionQuality.Unknown]: 0,
  }[quality] ?? 0;

  return (
    <span className="flex items-end gap-[2px]">
      {[4, 7, 10].map((h, i) => (
        <span
          key={i}
          className="block w-[3px] rounded-sm"
          style={{ height: h, background: i < active ? color : '#3a3145' }}
        />
      ))}
    </span>
  );
}

function ControlButton({
  children, onClick, title, active, danger,
}: {
  children: React.ReactNode;
  onClick: () => void;
  title: string;
  active?: boolean;
  danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      title={title}
      aria-label={title}
      className={cn(
        'nx-plastico min-w-[44px] h-11 sm:min-w-[48px] sm:h-12 rounded-[14px] sm:rounded-[15px] border flex items-center justify-center transition-all',
        'hover:-translate-y-0.5 active:scale-95',
        danger
          ? 'bg-destructive/10 text-destructive border-destructive/40 hover:bg-destructive hover:text-white hover:border-destructive'
          : active
            ? 'nx-plastico-ativo'
            : 'bg-[var(--th-panel-2)] text-[#d1c6da] border-[var(--th-line-2)] hover:border-[#7842a0] hover:bg-[#21152c]',
      )}
    >
      {children}
    </button>
  );
}
