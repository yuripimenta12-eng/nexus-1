'use client';

// Baús da loja Nex: abrir só com Nex, chances à mostra, sorteio no servidor.
import { useEsc } from '@/lib/use-esc';
import { menosMovimento } from '@/lib/movimento';
import { useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, animate } from 'framer-motion';
import { X, ChevronDown, Clock } from 'lucide-react';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import { useAuthStore } from '@/stores/auth.store';
import { RARIDADE, ICONES, SONS, SONS_ARTE, arteDoBau, type Raridade, type TipoItem, type TipoEfeito } from '@/lib/itens';
import { EfeitoPerfil } from '@/components/nex/efeito-perfil';
import { CenaShader, type TipoCena } from '@/components/nex/aura-shader';

const ARTE_BAUS = new Set(['bau-estreia', 'bau-aco', 'bau-neon', 'bau-som', 'bau-natal', 'bau-joias', 'bau-real', 'bau-cosmico']);
// Energia em volta de cada baú (no cartão e na hora de abrir); o de Natal tem neve e flocos
const ENERGIA: Record<string, { tipo: TipoEfeito; cores: string[] }> = {
  'bau-estreia': { tipo: 'energia', cores: ['#ff9a3d', '#ffd27a'] },
  'bau-aco': { tipo: 'energia', cores: ['#5b8cff', '#b366ff', '#9fd8ff'] },
  'bau-neon': { tipo: 'energia', cores: ['#b366ff', '#ff8a3d'] },
  'bau-som': { tipo: 'energia', cores: ['#ff5ad8', '#9b5cff', '#7fb2ff'] },
  'bau-natal': { tipo: 'natal', cores: ['#ffffff', '#d8f1ff'] },
  'bau-joias': { tipo: 'energia', cores: ['#ff2d4d', '#ff8cc6', '#b366ff'] },
  'bau-real': { tipo: 'energia', cores: ['#ffc23d', '#fff3a8', '#b366ff'] },
  'bau-cosmico': { tipo: 'energia', cores: ['#9b5cff', '#3ee0ff', '#ff9a3d'] },
};

/** Explosão de partículas na hora que o baú abre (uma vez, tela toda). */
function Explosao({ cor, forca = 1, confete }: { cor: string; forca?: number; confete?: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx || menosMovimento()) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = cv.getBoundingClientRect(), w = r.width, h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.scale(dpr, dpr);
    const cores = [cor, '#ffffff', '#ffe28a'];
    const ps = Array.from({ length: Math.round(110 * forca) }, () => {
      const a = Math.random() * 6.283, v = (140 + Math.random() * 460) * (0.8 + forca * 0.2);
      return { x: w / 2, y: h * 0.36, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 140, t: 1 + Math.random() * 3, c: cores[Math.floor(Math.random() * 3)], vida: 0, max: 0.8 + Math.random() * 1, q: false, giro: 0 };
    });
    // Lendária: chuva de confete dourado caindo do alto
    if (confete) for (let i = 0; i < 90; i++) ps.push({ x: Math.random() * w, y: -20 - Math.random() * h * 0.5, vx: (Math.random() - 0.5) * 60, vy: 60 + Math.random() * 120, t: 3 + Math.random() * 4, c: ['#ffc23d', '#fff3a8', '#ffffff', cor][i % 4], vida: 0, max: 3 + Math.random() * 1.5, q: true, giro: Math.random() * 6 });
    let raf = 0, ult = performance.now();
    const passo = (agora: number) => {
      const dt = Math.min(0.05, (agora - ult) / 1000); ult = agora;
      ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      let vivos = 0;
      for (const p of ps) {
        p.vida += dt; if (p.vida > p.max) continue; vivos++;
        const k = 1 - p.vida / p.max;
        if (p.q) { // confete: cai balançando e gira
          p.giro += dt * 6; p.x += (p.vx + Math.sin(p.giro) * 40) * dt; p.y += p.vy * dt;
          ctx.globalAlpha = Math.min(1, k * 3); ctx.fillStyle = p.c;
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.giro); ctx.fillRect(-p.t / 2, -p.t * Math.abs(Math.cos(p.giro)) / 2, p.t, p.t * 0.5 + 1); ctx.restore();
          continue;
        }
        p.vx *= 1 - 1.6 * dt; p.vy = p.vy * (1 - 1.6 * dt) + 280 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        ctx.globalAlpha = k; ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.t * (0.6 + k * 0.6), 0, 6.283); ctx.fill();
      }
      if (vivos) raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [cor]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none fixed inset-0 w-full h-full z-[3]" />;
}

