'use client';

// Caixa de presente da roleta: o dono envia o código pelo painel (aba Prêmios) e o ganhador abre aqui.
// Caixa 3D (seis faces em CSS) que gira, carrega energia, estoura (tampa voa, laterais caem, confete)
// e solta o cartão do prêmio com o código. O código só vem do servidor na hora de abrir.
import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { motion, AnimatePresence, useAnimationFrame, useMotionValue } from 'framer-motion';
import { X, Copy, Check, Loader2 } from 'lucide-react';
import { useNex } from '@/lib/nex';
import { giftDe } from '@/components/nex/central-nex';
import { playRoletaTique, playRoletaVitoria } from '@/lib/sounds';
import { menosMovimento } from '@/lib/movimento';

const CARGA_MS = 1700;   // a caixa acelera e treme antes de estourar
const ESTOURO_MS = 620;  // tampa voando e laterais caindo, antes de o cartão subir
const L = 170, A = 140;  // largura/fundo e altura do corpo da caixa
const TL = 188, TA = 46; // tampa
const CORES = ['#ff6a00', '#ffb347', '#7a2cff', '#b57bff', '#ff4fa3', '#ffd166'];
const ESTRELA = 'polygon(50% 0, 61% 39%, 100% 50%, 61% 61%, 50% 100%, 39% 61%, 0 50%, 39% 39%)';
const P3D: CSSProperties = { transformStyle: 'preserve-3d' };
type Fase = 'fechada' | 'carregando' | 'explodindo' | 'aberta';

export function PresenteRoleta() {
  const presentes = useNex(s => s.dados?.presentes);
  const visto = useNex(s => s.presenteVisto);
  const [dispensados, setDispensados] = useState<string[]>([]);
  const alvo = presentes?.find(p => p.id === visto) ?? presentes?.find(p => !p.aberto && !dispensados.includes(p.id));
  return (
    <AnimatePresence>
      {alvo && (
        <CaixaPresente key={alvo.id} nome={alvo.nome} jaAberto={alvo.aberto}
          abrir={() => useNex.getState().abrirPresente(alvo.id)}
          onFechar={() => {
            setDispensados(d => [...d, alvo.id]);
            useNex.getState().verPresente(null);
            useNex.getState().carregar();
          }} />
      )}
    </AnimatePresence>
  );
}

/** Uma face plana no espaço: centrada na origem e levada ao lugar pelo transform. */
function Face({ w, h, t, fundo, children }: { w: number; h: number; t: string; fundo: string; children?: ReactNode }) {
  return (
    <div className="absolute overflow-hidden" style={{ width: w, height: h, left: -w / 2, top: -h / 2, transform: t, background: fundo, backfaceVisibility: 'visible' }}>
      {children}
    </div>
  );
}
const FITA = <div className="absolute left-1/2 top-0 h-full w-[44px] -translate-x-1/2" style={{ background: 'linear-gradient(180deg, #ffb347, #ff6a00)' }} />;

