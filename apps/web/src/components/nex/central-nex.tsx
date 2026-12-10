'use client';

// Central de recompensas Nex: Presença Nexus (7 dias), Roleta do dia e Missões.
// O servidor decide tudo (dia, prêmio, missão cumprida); aqui só mostra e anima.
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Check, Loader2, Flame, Gift, Store } from 'lucide-react';
import { useNex, type MissaoNex } from '@/lib/nex';
import { MoedaNex, formatarNex } from '@/components/nex/moeda-nex';
import { toast } from '@/components/ui/toaster';
import { cn } from '@/lib/utils';
import { playRoletaTique, playRoletaVitoria } from '@/lib/sounds';
import { menosMovimento } from '@/lib/movimento';
import { ScratchCard } from '@/components/ui/scratch-card';

const ABAS = [
  { id: 'presenca', nome: 'Presença' },
  { id: 'roleta', nome: 'Roleta' },
  { id: 'missoes', nome: 'Missões' },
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
            className="relative w-full max-w-[720px] max-h-[calc(100dvh-24px)] overflow-y-auto nx-no-scrollbar rounded-[24px] border border-[#3a2a4d] bg-[#110c1a] shadow-[0_30px_90px_rgba(0,0,0,0.65)]"
          >
            {/* Topo: abas + saldo */}
            <div className="sticky top-0 z-10 flex items-center gap-2 p-3 border-b border-[#241a33] bg-[#110c1a]/95 backdrop-blur">
              <div className="flex gap-1 p-1 rounded-[14px] bg-[#1a1326]" role="tablist">
                {ABAS.map(a => (
                  <button key={a.id} role="tab" aria-selected={aba === a.id}
                    onClick={() => useNex.setState({ aba: a.id })}
                    className={cn('relative px-3.5 sm:px-4 py-2 rounded-[10px] text-[13px] font-black transition-colors',
                      aba === a.id ? 'bg-[#2a1c45] text-white' : 'text-[#a99fc0] hover:text-white')}>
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
                <span className="text-[11px] text-[#a99fc0] font-bold">Nex</span>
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

// Fatias da roleta: cada prêmio aparece em mais fatias quanto maior a chance
const FATIAS_POR_CHANCE = (chance: number) => (chance >= 25 ? 3 : chance >= 13 ? 2 : 1);
const CORES = ['#241a33', '#2a1c45', '#1f1630'];
// Roleta: velocidade máxima (graus/s), lâmpadas do aro e duração da festa do prêmio
const VEL_MAX = 900, LUZES = 24, FESTA_SEG = 2.4, LUZ_PARADA = '#ffe2a0';
type FaseRoleta = 'parada' | 'acelerando' | 'freando' | 'assentando' | 'festa';
type Faisca = { x: number; y: number; vx: number; vy: number; vida: number; el: SVGCircleElement };

function Roleta({ onGanhou }: { onGanhou: (n: number) => void }) {
  const { dados, girar, carregar } = useNex();
  const r = dados!.roleta;
  const [girando, setGirando] = useState(false);
  const [resultado, setResultado] = useState<string>('');
  const [giftGanho, setGiftGanho] = useState<string | null>(null);

  const fatias = useMemo(() => {
    const lista: { premio: number; nex: number; nome?: string }[] = [];
    r.premios.forEach((p, i) => { for (let k = 0; k < FATIAS_POR_CHANCE(p.chance); k++) lista.push({ premio: i, nex: p.nex, nome: p.nome }); });
    // espalha: intercala para os iguais não ficarem juntos
    const out: typeof lista = [];
    const grupos = r.premios.map((_, i) => lista.filter(f => f.premio === i));
    while (grupos.some(g => g.length)) grupos.forEach(g => { const f = g.shift(); if (f) out.push(f); });
    return out;
  }, [r.premios]);

  const N = fatias.length, R = 96, FATIA = 360 / N;
  const fatiaPath = (i: number) => {
    const a0 = (i / N) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / N) * 2 * Math.PI - Math.PI / 2;
    return `M100 100 L${100 + R * Math.cos(a0)} ${100 + R * Math.sin(a0)} A${R} ${R} 0 0 1 ${100 + R * Math.cos(a1)} ${100 + R * Math.sin(a1)} Z`;
  };

  // O giro roda fora do React: cada quadro mexe direto no SVG, sem re-render e sem
  // transição de CSS (o modo leve desliga as transições e a roleta "pulava" para o fim)
  const svgRef = useRef<SVGSVGElement>(null);
  const rodaRef = useRef<SVGGElement>(null);
  const ponteiroRef = useRef<SVGSVGElement>(null);
  const brilhoRef = useRef<HTMLDivElement>(null);
  const destaqueRef = useRef<SVGPathElement>(null);
  const faiscasRef = useRef<SVGGElement>(null);
  const luzesRef = useRef<(SVGCircleElement | null)[]>([]);
  const g = useRef({
    rot: 0, vel: 0, fase: 'parada' as FaseRoleta, t0: 0, de: 0, dist: 0, dur: 0, volta: 0, festa: true,
    fatia: -1, kick: 0, ultimo: 0, raf: 0, cor: '#ffd166', alvo: 0, F: FATIA,
    faiscas: [] as Faisca[], aoParar: () => {},
  });
  g.current.F = FATIA;
  useEffect(() => () => cancelAnimationFrame(g.current.raf), []);

  const quadro = (agora: number) => {
    const s = g.current;
    const dt = s.ultimo ? Math.min(0.05, (agora - s.ultimo) / 1000) : 0;
    s.ultimo = agora;
    if (s.fase === 'acelerando') {
      s.vel = Math.min(VEL_MAX, s.vel + VEL_MAX * dt * 2.2);
      s.rot += s.vel * dt;
    } else if (s.fase === 'freando') {
      const u = Math.min(1, (agora - s.t0) / s.dur);
      const novo = s.de + s.dist * (1 - Math.pow(1 - u, 3));
      s.vel = dt ? (novo - s.rot) / dt : s.vel;
      s.rot = novo;
      if (u >= 1) { s.fase = 'assentando'; s.t0 = agora; s.de = s.rot; }
    } else if (s.fase === 'assentando') {
      // passa um tiquinho do alvo e volta, como roleta de verdade
      const u = Math.min(1, (agora - s.t0) / 450);
      s.rot = s.de - s.volta * (1 - Math.pow(1 - u, 2));
      s.vel = 0;
      if (u >= 1) {
        s.fase = s.festa ? 'festa' : 'parada';
        s.t0 = agora;
        if (s.festa) soltarFaiscas(s);
        s.aoParar();
      }
    }
    rodaRef.current?.setAttribute('transform', `rotate(${s.rot} 100 100)`);

    // Ponteiro bate em cada fatia que passa
    const sob = Math.floor((((360 - (s.rot % 360)) % 360) + 360) % 360 / s.F);
    if (sob !== s.fatia) {
      if (s.fatia !== -1 && s.fase !== 'parada' && s.fase !== 'festa') { s.kick = 1; playRoletaTique(); }
      s.fatia = sob;
    }
    s.kick *= Math.exp(-dt * 12);
    if (ponteiroRef.current) ponteiroRef.current.style.transform = `rotate(${-26 * s.kick}deg)`;

    // Luzes: correm junto com o giro; na festa piscam na cor do prêmio
    const girando = s.fase === 'acelerando' || s.fase === 'freando' || s.fase === 'assentando';
    const tf = (agora - s.t0) / 1000;
    luzesRef.current.forEach((el, i) => {
      if (!el) return;
      if (girando) {
        const on = (((i + Math.floor(s.rot / 12)) % 4) + 4) % 4 < 2;
        el.setAttribute('fill', on ? '#fff1c2' : '#6b4a2a');
        el.style.opacity = on ? '1' : '0.55';
      } else if (s.fase === 'festa') {
        const on = Math.floor(tf / 0.14) % 2 === i % 2;
        el.setAttribute('fill', on ? s.cor : '#3a2550');
        el.style.opacity = '1';
      }
    });
    if (brilhoRef.current) {
      const festa = s.fase === 'festa' ? 0.35 * (0.5 + 0.5 * Math.sin(tf * 9)) : 0;
      brilhoRef.current.style.opacity = String(0.3 + Math.min(0.55, (Math.abs(s.vel) / VEL_MAX) * 0.55) + festa);
    }
    if (destaqueRef.current) {
      destaqueRef.current.style.opacity = s.fase === 'festa' ? String((0.2 + 0.25 * (0.5 + 0.5 * Math.sin(tf * 10))) * Math.max(0, 1 - tf / FESTA_SEG)) : '0';
    }

    // Faíscas do prêmio (saem da ponta do ponteiro)
    s.faiscas = s.faiscas.filter(f => {
      f.vida -= dt;
      if (f.vida <= 0) { f.el.remove(); return false; }
      f.vy += 170 * dt; f.x += f.vx * dt; f.y += f.vy * dt;
      f.el.setAttribute('cx', String(f.x)); f.el.setAttribute('cy', String(f.y));
      f.el.style.opacity = String(Math.min(1, f.vida / 0.5));
      return true;
    });

    if (s.fase === 'festa' && tf >= FESTA_SEG) s.fase = 'parada';
  };
  const passo = useRef(quadro);
  passo.current = quadro;

  const soltarFaiscas = (s: typeof g.current) => {
    const camada = faiscasRef.current;
    if (!camada || menosMovimento()) return;
    for (let k = 0; k < 28; k++) {
      const el = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
      el.setAttribute('r', String(0.8 + Math.random() * 1.6));
      el.setAttribute('fill', k % 3 ? s.cor : '#ffffff');
      camada.appendChild(el);
      const ang = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
      const v = 60 + Math.random() * 90;
      s.faiscas.push({ x: 100, y: 2, vx: Math.cos(ang) * v, vy: Math.sin(ang) * v, vida: 0.9 + Math.random() * 0.7, el });
    }
  };

  const animar = () => {
    const s = g.current;
    if (s.raf) return;
    s.ultimo = 0;
    svgRef.current?.setAttribute('data-ativa', '');
    const loop = (t: number) => {
      passo.current(t);
      if (g.current.fase !== 'parada' || g.current.faiscas.length) { g.current.raf = requestAnimationFrame(loop); return; }
      g.current.raf = 0;
      svgRef.current?.removeAttribute('data-ativa');
      luzesRef.current.forEach(el => { if (el) { el.setAttribute('fill', LUZ_PARADA); el.style.opacity = ''; } });
    };
    s.raf = requestAnimationFrame(loop);
  };

  const girarAgora = async () => {
    const s = g.current;
    setGirando(true); setResultado('');
    const inicio = performance.now();
    s.fase = 'acelerando'; s.vel = Math.max(s.vel, 80); s.festa = true;
    animar();
    try {
      const { indice, ganhou, premio } = await girar();
      const opcoes = fatias.map((f, i) => (f.premio === indice ? i : -1)).filter(i => i >= 0);
      const alvo = opcoes[Math.floor(Math.random() * opcoes.length)];
      // Pega embalo por pelo menos 0,7 s mesmo com o servidor rápido
      await new Promise(r => setTimeout(r, Math.max(0, 700 - (performance.now() - inicio))));
      // Freia na mesma velocidade em que está girando e para no meio da fatia sorteada
      const v = Math.max(s.vel, 300);
      const base = (v * 4.2) / 3;
      const parada = (((360 - (alvo + 0.5) * FATIA) % 360) + 360) % 360;
      const volta = Math.min(4, FATIA / 5);
      const ajuste = ((((parada + volta - ((s.rot + base) % 360)) % 360) + 360) % 360);
      s.dist = base + ajuste; s.dur = ((3 * s.dist) / v) * 1000; s.de = s.rot; s.volta = volta; s.t0 = performance.now();
      s.alvo = alvo;
      s.cor = premio ? '#ff7a45' : ganhou >= 150 ? '#ffd166' : '#d9b8ff';
      destaqueRef.current?.setAttribute('d', fatiaPath(alvo));
      s.aoParar = () => {
        setGirando(false);
        playRoletaVitoria(!!premio || ganhou >= 150);
        if (premio) {
          setResultado(`🎁 Você ganhou: ${premio}!`);
          setGiftGanho(premio);
          toast(`Parabéns! Você ganhou ${premio}. A equipe do Nexus vai te mandar o código por mensagem aqui no Nexus.`, 'success');
        } else {
          setResultado(`Saiu +${ganhou} Nex!`);
          onGanhou(ganhou);
        }
        carregar();
      };
      s.fase = 'freando';
    } catch (e: any) {
      // Deu erro: a roleta só desacelera e para, sem festa
      s.festa = false; s.aoParar = () => {};
      s.de = s.rot; s.dist = (Math.max(s.vel, 80) * 0.9) / 3; s.dur = 900; s.volta = 0; s.t0 = performance.now(); s.fase = 'freando';
      setGirando(false); toast(e.message, 'error');
    }
  };

  return (
    <div className="px-4 sm:px-6 py-6">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/itens/banner-roleta.webp" alt="Roleta do dia: seu giro, sua recompensa" className="w-full max-w-[520px] mx-auto aspect-[16/9] object-cover rounded-[18px] border border-white/10 shadow-[0_14px_34px_rgba(0,0,0,0.45)]" />
      <p className="text-center text-sm text-[#a99fc0] mt-3">
        {r.giros > 1 ? `${r.giros} giros grátis por dia (Pro).` : 'Um giro grátis por dia. Pro gira 2 vezes.'} A roleta nunca é vendida.
      </p>

      <AnimatePresence>{giftGanho && <GiftcardGanho premio={giftGanho} onFechar={() => setGiftGanho(null)} />}</AnimatePresence>

      <div className="relative w-[300px] h-[300px] sm:w-[350px] sm:h-[350px] mx-auto mt-6">
        {/* brilho embaixo: acende com a velocidade e pulsa no prêmio */}
        <div ref={brilhoRef} aria-hidden className="absolute inset-[4%] rounded-full blur-2xl opacity-30"
          style={{ background: 'radial-gradient(circle, #ff6a00 0%, #7a2cff 55%, transparent 72%)' }} />
        <svg ref={ponteiroRef} viewBox="0 0 30 40" aria-hidden
          className="absolute -top-2 left-1/2 -ml-[15px] z-10 w-[30px] h-[40px] drop-shadow-[0_4px_6px_rgba(0,0,0,0.6)]"
          style={{ transformOrigin: '15px 9px' }}>
          <defs>
            <linearGradient id="nx-roleta-ponteiro" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#ffb36b" />
            </linearGradient>
          </defs>
          <path d="M15 38 L4.5 13 A11 11 0 1 1 25.5 13 Z" fill="url(#nx-roleta-ponteiro)" stroke="#110c1a" strokeWidth="1.5" />
          <circle cx="15" cy="10" r="4" fill="#7a2cff" stroke="#110c1a" strokeWidth="1" />
        </svg>
        <svg ref={svgRef} viewBox="-12 -12 224 224" className="nx-roleta relative w-full h-full" aria-label="Roleta">
          <defs>
            <linearGradient id="nx-roleta-aro" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#ff6a00" /><stop offset="1" stopColor="#7a2cff" />
            </linearGradient>
            <radialGradient id="nx-roleta-fundo" cx="0.5" cy="0.5" r="0.5">
              <stop offset="0.55" stopColor="#000" stopOpacity="0" /><stop offset="1" stopColor="#000" stopOpacity="0.45" />
            </radialGradient>
          </defs>
          {/* aro com as lâmpadas */}
          <circle cx="100" cy="100" r="104" fill="#1a1126" stroke="url(#nx-roleta-aro)" strokeWidth="9" />
          <g style={{ filter: 'drop-shadow(0 0 2px rgba(255,214,140,0.9))' }}>
            {Array.from({ length: LUZES }, (_, i) => {
              const ang = (i / LUZES) * 2 * Math.PI - Math.PI / 2;
              return <circle key={i} ref={el => { luzesRef.current[i] = el; }} className="nx-roleta-luz"
                cx={100 + 104 * Math.cos(ang)} cy={100 + 104 * Math.sin(ang)} r="2.6" fill={LUZ_PARADA} />;
            })}
          </g>
          <g ref={rodaRef}>
            {fatias.map((f, i) => {
              const a0 = (i / N) * 2 * Math.PI - Math.PI / 2, a1 = ((i + 1) / N) * 2 * Math.PI - Math.PI / 2;
              const am = (a0 + a1) / 2, raro = f.nex >= 150, gift = !!f.nome;
              return (
                <g key={i}>
                  <path d={fatiaPath(i)} fill={gift ? '#ee4d2d' : raro ? (f.nex >= 300 ? '#ff6a00' : '#7a2cff') : CORES[i % 3]} stroke="#110c1a" strokeWidth="1.2" />
                  {gift
                    ? <text x={100 + 84 * Math.cos(am)} y={100 + 84 * Math.sin(am)} fontSize="8" textAnchor="middle" dominantBaseline="central">🎁</text>
                    : <image href="/itens/moeda-nex.webp" x={100 + 84 * Math.cos(am) - 4.5} y={100 + 84 * Math.sin(am) - 4.5} width="9" height="9" />}
                  <text x={100 + 62 * Math.cos(am)} y={100 + 62 * Math.sin(am)} fill="#fff" fontSize={gift ? 9 : raro ? 12 : 11} fontWeight={900}
                    textAnchor="middle" dominantBaseline="central" transform={`rotate(${(am * 180) / Math.PI + 90} ${100 + 62 * Math.cos(am)} ${100 + 62 * Math.sin(am)})`}>
                    {gift ? 'R$100' : f.nex}
                  </text>
                </g>
              );
            })}
            {/* fatia premiada acende na festa */}
            <path ref={destaqueRef} fill="#ffffff" style={{ opacity: 0 }} />
          </g>
          {/* profundidade: bordas escuras e um reflexo em cima */}
          <circle cx="100" cy="100" r={R} fill="url(#nx-roleta-fundo)" pointerEvents="none" />
          <ellipse cx="100" cy="52" rx="62" ry="30" fill="#fff" opacity="0.06" pointerEvents="none" />
          <circle cx="100" cy="100" r={R} fill="none" stroke="#110c1a" strokeWidth="2" />
          <circle cx="100" cy="100" r="17" fill="#110c1a" stroke="url(#nx-roleta-aro)" strokeWidth="3" />
          <g ref={faiscasRef} pointerEvents="none" />
        </svg>
        <MoedaNex className="w-9 h-9 absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2" />
      </div>

      <div className="flex flex-col items-center gap-2 mt-5">
        <button onClick={girarAgora} disabled={girando || r.girosRestantes <= 0}
          className="h-12 min-w-[220px] px-6 rounded-[14px] text-[15px] font-black text-white nx-btn bg-gradient-to-r from-[#ff6a00] to-[#7a2cff] hover:brightness-110 active:scale-[0.98] transition disabled:opacity-50">
          {girando ? 'Girando…' : r.girosRestantes > 0 ? `Girar a roleta${r.giros > 1 ? ` (${r.girosRestantes})` : ''}` : 'Próximo giro amanhã'}
        </button>
        <p className="h-6 text-[15px] font-black text-[#ffb070]" aria-live="polite">{resultado}</p>
        <details className="text-[12px] text-[#8d82a0] max-w-[420px] text-center">
          <summary className="cursor-pointer hover:text-white">Como funciona o sorteio</summary>
          <p className="mt-1.5">O sorteio é feito no servidor do Nexus. Prêmios: {r.premios.map(p => (p.nome ? `${p.nome} (só no 1º giro do dia, contas com 7+ dias, estoque limitado)` : `${p.nex} Nex`)).join(' · ')}.</p>
        </details>
      </div>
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
            amount="R$100" brand="Nexus" tagline="Giftcard Shopee"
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