/** Enquanto o baú carrega: faíscas vindo de longe e sendo sugadas para dentro dele, cada vez mais rápidas. */
function Carga({ cor }: { cor: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const cv = ref.current, ctx = cv?.getContext('2d');
    if (!cv || !ctx || menosMovimento()) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2), r = cv.getBoundingClientRect(), w = r.width, h = r.height;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); ctx.scale(dpr, dpr);
    const cx = w / 2, cy = h / 2, inicio = performance.now();
    const ps: { a: number; d: number; v: number; c: string }[] = [];
    let raf = 0, ult = inicio, acc = 0;
    const passo = (agora: number) => {
      const dt = Math.min(0.05, (agora - ult) / 1000); ult = agora;
      const t = (agora - inicio) / 1000;
      acc += dt * (30 + t * 60); // nasce mais faísca com o tempo
      while (acc > 1) { acc--; ps.push({ a: Math.random() * 6.283, d: 150 + Math.random() * 140, v: 0, c: Math.random() < 0.3 ? '#ffffff' : cor }); }
      ctx.clearRect(0, 0, w, h); ctx.globalCompositeOperation = 'lighter';
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.v += dt * (260 + t * 200); p.d -= p.v * dt; p.a += dt * 1.2;
        if (p.d < 14) { ps.splice(i, 1); continue; }
        const x = cx + Math.cos(p.a) * p.d, y = cy + Math.sin(p.a) * p.d * 0.8;
        const cauda = Math.min(26, p.v * 0.06);
        const x2 = cx + Math.cos(p.a - 0.04) * (p.d + cauda), y2 = cy + Math.sin(p.a - 0.04) * (p.d + cauda) * 0.8;
        ctx.globalAlpha = Math.min(1, (290 - p.d) / 80) * 0.9; ctx.strokeStyle = p.c; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x2, y2); ctx.stroke();
      }
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [cor]);
  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-[600px] h-[480px] max-w-[100vw]" />;
}

/** Número que conta subindo (prêmio em Nex). */
function Contador({ ate }: { ate: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (menosMovimento()) { setV(ate); return; }
    const c = animate(0, ate, { duration: 1.1, ease: 'easeOut', onUpdate: n => setV(Math.round(n)) });
    return () => c.stop();
  }, [ate]);
  return <>{formatarNex(v)}</>;
}
import { Avatar } from '@/components/ui/avatar';
import { ArteIcone, NomeComItens } from '@/components/nex/itens-visuais';
import { MoedaNex, formatarNex } from '@/components/nex/moeda-nex';

interface ItemP { id: string; nome: string; tipo: TipoItem; raridade: Raridade }
interface BauLoja { id: string; nome: string; preco: number; cor: string; desc: string; ate: string | null; premios: { item: ItemP | null; nex: number | null; chance: number }[] }
interface Resultado { premio: { tipo: 'item'; item: ItemP } | { tipo: 'nex'; nex: number }; repetido: boolean; reembolso: number; saldo: number }

