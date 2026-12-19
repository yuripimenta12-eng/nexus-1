'use client';

import { useEffect, useRef } from 'react';
import { Track, LocalParticipant } from 'livekit-client';
import { useVoiceStore, MUSIC_TRACK_NAME } from '@/stores/voice.store';
import { useMediaStore } from '@/stores/media.store';
import api from '@/lib/api';
import { getSocket } from '@/lib/socket';
import { playCallJoin, playCallLeave, playLiveStart, playLiveEnd, playSomEntrada } from '@/lib/sounds';

// Sons de interface da call: entrou ou saiu alguém, live começou ou terminou, som de entrada da loja.
// Ficam aqui, e não na página da sala, para tocarem também com um canal de texto aberto.
function useSonsDaCall() {
  const isConnected = useVoiceStore(s => s.isConnected);
  const isDeafened = useVoiceStore(s => s.isDeafened);
  const serverId = useVoiceStore(s => s.serverId);
  // muda só quando entra/sai alguém ou uma live abre/fecha — não a cada fala
  const chave = useVoiceStore(s => {
    const ids: string[] = [], lives: string[] = [];
    s.participants.forEach((vp: any) => { ids.push(vp.identity); if (vp.screenSharing) lives.push(vp.identity); });
    return `${ids.sort().join(',')}|${lives.sort().join(',')}`;
  });
  const antes = useRef<{ ids: Set<string>; lives: Set<string> } | null>(null);
  const sons = useRef<Record<string, string | null>>({});

  // Som de entrada de cada membro do servidor; recarrega quando alguém entra ou sai de uma call
  useEffect(() => {
    if (!isConnected || !serverId) return;
    const carregar = () => {
      api.get(`/servers/${serverId}/members`).then(({ data }) => {
        const m: Record<string, string | null> = {};
        data.forEach((x: any) => { m[x.userId] = x.user?.profile?.somEntrada || null; });
        sons.current = m;
      }).catch(() => {});
    };
    carregar();
    const s = getSocket();
    s.on('voice:presence', carregar);
    return () => { s.off('voice:presence', carregar); };
  }, [isConnected, serverId]);

  useEffect(() => {
    if (!isConnected || !serverId) { antes.current = null; return; }
    const [a, b] = chave.split('|');
    const ids = new Set(a ? a.split(',') : []), lives = new Set(b ? b.split(',') : []);
    const ant = antes.current;
    if (!ant) { // primeira vez conectado = VOCÊ acabou de entrar
      if (ids.size > 0) { if (!isDeafened) playCallJoin(); antes.current = { ids, lives }; }
      return;
    }
    if (!isDeafened) { // silencioso em "Silenciar tudo"
      const novos = Array.from(ids).filter(id => !ant.ids.has(id));
      if (novos.length) { // quem tem som de entrada da loja toca o dele; os outros, o padrão
        const comSom = novos.find(id => sons.current[id]);
        if (!comSom || !playSomEntrada(sons.current[comSom])) playCallJoin();
      }
      if (Array.from(ant.ids).some(id => !ids.has(id))) playCallLeave();
      if (Array.from(lives).some(id => !ant.lives.has(id))) playLiveStart();
      if (Array.from(ant.lives).some(id => !lives.has(id))) playLiveEnd();
    }
    antes.current = { ids, lives };
  }, [chave, isConnected, isDeafened, serverId]);
}

// ── Player de áudio GLOBAL da chamada ────────────────────────────
// Vive no layout do app (não na página da sala), então o som da call
// continua tocando ao navegar para chat, configurações ou outra tela.
// `watching`: o som da TELA compartilhada só toca para quem escolheu
// assistir aquela transmissão (a voz do microfone toca sempre).
export function GlobalCallAudio() {
  useSonsDaCall();
  // Acorda só quando entra/sai alguém ou muda uma faixa — não a cada fala
  const faixasKey = useVoiceStore(s => {
    const partes: string[] = [];
    s.participants.forEach((vp: any) => partes.push(`${vp.identity}=${vp.tracksKey || ''}`));
    return partes.join(';');
  });
  const watching = useVoiceStore(s => s.watching);
  const containerRef = useRef<HTMLDivElement>(null);
  const attachedRef = useRef<Map<string, HTMLAudioElement>>(new Map());

  useEffect(() => {
    if (!containerRef.current) return;
    const container = containerRef.current;
    const participants = useVoiceStore.getState().participants as Map<string, any>;
    // Chaves que DEVEM estar tocando neste momento
    const wanted = new Set<string>();

    participants.forEach((vp: any) => {
      const { participant, identity } = vp;

      if (participant instanceof LocalParticipant) return;

      Array.from(participant.trackPublications.values()).forEach((pub: any) => {
        if (
          pub.kind === Track.Kind.Audio &&
          pub.track &&
          pub.isSubscribed
        ) {
          const isScreenAudio = pub.source === Track.Source.ScreenShareAudio;
          const isMusic = pub.trackName === MUSIC_TRACK_NAME; // música de aba toca para todos
          if (isScreenAudio && !isMusic && !watching.has(identity)) return; // live: opt-in
          const key = `${identity}:${pub.trackSid}`;
          wanted.add(key);
          if (!attachedRef.current.has(key)) {
            const el = document.createElement('audio');
            el.autoplay = true;
            el.dataset.lkIdentity = identity;
            const ms = useMediaStore.getState();
            if (ms.audioOutputId) (el as any).setSinkId?.(ms.audioOutputId)?.catch?.(() => {});
            container.appendChild(el);
            pub.track.attach(el);
            attachedRef.current.set(key, el);
            // Volume centralizado (individual × geral × silenciar tudo)
            useVoiceStore.getState().applyOutputVolume();
          }
        }
      });
    });

    attachedRef.current.forEach((el, key) => {
      const identity = key.split(':')[0];
      // Remove o que saiu da sala OU deixou de ser desejado (parou de assistir)
      if (!participants.has(identity) || !wanted.has(key)) {
        const vp = participants.get(identity);
        if (vp) {
          Array.from(vp.participant.trackPublications.values()).forEach((pub: any) => {
            if (`${identity}:${pub.trackSid}` === key && pub.track) {
              try { pub.track.detach(el); } catch { /* ok */ }
            }
          });
        }
        el.remove();
        attachedRef.current.delete(key);
      }
    });
  }, [faixasKey, watching]);

  useEffect(() => {
    return () => {
      attachedRef.current.forEach(el => el.remove());
      attachedRef.current.clear();
    };
  }, []);

  return <div ref={containerRef} aria-hidden className="hidden" />;
}
