'use client';

// "Quem mora na call?": placar de cada servidor (tempo em call, quem mais
// fala, DJ da mesa) e as conquistas de cada pessoa.
import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import { ParticipantEvent } from 'livekit-client';
import api from '@/lib/api';
import { cn, getInitials } from '@/lib/utils';
import { Moldura } from '@/components/nex/itens-visuais';
import { useVoiceStore } from '@/stores/voice.store';
import { useAuthStore } from '@/stores/auth.store';

const LIMA = '#c8f53b';

// Arte de cada uma em public/conquistas/<chave>.webp (sem arte ainda: mostra o emoji).
// exclusiva: só aparece para quem tem (não dá mais para ganhar).
// ate: evento; depois dessa data some para quem não ganhou.
// linha + nivel: conquista que evolui (Assinante, Tempo de jogo): aparece só o nível mais alto.
type Conquista = { chave: string; emoji: string; nome: string; meta: string; exclusiva?: boolean; ate?: string; linha?: string; nivel?: number };
const nivel = (linha: string, emoji: string, nomes: [string, string][]): Conquista[] =>
  nomes.map(([nome, meta], i) => ({ chave: `${linha}-${i + 1}`, emoji, nome, meta, linha, nivel: i + 1 }));
export const CONQUISTAS: Conquista[] = [
  { chave: 'staff', emoji: '🛡️', nome: 'Staff', meta: 'Equipe do Nexus', exclusiva: true },
  { chave: 'beta', emoji: '🧪', nome: 'Beta', meta: 'Jogou no beta do Nexus', exclusiva: true },
  { chave: 'tagarela', emoji: '💬', nome: 'Tagarela', meta: '100 mensagens' },
  { chave: 'rato-de-call', emoji: '🎧', nome: 'Rato de call', meta: '10 h em call' },
  { chave: 'dj-da-mesa', emoji: '🎛️', nome: 'DJ da mesa', meta: '100 músicas' },
  { chave: 'coruja', emoji: '🦉', nome: 'Coruja', meta: '2h às 5h' },
  { chave: 'mora-na-call', emoji: '🏠', nome: 'Mora na call', meta: '100 h em call' },
  { chave: 'streamer', emoji: '📺', nome: 'Streamer', meta: '10 telas' },
  { chave: 'rosto-conhecido', emoji: '📷', nome: 'Rosto conhecido', meta: '10 h de câmera' },
  { chave: 'mil-mensagens', emoji: '📨', nome: 'Mil mensagens', meta: '1.000 msgs' },
  { chave: 'maratonista', emoji: '🏃', nome: 'Maratonista', meta: '5 h seguidas em call' },
  { chave: 'rei-do-unidos', emoji: '🃏', nome: 'Rei do UNidos', meta: '10 vitórias' },
  { chave: 'sortudo', emoji: '🍀', nome: 'Sortudo', meta: '10 no par ou ímpar' },
  { chave: 'anfitriao', emoji: '🏰', nome: 'Anfitrião', meta: 'Servidor com 10 membros' },
  { chave: 'popular', emoji: '💜', nome: 'Popular', meta: '10 amigos' },
  { chave: 'colecionador', emoji: '🧰', nome: 'Colecionador', meta: '15 itens' },
  // Eventos (só na data)
  { chave: 'nexus-2026', emoji: '🏅', nome: 'Nexus 2026', meta: 'Usou o Nexus em 2026', ate: '2027-01-01T03:00:00Z' },
  { chave: 'natal-2026', emoji: '🎄', nome: 'Natal 2026', meta: 'Call em 24 ou 25/12', ate: '2026-12-26T03:00:00Z' },
  { chave: 'virada-2027', emoji: '🎆', nome: 'Virada 2027', meta: 'Call na meia-noite', ate: '2027-01-01T03:30:00Z' },
  { chave: 'carnaval-2027', emoji: '🎭', nome: 'Carnaval 2027', meta: 'Call no Carnaval', ate: '2027-02-10T03:00:00Z' },
  // Tempo de conta
  { chave: 'veterano-1', emoji: '🥉', nome: 'Veterano', meta: '1 ano de Nexus', linha: 'veterano', nivel: 1 },
  { chave: 'veterano-2', emoji: '🥈', nome: 'Veterano', meta: '2 anos de Nexus', linha: 'veterano', nivel: 2 },
  { chave: 'veterano-3', emoji: '🥇', nome: 'Veterano', meta: '3 anos de Nexus', linha: 'veterano', nivel: 3 },
  // Assinante Nexus+ ou Pro (dias com plano, somados)
  ...nivel('assinante', '💎', [
    ['Assinante', 'Assinou o Nexus'], ['Assinante Bronze', '1 mês'], ['Assinante Prata', '3 meses'], ['Assinante Ouro', '6 meses'],
    ['Assinante Platina', '1 ano'], ['Assinante Diamante', '2 anos'], ['Assinante Esmeralda', '3 anos'], ['Assinante Rubi', '5 anos'],
  ]),
  // Tempo de jogo (app de PC)
  ...nivel('jogo', '🎮', [
    ['Casual', '1 h jogando'], ['Jogador', '5 h jogando'], ['Dedicado', '20 h jogando'], ['Viciado', '75 h jogando'],
    ['Sério', '150 h jogando'], ['Hardcore', '300 h jogando'], ['Lendário', '500 h jogando'], ['Mítico', '1.000 h jogando'],
    ['Imortal', '2.000 h jogando'], ['Eterno', '5.000 h jogando'],
  ]),
  // Comunidade: ideia lançada / bug confirmado pela equipe (página Ideias e bugs)
  ...nivel('ideia', '💡', [['Ideia aprovada', '1 ideia lançada'], ['Inventor', '3 ideias lançadas'], ['Visionário', '10 ideias lançadas']]),
  ...nivel('bug', '🐞', [['Caçador de bugs', '1 bug confirmado'], ['Detetive', '3 bugs confirmados'], ['Exterminador', '10 bugs confirmados']]),
];