/** Baú desenhado em SVG (cor de cada baú, brilho e fecho). */
export function BauArte({ cor, className, aberto, id: bauId }: { cor: string; className?: string; aberto?: boolean; id?: string }) {
  // Baú com arte 3D: aberto = cresce e brilha (a arte não abre a tampa)
  if (bauId && ARTE_BAUS.has(bauId)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={arteDoBau(bauId)} alt="" aria-hidden draggable={false}
        className={cn('object-contain select-none transition-[transform,filter] duration-300', className)}
        style={aberto ? { transform: 'scale(1.08)', filter: `drop-shadow(0 0 28px ${cor})` } : undefined} />
    );
  }
  const id = cor.replace('#', 'b');
  return (
    <svg viewBox="0 0 120 100" className={className} aria-hidden>
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={cor} stopOpacity=".95" /><stop offset="1" stopColor="#1a1126" /></linearGradient>
        <linearGradient id={`${id}c`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1c3d" /><stop offset="1" stopColor="#120c1b" /></linearGradient>
        <linearGradient id={`${id}o`} x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffe9a8" /><stop offset=".5" stopColor="#ffc23d" /><stop offset="1" stopColor="#a86b00" /></linearGradient>
        <radialGradient id={`${id}g`} cx=".5" cy=".5" r=".5"><stop offset="0" stopColor={cor} stopOpacity=".55" /><stop offset="1" stopColor={cor} stopOpacity="0" /></radialGradient>
      </defs>
      <ellipse cx="60" cy="90" rx="46" ry="8" fill={`url(#${id}g)`} />
      {/* corpo */}
      <rect x="18" y="46" width="84" height="40" rx="7" fill={`url(#${id}c)`} stroke={cor} strokeOpacity=".7" strokeWidth="1.5" />
      <rect x="18" y="46" width="84" height="8" fill={cor} opacity=".35" />
      {/* tampa */}
      <g style={{ transformOrigin: '60px 46px', transform: aberto ? 'rotate(-28deg) translateY(-6px)' : 'none', transition: 'transform .35s' }}>
        <path d="M18 46 V34 Q18 20 34 18 H86 Q102 20 102 34 V46 Z" fill={`url(#${id}t)`} stroke={cor} strokeWidth="1.5" />
        <path d="M30 24 Q60 16 90 24" stroke="#fff" strokeOpacity=".35" strokeWidth="2" fill="none" />
      </g>
      {/* cintas douradas e fecho */}
      <rect x="31" y="18" width="7" height="68" fill={`url(#${id}o)`} opacity=".9" />
      <rect x="82" y="18" width="7" height="68" fill={`url(#${id}o)`} opacity=".9" />
      <rect x="50" y="40" width="20" height="18" rx="4" fill={`url(#${id}o)`} stroke="#5c3a00" strokeWidth="1" />
      <path d="M57 50 l3 -4 3 4 -3 4 z" fill="#5c3a00" />
    </svg>
  );
}

const TIPO_NOME: Record<TipoItem, string> = { moldura: 'Moldura', icone: 'Ícone', efeito: 'Efeito de perfil', placa: 'Placa', som: 'Som de entrada', identidade: 'Placa de identificação' } as Record<TipoItem, string>;

function PremioGrande({ item, nex, nome, avatar }: { item: ItemP | null; nex: number | null; nome: string; avatar?: string | null }) {
  if (!item) return <MoedaNex className="w-28 h-28 drop-shadow-[0_10px_30px_rgba(255,138,61,0.6)]" />;
  if (item.tipo === 'moldura') return <div className="scale-[1.75]"><Avatar src={avatar} name={nome} size="xl" moldura={item.id} /></div>;
  if (item.tipo === 'icone') return <ArteIcone id={item.id} tamanho={120} className="drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)]" />;
  if (item.tipo === 'som' && SONS_ARTE.has(item.id)) return <img src={`/itens/sons/${item.id}.webp`} alt="" className="w-32 h-32 object-contain drop-shadow-[0_10px_24px_rgba(0,0,0,0.6)]" />;
  if (item.tipo === 'som') return <span className="text-[96px] leading-none">{SONS[item.id]}</span>;
  if (item.tipo === 'efeito') return <span className="relative block w-60 h-36 rounded-2xl overflow-hidden bg-black/40 border border-white/15"><EfeitoPerfil id={item.id} /></span>;
  return <div className="scale-[1.6]"><NomeComItens nome={nome} placa={item.id} className="text-white text-sm font-black max-w-[150px]" /></div>;
}

const faltam = (ate: string) => Math.max(0, Math.ceil((new Date(ate).getTime() - Date.now()) / 86_400_000));

