'use client';

import { PlacaIdentidade } from '@/components/nex/placa-identidade';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import {
  Hash, Volume2, ChevronDown, Plus, Settings, Mic, MicOff, Headphones, PhoneOff, X, Loader2, Ear,
  UserPlus, Bell, BellOff, ShieldCheck, Pencil, LogOut, Copy, Check, Users, Lock, ArrowRightLeft,
  UserCircle, MessageSquare, VolumeX,
} from 'lucide-react';
import { useMutes } from '@/lib/mutes';
import { useSocketStore } from '@/stores/socket.store';
import { VoiceRoomModal } from '@/components/voice/voice-room-modal';

import { useMediaStore } from '@/stores/media.store';
import { HeadphoneOff, MicOff3D } from '@/components/ui/fone-mutado';
import { PrimeirosPassos } from '@/components/servers/primeiros-passos';
import { motion, AnimatePresence } from 'framer-motion';
import { cn, STATUS_COLORS } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';
import { useVoiceStore } from '@/stores/voice.store';
import { useShallow } from 'zustand/react/shallow';
import api from '@/lib/api';
import { useServerPerms } from '@/lib/perms';
import { getSocket, joinServer } from '@/lib/socket';
import { Avatar } from '@/components/ui/avatar';
import { PerfilDoMembro } from '@/components/servers/member-list';

interface Channel { id: string; name: string; type: string; }
interface VoiceRoom { id: string; name: string; allowedRoleIds?: string[]; }
interface PresenceUser { id: string; username: string; displayName: string; avatarUrl: string | null; moldura?: string | null; live?: boolean; }
interface Server { id: string; name: string; iconUrl: string | null; channels: Channel[]; voiceRooms: VoiceRoom[]; members?: { userId: string; role: string }[]; }