/** O que mostrar: some exclusiva/evento que a pessoa não tem (e já não dá mais para ganhar),
 *  e de cada linha com níveis fica só o mais alto que tem (ou o 1º, apagado). */
export function conquistasParaMostrar(tem: Set<string>, soAsQueTem = false): Conquista[] {
  const agora = Date.now();
  const melhor = new Map<string, Conquista>();
  for (const c of CONQUISTAS) {
    if (c.linha && tem.has(c.chave) && (melhor.get(c.linha)?.nivel ?? 0) < (c.nivel ?? 0)) melhor.set(c.linha, c);
  }
  return CONQUISTAS.filter(c => {
    if (c.linha) return melhor.has(c.linha) ? melhor.get(c.linha) === c : !soAsQueTem && c.nivel === 1;
    if (tem.has(c.chave)) return true;
    if (soAsQueTem || c.exclusiva) return false;
    return !c.ate || agora < new Date(c.ate).getTime();
  });
}

// Avisa a tela (toast) quando o servidor devolve conquistas novas
function anunciar(novas: unknown) {
  if (Array.isArray(novas) && novas.length) {
    window.dispatchEvent(new CustomEvent('nx-conquista', { detail: novas }));
  }
}

/** Música pedida ao DJ (com o recibo dele) / tocada pela janela de música, ou live começada. */
export function registrarEventoPlacar(tipo: 'musica' | 'live', recibo?: string) {
  const roomId = useVoiceStore.getState().voiceRoomId;
  if (!roomId) return;
  api.post('/placar/evento', { roomId, tipo, recibo }).then(r => anunciar(r.data?.novas)).catch(() => {});
}