/** Banner do evento (Natal) para os destaques da loja. */
export function BannerEvento({ onAbrir }: { onAbrir: () => void }) {
  const [natal, setNatal] = useState<BauLoja | null>(null);
  useEffect(() => { api.get('/loja/baus').then(({ data }) => setNatal(data.find((b: BauLoja) => b.id === 'bau-natal') || null)).catch(() => {}); }, []);
  if (!natal?.ate) return null;
  return (
    <div className="nx-bau-card relative overflow-hidden rounded-[22px] border border-white/10 mb-4 p-5 sm:p-6 flex items-center gap-4"
      style={{ background: 'radial-gradient(circle at 85% 40%, rgba(255,59,59,0.35), transparent 55%), linear-gradient(110deg, #1d0f1a, #12301e)' }}>
      <EfeitoPerfil tipo="natal" cores={['#ffffff', '#d8f1ff']} className="z-0" />
      <div className="relative z-10 min-w-0 flex-1 sm:pr-[44%]">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-[#ff3b3b] text-white">● Evento de Natal</span>
        <h3 className="text-white text-2xl sm:text-3xl font-black mt-2 leading-tight">O Baú de Natal chegou 🎄</h3>
        <p className="text-sm text-white/80 mt-1">Guirlanda, Pisca-pisca, gorro e boneco de neve. Só saem agora, até o Dia de Reis.</p>
        <div className="flex flex-wrap items-center gap-2 mt-3">
          <button onClick={onAbrir} className="h-10 px-5 rounded-full text-sm font-black text-[#120c1b] bg-[#c8f53b] hover:brightness-110">Abrir o baú</button>
          <span className="flex items-center gap-1.5 h-10 px-3 rounded-full text-xs font-black text-white border border-white/20"><Clock className="w-3.5 h-3.5" /> faltam {faltam(natal.ate)} dias</span>
        </div>
      </div>
      {/* No computador o baú ocupa a metade direita inteira do banner */}
      <span aria-hidden className="hidden sm:block absolute z-0 right-[4%] bottom-3 w-[36%] h-6 rounded-[50%] bg-black/50 blur-[10px]" />
      <BauArte id={natal.id} cor={natal.cor} className="nx-bau-arte relative z-10 w-28 h-24 shrink-0 sm:absolute sm:right-3 sm:inset-y-2 sm:w-[43%] sm:h-auto drop-shadow-[0_14px_30px_rgba(255,59,59,0.45)]" />
    </div>
  );
}

const ORDEM_RAR: Raridade[] = ['comum', 'rara', 'epica', 'lendaria'];
// borda 3D do botão: a cor do baú escurecida
const escurecer = (hex: string, f: number) => {
  const n = parseInt(hex.slice(1), 16);
  return `rgb(${Math.round(((n >> 16) & 255) * f)},${Math.round(((n >> 8) & 255) * f)},${Math.round((n & 255) * f)})`;
};

/** Cartão do baú na loja: vitrine com pedestal de luz, borda que acende onde o mouse está e botão 3D com o preço. */
function CartaoBau({ b, aberto, onChances, onAbrir }: { b: BauLoja; aberto: boolean; onChances: () => void; onAbrir: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  const mover = (e: React.MouseEvent) => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    el.style.setProperty('--mx', `${e.clientX - r.left}px`);
    el.style.setProperty('--my', `${e.clientY - r.top}px`);
  };
  const sempreItem = b.premios.length > 0 && b.premios.every(p => p.item);
  const raridades = ORDEM_RAR.filter(r => b.premios.some(p => p.item?.raridade === r));
  const melhor = raridades[raridades.length - 1];
  const chip = 'inline-flex items-center gap-1 h-6 px-2.5 rounded-full text-[10px] font-black uppercase tracking-wider border backdrop-blur-md';
  return (
    <div ref={ref} onMouseMove={mover} className="nx-bau-card nx-bau-vitrine relative rounded-[22px] p-px" style={{ ['--c' as string]: b.cor }}>
      <div className="relative h-full rounded-[21px] overflow-hidden flex flex-col"
        style={{ background: `radial-gradient(120% 65% at 50% 0%, ${b.cor}33, transparent 58%), linear-gradient(180deg,#1a1327 0%,#0f0a17 100%)` }}>
        <span aria-hidden className="nx-bau-luz" />
        <span aria-hidden className="absolute inset-x-10 top-0 h-px" style={{ background: `linear-gradient(90deg, transparent, ${b.cor}, transparent)` }} />

        <div className="absolute top-3 inset-x-3 z-[3] flex items-center justify-between gap-2">
          {b.ate
            ? <span className={chip} style={{ color: '#fff', background: '#ff3b3bd9', borderColor: '#ff8a8a' }}>● Natal · {faltam(b.ate)} dias</span>
            : sempreItem
              ? <span className={chip} style={{ color: '#e9ddff', background: 'rgba(20,12,34,0.55)', borderColor: 'rgba(255,255,255,0.14)' }}>✦ Sempre sai item</span>
              : <span />}
          {melhor && (
            <span className={chip} style={{ color: RARIDADE[melhor].cor, background: `${RARIDADE[melhor].cor}1a`, borderColor: `${RARIDADE[melhor].cor}55` }}>
              Até {RARIDADE[melhor].nome}
            </span>
          )}
        </div>

        {/* palco: cena do baú, facho de luz e pedestal */}
        <div className="relative h-48">
          {ARTE_BAUS.has(b.id) ? <CenaShader tipo={b.id as TipoCena} />
            : ENERGIA[b.id] && <EfeitoPerfil tipo={ENERGIA[b.id].tipo} cores={ENERGIA[b.id].cores} />}
          <span aria-hidden className="absolute left-1/2 bottom-7 -translate-x-1/2 w-[58%] h-28 opacity-50"
            style={{ background: `linear-gradient(0deg, ${b.cor}55, transparent)`, clipPath: 'polygon(18% 100%, 82% 100%, 100% 0, 0 0)' }} />
          <span aria-hidden className="nx-bau-chao absolute left-1/2 bottom-4 w-3/4 h-8 rounded-full blur-xl" style={{ background: b.cor }} />
          <span aria-hidden className="absolute left-1/2 bottom-5 -translate-x-1/2 w-[66%] h-6 rounded-[50%] border"
            style={{ borderColor: `${b.cor}88`, background: `radial-gradient(closest-side, ${b.cor}55, ${b.cor}10 70%, transparent)`, boxShadow: `0 0 24px ${b.cor}55, inset 0 0 12px ${b.cor}66` }} />
          <BauArte id={b.id} cor={b.cor} className="nx-bau-arte relative z-[1] w-full h-full px-10 pt-10 pb-6 drop-shadow-[0_16px_26px_rgba(0,0,0,0.55)]" />
        </div>

        <span aria-hidden className="mx-4 h-px" style={{ background: `linear-gradient(90deg, transparent, ${b.cor}66, transparent)` }} />
        <div className="relative px-4 pt-3 pb-4 flex-1 flex flex-col">
          <b className="text-white text-xl font-black tracking-tight">{b.nome}</b>
          <small className="mt-0.5 text-[12px] text-[#a99fc0] leading-snug">{b.desc}</small>
          <button onClick={onChances} aria-expanded={aberto}
            className="mt-3 self-start inline-flex items-center gap-2 h-7 pl-2 pr-2.5 rounded-full border border-white/10 bg-white/[0.04] text-[11px] font-bold text-[#d9cff0] hover:bg-white/[0.08] hover:text-white transition-colors">
            <span className="flex -space-x-1">
              {raridades.map(r => <span key={r} className="w-2.5 h-2.5 rounded-full ring-2 ring-[#140e1f]" style={{ background: RARIDADE[r].cor }} />)}
              {!raridades.length && <MoedaNex className="w-3.5 h-3.5" />}
            </span>
            O que sai e as chances
            <ChevronDown className={cn('w-3.5 h-3.5 transition-transform', aberto && 'rotate-180')} />
          </button>
          {aberto && (
            <div className="mt-2 grid gap-1">
              {b.premios.map((p, i) => (
                <div key={i} className="flex items-center justify-between text-[12px] rounded-lg bg-black/30 border border-white/[0.05] px-2.5 py-1.5">
                  <span className="flex items-center gap-2 min-w-0">
                    {p.item ? <span className="w-2 h-2 rounded-full shrink-0" style={{ background: RARIDADE[p.item.raridade].cor, boxShadow: `0 0 6px ${RARIDADE[p.item.raridade].cor}` }} /> : <MoedaNex className="w-3.5 h-3.5" />}
                    <span className="text-[#e6dff0] truncate">{p.item ? p.item.nome : `${formatarNex(p.nex || 0)} Nex`}</span>
                  </span>
                  <span className="text-[#a99fc0] tabular-nums">{p.chance}%</span>
                </div>
              ))}
              <p className="text-[11px] text-[#8d82a0] mt-1">Item que você já tem vira metade do valor em Nex.</p>
            </div>
          )}
          <div className="mt-auto pt-4">
            <button onClick={onAbrir} className="nx-bau-btn w-full"
              style={{ ['--c1' as string]: b.cor, ['--c2' as string]: '#7a2cff', ['--c3' as string]: escurecer(b.cor, 0.42) }}>
              <span>Abrir baú</span>
              <span className="nx-bau-preco"><MoedaNex className="w-5 h-5" />{formatarNex(b.preco)}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SecaoBaus({ onMudou }: { onMudou: () => void }) {
  const { user } = useAuthStore();
  const nome = user?.profile?.displayName || user?.username || 'Você';
  const [baus, setBaus] = useState<BauLoja[] | null>(null);
  const [chances, setChances] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<BauLoja | null>(null);
  const [fase, setFase] = useState<'tremendo' | 'estouro' | 'revelado'>('tremendo');
  useEsc(!!abrindo && fase === 'revelado', () => setAbrindo(null));
  const [res, setRes] = useState<Resultado | null>(null);

  useEffect(() => { api.get('/loja/baus').then(({ data }) => setBaus(data)).catch(() => setBaus([])); }, []);

  const abrir = async (b: BauLoja) => {
    setAbrindo(b); setFase('tremendo'); setRes(null);
    try {
      const [{ data }] = await Promise.all([api.post(`/loja/baus/${b.id}/abrir`), new Promise(r => setTimeout(r, 1500))]);
      // Suspense: a luz que vaza do baú já mostra a cor da raridade antes de estourar
      setRes(data); setFase('estouro'); onMudou();
      await new Promise(r => setTimeout(r, menosMovimento() ? 0 : 700));
      setFase('revelado');
    } catch (e: any) {
      setAbrindo(null);
      toast(e?.response?.data?.message || 'Não deu para abrir agora', 'error');
    }
  };

  const corPremio = res ? (res.premio.tipo === 'item' ? RARIDADE[res.premio.item.raridade].cor : '#ff8a3d') : '#ffffff';
  if (!baus) return <div className="grid gap-3 grid-cols-2 sm:grid-cols-[repeat(auto-fill,minmax(175px,1fr))]">{[0, 1, 2].map(i => <div key={i} className="h-[260px] rounded-2xl nx-skeleton" />)}</div>;
  return (
    <div className="space-y-3">
      <div className="grid gap-3 grid-cols-1 sm:grid-cols-[repeat(auto-fill,minmax(280px,1fr))]">
        {baus.map(b => (
          <CartaoBau key={b.id} b={b} aberto={chances === b.id} onChances={() => setChances(chances === b.id ? null : b.id)} onAbrir={() => abrir(b)} />
        ))}
      </div>
      <p className="text-xs text-[#8d82a0]">Baús abrem só com Nex, que você ganha jogando e nunca é vendido por dinheiro. O sorteio é feito no servidor do Nexus.</p>

      <AnimatePresence>
        {abrindo && (() => {
          const rar = res?.premio.tipo === 'item' ? res.premio.item.raridade : null;
          const forte = rar === 'lendaria' ? 2.2 : rar === 'epica' ? 1.6 : rar === 'rara' ? 1.2 : 1;
          const luz = fase === 'tremendo' ? abrindo.cor : corPremio;
          return (
          <motion.div className="fixed inset-0 z-[80] flex items-center justify-center p-4 overflow-hidden bg-[#06030b]/95 backdrop-blur-md"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            onClick={() => fase === 'revelado' && setAbrindo(null)}>
            {/* luz ambiente da cor do baú; na revelação vira a cor da raridade */}
            <div aria-hidden className="pointer-events-none absolute inset-0 transition-[background] duration-700"
              style={{ background: `radial-gradient(ellipse 60% 50% at 50% 42%, ${luz}${fase === 'revelado' ? '40' : '30'}, transparent 70%)` }} />
            {fase === 'revelado' && (
              <button onClick={() => setAbrindo(null)} aria-label="Fechar" className="absolute top-5 right-5 z-[6] w-10 h-10 grid place-items-center rounded-full bg-white/5 border border-white/10 text-white/70 hover:text-white hover:bg-white/10"><X className="w-5 h-5" /></button>
            )}
            <div className="relative z-[4] w-full max-w-[420px] text-center" onClick={e => e.stopPropagation()}>
              {fase !== 'revelado' ? (
                <div className="relative h-[300px]">
                  {ARTE_BAUS.has(abrindo.id) ? <CenaShader tipo={abrindo.id as TipoCena} />
                    : ENERGIA[abrindo.id] && <EfeitoPerfil tipo={ENERGIA[abrindo.id].tipo} cores={ENERGIA[abrindo.id].cores} />}
                  <Carga cor={luz} />
                  {/* luz escapando do baú: cresce, e no estouro fica da cor da raridade */}
                  <motion.div aria-hidden className="absolute left-1/2 top-1/2 w-80 h-80 rounded-full pointer-events-none"
                    style={{ x: '-50%', y: '-50%', background: `radial-gradient(circle, ${luz}cc, ${luz}00 62%)` }}
                    animate={fase === 'estouro' ? { scale: [1, 1.9], opacity: [0.8, 1] } : { scale: [0.55, 1.15], opacity: [0.35, 0.85] }}
                    transition={fase === 'estouro' ? { duration: 0.7, ease: 'easeIn' } : { duration: 1.5, ease: 'easeIn' }} />
                  <motion.div className="relative z-[1] h-full"
                    animate={fase === 'estouro'
                      ? { rotate: [0, -10, 10, -12, 12, -8, 8, 0], scale: [1.05, 1.18], filter: ['brightness(1.2)', 'brightness(2.4)'] }
                      : { rotate: [0, -2, 2, -4, 4, -6, 6, -7, 7, 0], scale: [1, 1.06], filter: ['brightness(1)', 'brightness(1.25)'] }}
                    transition={fase === 'estouro' ? { duration: 0.7 } : { rotate: { duration: 0.9, repeat: Infinity }, default: { duration: 1.5 } }}>
                    <BauArte id={abrindo.id} cor={abrindo.cor} aberto={fase === 'estouro'} className="w-full h-full px-12 py-10 drop-shadow-[0_24px_40px_rgba(0,0,0,0.65)]" />
                  </motion.div>
                  <p className="absolute inset-x-0 -bottom-2 text-white/85 font-black tracking-wide">
                    {fase === 'estouro' ? <span style={{ color: corPremio }}>{rar === 'lendaria' ? 'É LENDÁRIO!' : rar === 'epica' ? 'Épico!' : 'Abrindo…'}</span> : <>Abrindo o {abrindo.nome}<span className="nx-pontinhos" /></>}
                  </p>
                </div>
              ) : res && (
                <>
                  {/* clarão + onda de choque + explosão */}
                  <motion.div aria-hidden className="pointer-events-none fixed inset-0 z-[2]" style={{ background: `radial-gradient(circle at 50% 38%, #ffffff, ${corPremio}88 35%, transparent 70%)` }}
                    initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 0.8, ease: 'easeOut' }} />
                  {[0, 0.12].map(d => (
                    <motion.span key={d} aria-hidden className="pointer-events-none absolute left-1/2 top-[120px] w-40 h-40 rounded-full border-[3px] z-[3]"
                      style={{ x: '-50%', y: '-50%', borderColor: corPremio, boxShadow: `0 0 30px ${corPremio}` }}
                      initial={{ scale: 0.2, opacity: 1 }} animate={{ scale: 5, opacity: 0 }} transition={{ duration: 0.9, delay: d, ease: 'easeOut' }} />
                  ))}
                  <Explosao cor={corPremio} forca={forte} confete={rar === 'lendaria'} />

                  {/* palco do prêmio */}
                  <div className="relative h-[250px] grid place-items-center">
                    <motion.div aria-hidden className="absolute left-1/2 top-1/2 w-[620px] h-[620px] rounded-full pointer-events-none"
                      style={{ x: '-50%', y: '-50%', background: `repeating-conic-gradient(from 0deg, ${corPremio}55 0deg 6deg, transparent 6deg 20deg)`,
                        WebkitMaskImage: 'radial-gradient(circle, #000 10%, transparent 60%)', maskImage: 'radial-gradient(circle, #000 10%, transparent 60%)' }}
                      initial={{ opacity: 0, scale: 0.3 }} animate={{ opacity: 1, scale: 1, rotate: 360 }}
                      transition={{ rotate: { duration: 22, repeat: Infinity, ease: 'linear' }, default: { duration: 0.6 } }} />
                    <motion.div aria-hidden className="absolute left-1/2 top-1/2 w-[460px] h-[460px] rounded-full pointer-events-none"
                      style={{ x: '-50%', y: '-50%', background: `repeating-conic-gradient(from 9deg, #ffffff22 0deg 3deg, transparent 3deg 30deg)`,
                        WebkitMaskImage: 'radial-gradient(circle, #000 8%, transparent 55%)', maskImage: 'radial-gradient(circle, #000 8%, transparent 55%)' }}
                      initial={{ opacity: 0 }} animate={{ opacity: 1, rotate: -360 }}
                      transition={{ rotate: { duration: 34, repeat: Infinity, ease: 'linear' }, default: { duration: 0.8 } }} />
                    <div aria-hidden className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 w-56 h-56 rounded-full blur-2xl" style={{ background: `${corPremio}55` }} />
                    {/* brilhinhos piscando em volta */}
                    {Array.from({ length: 10 }, (_, i) => {
                      const a = (i / 10) * 6.283 + 0.3, raio = 105 + (i % 3) * 18;
                      return <motion.span key={i} aria-hidden className="absolute w-1.5 h-1.5 rounded-full bg-white"
                        style={{ left: `calc(50% + ${Math.cos(a) * raio}px)`, top: `calc(50% + ${Math.sin(a) * raio * 0.8}px)`, boxShadow: `0 0 8px 2px ${corPremio}` }}
                        animate={{ opacity: [0, 1, 0], scale: [0.4, 1.3, 0.4] }} transition={{ duration: 1.6 + (i % 4) * 0.3, repeat: Infinity, delay: 0.4 + i * 0.17 }} />;
                    })}
                    <motion.div className="relative z-[1]" initial={{ scale: 0, rotate: -14 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 200, damping: 13, delay: 0.1 }}>
                      <motion.div animate={menosMovimento() ? undefined : { y: [0, -8, 0] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }}>
                        <PremioGrande item={res.premio.tipo === 'item' ? res.premio.item : null} nex={res.premio.tipo === 'nex' ? res.premio.nex : null} nome={nome} avatar={user?.profile?.avatarUrl} />
                      </motion.div>
                    </motion.div>
                  </div>

                  {/* raridade, tipo e nome */}
                  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.35, duration: 0.4 }}>
                    <span className={cn('relative inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-[11px] font-black uppercase tracking-[0.2em] border overflow-hidden', (rar === 'lendaria' || rar === 'epica') && 'nx-reflexo')}
                      style={{ color: corPremio, borderColor: `${corPremio}77`, background: `${corPremio}1f`, boxShadow: `0 0 24px ${corPremio}44` }}>
                      ◆ {rar ? RARIDADE[rar].nome : 'Moedas Nex'}
                    </span>
                    <p className="mt-3 text-[11px] font-bold uppercase tracking-[0.18em] text-white/45">
                      {res.premio.tipo === 'item' ? TIPO_NOME[res.premio.item.tipo] : 'Direto no seu saldo'}
                    </p>
                    <h3 className="mt-1 text-[32px] leading-tight font-black text-white" style={{ textShadow: `0 0 28px ${corPremio}aa, 0 2px 0 rgba(0,0,0,0.4)` }}>
                      {res.premio.tipo === 'item' ? res.premio.item.nome : <span className="inline-flex items-center gap-2">+<Contador ate={res.premio.nex} /> Nex</span>}
                    </h3>
                  </motion.div>

                  <motion.div initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.55, duration: 0.4 }}
                    className="mt-4 rounded-[20px] border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
                    {res.repetido ? (
                      <p className="text-sm font-bold text-[#ffb070] flex items-center justify-center gap-1.5">Você já tinha esse item: virou +{formatarNex(res.reembolso)} <MoedaNex className="w-4 h-4" /></p>
                    ) : res.premio.tipo === 'item' ? (
                      <p className="text-sm font-bold text-[#3ddc84]">✓ Novo! Já está em Loja → Meus itens</p>
                    ) : (
                      <p className="text-sm font-bold text-[#ffb070]">✓ Adicionado ao seu saldo</p>
                    )}
                    <div className="flex gap-2 mt-3">
                      <button onClick={() => setAbrindo(null)} className="flex-1 h-11 rounded-[13px] text-sm font-black text-white bg-white/10 hover:bg-white/15">Fechar</button>
                      <button onClick={() => abrir(abrindo)} className="flex-[1.4] h-11 rounded-[13px] text-sm font-black text-white nx-btn flex items-center justify-center gap-1.5 [text-shadow:0_1px_3px_rgba(0,0,0,0.55)]"
                        style={{ background: `linear-gradient(90deg, ${abrindo.cor}, #7a2cff)` }}>
                        Abrir outro <MoedaNex className="w-4 h-4" /> {formatarNex(abrindo.preco)}
                      </button>
                    </div>
                    <p className="text-xs text-[#a99fc0] mt-3 flex items-center justify-center gap-1">Seu saldo: <MoedaNex className="w-4 h-4" /> <b className="text-white">{formatarNex(res.saldo)}</b></p>
                  </motion.div>
                </>
              )}
            </div>
          </motion.div>
          );
        })()}
      </AnimatePresence>
    </div>
  );
}
