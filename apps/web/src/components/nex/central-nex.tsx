'use client';

// Central de recompensas Nex: Presença Nexus (7 dias), Roleta do dia e Missões.
// O servidor decide tudo (dia, prêmio, missão cumprida); aqui só mostra e anima.
import Link from 'next/link';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check, Loader2, Flame, Gift, Store, CalendarDays, Dices, Target } from 'lucide-react';
import { useNex, type MissaoNex } from '@/lib/nex';
import { MoedaNex, formatarNex } from '@/components/nex/moeda-nex';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { playRoletaTique, playRoletaVitoria } from '@/lib/sounds';
import { menosMovimento } from '@/lib/movimento';
import { ScratchCard } from '@/components/ui/scratch-card';

const ABAS = [
  { id: 'presenca', nome: 'Presença', Icone: CalendarDays },
  { id: 'roleta', nome: 'Roleta', Icone: Dices },
  { id: 'missoes', nome: 'Missões', Icone: Target },
] as const;

export function CentralNex() {
  const { dados, aberta, aba, fechar } = useNex();
  const [ganho, setGanho] = useState<{ nex: number; em: number } | null>(null);
  const comemorar = (nex: number) => { setGanho({ nex, em: Date.now() }); setTimeout(() => setGanho(null), 1800); };

  useEffect(() => {
    if (!aberta) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') fechar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [aberta, fechar]);

  const avisoAba = (id: string) => {
    if (!dados) return false;
    if (id === 'presenca') return !dados.presenca.pegouHoje;
    if (id === 'roleta') return dados.roleta.girosRestantes > 0;
    return dados.missoes.some(m => !m.resgatada && m.progresso >= m.meta);
  };

  return (
    <AnimatePresence>
      {aberta && (
        <motion.div className="fixed inset-0 z-[70] bg-black/70 flex items-center justify-center p-3 sm:p-4"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={fechar}>
          <motion.div
            initial={{ opacity: 0, y: 20, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 20 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            onClick={e => e.stopPropagation()}
            role="dialog" aria-label="Recompensas Nex"
            className={cn('relative w-full max-h-[calc(100dvh-24px)] overflow-y-auto nx-no-scrollbar rounded-[24px] border border-[#3a2a4d] bg-[#110c1a] shadow-[0_30px_90px_rgba(0,0,0,0.65)]',
              aba === 'roleta' ? 'max-w-[880px]' : 'max-w-[720px]')}
          >
            {/* Topo: abas + saldo */}
            <div className="sticky top-0 z-10 flex items-center gap-1.5 sm:gap-2 p-2.5 sm:p-3 border-b border-[#241a33] bg-[#110c1a]/95 backdrop-blur">
              <div className="flex gap-1 p-1 rounded-[14px] bg-[#1a1326]" role="tablist">
                {ABAS.map(a => (
                  <button key={a.id} role="tab" aria-selected={aba === a.id}
                    onClick={() => useNex.setState({ aba: a.id })}
                    className={cn('relative flex items-center gap-1.5 px-2 sm:px-4 py-2 rounded-[10px] text-[12px] sm:text-[13px] font-black transition-colors border',
                      aba === a.id
                        ? 'text-white border-[#ff8a3d] bg-gradient-to-b from-[#5b2a8a] to-[#2a1c45] shadow-[0_0_14px_rgba(255,138,61,0.45)]'
                        : 'text-[#a99fc0] border-transparent hover:text-white')}>
                    <a.Icone className="hidden sm:block w-4 h-4" />
                    {a.nome}
                    {avisoAba(a.id) && <span className="absolute top-1.5 right-1.5 w-1.5 h-1.5 rounded-full bg-[#ff8a3d]" />}
                  </button>
                ))}
              </div>
              <Link href="/app/loja" onClick={fechar}
                className="ml-auto hidden sm:flex items-center gap-1.5 h-9 px-3 rounded-full text-[12px] font-black text-[#c9a6ff] border border-[#4d3560] hover:text-white hover:border-[#8b48ff]">
                <Store className="w-3.5 h-3.5" /> Loja
              </Link>
              <div className="ml-auto sm:ml-0 flex items-center gap-1.5 h-9 pl-2 pr-3 rounded-full bg-[#1a1326] border border-[#2e2340]">
                <MoedaNex className="w-6 h-6" />
                <b className="text-white text-sm tabular-nums">{dados ? formatarNex(dados.saldo) : '…'}</b>
                <span className="hidden sm:inline text-[11px] text-[#a99fc0] font-bold">Nex</span>
              </div>
              <button onClick={fechar} aria-label="Fechar" className="w-9 h-9 rounded-full grid place-items-center text-[#a99fc0] hover:text-white hover:bg-white/10">
                <X className="w-4 h-4" />
              </button>
            </div>

            {!dados ? (
              <div className="h-[380px] grid place-items-center"><Loader2 className="w-6 h-6 animate-spin text-[#8b48ff]" /></div>
            ) : aba === 'presenca' ? (
              <Presenca onGanhou={comemorar} />
            ) : aba === 'roleta' ? (
              <Roleta onGanhou={comemorar} />
            ) : (
              <Missoes onGanhou={comemorar} />
            )}

            {/* "+20 Nex" subindo quando ganha */}
            <AnimatePresence>
              {ganho && (
                <motion.div key={ganho.em} aria-live="polite"
                  initial={{ opacity: 0, y: 20, scale: 0.8 }} animate={{ opacity: 1, y: -10, scale: 1 }} exit={{ opacity: 0, y: -40 }}
                  transition={{ duration: 0.5 }}
                  className="pointer-events-none absolute z-20 inset-x-0 top-[22%] mx-auto w-max flex flex-col items-center">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/itens/mascote-recompensa.webp" alt="" className="w-40 h-40 object-contain drop-shadow-[0_14px_30px_rgba(0,0,0,0.5)] -mb-4" />
                  <span className="flex items-center gap-2 px-5 py-2.5 rounded-full text-white text-xl font-black shadow-[0_12px_40px_rgba(255,106,0,0.35)]"
                    style={{ background: 'linear-gradient(90deg, #ff6a00, #7a2cff)' }}>
                    <MoedaNex className="w-7 h-7" /> +{formatarNex(ganho.nex)} Nex
                  </span>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

/** Cartão "Presença de hoje" para a tela inicial: some depois de pegar. */
export function BannerPresenca() {
  const { dados, pegarPresenca, abrir } = useNex();
  const [pegando, setPegando] = useState(false);
  const [ganhou, setGanhou] = useState<number | null>(null);
  if (!dados || (dados.presenca.pegouHoje && ganhou === null)) return null;
  const p = dados.presenca;
  const valor = ganhou ?? p.valores[p.dia - 1];
  const pegar = async () => {
    setPegando(true);
    try { setGanhou(await pegarPresenca()); setTimeout(() => setGanhou(null), 2500); } catch (e: any) { toast(e.message, 'error'); }
    setPegando(false);
  };
  return (
    <div className="px-3 sm:px-5 pt-4 shrink-0">
      <div className="relative overflow-hidden rounded-[20px] flex items-center gap-3 sm:gap-4 p-3 sm:p-4 border border-white/10"
        style={{ background: 'linear-gradient(110deg, #7a2cff 0%, #b142f5 45%, #ff6a00 100%)' }}>
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_10%_120%,rgba(0,0,0,0.35),transparent_55%)]" />
        <MoedaNex className="relative w-14 h-14 sm:w-16 sm:h-16 shrink-0" />
        <div className="relative min-w-0 flex-1">
          <p className="text-[10px] sm:text-[11px] font-black uppercase tracking-[1.5px] text-white/85">Presença de hoje · dia {p.dia} de 7</p>
          <p className="text-white text-2xl sm:text-3xl font-black leading-tight">+{valor} <span className="text-base sm:text-lg">Nex</span></p>
          <div className="flex items-center gap-1 mt-1" aria-hidden>
            {p.valores.map((_, i) => (
              <span key={i} className={cn('rounded-full', i + 1 === p.dia ? 'w-2.5 h-2.5 bg-white' : i + 1 < p.dia ? 'w-2 h-2 bg-white/80' : 'w-2 h-2 bg-white/30')} />
            ))}
            <button onClick={() => abrir('presenca')} className="ml-2 text-[11px] font-bold text-white/90 hover:text-white underline-offset-2 hover:underline">
              Cada dia vale mais
            </button>
          </div>
        </div>
        <button onClick={pegar} disabled={pegando || ganhou !== null}
          className="relative shrink-0 h-11 px-5 rounded-full bg-[#110c1a] text-white text-sm font-black hover:bg-black active:scale-95 transition disabled:opacity-80">
          {pegando ? <Loader2 className="w-4 h-4 animate-spin" /> : ganhou !== null ? 'Pegou!' : 'Pegar'}
        </button>
      </div>
    </div>
  );
}

function BonusPlano() {
  const dados = useNex(s => s.dados)!;
  return dados.plano === 'gratis'
    ? <span className="text-[12px] text-[#a99fc0]">Nexus+ ganha <b className="text-white">+25%</b> e Pro <b className="text-white">+50%</b> em presença e missões</span>
    : <span className="text-[12px] text-[#ffb070] font-bold">Seu bônus {dados.plano === 'pro' ? 'Pro' : 'Nexus+'}: +{Math.round((dados.bonus - 1) * 100)}% já incluído</span>;
}

function Presenca({ onGanhou }: { onGanhou: (n: number) => void }) {
  const { dados, pegarPresenca } = useNex();
  const [pegando, setPegando] = useState(false);
  const p = dados!.presenca;
  const pegar = async () => {
    setPegando(true);
    try { onGanhou(await pegarPresenca()); } catch (e: any) { toast(e.message, 'error'); }
    setPegando(false);
  };
  const proximoValor = p.valores[p.pegouHoje ? (p.dia % 7) : p.dia - 1];

  return (
    <div className="px-4 sm:px-6 py-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/itens/banner-presenca.webp" alt="Presença Nexus: sua presença vale Nex" className="w-full max-w-[520px] mx-auto aspect-[16/9] object-cover rounded-[18px] border border-white/10 shadow-[0_14px_34px_rgba(0,0,0,0.45)]" />
      <h2 className="text-center text-3xl font-black text-white mt-4">Dia {p.dia} de 7</h2>
      <p className="text-center text-sm text-[#a99fc0] mt-1.5 max-w-[460px] mx-auto">
        Apareça todo dia: cada dia seguido vale mais e o sétimo é o grande. Faltou um dia, recomeça do 1.
      </p>
      {p.sequencia > 0 && (
        <p className="flex items-center justify-center gap-1.5 text-sm font-black text-[#ff8a3d] mt-2">
          <Flame className="w-4 h-4" /> {p.sequencia} {p.sequencia === 1 ? 'dia seguido' : 'dias seguidos'}
        </p>
      )}

      <div className="grid grid-cols-4 sm:grid-cols-7 gap-2 mt-5">
        {p.valores.map((v, i) => {
          const n = i + 1;
          const feito = n < p.dia || (n === p.dia && p.pegouHoje);
          const hoje = n === p.dia && !p.pegouHoje;
          const grande = n === 7;
          return (
            <div key={n} className={cn(
              'relative rounded-[16px] border text-center py-3 px-1 transition-all',
              grande && 'col-span-4 sm:col-span-1',
              hoje ? 'border-[#ff8a3d] bg-gradient-to-b from-[#2d1638] to-[#1a1326] shadow-[0_0_24px_rgba(255,106,0,0.2)]'
                : grande ? 'border-[#8b48ff] bg-gradient-to-b from-[#2e1a4d] to-[#1a1326]'
                : 'border-[#2e2340] bg-[#1a1326]',
              feito && 'opacity-55',
            )}>
              <div className={cn('text-[10px] font-black uppercase tracking-wider', hoje ? 'text-white' : grande ? 'text-[#c9a6ff]' : 'text-[#8d82a0]')}>
                {hoje ? 'Hoje' : `Dia ${n}`}
              </div>
              <div className="my-2 flex justify-center">
                {feito ? <span className="w-9 h-9 rounded-full grid place-items-center bg-[#2a1c45] text-[#3ddc84]"><Check className="w-5 h-5" /></span>
                  : grande ? <span className="relative"><MoedaNex className="w-11 h-11" /><Gift className="w-4 h-4 absolute -right-2 -bottom-1 text-[#ffb070]" /></span>
                  : <MoedaNex className="w-9 h-9" />}
              </div>
              <b className={cn('text-[15px] tabular-nums', grande ? 'text-[#ffd08a]' : 'text-white')}>+{v}</b>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col items-center gap-2 mt-6">
        <button onClick={pegar} disabled={p.pegouHoje || pegando}
          className="h-12 min-w-[240px] px-6 rounded-[14px] text-[15px] font-black text-white flex items-center justify-center gap-2
                     nx-btn bg-gradient-to-r from-[#ff6a00] to-[#7a2cff] hover:brightness-110 active:scale-[0.98] transition
                     disabled:opacity-50 disabled:active:scale-100">
          {pegando ? <Loader2 className="w-5 h-5 animate-spin" /> : <MoedaNex className="w-6 h-6" />}
          {p.pegouHoje ? `Volte amanhã: +${proximoValor} Nex` : `Pegar +${proximoValor} Nex`}
        </button>
        <BonusPlano />
      </div>
    </div>
  );
}

// Roleta estilo "abrir caixa": uma faixa de prêmios corre para o lado, freia e para no
// marcador. O servidor sorteia; aqui a faixa só é montada com o prêmio sorteado no ponto
// de parada. O movimento roda fora do React (requestAnimationFrame mexendo no transform),
// então o modo leve, que desliga transições de CSS, não trava o giro.
const VEL_MAX = 18; // cartas por segundo no embalo
const FREIO_SEG = 5.2;
const VAO = 8; // espaço entre as cartas (px)
const CHANFRO = 'polygon(22px 0, calc(100% - 22px) 0, 100% 22px, 100% calc(100% - 22px), calc(100% - 22px) 100%, 22px 100%, 0 calc(100% - 22px), 0 22px)';
type FaseRoleta = 'parada' | 'acelerando' | 'freando' | 'assentando';
type PremioRoleta = { nex: number; chance: number; nome?: string };

/** Só para enfeitar a faixa: os raros aparecem mais do que a chance real (quem sorteia é o servidor). */
function sortearVitrine(premios: PremioRoleta[]) {
  const pesos = premios.map(p => Math.max(p.chance, 5));
  let x = Math.random() * pesos.reduce((a, b) => a + b, 0);
  for (let i = 0; i < pesos.length; i++) { x -= pesos[i]; if (x < 0) return i; }
  return pesos.length - 1;
}

function corDoPremio(p: PremioRoleta) {
  if (p.nome) return '#ff5a1f';
  if (p.nex >= 300) return '#ffc93c';
  if (p.nex >= 150) return '#b45cff';
  if (p.nex >= 35) return '#3aa8ff';
  return '#ff8a3d';
}
// Prêmio real: a arte, o valor e a marca saem do nome que o servidor manda (ex.: "Giftcard Shopee R$ 100")
export function giftDe(nome: string) {
  // o valor é "R$ 100" ou, em prêmio sem preço, o tempo ("3 meses")
  const tempo = nome.match(/\d+\s*mes(es)?/i)?.[0] ?? '';
  const valor = (nome.match(/R\$\s*\d+/)?.[0] ?? '').replace(/\s/g, '') || tempo;
  return {
    valor,
    marca: nome.replace(/R\$\s*[\d.,]+/, '').replace(tempo, '').trim(),
    arte: /spotify/i.test(nome) ? '/itens/giftcard-spotify.webp' : /league|lol/i.test(nome) ? '/itens/giftcard-lol.webp' : '/itens/giftcard-shopee.webp',
  };
}
const rotuloPremio = (p: PremioRoleta) => (p.nome ? `Gift ${giftDe(p.nome).valor}` : `${p.nex} Nex`);

const PILHA: Record<number, string[]> = {
  1: ['left-[14%] top-[14%]'],
  2: ['left-0 top-[24%]', 'left-[28%] top-[4%]'],
  3: ['left-0 top-[28%]', 'left-[28%] top-[30%]', 'left-[14%] top-0'],
};
function ArtePremio({ p }: { p: PremioRoleta }) {
  // eslint-disable-next-line @next/next/no-img-element
  if (p.nome) return <img src={giftDe(p.nome).arte} alt="" draggable={false} className="w-[94%] -rotate-6 rounded-[6px] shadow-[0_6px_14px_rgba(0,0,0,0.55)]" />;
  const n = p.nex >= 60 ? 3 : p.nex >= 20 ? 2 : 1;
  return (
    <div className="relative h-[82%] max-w-full aspect-square">
      {PILHA[n].map((pos, i) => <MoedaNex key={i} className={cn('absolute w-[72%] h-[72%]', pos)} />)}
    </div>
  );
}

function CartaPremio({ p, largura, vencedor }: { p: PremioRoleta; largura: number; vencedor: boolean }) {
  const cor = corDoPremio(p);
  return (
    <div className={cn('relative shrink-0 h-full rounded-[12px] flex flex-col items-center pb-2', vencedor && 'nx-roleta-vencedor')}
      style={{
        width: largura,
        background: 'linear-gradient(180deg, #241838 0%, #150e22 72%)',
        boxShadow: `inset 0 -3px 0 ${cor}, inset 0 -30px 28px -20px ${cor}aa, inset 0 0 0 1px ${cor}45`,
      }}>
      <div className="flex-1 w-full grid place-items-center px-2 pt-2"><ArtePremio p={p} /></div>
      <span className="text-[13px] sm:text-[15px] font-black text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.8)]">{rotuloPremio(p)}</span>
    </div>
  );
}

function Roleta({ onGanhou }: { onGanhou: (n: number) => void }) {
  const { dados, girar, carregar } = useNex();
  const r = dados!.roleta;
  const [girando, setGirando] = useState(false);
  const [resultado, setResultado] = useState<string>('');
  const [giftGanho, setGiftGanho] = useState<string | null>(null);
  // a faixa guarda o próprio prêmio, não a posição na lista: o giftcard some da lista quando o estoque acaba
  const vitrine = (n: number) => Array.from({ length: n }, () => r.premios[sortearVitrine(r.premios)]);
  const [faixa, setFaixa] = useState<PremioRoleta[]>(() => vitrine(16));
  const tamFaixa = useRef(16);
  tamFaixa.current = faixa.length;
  const desmontou = useRef(false);
  const [vencedor, setVencedor] = useState(-1);
  const [largura, setLargura] = useState(132);

  const caixaRef = useRef<HTMLDivElement>(null);
  const trilhoRef = useRef<HTMLDivElement>(null);
  const marcadorRef = useRef<HTMLDivElement>(null);
  // pos = qual carta está sob o marcador (com fração); a tela é calculada a partir dela
  const g = useRef({
    pos: 4, vel: 0, fase: 'parada' as FaseRoleta, t0: 0, de: 0, dist: 0, dur: 0, alvo: 4,
    ultimo: 0, raf: 0, sob: -1, kick: 0, cw: 0, aoParar: () => {},
  });

  const aplicar = () => {
    const s = g.current, el = trilhoRef.current;
    if (el) el.style.transform = `translate3d(${s.cw / 2 - (s.pos * (largura + VAO) + largura / 2)}px,0,0)`;
  };
  const aplicarRef = useRef(aplicar);
  aplicarRef.current = aplicar;
  // a faixa mudou (giro novo): reposiciona antes de pintar, sem pulo
  useLayoutEffect(() => aplicarRef.current(), [faixa, largura]);

  useEffect(() => {
    const el = caixaRef.current;
    if (!el) return;
    desmontou.current = false;
    const medir = () => {
      g.current.cw = el.clientWidth;
      setLargura(el.clientWidth < 480 ? 104 : 132);
      aplicarRef.current();
    };
    medir();
    const ro = new ResizeObserver(medir);
    ro.observe(el);
    return () => {
      ro.disconnect(); cancelAnimationFrame(g.current.raf);
      // fechou a central no meio do giro: o prêmio já foi dado no servidor, então avisa mesmo assim
      desmontou.current = true;
      if (g.current.fase === 'freando' || g.current.fase === 'assentando') g.current.aoParar();
    };
  }, []);

  const quadro = (agora: number) => {
    const s = g.current;
    const dt = s.ultimo ? Math.min(0.05, (agora - s.ultimo) / 1000) : 0;
    s.ultimo = agora;
    if (s.fase === 'acelerando') {
      s.vel = Math.min(VEL_MAX, s.vel + VEL_MAX * dt * 2.5);
      s.pos += s.vel * dt;
      // servidor demorando: põe mais cartas à frente para a faixa nunca acabar
      if (s.pos > tamFaixa.current - 30) { tamFaixa.current += 40; setFaixa(f => f.concat(vitrine(40))); }
    } else if (s.fase === 'freando') {
      const u = Math.min(1, (agora - s.t0) / s.dur);
      const novo = s.de + s.dist * (1 - Math.pow(1 - u, 3));
      s.vel = dt ? (novo - s.pos) / dt : s.vel;
      s.pos = novo;
      if (u >= 1) { s.fase = 'assentando'; s.t0 = agora; s.de = s.pos; }
    } else if (s.fase === 'assentando') {
      // para fora do centro e desliza até o meio da carta, como nas caixas dos jogos
      const u = Math.min(1, (agora - s.t0) / 500);
      s.pos = s.de + (s.alvo - s.de) * (1 - Math.pow(1 - u, 3));
      s.vel = 0;
      if (u >= 1) { s.pos = s.alvo; s.fase = 'parada'; s.aoParar(); }
    }
    aplicar();
    // "tic" a cada carta que cruza o marcador
    const sob = Math.round(s.pos);
    if (sob !== s.sob) {
      if (s.sob !== -1 && s.fase !== 'parada') { s.kick = 1; playRoletaTique(); }
      s.sob = sob;
    }
    s.kick *= Math.exp(-dt * 14);
    if (marcadorRef.current) marcadorRef.current.style.transform = `scaleX(${1 + 0.8 * s.kick})`;
  };
  const passo = useRef(quadro);
  passo.current = quadro;

  const animar = () => {
    const s = g.current;
    if (s.raf) return;
    s.ultimo = 0;
    const loop = (t: number) => {
      passo.current(t);
      if (g.current.fase !== 'parada') { g.current.raf = requestAnimationFrame(loop); return; }
      g.current.raf = 0;
      if (marcadorRef.current) marcadorRef.current.style.transform = '';
    };
    s.raf = requestAnimationFrame(loop);
  };

  const girarAgora = async () => {
    const s = g.current;
    if (s.fase !== 'parada') return;
    setGirando(true); setResultado(''); setVencedor(-1);
    // nova faixa: mantém as cartas que estão na tela e põe prêmios novos à frente
    const atual = Math.round(s.pos), base = Math.max(0, atual - 6);
    const nova = faixa.slice(base, atual + 7).concat(vitrine(70));
    s.pos -= base; s.sob -= base;
    setFaixa(nova);
    const inicio = performance.now();
    s.fase = 'acelerando'; s.vel = Math.max(s.vel, 4);
    animar();
    try {
      const { indice, ganhou, premio } = await girar();
      // pega embalo por pelo menos 0,6 s mesmo com o servidor rápido
      await new Promise(res => setTimeout(res, Math.max(0, 600 - (performance.now() - inicio))));
      // freia na velocidade em que está e para na carta sorteada (um pouco fora do centro)
      const v = Math.max(s.vel, 8);
      const alvo = Math.ceil(s.pos + (v * (menosMovimento() ? 1.5 : FREIO_SEG)) / 3);
      const ganho: PremioRoleta = premio ? { nex: 0, chance: 0, nome: premio } : r.premios[indice]?.nex === ganhou ? r.premios[indice] : { nex: ganhou, chance: 0 };
      setFaixa(f => { const c = f.length > alvo + 6 ? [...f] : f.concat(vitrine(alvo + 8 - f.length)); c[alvo] = ganho; return c; });
      const fora = (Math.random() - 0.5) * 0.6;
      s.alvo = alvo; s.de = s.pos; s.dist = alvo + fora - s.pos; s.dur = ((3 * s.dist) / v) * 1000; s.t0 = performance.now();
      s.aoParar = () => {
        setGirando(false);
        setVencedor(alvo);
        playRoletaVitoria(!!premio || ganhou >= 150);
        if (premio) {
          setResultado(`🎁 Você ganhou: ${premio}!`);
          setGiftGanho(premio);
          toast(`Parabéns! Você ganhou ${premio}. Fale com um ADM do Nexus para receber.`, 'success');
        } else {
          setResultado(`Saiu +${ganhou} Nex!`);
          onGanhou(ganhou);
        }
        carregar();
      };
      if (desmontou.current) { s.fase = 'parada'; s.aoParar(); return; }
      s.fase = 'freando';
    } catch (e: any) {
      // deu erro: a faixa só desacelera e para, sem prêmio
      s.aoParar = () => {};
      s.alvo = Math.round(s.pos) + 1; s.de = s.pos; s.dist = s.alvo - s.pos; s.dur = 900; s.t0 = performance.now();
      if (s.alvo > tamFaixa.current - 4) setFaixa(f => f.concat(vitrine(10)));
      s.fase = 'freando';
      setGirando(false); toast(e.message, 'error');
    }
  };

  const destaques = [...r.premios].sort((a, b) => (b.nome ? 1 : 0) - (a.nome ? 1 : 0) || b.nex - a.nex).slice(0, 3);
  const podeGirar = r.girosRestantes > 0 && !girando;

  return (
    <div className="px-3 sm:px-6 pt-6 pb-6"
      style={{ background: 'radial-gradient(ellipse 70% 45% at 50% 0%, rgba(122,44,255,0.28), transparent 70%), radial-gradient(ellipse 40% 30% at 0% 30%, rgba(255,106,0,0.12), transparent 70%), radial-gradient(ellipse 40% 30% at 100% 30%, rgba(255,106,0,0.12), transparent 70%)' }}>
      <AnimatePresence>{giftGanho && <GiftcardGanho premio={giftGanho} onFechar={() => setGiftGanho(null)} />}</AnimatePresence>

      <div className="text-center">
        <div className="flex items-center justify-center gap-3">
          <span aria-hidden className="hidden sm:block h-px flex-1 max-w-[110px] bg-gradient-to-r from-transparent to-[#8b48ff]" />
          <h2 className="text-[25px] sm:text-[36px] leading-none font-black uppercase tracking-tight">
            <span className="bg-gradient-to-b from-white to-[#c9c2da] bg-clip-text text-transparent">Sua sorte em </span>
            <span className="bg-gradient-to-b from-[#ffd166] to-[#ff6a00] bg-clip-text text-transparent">movimento</span>
          </h2>
          <span aria-hidden className="hidden sm:block h-px flex-1 max-w-[110px] bg-gradient-to-l from-transparent to-[#8b48ff]" />
        </div>
        <p className="mt-2 text-[13px] sm:text-[15px] text-[#c9bfe0]">
          {r.giros > 1 ? 'Dois giros grátis por dia no Pro.' : 'Um giro grátis por dia.'} Qual será o seu prêmio?
        </p>
      </div>

      {/* faixa de prêmios com moldura chanfrada e o marcador no meio */}
      <div className="relative mt-6 mx-auto">
        <span aria-hidden className="absolute top-1/2 -left-3 w-20 h-[2px] -mt-px bg-gradient-to-r from-transparent via-[#ff8a3d] to-transparent blur-[1px]" />
        <span aria-hidden className="absolute top-1/2 -right-3 w-20 h-[2px] -mt-px bg-gradient-to-r from-transparent via-[#ff8a3d] to-transparent blur-[1px]" />
        <div className="relative p-[3px]" style={{ clipPath: CHANFRO, background: 'linear-gradient(180deg, #a08cc8 0%, #3a2a5c 35%, #22163a 65%, #8a6fb8 100%)' }}>
          <div className="relative p-[10px] sm:p-[14px]" style={{ clipPath: CHANFRO, background: 'linear-gradient(180deg, #140d22, #0a0612)' }}>
            <div ref={caixaRef} className="relative h-[150px] sm:h-[178px] overflow-hidden"
              style={{ maskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)', WebkitMaskImage: 'linear-gradient(90deg, transparent, #000 8%, #000 92%, transparent)' }}>
              <div ref={trilhoRef} className="absolute inset-y-0 left-0 flex will-change-transform" style={{ gap: VAO }} aria-hidden>
                {faixa.map((p, i) => <CartaPremio key={i} p={p} largura={largura} vencedor={i === vencedor} />)}
              </div>
              {/* linha do marcador */}
              <div ref={marcadorRef} aria-hidden className="absolute inset-y-0 left-1/2 w-[2px] -ml-px bg-[#ffc93c] shadow-[0_0_10px_2px_rgba(255,201,60,0.75)]" />
            </div>
          </div>
        </div>
        {/* setas do marcador */}
        <span aria-hidden className="absolute -top-[6px] left-1/2 -ml-[13px] w-[26px] h-[20px] drop-shadow-[0_0_8px_rgba(255,180,40,0.9)]"
          style={{ clipPath: 'polygon(0 0, 100% 0, 50% 100%)', background: 'linear-gradient(180deg, #fff1b8, #ffb21f)' }} />
        <span aria-hidden className="absolute -bottom-[6px] left-1/2 -ml-[13px] w-[26px] h-[20px] drop-shadow-[0_0_8px_rgba(255,180,40,0.9)]"
          style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)', background: 'linear-gradient(0deg, #fff1b8, #ffb21f)' }} />
      </div>

      <div className="flex items-center gap-3 mt-5 text-[12px] sm:text-[14px] text-[#c9bfe0]">
        <span aria-hidden className="h-px flex-1 bg-gradient-to-r from-transparent to-[#4d3a70]" />
        O prêmio é o item que parar no marcador
        <span aria-hidden className="h-px flex-1 bg-gradient-to-l from-transparent to-[#4d3a70]" />
      </div>

      <div className="flex flex-col items-center mt-4">
        <div className={cn(podeGirar && 'drop-shadow-[0_0_18px_rgba(163,230,53,0.45)]')}>
          <button onClick={girarAgora} disabled={!podeGirar}
            className={cn('h-[56px] sm:h-[64px] min-w-[270px] sm:min-w-[400px] px-10 flex items-center justify-center gap-3 font-black uppercase tracking-tight transition active:scale-[0.98]',
              podeGirar ? 'text-[#142d05] hover:brightness-110' : 'text-[#8d82a0]',
              girando || r.girosRestantes <= 0 ? 'text-[17px] sm:text-[20px]' : 'text-[22px] sm:text-[28px]')}
            style={{
              clipPath: 'polygon(4% 0, 96% 0, 100% 50%, 96% 100%, 4% 100%, 0 50%)',
              background: podeGirar ? 'linear-gradient(180deg, #e2ff6a 0%, #9be22a 50%, #63b80e 100%)' : '#2a2238',
            }}>
            {girando ? 'Girando…' : r.girosRestantes <= 0 ? 'Próximo giro amanhã' : (
              <>Girar agora <span className="text-[12px] sm:text-[14px] px-3 py-1 rounded-full bg-[#1d4a0a] text-[#c8ff5a]">Grátis</span></>
            )}
          </button>
        </div>
        <p className="mt-2 text-[13px] sm:text-[15px] text-[#d8d0ea]">
          {r.girosRestantes > 0 ? `${r.girosRestantes} ${r.girosRestantes > 1 ? 'giros disponíveis' : 'giro disponível'} hoje` : 'Volte amanhã para girar de novo'}
        </p>
        <p className="h-6 mt-1 text-[15px] font-black text-[#ffb070]" aria-live="polite">{resultado}</p>
      </div>

      <div className="mt-3 rounded-[16px] border border-[#3a2a5c] bg-[#150e22]/80 flex flex-col sm:flex-row">
        <div className="flex items-center gap-2.5 px-5 py-3 sm:py-0 sm:w-[210px] border-b sm:border-b-0 sm:border-r border-[#2e2245]">
          <span aria-hidden className="w-[3px] h-5 rounded bg-[#ff6a00]" />
          <b className="text-[13px] sm:text-[15px] font-black text-white uppercase tracking-wide">Prêmios em destaque</b>
        </div>
        <div className="flex-1 grid grid-cols-3 divide-x divide-[#2e2245]">
          {destaques.map((p, i) => (
            <div key={i} className="flex flex-col items-center gap-1.5 py-3 px-1">
              <div className="h-16 sm:h-[72px] w-20 sm:w-24 grid place-items-center"><ArtePremio p={p} /></div>
              <span className="text-[11px] sm:text-[13px] font-bold text-white text-center leading-tight">{p.nome ? `${giftDe(p.nome).marca} ${giftDe(p.nome).valor}` : `${p.nex} Nex`}</span>
            </div>
          ))}
        </div>
      </div>

      {/* caixas que o dono já enviou: abre de novo para ver o código */}
      {!!dados?.presentes?.length && (
        <div className="mt-3 flex flex-wrap justify-center gap-2">
          {dados.presentes.map(p => (
            <button key={p.id} onClick={() => useNex.getState().verPresente(p.id)}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-full border border-[#ff6a00]/50 bg-[#ff6a00]/10 px-4 text-[13px] font-bold text-white hover:bg-[#ff6a00]/20">
              <Gift className="h-4 w-4 text-[#ffb36b]" /> {p.aberto ? 'Ver meu prêmio' : 'Abrir minha caixa'}: {giftDe(p.nome).marca}
            </button>
          ))}
        </div>
      )}

      <details className="mt-3 text-[12px] text-[#8d82a0] text-center">
        <summary className="cursor-pointer hover:text-white">Como funciona o sorteio</summary>
        <p className="mt-1.5 max-w-[460px] mx-auto">O sorteio é feito no servidor do Nexus. A faixa só mostra o resultado. Prêmios: {r.premios.map(p => (p.nome ? `${p.nome} (só no 1º giro do dia, contas com 7+ dias, estoque limitado)` : `${p.nex} Nex`)).join(' · ')}. A roleta nunca é vendida.</p>
      </details>
    </div>
  );
}

// Ganhou o giftcard na roleta: tela cheia com luz girando e a raspadinha do Nexus
function GiftcardGanho({ premio, onFechar }: { premio: string; onFechar: () => void }) {
  return (
    <motion.div className="fixed inset-0 z-[200] grid place-items-center bg-black/85 px-3 overflow-hidden"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div aria-hidden className="nx-gift-raios absolute left-1/2 top-1/2 w-[160vmax] h-[160vmax] -translate-x-1/2 -translate-y-1/2" />
      <div aria-hidden className="absolute inset-0" style={{ background: 'radial-gradient(circle at 50% 45%, rgba(255,106,0,0.35), rgba(122,44,255,0.18) 35%, transparent 60%)' }} />
      <button onClick={onFechar} aria-label="Fechar" className="absolute top-4 right-4 z-10 w-10 h-10 grid place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white">
        <X className="w-5 h-5" />
      </button>
      {/* sem scale: a raspadinha mede o espaço ao abrir e ficaria presa no tamanho encolhido */}
      <motion.div className="relative w-full max-w-[620px] text-center"
        initial={{ opacity: 0, y: 60 }} animate={{ opacity: 1, y: 0 }} transition={{ type: 'spring', stiffness: 220, damping: 18 }}>
        <p className="text-[13px] font-black tracking-[0.3em] text-[#ffb36b]">ROLETA DO NEX</p>
        <h2 className="mt-1 text-4xl sm:text-5xl font-black bg-gradient-to-r from-[#ffd166] via-[#ff6a00] to-[#b57bff] bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(255,106,0,0.45)]">
          VOCÊ GANHOU!
        </h2>
        <p className="mt-1 text-white/85 font-bold">{premio}</p>
        <div className="mt-2 w-full h-[min(68vh,520px)]">
          <ScratchCard
            amount={giftDe(premio).valor.toUpperCase()} brand="Nexus" tagline={giftDe(premio).marca}
            note="Prêmio da Roleta do Nex"
            code="#VOCEGANHOUSOLICITECOMOADM" codeFontSize={23}
            panelLabel="Raspe aqui com a moeda" hint="Raspe a faixa prateada para revelar"
            readyHint="Mostre isso para um ADM do Nexus." copyLabel="Copiar" copiedLabel="Copiado" revealLabel="Revelar o código"
            color="#5b21b6" cardBackground="linear-gradient(135deg, #ff6a00 0%, #c2185b 48%, #7a2cff 100%)"
            ink="#fff7ef" coin="#ffb547" paper="#fff6ea" textColor="#1a1028" mutedColor="#cfc3e6"
            background="transparent" cardWidth={560} style={{ textAlign: 'left' }}
            mark={/* eslint-disable-next-line @next/next/no-img-element */ <img src="/nexus-logo-full-2.webp" alt="" className="w-full h-full object-contain drop-shadow-[0_3px_8px_rgba(0,0,0,0.45)]" />}
          />
        </div>
      </motion.div>
    </motion.div>
  );
}

// Ícone 3D de cada missão (public/itens/icones); missão nova sem arte usa o emoji do servidor
const ARTE_MISSAO: Record<string, string> = {
  'call-1h': 'i-microfone', 'chat-10': 'i-chat', 'unidos-dia': 'i-gamepad', foto: 'i-camera', amigo: 'i-telefone',
  servidor: 'i-monitor', 'primeira-call': 'i-mic', 'presenca-7': 'i-fogo', 'unidos-10': 'i-taca', maratona: 'i-velocimetro',
};

function Missoes({ onGanhou }: { onGanhou: (n: number) => void }) {
  const { dados, resgatar } = useNex();
  const [resgatando, setResgatando] = useState<string | null>(null);
  const dia = dados!.missoes.filter(m => m.tipo === 'dia');
  const sempre = dados!.missoes.filter(m => m.tipo === 'sempre');
  const pegar = async (m: MissaoNex) => {
    setResgatando(m.id);
    try { onGanhou(await resgatar(m.id)); } catch (e: any) { toast(e.message, 'error'); }
    setResgatando(null);
  };
  const Lista = ({ itens }: { itens: MissaoNex[] }) => (
    <div className="grid gap-2">
      {itens.map(m => {
        const pronta = m.progresso >= m.meta;
        return (
          <div key={m.id} className={cn('flex items-center gap-3 rounded-[16px] border p-3',
            pronta && !m.resgatada ? 'border-[#ff8a3d]/60 bg-gradient-to-r from-[#2a1638] to-[#1a1326]' : 'border-[#2e2340] bg-[#1a1326]')}>
            <span className="w-11 h-11 rounded-[12px] grid place-items-center text-lg bg-[#2a1c45] shrink-0" aria-hidden>
              {ARTE_MISSAO[m.id]
                // eslint-disable-next-line @next/next/no-img-element
                ? <img src={`/itens/icones/${ARTE_MISSAO[m.id]}.webp`} alt="" className="w-8 h-8 object-contain drop-shadow-[0_3px_5px_rgba(0,0,0,0.5)]" />
                : m.icone}
            </span>
            <div className="flex-1 min-w-0">
              <b className={cn('block text-sm', m.resgatada ? 'text-[#8d82a0]' : 'text-white')}>{m.titulo}</b>
              <small className="block text-[11px] text-[#8d82a0]">{m.desc}</small>
              <div className="h-1.5 mt-1.5 rounded-full bg-[#2e2340] overflow-hidden">
                <div className="h-full rounded-full bg-gradient-to-r from-[#ff6a00] to-[#7a2cff]" style={{ width: `${Math.round((m.progresso / m.meta) * 100)}%` }} />
              </div>
            </div>
            <div className="shrink-0 text-right">
              {m.resgatada ? (
                <span className="flex items-center gap-1 text-[12px] font-black text-[#3ddc84]"><Check className="w-4 h-4" /> Feita</span>
              ) : pronta ? (
                <button onClick={() => pegar(m)} disabled={resgatando === m.id}
                  className="h-9 px-3 rounded-[11px] text-[12px] font-black text-white nx-btn bg-gradient-to-r from-[#ff6a00] to-[#7a2cff] flex items-center gap-1.5 disabled:opacity-60">
                  {resgatando === m.id ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <MoedaNex className="w-4 h-4" />} +{m.nex}
                </button>
              ) : (
                <span className="flex flex-col items-end">
                  <span className="flex items-center gap-1 text-[12px] font-black text-[#c9a6ff]"><MoedaNex className="w-4 h-4" /> +{m.nex}</span>
                  <span className="text-[11px] text-[#8d82a0] tabular-nums">{m.progresso}/{m.meta}</span>
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
  return (
    <div className="px-4 sm:px-6 py-6 space-y-5">
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-black uppercase tracking-[1.5px] text-[#ffb070]">Hoje</p>
          <span className="text-[11px] text-[#8d82a0]">Renova à meia-noite</span>
        </div>
        <Lista itens={dia} />
      </div>
      <div>
        <div className="flex items-center justify-between mb-2">
          <p className="text-[11px] font-black uppercase tracking-[1.5px] text-[#ffb070]">Pra sempre</p>
          <span className="text-[11px] text-[#8d82a0]">Uma vez só</span>
        </div>
        <Lista itens={sempre} />
      </div>
      <div className="flex justify-center"><BonusPlano /></div>
    </div>
  );
}
