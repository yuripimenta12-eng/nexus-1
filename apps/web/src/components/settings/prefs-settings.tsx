'use client';

import { Interruptor } from '@/components/ui/interruptor';
import { sistemaPedeMenosMovimento } from '@/lib/movimento';
import { useCallback, useEffect, useState } from 'react';
import { Check, BellRing, Loader2, ShieldOff, Volume2 } from 'lucide-react';
import { cn, getInitials } from '@/lib/utils';
import { usePrefsStore, ACCENT_THEMES, AccentTheme } from '@/stores/prefs.store';
import { playPing, showDesktopNotification } from '@/lib/notify';
import { pushSupport, isPushEnabled, enablePush, disablePush, type PushSupport } from '@/lib/push';
import api from '@/lib/api';

/* ── Aparência ─────────────────────────────────────────────────── */
export function AppearanceSettings() {
  const { accent, setAccent, modoLeve, setModoLeve, modoJogo, setModoJogo, leveAuto, setLeveAuto, pcLento } = usePrefsStore();
  const [sistemaLento, setSistemaLento] = useState(false);
  useEffect(() => { setSistemaLento(sistemaPedeMenosMovimento()); }, []);

  return (
    <div className="space-y-6">
      <section>
        <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">
          Temas
        </p>
        <p className="text-[#92879f] text-sm mb-4">
          Cada tema transforma o Nexus inteiro: fundo, brilhos, painéis, bordas, botões e gradientes.
          Aplica na hora e fica salvo para você.
        </p>
        <div className="grid sm:grid-cols-2 gap-3">
          {(Object.keys(ACCENT_THEMES) as AccentTheme[]).map((key) => {
            const t = ACCENT_THEMES[key];
            const active = accent === key;
            return (
              <button
                key={key}
                onClick={() => setAccent(key)}
                className={cn(
                  'relative rounded-2xl border text-left transition-all overflow-hidden group',
                  active
                    ? 'border-accent shadow-[0_0_28px_rgba(0,0,0,0.4)] ring-1 ring-accent'
                    : 'border-[var(--th-line)] hover:border-accent/60 hover:-translate-y-0.5',
                )}
              >
                {/* Miniatura do app com a ambientação do tema */}
                <div
                  className="h-24 relative"
                  style={{ background: `radial-gradient(circle at 70% -30%, ${t.glow} 0, transparent 60%), ${t.bg}` }}
                >
                  {/* trilho + sidebar */}
                  <span className="absolute left-0 top-0 bottom-0 w-4" style={{ background: t.panel }} />
                  <span className="absolute left-4 top-0 bottom-0 w-px" style={{ background: t.line }} />
                  <span
                    className="absolute left-1 top-2 w-2 h-2 rounded"
                    style={{ background: `linear-gradient(135deg, ${t.from}, ${t.to})` }}
                  />
                  {/* mensagens fictícias */}
                  <span className="absolute left-8 top-3 h-1.5 w-16 rounded-full" style={{ background: t.line }} />
                  <span className="absolute left-8 top-7 h-1.5 w-24 rounded-full" style={{ background: t.panel }} />
                  {/* avatar + botão de acento */}
                  <span
                    className="absolute right-3 top-3 w-7 h-7 rounded-lg"
                    style={{ background: `linear-gradient(145deg, ${t.from}, ${t.to})`, boxShadow: `0 0 14px ${t.to}66` }}
                  />
                  <span
                    className="absolute left-8 bottom-3 h-3.5 w-14 rounded-md"
                    style={{ background: `linear-gradient(90deg, ${t.from}, ${t.to})` }}
                  />
                </div>

                <div className="p-3.5 bg-[var(--th-panel)]">
                  <div className="flex items-center gap-2">
                    <b className="text-sm text-white">{t.label}</b>
                    {key === 'nexus' && (
                      <span className="text-[9px] font-extrabold uppercase tracking-wider px-1.5 py-0.5 rounded-full
                                       text-white bg-gradient-to-r from-orange to-accent">
                        Padrão
                      </span>
                    )}
                  </div>
                  <small className="block text-[11px] text-[#92879f] mt-0.5 leading-snug">{t.desc}</small>
                </div>

                {active && (
                  <span className="absolute top-2.5 right-2.5 w-6 h-6 rounded-full bg-white grid place-items-center shadow-lg">
                    <Check className="w-3.5 h-3.5 text-black" />
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">
          Desempenho
        </p>
        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)] divide-y divide-[var(--th-line)]">
          <ToggleRow
            label="Modo leve"
            desc="Desliga animações, transparências e desfoques (as molduras animadas continuam, mais devagar). Ideal para PC sem placa de vídeo ou mais antigo: sobra mais processador para o jogo."
            checked={modoLeve}
            onChange={setModoLeve}
          />
          <ToggleRow
            label="Modo jogo automático"
            desc="No app de PC: enquanto um jogo estiver aberto, o Nexus entra no modo leve sozinho e volta ao normal quando você fecha o jogo."
            checked={modoJogo}
            onChange={setModoJogo}
          />
          <ToggleRow
            label="Ajuste automático"
            desc={pcLento && leveAuto
              ? 'Este computador estava pesando, então o Nexus está aliviando os efeitos aqui. Desligue para voltar tudo ao normal.'
              : 'Se a tela do Nexus começar a travar neste computador, ele alivia os efeitos sozinho, só aqui. Em computador bom, nada muda.'}
            checked={leveAuto}
            onChange={setLeveAuto}
          />
        </div>
        {sistemaLento && (
          <p className="mt-2 text-[12px] text-muted leading-relaxed">
            Seu Windows está com as animações desligadas. O Nexus mostra as animações mesmo assim;
            se preferir tudo parado, ligue o Modo leve aqui em cima.
          </p>
        )}
      </section>
    </div>
  );
}

/* ── Toggle reutilizável ───────────────────────────────────────── */
function ToggleRow({
  label, desc, checked, onChange,
}: {
  label: string; desc: string; checked: boolean; onChange: (v: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="w-full flex items-center gap-4 p-4 text-left hover:bg-white/[0.02] transition-colors"
    >
      <div className="min-w-0 flex-1">
        <b className="block text-sm text-[#cfc6dd]">{label}</b>
        <small className="block text-xs text-[#92879f] mt-0.5">{desc}</small>
      </div>
      <Interruptor ligado={checked} />
    </button>
  );
}

/* ── Notificações ──────────────────────────────────────────────── */
export function NotificationSettings() {
  const { notifDesktop, notifSound, setNotifDesktop, setNotifSound } = usePrefsStore();
  const [permission, setPermission] = useState<NotificationPermission | 'unsupported'>('default');

  useEffect(() => {
    setPermission(typeof Notification === 'undefined' ? 'unsupported' : Notification.permission);
  }, []);

  const handleDesktopToggle = async (on: boolean) => {
    if (on && typeof Notification !== 'undefined' && Notification.permission !== 'granted') {
      const result = await Notification.requestPermission();
      setPermission(result);
      if (result !== 'granted') { setNotifDesktop(false); return; }
    }
    setNotifDesktop(on);
  };

  return (
    <div className="space-y-6">
      <section>
        <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">
          Mensagens novas
        </p>
        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)] divide-y divide-[var(--th-line)]">
          <ToggleRow
            label="Notificações na área de trabalho"
            desc="Mostra um aviso do sistema quando chega mensagem e a janela não está em foco"
            checked={notifDesktop}
            onChange={handleDesktopToggle}
          />
          <ToggleRow
            label="Som de nova mensagem"
            desc="Toca um toque curto quando chega mensagem com a janela fora de foco"
            checked={notifSound}
            onChange={setNotifSound}
          />
        </div>

        {permission === 'denied' && (
          <p className="text-destructive text-xs mt-2">
            O navegador bloqueou as notificações — libere no cadeado da barra de endereço.
          </p>
        )}

        <button
          onClick={() => {
            if (notifSound) playPing();
            if (notifDesktop) showDesktopNotification('Nexus', 'As notificações estão funcionando! 🟠🟣');
          }}
          className="mt-4 h-10 px-4 rounded-xl text-sm font-extrabold flex items-center gap-2 text-white
                     nx-btn bg-gradient-to-r from-orange to-accent shadow-[0_5px_18px_rgba(255,90,0,0.25)]
                     active:scale-95 transition-all"
        >
          <BellRing className="w-4 h-4" /> Testar notificação
        </button>
      </section>

      <PushSettings />
    </div>
  );
}

/* ── Notificações com o Nexus fechado (Web Push) ───────────────── */
function PushSettings() {
  const [support, setSupport] = useState<PushSupport>('ok');
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  useEffect(() => {
    setSupport(pushSupport());
    isPushEnabled().then(setEnabled).catch(() => setEnabled(false));
  }, []);

  const toggle = async (on: boolean) => {
    if (busy) return;
    setBusy(true);
    setMsg('');
    try {
      if (on) {
        const r = await enablePush();
        if (r === 'ok') { setEnabled(true); setMsg('Pronto! Este aparelho vai receber os avisos.'); }
        else if (r === 'denied') setMsg('A permissão foi negada. Libere as notificações do Nexus nas configurações do navegador/celular.');
        else setMsg('Este navegador não suporta notificações com o app fechado.');
      } else {
        await disablePush();
        setEnabled(false);
      }
    } catch {
      setMsg('Não foi possível ativar agora. Tente de novo em instantes.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section>
      <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">
        Com o Nexus fechado
      </p>
      {support === 'ok' ? (
        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)]">
          <ToggleRow
            label={busy ? 'Ativando…' : 'Notificações neste aparelho'}
            desc="Avisa mensagens diretas e quando alguém te menciona (@você), mesmo com o Nexus fechado. Vale só para este aparelho/navegador."
            checked={enabled}
            onChange={toggle}
          />
        </div>
      ) : support === 'desktop-app' ? (
        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)] p-4 text-sm text-[#cfc6dd] space-y-1">
          <b className="block">Você está no app do Nexus para PC</b>
          <span className="block text-xs text-[#92879f]">
            Ao fechar a janela, o Nexus continua rodando na bandeja do Windows (perto do relógio) e
            os avisos chegam normalmente. Para sair de vez, clique com o botão direito no ícone da bandeja → Sair.
          </span>
        </div>
      ) : support === 'ios-needs-install' ? (
        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)] p-4 text-sm text-[#cfc6dd] space-y-1">
          <b className="block">No iPhone, instale o Nexus primeiro</b>
          <span className="block text-xs text-[#92879f]">
            Abra www.nexuslink.art no Safari, toque em Compartilhar → “Adicionar à Tela de Início”,
            abra o Nexus pelo ícone novo e volte aqui para ativar.
          </span>
        </div>
      ) : (
        <p className="text-xs text-[#92879f]">Este navegador não suporta notificações com o app fechado.</p>
      )}
      {msg && <p className="text-xs text-[#cfc6dd] mt-2">{msg}</p>}
    </section>
  );
}

/* ── Privacidade & Segurança ───────────────────────────────────── */
interface BlockEntry {
  id: string;
  blockedId: string;
  blocked: {
    id: string;
    username: string;
    profile: { displayName: string; avatarUrl: string | null } | null;
  };
}

export function PrivacySettings() {
  const [blocks, setBlocks] = useState<BlockEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    api.get('/moderation/blocks')
      .then(({ data }) => setBlocks(data))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => { load(); }, [load]);

  const unblock = async (b: BlockEntry) => {
    setBusy(b.blockedId);
    try {
      await api.delete(`/moderation/block/${b.blockedId}`);
      setBlocks(prev => prev.filter(x => x.blockedId !== b.blockedId));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <section>
        <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">
          Usuários bloqueados
        </p>
        <p className="text-[#92879f] text-sm mb-4">
          Pessoas bloqueadas não podem te enviar mensagens diretas nem te ligar. Para bloquear alguém,
          use o menu do participante em uma chamada ou o perfil da pessoa.
        </p>

        <div className="rounded-2xl border border-[var(--th-line)] bg-[var(--th-panel)] divide-y divide-[var(--th-line)]">
          {loading && (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="w-5 h-5 text-accent animate-spin" />
            </div>
          )}

          {!loading && blocks.length === 0 && (
            <div className="text-center py-8">
              <ShieldOff className="w-8 h-8 text-[#3d3450] mx-auto mb-2" />
              <p className="text-[#92879f] text-sm">Você não bloqueou ninguém.</p>
            </div>
          )}

          {blocks.map(b => (
            <div key={b.id} className="flex items-center gap-3 p-3.5">
              <div className="w-9 h-9 rounded-xl grid place-items-center font-black text-[11px] text-white shrink-0
                              bg-gradient-to-br from-[#766b85] to-[#312a3b]">
                {getInitials(b.blocked.profile?.displayName || b.blocked.username)}
              </div>
              <div className="min-w-0 flex-1">
                <b className="block text-sm text-white truncate">
                  {b.blocked.profile?.displayName || b.blocked.username}
                </b>
                <small className="text-[#92879f] text-xs">@{b.blocked.username}</small>
              </div>
              <button
                onClick={() => unblock(b)}
                disabled={busy === b.blockedId}
                className="px-3 py-1.5 rounded-lg text-xs font-bold text-[#cfc6dd] bg-[var(--th-panel-2)]
                           border border-[var(--th-line-2)] hover:border-accent hover:text-white transition-colors
                           disabled:opacity-50"
              >
                {busy === b.blockedId ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : 'Desbloquear'}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