export function AppSidebar() {
  const params = useParams();
  const router = useRouter();
  const { user } = useAuthStore();
  // Só o que a barra mostra: sem isso ela inteira redesenhava a cada fala na call
  const { isConnected, roomName, localMicEnabled, toggleMic, disconnect, voiceRoomId, isDeafened, toggleDeafen } = useVoiceStore(useShallow((s: any) => ({
    isConnected: s.isConnected, roomName: s.roomName, localMicEnabled: s.localMicEnabled, toggleMic: s.toggleMic,
    disconnect: s.disconnect, voiceRoomId: s.voiceRoomId, isDeafened: s.isDeafened, toggleDeafen: s.toggleDeafen,
  })));
  // Quem está falando agora na sala em que estou (anel laranja na lista da sidebar)
  const falandoKey = useVoiceStore(s => {
    const ids: string[] = [];
    s.participants.forEach((p: any) => { if (p.isSpeaking) ids.push(p.identity); });
    return ids.sort().join(',');
  });
  const speakingIds = useMemo(() => new Set(falandoKey ? falandoKey.split(',') : []), [falandoKey]);
  const serverId = params?.serverId as string;
  const { can: canDo } = useServerPerms(serverId);
  const serverMuted = useMutes(s => !!serverId && s.servers.has(serverId));
  const mutedChannels = useMutes(s => s.channels);
  const toggleServerMute = useMutes(s => s.toggleServer);
  const activeChannelId = params?.channelId as string;
  const activeRoomId = params?.roomId as string;
  const [server, setServer] = useState<Server | null>(null);
  // Tema da loja Nex do servidor: veste o app enquanto a pessoa está nele
  const temaServidor = (server as any)?.tema as string | null | undefined;
  useEffect(() => {
    const html = document.documentElement;
    if (temaServidor) html.dataset.tema = temaServidor; else delete html.dataset.tema;
    return () => { delete html.dataset.tema; };
  }, [temaServidor]);
  const [textOpen, setTextOpen] = useState(true);
  const [voiceOpen, setVoiceOpen] = useState(true);
  const [showCreateChannel, setShowCreateChannel] = useState(false);
  const [showCreateVoice, setShowCreateVoice] = useState(false);
  const [editVoiceRoom, setEditVoiceRoom] = useState<VoiceRoom | null>(null);
  const [newChannelName, setNewChannelName] = useState('');
  const [creatingChannel, setCreatingChannel] = useState(false);
  const [voicePresence, setVoicePresence] = useState<Record<string, PresenceUser[]>>({});
  const [serverMenuOpen, setServerMenuOpen] = useState(false);
  const [menuToast, setMenuToast] = useState<string | null>(null);
  // Mover alguém de call (dono/admin/moderador): arrastar o nome até outra
  // sala, ou clique direito no nome → "Mover para"
  const [arrastando, setArrastando] = useState<{ userId: string; fromRoomId: string } | null>(null);
  const [perfilDe, setPerfilDe] = useState<string | null>(null); // perfil aberto ao clicar em alguém na sala de voz
  const fecharPerfil = useCallback(() => setPerfilDe(null), []);
  const [alvoDrop, setAlvoDrop] = useState<string | null>(null);
  const [menuMover, setMenuMover] = useState<{ userId: string; nome: string; fromRoomId: string; x: number; y: number; mover: boolean; volume: boolean } | null>(null);
  const [nicknameOpen, setNicknameOpen] = useState(false);
  const [nicknameDraft, setNicknameDraft] = useState('');
  // Não-lidas por canal (badge) + menções (badge vermelho + som)
  const [unread, setUnread] = useState<Record<string, number>>({});
  const [mentioned, setMentioned] = useState<Record<string, boolean>>({});

  useEffect(() => {
    const socket = getSocket();
    const onActivity = (evt: { serverId: string; channelId: string; authorId: string; authorName?: string; content: string; mentionAll?: string | null }) => {
      if (evt.authorId === user?.id) return;          // minhas próprias mensagens não contam
      if (evt.channelId === activeChannelId) return;  // canal aberto = já lida
      // Silenciado: sem contador, sem som e sem aviso
      if (useMutes.getState().isMuted(evt.serverId, evt.channelId)) return;
      setUnread(prev => ({ ...prev, [evt.channelId]: (prev[evt.channelId] || 0) + 1 }));
      const meNames = [user?.username, user?.profile?.displayName].filter(Boolean).map(n => (n as string).toLowerCase());
      if (evt.mentionAll || (evt.content && meNames.some(n => evt.content.toLowerCase().includes('@' + n)))) {
        setMentioned(prev => ({ ...prev, [evt.channelId]: true }));
        import('@/lib/sounds').then(s => s.playMention()).catch(() => {});
        import('@/lib/notify').then(n => n.notifyMention(evt.authorName || 'Alguém', evt.content)).catch(() => {});
      }
    };
    socket.on('channel:activity', onActivity);
    return () => { socket.off('channel:activity', onActivity); };
  }, [activeChannelId, user]);

  // Abrir o canal zera o contador dele
  useEffect(() => {
    if (!activeChannelId) return;
    setUnread(prev => { const n = { ...prev }; delete n[activeChannelId]; return n; });
    setMentioned(prev => { const n = { ...prev }; delete n[activeChannelId]; return n; });
  }, [activeChannelId]);

  // Atalho "Membros" na lista de canais (toggle em Config. → Membros)
  const [showMembersShortcut, setShowMembersShortcut] = useState(false);
  useEffect(() => {
    const read = () => setShowMembersShortcut(
      typeof window !== 'undefined' &&
      localStorage.getItem(`nexus_members_in_channels:${serverId}`) === '1',
    );
    read();
    window.addEventListener('nexus:members-page-toggle', read);
    return () => window.removeEventListener('nexus:members-page-toggle', read);
  }, [serverId]);

  useEffect(() => {
    if (!serverId) return;
    api.get(`/servers/${serverId}`).then(({ data }) => setServer(data));
  }, [serverId]);

  // Presença nas salas de voz: snapshot inicial + atualizações via socket
  useEffect(() => {
    if (!serverId) return;

    let cancelled = false;
    const fetchPresence = () => {
      api.get(`/voice/servers/${serverId}/presence`)
        .then(({ data }) => { if (!cancelled) setVoicePresence(data); })
        .catch(() => {});
    };

    joinServer(serverId);
    fetchPresence();

    const socket = getSocket();
    const onPresence = (evt: { serverId: string }) => {
      // LiveKit é a fonte da verdade — o evento só sinaliza que mudou
      if (evt.serverId === serverId) fetchPresence();
    };
    socket.on('voice:presence', onPresence);
    // O socket pode conectar depois deste mount — refaz o join/snapshot
    const onConnect = () => { socket.emit('server:join', { serverId }); fetchPresence(); };
    socket.on('connect', onConnect);

    // Fallback: mantém a lista correta mesmo se algum evento se perder
    // 60s: os eventos em tempo real (voice:presence) ja atualizam na hora;
    // o polling e so rede de seguranca — a cada 20s por pessoa pesava demais
    const interval = setInterval(fetchPresence, 60_000);

    return () => {
      cancelled = true;
      socket.off('voice:presence', onPresence);
      socket.off('connect', onConnect);
      clearInterval(interval);
    };
  }, [serverId]);

  // Dono/admin podem criar, editar e restringir salas de voz por cargo
  const myRole = server?.members?.find(m => m.userId === user?.id)?.role;
  const canManageVoice = myRole === 'OWNER' || myRole === 'ADMIN';
  const podeMover = canDo('move_members');

  const moverPara = async (userId: string, nome: string, fromRoomId: string, toRoomId: string) => {
    setMenuMover(null);
    if (fromRoomId === toRoomId) return;
    const sala = server?.voiceRooms.find(r => r.id === toRoomId)?.name || 'outra sala';
    try {
      await api.post(`/voice/rooms/${fromRoomId}/move/${userId}`, { toRoomId });
      setMenuToast(`${nome} foi movido para ${sala}`);
    } catch (e: any) {
      setMenuToast(e?.response?.data?.message || 'Não foi possível mover');
    }
    setTimeout(() => setMenuToast(null), 3000);
  };

  // Fecha o menu "Mover para" ao clicar fora / apertar Esc
  useEffect(() => {
    if (!menuMover) return;
    const fechar = () => setMenuMover(null);
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('click', fechar);
    window.addEventListener('keydown', tecla);
    return () => { window.removeEventListener('click', fechar); window.removeEventListener('keydown', tecla); };
  }, [menuMover]);

  const handleVoiceSaved = (room: VoiceRoom, created: boolean) => {
    setServer(prev => {
      if (!prev) return prev;
      const voiceRooms = created
        ? [...prev.voiceRooms, room]
        : prev.voiceRooms.map(r => (r.id === room.id ? { ...r, ...room } : r));
      return { ...prev, voiceRooms };
    });
    setShowCreateVoice(false);
    setEditVoiceRoom(null);
    if (created) router.push(`/app/servers/${serverId}/voice/${room.id}`);
  };

  const handleVoiceDeleted = (roomId: string) => {
    setServer(prev => prev ? { ...prev, voiceRooms: prev.voiceRooms.filter(r => r.id !== roomId) } : prev);
    setEditVoiceRoom(null);
    if (activeRoomId === roomId) router.push(`/app/servers/${serverId}`);
  };

  const handleCreateChannel = async () => {
    if (!newChannelName.trim() || !serverId) return;
    setCreatingChannel(true);
    try {
      const { data } = await api.post(`/servers/${serverId}/channels`, {
        name: newChannelName.trim(),
        type: 'TEXT',
      });
      setServer(prev => prev ? { ...prev, channels: [...prev.channels, data] } : prev);
      setNewChannelName('');
      setShowCreateChannel(false);
      router.push(`/app/servers/${serverId}/channels/${data.id}`);
    } catch {
      // silently fail
    } finally {
      setCreatingChannel(false);
    }
  };

  if (!serverId || !server) {
    // Sidebar de DMs (simplificado)
    return <DMSidebar />;
  }

  return (
    <div className="w-60 flex flex-col bg-[var(--th-side)] border-r border-[var(--th-line)] h-full shrink-0 relative">
      {/* Header do servidor (abre o menu) */}
      <button
        onClick={() => setServerMenuOpen(v => !v)}
        title="Opções do servidor"
        className="flex flex-col items-start gap-0.5 px-4 py-4 border-b border-[var(--th-line)]
                         hover:bg-surface-raised transition-colors text-left">
        <span className="text-orange text-[10px] font-extrabold uppercase tracking-[1.5px]">Espaço conectado</span>
        <span className="flex items-center gap-1 w-full text-white font-bold text-base">
          <span className="truncate">{server.name}</span>
          <ChevronDown className={cn('w-4 h-4 shrink-0 text-muted transition-transform', serverMenuOpen && 'rotate-180')} />
        </span>
      </button>

      {/* Menu do servidor */}
      <AnimatePresence>
        {serverMenuOpen && (
          <>
            <div className="fixed inset-0 z-40" onClick={() => setServerMenuOpen(false)} />
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="absolute left-2 right-2 top-[68px] z-50 rounded-xl border border-[var(--th-line-2)]
                         bg-[var(--th-panel)] shadow-2xl p-1.5 space-y-0.5"
            >
              {canDo('create_invite') && <ServerMenuItem
                icon={<UserPlus className="w-4 h-4" />}
                label="Convidar para o servidor"
                onClick={async () => {
                  setServerMenuOpen(false);
                  try {
                    const { data } = await api.post(`/invites/servers/${serverId}`, { expiresInHours: 168 });
                    await navigator.clipboard.writeText(`${window.location.origin}/invite/${data.code}`);
                    setMenuToast('Link de convite copiado!');
                  } catch {
                    setMenuToast('Sem permissão para criar convites');
                  }
                  setTimeout(() => setMenuToast(null), 2500);
                }}
              />}
              <ServerMenuItem
                icon={<Settings className="w-4 h-4" />}
                label="Config. do servidor"
                onClick={() => { setServerMenuOpen(false); router.push(`/app/servers/${serverId}/settings`); }}
              />
              <div className="h-px bg-[var(--th-line)] mx-2 my-1" />
              <ServerMenuItem
                icon={serverMuted ? <Bell className="w-4 h-4" /> : <BellOff className="w-4 h-4" />}
                label={serverMuted ? 'Reativar avisos do servidor' : 'Silenciar servidor'}
                onClick={async () => {
                  setServerMenuOpen(false);
                  try {
                    const muted = await toggleServerMute(serverId);
                    setMenuToast(muted ? 'Servidor silenciado' : 'Avisos do servidor reativados');
                  } catch {
                    setMenuToast('Não foi possível mudar agora');
                  }
                  setTimeout(() => setMenuToast(null), 2500);
                }}
              />
              <ServerMenuItem
                icon={<Bell className="w-4 h-4" />}
                label="Config. de notificação"
                onClick={() => { setServerMenuOpen(false); router.push('/app/me/settings?tab=notifications'); }}
              />
              <ServerMenuItem
                icon={<ShieldCheck className="w-4 h-4" />}
                label="Config. de privacidade"
                onClick={() => { setServerMenuOpen(false); router.push('/app/me/settings?tab=privacy'); }}
              />
              <div className="h-px bg-[var(--th-line)] mx-2 my-1" />
              <ServerMenuItem
                icon={<Pencil className="w-4 h-4" />}
                label="Editar perfil por servidor"
                onClick={() => { setServerMenuOpen(false); setNicknameOpen(true); }}
              />
              <div className="h-px bg-[var(--th-line)] mx-2 my-1" />
              <ServerMenuItem
                icon={<LogOut className="w-4 h-4" />}
                label="Sair do servidor"
                danger
                onClick={async () => {
                  setServerMenuOpen(false);
                  if (!window.confirm(`Sair do servidor "${server.name}"?`)) return;
                  try {
                    await api.delete(`/servers/${serverId}/leave`);
                    router.push('/app');
                  } catch (e: any) {
                    setMenuToast(e?.response?.data?.message || 'Não foi possível sair');
                    setTimeout(() => setMenuToast(null), 3000);
                  }
                }}
              />
              <ServerMenuItem
                icon={<Copy className="w-4 h-4" />}
                label="Copiar ID do servidor"
                onClick={async () => {
                  setServerMenuOpen(false);
                  await navigator.clipboard.writeText(serverId).catch(() => {});
                  setMenuToast('ID copiado!');
                  setTimeout(() => setMenuToast(null), 2000);
                }}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Menu do botão direito no nome de quem está na call: volume, perfil, mensagem e "Mover para" */}
      {menuMover && server && (
        <div
          role="menu"
          onClick={e => e.stopPropagation()}
          className="fixed z-[70] min-w-[200px] max-w-[260px] rounded-xl bg-[var(--th-panel-2)] border border-[var(--th-line-2)] shadow-2xl p-1.5"
          style={{
            left: Math.min(menuMover.x, (typeof window !== 'undefined' ? window.innerWidth : 9999) - 270),
            top: Math.max(8, Math.min(menuMover.y, (typeof window !== 'undefined' ? window.innerHeight : 9999)
              - 90 - (menuMover.volume ? 100 : 0) - (menuMover.mover ? 30 + server.voiceRooms.length * 34 : 0))),
          }}
        >
          <p className="px-2.5 pt-1 pb-1 text-[13px] font-bold text-white truncate">{menuMover.nome}</p>
          <button
            role="menuitem"
            onClick={() => { setPerfilDe(menuMover.userId); setMenuMover(null); }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] text-[#d9d2e3] hover:bg-[#7a2cff] hover:text-white text-left"
          >
            <UserCircle className="w-3.5 h-3.5 shrink-0 opacity-70" /> Ver perfil
          </button>
          <button
            role="menuitem"
            onClick={() => { router.push(`/app/dms/${menuMover.userId}`); setMenuMover(null); }}
            className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] text-[#d9d2e3] hover:bg-[#7a2cff] hover:text-white text-left"
          >
            <MessageSquare className="w-3.5 h-3.5 shrink-0 opacity-70" /> Enviar mensagem
          </button>
          {menuMover.volume && <VolumeDoUsuario identity={menuMover.userId} />}
          {menuMover.mover && (<>
          <p className="px-2.5 pt-2 pb-1.5 text-[11px] font-bold text-[#9a8fab] truncate border-t border-[var(--th-line-2)] mt-1">
            Mover {menuMover.nome} para…
          </p>
          {server.voiceRooms.filter(r => r.id !== menuMover.fromRoomId).map(r => (
            <button
              key={r.id}
              role="menuitem"
              onClick={() => moverPara(menuMover.userId, menuMover.nome, menuMover.fromRoomId, r.id)}
              className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] text-[#d9d2e3] hover:bg-[#7a2cff] hover:text-white text-left"
            >
              <ArrowRightLeft className="w-3.5 h-3.5 shrink-0 opacity-70" />
              <span className="truncate">{r.name}</span>
            </button>
          ))}
          {server.voiceRooms.length < 2 && (
            <p className="px-2.5 py-1.5 text-[12px] text-[#9a8fab]">Crie outra sala de voz para poder mover.</p>
          )}
          </>)}
        </div>
      )}

      {/* Toast do menu */}
      {menuToast && (
        <div className="absolute top-[74px] left-2 right-2 z-50 rounded-lg bg-[var(--th-panel-2)] border border-[var(--th-line-2)]
                        text-white text-xs px-3 py-2 text-center shadow-xl">
          {menuToast}
        </div>
      )}

      {/* Modal: apelido neste servidor */}
      {nicknameOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 grid place-items-center" onClick={() => setNicknameOpen(false)}>
          <div className="bg-surface border border-border rounded-xl p-5 w-72 shadow-2xl" onClick={e => e.stopPropagation()}>
            <h3 className="text-white font-semibold text-sm mb-1">Perfil neste servidor</h3>
            <p className="text-muted text-xs mb-3">Como você aparece em "{server.name}".</p>
            <input
              value={nicknameDraft}
              onChange={e => setNicknameDraft(e.target.value)}
              maxLength={64}
              placeholder={user?.profile?.displayName || user?.username || 'Apelido'}
              className="nexus-input w-full mb-3"
              autoFocus
            />
            <div className="flex justify-end gap-2">
              <button onClick={() => setNicknameOpen(false)} className="px-3 py-1.5 rounded-lg text-muted hover:text-white text-xs">
                Cancelar
              </button>
              <button
                onClick={async () => {
                  try {
                    await api.patch(`/servers/${serverId}/members/me`, { nickname: nicknameDraft.trim() || null });
                    setMenuToast('Apelido atualizado!');
                  } catch {
                    setMenuToast('Erro ao salvar apelido');
                  }
                  setNicknameOpen(false);
                  setTimeout(() => setMenuToast(null), 2500);
                }}
                className="px-3 py-1.5 rounded-lg bg-accent hover:bg-accent-hover text-white text-xs font-bold"
              >
                Salvar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Canais */}
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        {/* Dono de servidor novo: progresso dos primeiros passos + boas-vindas */}
        <div className="-mx-2">
          <PrimeirosPassos server={server as any} userId={user?.id} userName={user?.profile?.displayName || user?.username} />
        </div>

        {/* Atalho: página de membros (toggle em Config. → Membros) */}
        {showMembersShortcut && (
          <button
            onClick={() => router.push(`/app/servers/${serverId}/settings`)}
            className="sidebar-item w-full mb-1"
          >
            <Users className="w-4 h-4 shrink-0 text-[#8c5dcc]" />
            <span className="truncate">Membros</span>
          </button>
        )}

        {/* Canais de texto */}
        <SectionHeader label="CANAIS DE TEXTO" open={textOpen} onToggle={() => setTextOpen(!textOpen)}>
          <span role="button" aria-label="Criar canal de texto" title="Criar canal de texto"
            className="-m-2 p-2 md:m-0 md:p-0 inline-flex"
            onClick={(e) => { e.stopPropagation(); setShowCreateChannel(true); }}>
            <Plus className="w-4 h-4 md:w-3.5 md:h-3.5" />
          </span>
        </SectionHeader>

        <AnimatePresence>
          {textOpen && server.channels.filter(c => c.type === 'TEXT' || c.type === 'ANNOUNCEMENT').map((ch) => (
            <motion.button
              key={ch.id}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => router.push(`/app/servers/${serverId}/channels/${ch.id}`)}
              className={cn(
                'sidebar-item w-full',
                activeChannelId === ch.id && 'active',
              )}
            >
              <Hash className="w-4 h-4 shrink-0 text-[#8c5dcc]" />
              <span className={cn('truncate', (unread[ch.id] || 0) > 0 && 'text-white font-semibold', (serverMuted || mutedChannels.has(ch.id)) && 'opacity-60')}>{ch.name}</span>
              {mutedChannels.has(ch.id) && !(unread[ch.id] > 0) && (
                <BellOff className="ml-auto w-3.5 h-3.5 shrink-0 text-muted" aria-label="Canal silenciado" />
              )}
              {(unread[ch.id] || 0) > 0 && (
                <span className={cn(
                  'ml-auto shrink-0 text-[10px] font-black rounded-full px-1.5 py-0.5 min-w-[18px] text-center',
                  mentioned[ch.id] ? 'bg-[#ed4245] text-white' : 'bg-[var(--th-panel-2)] text-[#cfc5d8]',
                )}>
                  {mentioned[ch.id] ? '@' : ''}{unread[ch.id] > 99 ? '99+' : unread[ch.id]}
                </span>
              )}
            </motion.button>
          ))}
        </AnimatePresence>

        {/* Salas de voz */}
        <div className="mt-4">
          <SectionHeader label="SALAS DE VOZ" open={voiceOpen} onToggle={() => setVoiceOpen(!voiceOpen)}>
            <span role="button" aria-label="Criar sala de voz" title="Criar sala de voz"
              className="-m-2 p-2 md:m-0 md:p-0 inline-flex hover:text-white transition-colors"
              onClick={(e) => { e.stopPropagation(); setShowCreateVoice(true); }}>
              <Plus className="w-4 h-4 md:w-3.5 md:h-3.5" />
            </span>
          </SectionHeader>

          <AnimatePresence>
            {voiceOpen && server.voiceRooms.map((room) => (
              <motion.div
                key={room.id}
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
              >
                <button
                  onClick={() => router.push(`/app/servers/${serverId}/voice/${room.id}`)}
                  onDragOver={(e) => {
                    if (!arrastando || arrastando.fromRoomId === room.id) return;
                    e.preventDefault();
                    e.dataTransfer.dropEffect = 'move';
                    if (alvoDrop !== room.id) setAlvoDrop(room.id);
                  }}
                  onDragLeave={() => { if (alvoDrop === room.id) setAlvoDrop(null); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    setAlvoDrop(null);
                    const a = arrastando;
                    setArrastando(null);
                    if (!a) return;
                    const nome = voicePresence[a.fromRoomId]?.find(p => p.id === a.userId)?.displayName || 'Membro';
                    moverPara(a.userId, nome, a.fromRoomId, room.id);
                  }}
                  className={cn(
                    'sidebar-item w-full group/sala',
                    (activeRoomId === room.id || voiceRoomId === room.id) && 'active',
                    alvoDrop === room.id && 'ring-2 ring-[#c887ff] bg-[#c887ff]/15',
                  )}
                  title={(room.allowedRoleIds?.length ?? 0) > 0 ? 'Sala restrita a cargos' : undefined}
                >
                  {(room.allowedRoleIds?.length ?? 0) > 0
                    ? <Lock className="w-4 h-4 shrink-0 text-[#ffb070]" />
                    : <Volume2 className="w-4 h-4 shrink-0 text-[#8c5dcc]" />}
                  <span className="truncate">{room.name}</span>
                  {canManageVoice && (
                    <span
                      role="button"
                      title="Configurar sala (nome e cargos)"
                      onClick={(e) => { e.stopPropagation(); setEditVoiceRoom(room); }}
                      className="ml-1 -my-2 -mr-1 p-2 md:m-0 md:p-0 md:opacity-0 md:group-hover/sala:opacity-100 text-muted hover:text-white transition-opacity shrink-0"
                    >
                      <Settings className="w-3.5 h-3.5" />
                    </span>
                  )}
                  {(voicePresence[room.id]?.length ?? 0) > 0 && (
                    <span className="ml-auto text-[10px] font-extrabold text-white bg-orange rounded-full px-1.5 py-0.5 shrink-0">
                      {voicePresence[room.id].length}
                    </span>
                  )}
                  {voiceRoomId === room.id && (
                    <span className={cn('w-2 h-2 rounded-full bg-success shrink-0 animate-pulse shadow-[0_0_8px_#42e6a4]',
                      (voicePresence[room.id]?.length ?? 0) === 0 && 'ml-auto')} />
                  )}
                </button>

                {/* Quem está na sala */}
                {(voicePresence[room.id]?.length ?? 0) > 0 && (
                  <div className="pl-8 pr-2 pb-1.5 space-y-0.5">
                    {voicePresence[room.id].map((u) => {
                      // Na sala em que EU estou, sei quem está falando agora
                      const falando = voiceRoomId === room.id && !!speakingIds?.has(u.id);
                      const movivel = podeMover && u.id !== user?.id;
                      return (
                      <div
                        key={u.id}
                        className={cn('flex items-center gap-2 py-1 rounded-md cursor-pointer hover:bg-white/5 -mx-1 px-1', movivel && 'active:cursor-grabbing',
                          arrastando?.userId === u.id && 'opacity-50')}
                        draggable={movivel}
                        onClick={() => setPerfilDe(u.id)}
                        title={movivel ? 'Clique para ver o perfil · botão direito: volume e mover · arraste para mover de sala' : u.id !== user?.id ? 'Clique para ver o perfil · botão direito: volume' : 'Clique para ver o perfil'}
                        onDragStart={movivel ? (e) => {
                          e.dataTransfer.effectAllowed = 'move';
                          e.dataTransfer.setData('text/plain', u.displayName);
                          setArrastando({ userId: u.id, fromRoomId: room.id });
                        } : undefined}
                        onDragEnd={() => { setArrastando(null); setAlvoDrop(null); }}
                        onContextMenu={u.id !== user?.id ? (e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setMenuMover({
                            userId: u.id, nome: u.displayName, fromRoomId: room.id, x: e.clientX, y: e.clientY,
                            mover: movivel, volume: voiceRoomId === room.id, // volume só de quem está na MESMA call que eu
                          });
                        } : undefined}
                      >
                        <span className={cn(
                          'shrink-0 rounded-full transition-shadow duration-200',
                          falando ? 'shadow-[0_0_0_2px_#ff6a00,0_0_10px_rgba(255,106,0,0.55)]' : 'shadow-[0_0_0_1.5px_rgba(66,230,164,0.55)]',
                        )}>
                          <Avatar src={u.avatarUrl} name={u.displayName} size="xs" moldura={u.moldura} />
                        </span>
                        <span className={cn(
                          'text-[13px] truncate',
                          u.id === user?.id ? 'text-white font-medium' : 'text-[#b9aec6]',
                          falando && 'text-white',
                        )}>
                          {u.displayName}
                        </span>
                        <span className="ml-auto flex items-center gap-1 shrink-0">
                          {u.live && (
                            <span className="text-[8px] font-black uppercase tracking-wide
                                             text-white bg-[#ed4245] rounded px-1 py-[1px] shadow-[0_0_8px_#ed424566]">
                              Live
                            </span>
                          )}
                          {(u as any).micMuted && (
                            <MicOff3D className="w-4 h-4" aria-label="Microfone mutado" />
                          )}
                          {(u as any).deafened && (
                            <HeadphoneOff className="w-4 h-4" aria-label="Fone mutado (não está ouvindo)" />
                          )}
                        </span>
                      </div>
                      );
                    })}
                  </div>
                )}
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      </div>

      {perfilDe && serverId && (
        <PerfilDoMembro serverId={serverId} userId={perfilDe} onClose={fecharPerfil} />
      )}

      {/* Modal criar canal */}
      {showCreateChannel && (
        <div className="absolute inset-0 bg-black/60 flex items-center justify-center z-50 rounded-r-none"
          onClick={() => setShowCreateChannel(false)}>
          <div className="bg-surface border border-border rounded-xl p-5 w-52 shadow-2xl"
            onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-white font-semibold text-sm">Criar canal</h3>
              <button onClick={() => setShowCreateChannel(false)} aria-label="Fechar" className="text-muted hover:text-white -m-2 p-2">
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              autoFocus
              value={newChannelName}
              onChange={e => setNewChannelName(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleCreateChannel(); if (e.key === 'Escape') setShowCreateChannel(false); }}
              placeholder="nome-do-canal"
              className="w-full bg-surface-raised border border-border rounded-lg px-3 py-2
                         text-white text-sm placeholder:text-muted focus:border-accent outline-none mb-3"
            />
            <button
              onClick={handleCreateChannel}
              disabled={!newChannelName.trim() || creatingChannel}
              className="w-full py-2 rounded-lg bg-accent hover:bg-accent-hover text-white text-sm font-medium
                         transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {creatingChannel && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              Criar
            </button>
          </div>
        </div>
      )}

      {/* Modal criar/editar sala de voz (nome + cargos que podem entrar) */}
      {(showCreateVoice || editVoiceRoom) && serverId && (
        <VoiceRoomModal
          serverId={serverId}
          room={editVoiceRoom}
          onClose={() => { setShowCreateVoice(false); setEditVoiceRoom(null); }}
          onSaved={handleVoiceSaved}
          onDeleted={editVoiceRoom ? handleVoiceDeleted : undefined}
        />
      )}

      {/* Painel do usuário + voz */}
      <div className="border-t border-border">
        {/* Barra de chamada ativa */}
        {isConnected && (
          <div className="px-2 pt-2">
            <div className="bg-surface-raised rounded-lg p-2.5 flex items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="text-success text-xs font-medium">Em chamada</p>
                <p className="text-muted text-xs truncate">{roomName}</p>
              </div>
              <button
                onClick={async () => { await disconnect(); router.push(`/app/servers/${serverId}`); }}
                className="w-9 h-9 md:w-7 md:h-7 rounded-md bg-destructive/10 hover:bg-destructive text-destructive
                           hover:text-white flex items-center justify-center transition-colors"
                title="Sair da chamada"
              >
                <PhoneOff className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}

        {/* Info do usuário (com a placa de identificação atrás, se tiver) */}
        <div className="relative isolate m-1 p-1 rounded-lg flex items-center gap-2">
          <PlacaIdentidade id={(user?.profile as any)?.identidade} />
          <div className="relative">
            <Avatar
              src={user?.profile?.avatarUrl}
              name={user?.profile?.displayName || user?.username || '?'}
              size="sm"
              moldura={(user?.profile as any)?.moldura}
            />
            <span className={cn('status-dot absolute -bottom-0.5 -right-0.5', STATUS_COLORS[user?.profile?.status || 'OFFLINE'])} />
          </div>

          <div className="flex-1 min-w-0">
            <p className="text-white text-sm font-medium truncate leading-tight">
              {user?.profile?.displayName}
            </p>
            <p className="text-success text-xs truncate">● Conectado</p>
          </div>

          <div className="flex items-center gap-0.5">
            <button
              onClick={toggleMic}
              className={cn(
                'w-9 h-9 md:w-7 md:h-7 rounded-md flex items-center justify-center transition-colors',
                localMicEnabled
                  ? 'text-muted hover:text-white hover:bg-surface-raised'
                  : 'text-destructive bg-destructive/10 hover:bg-destructive hover:text-white',
              )}
              title={localMicEnabled ? 'Silenciar' : 'Ativar microfone'}
            >
              {localMicEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            </button>
            <button
              onClick={toggleDeafen}
              className={cn(
                'w-9 h-9 md:w-7 md:h-7 rounded-md flex items-center justify-center transition-colors',
                isDeafened
                  ? 'text-destructive bg-destructive/10 hover:bg-destructive hover:text-white'
                  : 'text-muted hover:text-white hover:bg-surface-raised',
              )}
              title={isDeafened ? 'Reativar áudio da chamada' : 'Silenciar tudo (não ouvir ninguém)'}
            >
              <Headphones className="w-3.5 h-3.5" />
            </button>
            <BotaoRetorno />
            <button
              onClick={() => router.push('/app/me/settings')}
              className="w-9 h-9 md:w-7 md:h-7 rounded-md text-muted hover:text-white hover:bg-surface-raised
                         flex items-center justify-center transition-colors"
              title="Configurações"
            >
              <Settings className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Volume de uma pessoa da call, só para mim (o mesmo do painel Pessoas da chamada)
function VolumeDoUsuario({ identity }: { identity: string }) {
  const p = useVoiceStore((s: any) => s.participants.get(identity));
  const travado = useVoiceStore((s) => s.volumeTravado);
  if (!p) return null;
  const vol = p.isMutedLocally ? 0 : Math.min(100, p.localVolume ?? 100);
  return (
    <div className="border-t border-[var(--th-line-2)] mt-1 pt-1">
      <div className="px-2.5 py-1.5">
        <div className="flex items-center justify-between mb-1">
          <small className="text-[10px] text-[#92879f] font-bold uppercase tracking-wider">Volume do usuário</small>
          <span className="text-[10px] text-white font-black tabular-nums">{vol}%</span>
        </div>
        <input
          type="range" min={0} max={100} value={vol} disabled={p.isMutedLocally}
          onChange={(e) => useVoiceStore.getState().setParticipantVolume(identity, Number(e.target.value))}
          className="nx-range w-full"
          style={{ ['--fill' as any]: `${vol}%` }}
          aria-label="Volume do usuário"
        />
      </div>
      {!travado && <button
        role="menuitem"
        onClick={() => useVoiceStore.getState().toggleMuteLocally(identity)}
        className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] text-[#d9d2e3] hover:bg-[#7a2cff] hover:text-white text-left"
      >
        {p.isMutedLocally ? <Volume2 className="w-3.5 h-3.5 shrink-0 opacity-70" /> : <VolumeX className="w-3.5 h-3.5 shrink-0 opacity-70" />}
        {p.isMutedLocally ? 'Reativar áudio para mim' : 'Silenciar para mim'}
      </button>}
    </div>
  );
}

function ServerMenuItem({ icon, label, onClick, danger }: {
  icon: React.ReactNode; label: string; onClick: () => void; danger?: boolean;
}) {
  return (
    <button
      onClick={onClick}
      className={cn(
        'w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors text-left',
        danger
          ? 'text-[#ff5872] hover:bg-[#ff587218]'
          : 'text-[#cfc5d8] hover:bg-white/5 hover:text-white',
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function SectionHeader({
  label, open, onToggle, children,
}: { label: string; open: boolean; onToggle: () => void; children?: React.ReactNode }) {
  return (
    <button
      onClick={onToggle}
      className="flex items-center gap-1 w-full px-1 py-2 md:py-1 group"
    >
      <ChevronDown className={cn('w-3.5 h-3.5 text-[#a89cb4] transition-transform', !open && '-rotate-90')} />
      <span className="text-[11.5px] font-bold tracking-[1.2px] text-[#a89cb4] group-hover:text-white transition-colors flex-1 text-left">
        {label}
      </span>
      {children && <span className="text-muted hover:text-white ml-auto">{children}</span>}
    </button>
  );
}

function DMSidebar() {
  const { user } = useAuthStore();
  const router = useRouter();
  const params = useParams();
  const activePartner = params?.partnerId as string | undefined;
  const dmUnread = useSocketStore(s => s.dmUnread);
  const markDmRead = useSocketStore(s => s.markDmRead);
  const [convs, setConvs] = useState<any[]>([]);
  const [loaded, setLoaded] = useState(false);

  // Conversas recentes (recarrega quando chega/sai mensagem)
  useEffect(() => {
    let alive = true;
    const load = () => api.get('/dms/conversations')
      .then(({ data }) => { if (alive) setConvs(Array.isArray(data) ? data : []); })
      .catch(() => {})
      .finally(() => { if (alive) setLoaded(true); });
    load();
    const socket = getSocket();
    let t: ReturnType<typeof setTimeout> | undefined;
    const again = () => { clearTimeout(t); t = setTimeout(load, 400); };
    socket.on('dm:new', again);
    socket.on('dm:deleted', again);
    return () => { alive = false; clearTimeout(t); socket.off('dm:new', again); socket.off('dm:deleted', again); };
  }, []);

  // Abrir a conversa zera o contador dela
  useEffect(() => { if (activePartner) markDmRead(activePartner); }, [activePartner, markDmRead]);

  return (
    <div className="w-60 flex flex-col bg-background-secondary h-full shrink-0">
      <div className="h-12 flex items-center px-4 border-b border-border">
        <p className="text-white font-semibold text-sm">Mensagens Diretas</p>
      </div>
      <div className="flex-1 overflow-y-auto py-2 px-2 space-y-0.5">
        <button
          onClick={() => router.push('/app/me')}
          className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg text-[13px] font-medium text-[#cfc5d8] hover:bg-white/5 hover:text-white transition-colors"
        >
          <Users className="w-4 h-4" /> Amigos
        </button>
        <p className="text-[11px] font-bold tracking-[1.2px] text-[#a89cb4] px-2 pt-3 pb-1">CONVERSAS</p>
        {loaded && convs.length === 0 && (
          <p className="text-muted text-xs px-2 py-1">Nenhuma conversa ainda</p>
        )}
        {convs.map((c) => {
          const p = c.partner;
          const name = p?.profile?.displayName || p?.username || '?';
          const unreadN = activePartner === p.id ? 0 : Math.max(dmUnread.get(p.id) ?? 0, c.unread ?? 0);
          return (
            <button
              key={p.id}
              onClick={() => router.push(`/app/dms/${p.id}`)}
              className={cn(
                'relative isolate w-full flex items-center gap-2.5 px-2 py-1.5 rounded-lg text-left transition-colors',
                activePartner === p.id ? 'bg-white/10' : 'hover:bg-white/5',
              )}
            >
              <PlacaIdentidade id={p?.profile?.identidade} />
              <div className="relative shrink-0">
                <Avatar src={p?.profile?.avatarUrl} name={name} size="sm" moldura={p?.profile?.moldura} />
                <span className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full border-2 border-[var(--th-side)]"
                  style={{ background: STATUS_COLORS[p?.profile?.status || 'OFFLINE'] || '#4a4560' }} />
              </div>
              <div className="min-w-0 flex-1">
                <p className={cn('text-[13px] truncate', unreadN > 0 ? 'text-white font-bold' : 'text-[#d6d0e0] font-medium')}>{name}</p>
                <p className="text-[11px] text-muted truncate">
                  {c.lastMessage?.fromSelf ? 'Você: ' : ''}{c.lastMessage?.content}
                </p>
              </div>
              {unreadN > 0 && (
                <span className="shrink-0 text-[10px] font-black rounded-full px-1.5 py-0.5 min-w-[18px] text-center bg-[#ed4245] text-white">
                  {unreadN > 99 ? '99+' : unreadN}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="border-t border-border p-1">
      <div className="relative isolate p-1 rounded-lg flex items-center gap-2">
        <PlacaIdentidade id={(user?.profile as any)?.identidade} />
        <Avatar src={user?.profile?.avatarUrl} name={user?.profile?.displayName || '?'} size="sm" moldura={(user?.profile as any)?.moldura} />
        <div className="flex-1 min-w-0">
          <p className="text-white text-sm font-medium truncate">{user?.profile?.displayName}</p>
          <p className="text-muted text-xs truncate">@{user?.username}</p>
        </div>
      </div>
      </div>
    </div>
  );
}

// Retorno: ouvir a própria voz no fone (liga/desliga na hora)
function BotaoRetorno() {
  const retorno = useMediaStore(s => s.retorno);
  return (
    <button
      onClick={() => useMediaStore.getState().setRetorno(!retorno)}
      aria-pressed={retorno}
      className={cn(
        'w-9 h-9 md:w-7 md:h-7 rounded-md flex items-center justify-center transition-colors',
        retorno ? 'text-white bg-gradient-to-br from-orange to-accent' : 'text-muted hover:text-white hover:bg-surface-raised',
      )}
      title={retorno ? 'Parar de ouvir minha voz' : 'Ouvir minha voz no fone (retorno)'}
    >
      <Ear className="w-3.5 h-3.5" />
    </button>
  );
}