export function CaixaPresente({ nome, jaAberto, abrir, onFechar }: {
  nome: string; jaAberto?: boolean; abrir: () => Promise<string>; onFechar: () => void;
}) {
  const [fase, setFase] = useState<Fase>('fechada');
  const [festa, setFesta] = useState(false); // confete e onda só para quem abriu agora
  const [codigo, setCodigo] = useState('');
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const parado = menosMovimento();
  const gift = giftDe(nome);

  // o giro da caixa: devagar parada, acelerando enquanto carrega (ângulo e velocidade ficam fora do React)
  const giro = useMotionValue(-28);
  const faseRef = useRef<Fase>('fechada');
  const carga = useRef(0);
  faseRef.current = fase;
  useAnimationFrame((_t, dt) => {
    if (parado || faseRef.current === 'aberta') return;
    const s = Math.min(dt, 50) / 1000;
    if (faseRef.current === 'carregando') carga.current = Math.min(1, carga.current + s / (CARGA_MS / 1000));
    const vel = faseRef.current === 'fechada' ? 32 : 32 + 1150 * carga.current * carga.current;
    giro.set(giro.get() + vel * s);
  });

  const abrirCaixa = async (comGiro: boolean) => {
    setErro('');
    const festejar = comGiro && !parado;
    carga.current = 0;
    setFase(festejar ? 'carregando' : 'fechada');
    // tiques cada vez mais rápidos, junto com o giro
    const tiques = festejar ? [0, 260, 480, 670, 830, 960, 1070, 1160, 1240, 1310, 1370, 1430, 1490, 1550, 1610].map(ms => setTimeout(playRoletaTique, ms)) : [];
    try {
      const [c] = await Promise.all([abrir(), new Promise(r => setTimeout(r, festejar ? CARGA_MS : 0))]);
      setCodigo(c);
      if (festejar) {
        setFesta(true);
        setFase('explodindo');
        playRoletaVitoria(true);
        setTimeout(() => setFase('aberta'), ESTOURO_MS);
      } else setFase('aberta');
    } catch (e: any) {
      tiques.forEach(clearTimeout);
      setErro(e?.message || 'Não deu para abrir agora. Tente de novo.');
      setFase('fechada');
    }
  };
  // quem já abriu e só quer ver o código de novo não espera a caixa
  useEffect(() => { if (jaAberto) abrirCaixa(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* sem permissão: a pessoa seleciona na mão */ }
  };

  // posições sorteadas uma vez por caixa (só enfeite)
  const brilhos = useMemo(() => Array.from({ length: 14 }, (_, i) => {
    const ang = (i / 14) * Math.PI * 2 + Math.random() * 0.4, r = 130 + Math.random() * 70;
    return { x: Math.cos(ang) * r, y: Math.sin(ang) * r * 0.8 - 10, t: 10 + Math.random() * 14, d: Math.random() * 2.4, cor: CORES[i % CORES.length] };
  }), []);
  const confetes = useMemo(() => Array.from({ length: 46 }, (_, i) => {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.6, f = 150 + Math.random() * 230;
    return {
      dx: Math.cos(ang) * f, sobe: 90 + Math.random() * 230, cai: 260 + Math.random() * 200, dur: 1.5 + Math.random() * 1.1,
      w: 7 + Math.random() * 8, h: 10 + Math.random() * 10, cor: CORES[i % CORES.length],
      rx: 360 + Math.random() * 900, ry: 360 + Math.random() * 900, rz: (Math.random() - 0.5) * 720, redondo: i % 5 === 0,
    };
  }), []);

  const fechada = fase === 'fechada', carregando = fase === 'carregando', estourou = fase === 'explodindo' || fase === 'aberta';
  const roxo = 'linear-gradient(160deg, #8a45ff 0%, #4a1fd6 100%)', roxoEscuro = 'linear-gradient(160deg, #6a2ee8 0%, #3a14b0 100%)';
  const tampa = 'linear-gradient(180deg, #a56bff, #6a2ee8)';

  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Seu prêmio da roleta"
      className="fixed inset-0 z-[210] grid place-items-center bg-black/85 px-3 overflow-hidden"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div aria-hidden className="nx-gift-raios absolute left-1/2 top-1/2 w-[160vmax] h-[160vmax] -translate-x-1/2 -translate-y-1/2" />
      <motion.div aria-hidden className="absolute inset-0"
        style={{ background: 'radial-gradient(circle at 50% 48%, rgba(255,106,0,0.42), rgba(122,44,255,0.22) 35%, transparent 62%)' }}
        animate={{ opacity: carregando ? [0.7, 1, 0.7] : 0.85 }} transition={carregando ? { duration: 0.35, repeat: Infinity } : { duration: 0.4 }} />
      <button onClick={onFechar} aria-label="Fechar" className="absolute top-4 right-4 z-10 w-10 h-10 grid place-items-center rounded-full bg-white/10 hover:bg-white/20 text-white">
        <X className="w-5 h-5" />
      </button>

      <div className="relative w-full max-w-[520px] text-center">
        <p className="text-[13px] font-black tracking-[0.3em] text-[#ffb36b]">ROLETA DO NEX</p>
        <h2 className="mt-1 text-4xl sm:text-5xl font-black bg-gradient-to-r from-[#ffd166] via-[#ff6a00] to-[#b57bff] bg-clip-text text-transparent drop-shadow-[0_4px_18px_rgba(255,106,0,0.45)]">
          {fase === 'aberta' ? 'É SEU!' : 'SEU PRÊMIO CHEGOU!'}
        </h2>
        <p className="mt-1 text-white/85 font-bold">{nome}</p>

        {/* o palco: tudo é medido a partir do centro dele */}
        <div className="relative mx-auto mt-4 h-[340px] w-full max-w-[400px]" style={{ perspective: 1000 }}>
          <div aria-hidden className="absolute left-1/2 top-[54%]" style={P3D}>
            {/* brilhos piscando em volta */}
            {!parado && brilhos.map((b, i) => (
              <motion.span key={i} className="absolute" style={{ left: b.x - b.t / 2, top: b.y - b.t / 2, width: b.t, height: b.t, background: b.cor, clipPath: ESTRELA }}
                animate={{ scale: [0, 1, 0], rotate: [0, 120], opacity: fase === 'aberta' ? [0, 0.9, 0] : [0, 1, 0] }}
                transition={{ duration: carregando ? 0.5 : 1.6, repeat: Infinity, delay: b.d, repeatDelay: carregando ? 0.1 : 1.2 }} />
            ))}

            {/* anéis de energia fechando na caixa enquanto ela carrega */}
            {carregando && [0, 1, 2].map(i => (
              <motion.div key={i} className="absolute rounded-full border-[3px] border-[#ffb347]" style={{ width: 340, height: 340, left: -170, top: -170 }}
                initial={{ scale: 1.5, opacity: 0 }} animate={{ scale: 0.25, opacity: [0, 0.9, 0] }}
                transition={{ duration: 0.66, repeat: Infinity, delay: i * 0.22, ease: 'easeIn' }} />
            ))}

            {/* a sombra no chão acompanha o flutuar */}
            {!estourou && (
              <motion.div className="absolute rounded-full bg-black/60 blur-md" style={{ width: 230, height: 34, left: -115, top: 104 }}
                animate={parado ? {} : { scale: [1, 0.86, 1], opacity: [0.7, 0.45, 0.7] }} transition={{ duration: 3, repeat: Infinity, ease: 'easeInOut' }} />
            )}

            {/* a caixa 3D */}
            <AnimatePresence>
              {fase !== 'aberta' && (
                <motion.div key="caixa" style={P3D}
                  animate={carregando ? { x: [0, -5, 5, -4, 4, 0], scale: [1, 1.06, 1.14], y: 0 }
                    : estourou ? { scale: 1.14, y: 0 } : parado ? {} : { y: [0, -12, 0] }}
                  transition={carregando ? { x: { duration: 0.14, repeat: Infinity }, scale: { duration: CARGA_MS / 1000 } }
                    : { duration: 3, repeat: fechada ? Infinity : 0, ease: 'easeInOut' }}
                  exit={{ opacity: 0, scale: 0.7, y: 60, transition: { duration: 0.35 } }}>
                  <div style={{ ...P3D, transform: 'rotateX(-17deg)' }}>
                    <motion.div style={{ ...P3D, rotateY: giro }}>
                      {/* a luz de dentro, que vaza quando a tampa levanta */}
                      <Face w={L - 8} h={L - 8} t={`translateY(${-A / 2 + 4}px) rotateX(90deg)`} fundo="radial-gradient(circle, #fff8e0, #ffb347 55%, #ff6a00)" />
                      <Face w={L} h={L} t={`translateY(${A / 2}px) rotateX(90deg)`} fundo="#2a0f7a" />
                      {/* as quatro laterais caem para fora no estouro */}
                      {[0, 1, 2, 3].map(k => (
                        <div key={k} className="absolute" style={{ ...P3D, transform: `rotateY(${k * 90}deg) translateZ(${L / 2}px)` }}>
                          <motion.div style={{ ...P3D, transformOrigin: `50% ${A / 2}px` }}
                            animate={{ rotateX: estourou ? -96 : 0 }} transition={{ type: 'spring', stiffness: 120, damping: 11, delay: estourou ? 0.06 * k : 0 }}>
                            <Face w={L} h={A} t="none" fundo={k % 2 ? roxoEscuro : roxo}>
                              {FITA}
                              <div className="absolute inset-x-0 top-0 h-[10px] bg-black/25" />
                              <div className="absolute inset-0" style={{ background: 'linear-gradient(115deg, rgba(255,255,255,0.22) 0%, transparent 35%)' }} />
                            </Face>
                          </motion.div>
                        </div>
                      ))}
                      {/* a tampa: treme carregando e voa girando no estouro */}
                      <div className="absolute" style={{ ...P3D, transform: `translateY(${-(A / 2 + TA / 2 - 8)}px)` }}>
                        <motion.div style={P3D}
                          animate={estourou ? { y: -470, rotateX: 250, rotateZ: 38, opacity: 0 }
                            : carregando ? { y: [0, -9, -3, -14, -5, -18], rotateZ: [0, -3, 3, -4, 4, 0] } : { y: 0, rotateX: 0, rotateZ: 0, opacity: 1 }}
                          transition={estourou ? { duration: 0.75, ease: 'easeOut' } : carregando ? { duration: 0.42, repeat: Infinity, repeatType: 'mirror' } : { duration: 0.2 }}>
                          {[0, 1, 2, 3].map(k => (
                            <Face key={k} w={TL} h={TA} t={`rotateY(${k * 90}deg) translateZ(${TL / 2}px)`} fundo={tampa}>{FITA}</Face>
                          ))}
                          <Face w={TL} h={TL} t={`translateY(${-TA / 2}px) rotateX(90deg)`} fundo="linear-gradient(135deg, #b98aff, #7a3cff)">
                            {FITA}
                            <div className="absolute left-0 top-1/2 h-[44px] w-full -translate-y-1/2" style={{ background: 'linear-gradient(90deg, #ffb347, #ff6a00)' }} />
                          </Face>
                          {/* o laço: dois pares de alças cruzados, para aparecer de qualquer lado */}
                          {[0, 90].map(g => (
                            <div key={g} className="absolute" style={{ ...P3D, transform: `translateY(${-TA / 2 - 24}px) rotateY(${g}deg)` }}>
                              <div className="absolute rounded-full border-[10px] border-[#ff7a14]" style={{ width: 66, height: 46, left: -68, top: -23, transform: 'rotateZ(-18deg)' }} />
                              <div className="absolute rounded-full border-[10px] border-[#ff7a14]" style={{ width: 66, height: 46, left: 2, top: -23, transform: 'rotateZ(18deg)' }} />
                              <div className="absolute rounded-full bg-[#ffb347]" style={{ width: 26, height: 26, left: -13, top: -8 }} />
                            </div>
                          ))}
                        </motion.div>
                      </div>
                    </motion.div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* o estouro: clarão, coluna de luz, ondas de choque e confete */}
            {festa && estourou && (
              <>
                <motion.div className="absolute rounded-full" style={{ width: 420, height: 420, left: -210, top: -210, background: 'radial-gradient(circle, rgba(255,255,255,0.98), rgba(255,190,110,0.55) 38%, transparent 70%)' }}
                  initial={{ opacity: 1, scale: 0.3 }} animate={{ opacity: 0, scale: 1.7 }} transition={{ duration: 0.8, ease: 'easeOut' }} />
                <motion.div className="absolute" style={{ width: 150, height: 700, left: -75, top: -640, background: 'linear-gradient(0deg, rgba(255,214,140,0.85), rgba(255,160,60,0.25) 55%, transparent)', filter: 'blur(10px)', transformOrigin: '50% 100%' }}
                  initial={{ opacity: 0, scaleX: 0.3 }} animate={{ opacity: [0, 1, 0], scaleX: [0.3, 1.2, 0.5] }} transition={{ duration: 1.1, ease: 'easeOut' }} />
                {[0, 1].map(i => (
                  <motion.div key={i} className="absolute rounded-full border-[4px]" style={{ width: 200, height: 200, left: -100, top: -100, borderColor: i ? '#b57bff' : '#ffd166' }}
                    initial={{ scale: 0.2, opacity: 0.95 }} animate={{ scale: 3.4, opacity: 0 }} transition={{ duration: 0.9, delay: i * 0.14, ease: 'easeOut' }} />
                ))}
                {confetes.map((c, i) => (
                  <motion.span key={i} className="absolute" style={{ width: c.w, height: c.redondo ? c.w : c.h, left: -c.w / 2, top: -20, background: c.cor, borderRadius: c.redondo ? 999 : 2 }}
                    initial={{ x: 0, y: 0, opacity: 1 }}
                    animate={{ x: c.dx, y: [0, -c.sobe, c.cai], rotateX: c.rx, rotateY: c.ry, rotateZ: c.rz, opacity: [1, 1, 0] }}
                    transition={{ duration: c.dur, x: { duration: c.dur, ease: 'easeOut' }, y: { duration: c.dur, times: [0, 0.36, 1], ease: ['easeOut', 'easeIn'] }, opacity: { duration: c.dur, times: [0, 0.75, 1] } }} />
                ))}
              </>
            )}
          </div>

          {/* o cartão do prêmio: sobe girando no espaço, com verso do Nexus, e fica flutuando com um brilho passando */}
          {fase === 'aberta' && (
            <div className="absolute inset-0 grid place-items-center" style={{ perspective: 1000 }}>
              <motion.div style={P3D}
                initial={festa ? { rotateY: 620, scale: 0.15, y: 110, opacity: 0 } : { rotateY: 0, scale: 0.9, y: 0, opacity: 0 }}
                animate={{ rotateY: 0, scale: 1, y: 0, opacity: 1 }}
                transition={festa ? { type: 'spring', stiffness: 70, damping: 13, opacity: { duration: 0.2 } } : { duration: 0.3 }}>
                <motion.div style={P3D} animate={parado ? {} : { rotateY: [-9, 9], rotateX: [4, -4], y: [0, -8] }}
                  transition={{ duration: 3.2, repeat: Infinity, repeatType: 'mirror', ease: 'easeInOut' }}>
                  <div className="relative w-[300px] max-w-[78vw] overflow-hidden rounded-xl shadow-[0_22px_50px_rgba(0,0,0,0.65)]" style={{ backfaceVisibility: 'hidden' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={gift.arte} alt={nome} draggable={false} className="block w-full" />
                    {!parado && (
                      <motion.div aria-hidden className="absolute inset-y-0 w-1/3" style={{ background: 'linear-gradient(100deg, transparent, rgba(255,255,255,0.5), transparent)', skewX: -18 }}
                        initial={{ x: '-160%' }} animate={{ x: '460%' }} transition={{ duration: 1.1, repeat: Infinity, repeatDelay: 2.3, delay: 1 }} />
                    )}
                  </div>
                  <div aria-hidden className="absolute inset-0 grid place-items-center rounded-xl" style={{ transform: 'rotateY(180deg)', backfaceVisibility: 'hidden', background: 'linear-gradient(135deg, #ff6a00 0%, #c2185b 48%, #7a2cff 100%)' }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/nexus-logo-full-2.webp" alt="" className="h-[70%] object-contain" />
                  </div>
                </motion.div>
              </motion.div>
            </div>
          )}
        </div>

        {fase === 'aberta' ? (
          <motion.div className="mx-auto mt-3 max-w-[440px] rounded-2xl border border-white/15 bg-[#17102b]/90 p-4"
            initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: festa ? 0.7 : 0.1 }}>
            <p className="text-[12px] font-black tracking-[0.25em] text-[#ffb36b]">SEU CÓDIGO</p>
            <p className="mt-1 select-all break-all font-mono text-2xl font-bold text-white sm:text-3xl">{codigo}</p>
            <button onClick={copiar}
              className="mt-3 inline-flex min-h-[44px] items-center gap-2 rounded-full bg-[#ff6a00] px-6 font-bold text-white hover:bg-[#ff7d1f]">
              {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? 'Copiado' : 'Copiar código'}
            </button>
            <p className="mt-2 text-[12px] text-[#b9aed0]">Guarde este código. Para ver de novo, abra a Roleta do Nex.</p>
          </motion.div>
        ) : (
          <div className="mt-3">
            <button onClick={() => abrirCaixa(true)} disabled={!fechada}
              className="inline-flex min-h-[52px] items-center gap-2 rounded-full bg-[#ff6a00] px-8 text-lg font-black text-white shadow-[0_8px_24px_rgba(255,106,0,0.45)] hover:bg-[#ff7d1f] disabled:opacity-70">
              {fechada ? 'Abrir a caixa' : <><Loader2 className="h-5 w-5 animate-spin" /> Abrindo...</>}
            </button>
            {erro && <p role="alert" className="mt-2 text-sm font-bold text-[#ff8a8a]">{erro}</p>}
          </div>
        )}
      </div>
    </motion.div>
  );
}