// Batimento a cada 45 s enquanto está numa call (o servidor só soma o tempo
// real que passou) + toast de conquista desbloqueada. Fica montado no app todo.
export function BatimentoPlacar() {
  const room = useVoiceStore(s => s.room);
  const roomId = useVoiceStore(s => s.voiceRoomId);
  const conectado = useVoiceStore(s => s.isConnected);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!room || !roomId || !conectado) return;
    const lp = room.localParticipant;
    let falando = 0;          // segundos falando desde o último batimento
    let desde = lp.isSpeaking ? Date.now() : 0;
    let ultimo = Date.now();
    const aoFalar = (sim: boolean) => {
      if (sim && !desde) desde = Date.now();
      if (!sim && desde) { falando += (Date.now() - desde) / 1000; desde = 0; }
    };
    lp.on(ParticipantEvent.IsSpeakingChanged, aoFalar);
    const bater = () => {
      const agora = Date.now();
      if (desde) { falando += (agora - desde) / 1000; desde = agora; }
      const passou = (agora - ultimo) / 1000;
      ultimo = agora;
      const body = { roomId, falando: Math.round(falando), camera: lp.isCameraEnabled ? Math.round(passou) : 0 };
      falando = 0;
      api.post('/placar/batimento', body).then(r => anunciar(r.data?.novas)).catch(() => {});
    };
    bater(); // começa a contar já na entrada
    const t = setInterval(bater, 45_000);
    return () => { clearInterval(t); lp.off(ParticipantEvent.IsSpeakingChanged, aoFalar); };
  }, [room, roomId, conectado]);

  useEffect(() => {
    const fila: string[] = [];
    let ativo = false;
    const proxima = () => {
      const c = fila.shift();
      if (!c) { ativo = false; setToast(null); return; }
      ativo = true;
      setToast(c);
      setTimeout(proxima, 5000);
    };
    const ouvir = (e: Event) => {
      fila.push(...((e as CustomEvent).detail as string[]));
      if (!ativo) proxima();
    };
    window.addEventListener('nx-conquista', ouvir);
    return () => window.removeEventListener('nx-conquista', ouvir);
  }, []);

  const c = CONQUISTAS.find(x => x.chave === toast);
  return (
    <AnimatePresence>
      {c && (
        <motion.div
          key={c.chave}
          role="status"
          initial={{ opacity: 0, y: -24, scale: 0.96 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -16 }}
          transition={{ type: 'spring', stiffness: 320, damping: 24 }}
          className="fixed z-[70] top-4 left-1/2 -translate-x-1/2 w-[min(92vw,380px)] flex items-center gap-3.5 px-4 py-3 rounded-2xl
                     bg-[#141019]/95 border shadow-2xl"
          style={{ borderColor: `${LIMA}88`, boxShadow: `0 0 24px ${LIMA}33` }}
        >
          <Hexagono chave={c.chave} emoji={c.emoji} ativo tamanho={56} />
          <div className="min-w-0">
            <p className="text-[10px] font-black tracking-[2px] uppercase" style={{ color: LIMA }}>Conquista desbloqueada</p>
            <b className="block text-white text-lg leading-tight">{c.nome}</b>
            <small className="text-[#a99cb8] text-xs">{c.meta}</small>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

const HEX = 'polygon(25% 3%, 75% 3%, 100% 50%, 75% 97%, 25% 97%, 0% 50%)';
export function Hexagono({ chave, emoji, ativo, tamanho = 44 }: { chave?: string; emoji: string; ativo: boolean; tamanho?: number }) {
  const [semArte, setSemArte] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  // A imagem pode falhar antes de o React ligar o onError (vinda do servidor): confere ao montar
  useEffect(() => { const i = img.current; if (i?.complete && !i.naturalWidth) setSemArte(true); }, [chave]);
  // Com arte: o próprio hexágono 3D (bloqueada fica cinza e apagada). Arte ainda não chegou: emoji.
  if (chave && !semArte) return (
    // eslint-disable-next-line @next/next/no-img-element
    <img ref={img} src={`/conquistas/${chave}.webp`} alt="" draggable={false} width={tamanho} height={tamanho} onError={() => setSemArte(true)}
      className={cn('shrink-0 select-none object-contain transition-[filter,opacity]', ativo ? 'drop-shadow-[0_4px_10px_rgba(0,0,0,0.5)]' : 'grayscale opacity-30')}
      style={{ width: tamanho, height: tamanho }} />
  );
  return (
    <div className="shrink-0 grid place-items-center" style={{ width: tamanho, height: tamanho * 0.9, clipPath: HEX, background: ativo ? LIMA : '#2a2433' }}>
      <div className="grid place-items-center" style={{ width: tamanho - 4, height: tamanho * 0.9 - 4, clipPath: HEX, background: ativo ? '#18131f' : '#1a1620' }}>
        <span className={cn(!ativo && 'grayscale opacity-30')} style={{ fontSize: tamanho * 0.42 }}>{emoji}</span>
      </div>
    </div>
  );
}

/** Conquistas desbloqueadas de alguém, no cartão de perfil. Some se não tiver nenhuma. */
export function FaixaConquistas({ userId, className }: { userId?: string; className?: string }) {
  const [chaves, setChaves] = useState<Set<string> | null>(null);
  useEffect(() => {
    if (!userId) return;
    let vivo = true;
    api.get(`/placar/usuario/${userId}`)
      .then(r => { if (vivo) setChaves(new Set((r.data?.desbloqueadas || []).map((c: any) => c.chave))); })
      .catch(() => {});
    return () => { vivo = false; };
  }, [userId]);
  const lista = chaves ? conquistasParaMostrar(chaves, true) : [];
  if (!lista.length) return null;
  return (
    <div className={className}>
      <p className="text-[10px] font-extrabold uppercase tracking-wider text-[#8a8095] mb-1">Conquistas</p>
      <div className="flex flex-wrap gap-1">
        {lista.map(c => <ConquistaComDica key={c.chave} c={c} />)}
      </div>
    </div>
  );
}

// Ícone da conquista com o cartão de descrição ao passar o mouse (ou focar pelo teclado/toque).
// Vai para o body com posição fixa: assim não é cortado pelo cartão de perfil e não sai da tela.
function ConquistaComDica({ c }: { c: (typeof CONQUISTAS)[number] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number; abaixo: boolean } | null>(null);
  const abrir = () => {
    const r = ref.current?.getBoundingClientRect();
    if (!r) return;
    const meia = 100; // metade da largura do cartão (200px)
    const x = Math.min(window.innerWidth - meia - 8, Math.max(meia + 8, r.left + r.width / 2));
    const abaixo = r.top < 190; // sem espaço em cima: mostra embaixo
    setPos({ x, y: abaixo ? r.bottom + 8 : r.top - 8, abaixo });
  };
  const fechar = () => setPos(null);
  return (
    <div ref={ref} tabIndex={0} role="img" aria-label={`${c.nome}: ${c.meta}`}
      onMouseEnter={abrir} onMouseLeave={fechar} onFocus={abrir} onBlur={fechar}
      className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-[#c8f53b]/60">
      <Hexagono chave={c.chave} emoji={c.emoji} ativo tamanho={40} />
      {pos && createPortal(
        <div role="tooltip"
          className="fixed z-[90] w-[200px] pointer-events-none rounded-xl bg-[#1b1622] border border-[var(--th-line-2)]
                     shadow-[0_12px_32px_rgba(0,0,0,0.55)] px-4 pt-3 pb-3.5 text-center"
          style={{ left: pos.x, top: pos.y, transform: `translate(-50%, ${pos.abaixo ? '0' : '-100%'})` }}>
          <div className="flex justify-center mb-1.5"><Hexagono chave={c.chave} emoji={c.emoji} ativo tamanho={84} /></div>
          <p className="text-[11px] text-[#a99cb8]">{c.exclusiva ? 'Conquista exclusiva' : 'Conquista'}</p>
          <b className="block text-white text-[15px] font-black uppercase tracking-wide leading-tight">{c.nome}</b>
          <p className="text-[12px] text-[#a99cb8] mt-0.5">{c.meta}</p>
        </div>,
        document.body,
      )}
    </div>
  );
}

type Tipo = 'tempo' | 'fala' | 'dj';
const ABAS: { tipo: Tipo; nome: string }[] = [
  { tipo: 'tempo', nome: 'Tempo em call' },
  { tipo: 'fala', nome: 'Quem mais fala' },
  { tipo: 'dj', nome: 'DJ da mesa' },
];
interface Linha { userId: string; nome: string; avatarUrl: string | null; moldura?: string | null; valor: number }

function formatar(tipo: Tipo, v: number) {
  if (tipo === 'dj') return `${v} ${v === 1 ? 'música' : 'músicas'}`;
  if (v < 3600) return `${Math.max(1, Math.round(v / 60))} min`;
  return `${(v / 3600).toLocaleString('pt-BR', { maximumFractionDigits: 1, minimumFractionDigits: 1 })} h`;
}

/** Aba "Placar" do painel da chamada. */
export function PainelPlacar({ serverId }: { serverId: string }) {
  const eu = useAuthStore(s => s.user?.id);
  const [tipo, setTipo] = useState<Tipo>('tempo');
  const [dados, setDados] = useState<{ itens: Linha[]; eu: { posicao: number | null; valor: number } } | null>(null);
  const [conq, setConq] = useState<Set<string>>(new Set());
  const pedido = useRef(0);

  const carregar = useCallback(() => {
    const n = ++pedido.current;
    api.get(`/placar/servidor/${serverId}`, { params: { tipo } })
      .then(r => { if (n === pedido.current) setDados(r.data); })
      .catch(() => { if (n === pedido.current) setDados({ itens: [], eu: { posicao: null, valor: 0 } }); });
  }, [serverId, tipo]);

  useEffect(() => { setDados(null); carregar(); }, [carregar]);
  useEffect(() => {
    api.get('/placar/conquistas').then(r => setConq(new Set((r.data?.desbloqueadas || []).map((c: any) => c.chave)))).catch(() => {});
  }, []);

  const max = Math.max(1, ...(dados?.itens.map(i => i.valor) || [1]));
  const euNaLista = dados?.itens.some(i => i.userId === eu);

  return (
    <div className="flex-1 overflow-y-auto p-4">
      <h3 className="text-[19px] font-black leading-[1.05] text-white mb-3">
        Quem mora<br /><span style={{ color: LIMA }}>na call?</span>
      </h3>

      <div role="tablist" className="flex gap-1.5 mb-3 flex-wrap">
        {ABAS.map(a => (
          <button key={a.tipo} role="tab" aria-selected={tipo === a.tipo} onClick={() => setTipo(a.tipo)}
            className={cn('h-7 px-2.5 rounded-full text-[11px] font-bold border transition-colors',
              tipo === a.tipo ? 'text-[#14180a] border-transparent' : 'text-[#a99cb8] border-[var(--th-line-2)] hover:text-white')}
            style={tipo === a.tipo ? { background: LIMA } : undefined}>
            {a.nome}
          </button>
        ))}
      </div>

      {!dados ? (
        <p className="text-[#786e83] text-xs py-6 text-center">Carregando…</p>
      ) : dados.itens.length === 0 ? (
        <p className="text-[#786e83] text-xs py-6 text-center leading-relaxed">
          Ninguém pontuou aqui ainda.<br />O placar começa a contar a partir de agora.
        </p>
      ) : (
        <ol className="space-y-1">
          {dados.itens.map((l, i) => (
            <LinhaPlacar key={l.userId} pos={i + 1} linha={l} tipo={tipo} max={max} souEu={l.userId === eu} indice={i} />
          ))}
          {!euNaLista && dados.eu.posicao && (
            <LinhaPlacar pos={dados.eu.posicao} tipo={tipo} max={max} souEu indice={dados.itens.length}
              linha={{ userId: eu || '', nome: 'Você', avatarUrl: null, valor: dados.eu.valor }} />
          )}
        </ol>
      )}
      <p className="text-[10px] text-[#786e83] mt-2">Cada servidor tem o seu placar.</p>

      <h4 className="text-[11px] text-[#786e83] uppercase tracking-[1.2px] font-bold mt-6 mb-3">Suas conquistas</h4>
      <div className="grid grid-cols-4 gap-x-1 gap-y-3">
        {conquistasParaMostrar(conq).map(c => {
          const ativo = conq.has(c.chave);
          return (
            <motion.div key={c.chave} title={`${c.nome} · ${c.meta}`} className="flex flex-col items-center text-center"
              whileHover={{ y: -3, scale: 1.06 }} transition={{ type: 'spring', stiffness: 400, damping: 15 }}>
              <Hexagono chave={c.chave} emoji={c.emoji} ativo={ativo} tamanho={52} />
              <b className={cn('text-[9.5px] leading-tight mt-1', ativo ? 'text-white' : 'text-[#8a8095]')}>{c.nome}</b>
              <small className={cn('text-[8.5px] leading-tight', ativo ? 'text-[#a99cb8]' : 'text-[#4a4354]')}>{c.meta}</small>
            </motion.div>
          );
        })}
      </div>
    </div>
  );
}

function LinhaPlacar({ pos, linha, tipo, max, souEu, indice }: { pos: number; linha: Linha; tipo: Tipo; max: number; souEu: boolean; indice: number }) {
  const primeiro = pos === 1;
  return (
    <motion.li
      initial={{ opacity: 0, x: 8 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ delay: indice * 0.04 }}
      className={cn('flex items-center gap-2 px-2 py-2 rounded-xl', souEu && 'bg-white/[0.04] border border-[var(--th-line-2)]')}
    >
      <span className={cn('w-4 text-center text-[13px] font-black tabular-nums', primeiro ? '' : 'text-[#8a8095]')}
        style={primeiro ? { color: LIMA } : undefined}>{pos}</span>
      <div className="relative shrink-0">
        <Moldura id={linha.moldura} espessura={2} />
        {linha.avatarUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={linha.avatarUrl} alt="" draggable={false} className="w-8 h-8 rounded-full object-cover" />
        ) : (
          <div className="w-8 h-8 rounded-full grid place-items-center text-[11px] font-black"
            style={primeiro ? { background: LIMA, color: '#14180a' } : { background: '#3b2d52', color: '#fff' }}>
            {getInitials(linha.nome)}
          </div>
        )}
        {primeiro && <span className="absolute -top-2 -right-1.5 text-[13px] rotate-12" aria-label="Primeiro lugar">👑</span>}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-2">
          <b className="text-xs text-white truncate">{souEu ? 'Você' : linha.nome}</b>
          <span className="text-[11px] font-black tabular-nums shrink-0" style={{ color: primeiro ? LIMA : '#fff' }}>
            {formatar(tipo, linha.valor)}
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-white/[0.06] mt-1.5 overflow-hidden">
          <motion.div className="h-full rounded-full" style={{ background: primeiro ? LIMA : '#6b6378' }}
            initial={{ width: 0 }} animate={{ width: `${Math.min(100, (linha.valor / max) * 100)}%` }}
            transition={{ duration: 0.6, delay: 0.1 + indice * 0.04, ease: 'easeOut' }} />
        </div>
      </div>
    </motion.li>
  );
}
