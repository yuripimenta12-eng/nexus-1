'use client';

// Entrega do prêmio da Roleta do Nex: o dono envia o código pelo painel (aba Prêmios) e o ganhador abre aqui.
// Visual a partir da arte de referência do dono: caixa roxa metálica com o medalhão do N (public/itens/presente).
// Um estado por vez: caixa fechada -> abre (impulso, clarão violeta, cartão sobe por dentro da caixa) -> prêmio revelado.
// O código só vem do servidor na hora de abrir.
import { useEffect, useMemo, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { X, Copy, Check } from 'lucide-react';
import { useNex } from '@/lib/nex';
import { giftDe } from '@/components/nex/central-nex';
import { playRoletaVitoria } from '@/lib/sounds';
import { menosMovimento } from '@/lib/movimento';
import { cn } from '@/lib/utils';

const ARTE = '/itens/presente';
const IMPULSO_MS = 420; // a caixa dá o tranco antes do clarão
const SELO = 'polygon(14px 0, calc(100% - 14px) 0, 100% 50%, calc(100% - 14px) 100%, 14px 100%, 0 50%)';
const BOTAO = 'w-full min-h-[58px] rounded-[18px] px-4 text-[21px] font-black text-white transition-[transform,filter,box-shadow] duration-100 '
  + 'active:translate-y-[2px] active:scale-[0.985] active:brightness-90 disabled:pointer-events-none';
const BOTAO_COR = {
  background: 'linear-gradient(180deg, #ff9d33 0%, #f97316 42%, #e4560a 100%)',
  boxShadow: 'inset 0 2px 0 rgba(255,255,255,0.45), inset 0 -3px 0 rgba(0,0,0,0.2), 0 10px 26px rgba(249,115,22,0.34)',
};
// com o código na tela a arte fica menor e no meio do brilho: as laterais somem para não aparecer a beirada dela
const SOME = 'linear-gradient(90deg, transparent, #000 16%, #000 84%, transparent)';
const LATERAIS_SOMEM = { maskImage: SOME, WebkitMaskImage: SOME };
type Fase = 'fechada' | 'abrindo' | 'aberta';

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

function IconeSpotify() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden className="h-[38px] w-[38px] shrink-0" fill="#1ED760">
      <path d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z" />
    </svg>
  );
}

export function CaixaPresente({ nome, jaAberto, abrir, onFechar }: {
  nome: string; jaAberto?: boolean; abrir: () => Promise<string>; onFechar: () => void;
}) {
  const [fase, setFase] = useState<Fase>(jaAberto ? 'aberta' : 'fechada');
  const [festa, setFesta] = useState(false); // clarão e partículas só para quem abriu agora
  const [codigo, setCodigo] = useState('');
  const [verCodigo, setVerCodigo] = useState(false);
  const [erro, setErro] = useState('');
  const [copiado, setCopiado] = useState(false);
  const parado = menosMovimento();
  const gift = giftDe(nome);
  const marca = gift.marca.replace(/^gift\s*card\s*/i, '') || nome;
  const linha = /mes/i.test(gift.valor) ? `${gift.valor} grátis` : gift.valor.replace(/^R\$/, 'Vale R$ ');

  const buscar = async (animar: boolean) => {
    setErro('');
    if (animar) setFase('abrindo');
    try {
      const [c] = await Promise.all([abrir(), new Promise(r => setTimeout(r, animar && !parado ? IMPULSO_MS : 0))]);
      setCodigo(c);
      if (animar) { setFesta(!parado); playRoletaVitoria(true); }
      setFase('aberta');
    } catch (e: any) {
      setErro(e?.message || 'Não deu para abrir agora. Tente de novo.');
      if (animar) setFase('fechada');
    }
  };
  // quem já abriu volta direto para o prêmio revelado
  useEffect(() => { if (jaAberto) buscar(false); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const copiar = async () => {
    try { await navigator.clipboard.writeText(codigo); setCopiado(true); setTimeout(() => setCopiado(false), 2000); } catch { /* sem permissão: a pessoa seleciona na mão */ }
  };

  // partículas verdes e roxas perto do prêmio (posições sorteadas uma vez; só enfeite)
  const particulas = useMemo(() => Array.from({ length: 16 }, (_, i) => {
    const ang = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, f = 26 + Math.random() * 30;
    return { dx: Math.cos(ang) * f, dy: Math.sin(ang) * f - 8, t: 4 + Math.random() * 5, d: Math.random() * 0.25, cor: i % 2 ? '#b57bff' : '#3be477', traco: i % 3 === 0 };
  }), []);

  const aberta = fase === 'aberta';
  return (
    <motion.div role="dialog" aria-modal="true" aria-label="Seu prêmio da Roleta do Nex"
      className="fixed inset-0 z-[210] overflow-y-auto bg-black/80"
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
      <div className="flex min-h-full items-center justify-center px-3 pt-3 pb-[max(12px,env(safe-area-inset-bottom))]">
      <motion.div className="relative w-full max-w-[400px] overflow-hidden rounded-[28px] border border-[#8b5cf6]/45"
        style={{ background: 'radial-gradient(62% 70% at 50% 52%, #3a0c5a 0%, #2a0943 34%, #17032a 68%, #10021d 100%)', boxShadow: '0 0 0 1px rgba(168,85,247,0.12), 0 30px 80px rgba(0,0,0,0.65)' }}
        initial={{ scale: 0.94, y: 18 }} animate={{ scale: 1, y: 0 }} transition={{ type: 'spring', stiffness: 260, damping: 22 }}>
        <button onClick={onFechar} aria-label="Fechar"
          className="absolute right-3.5 top-3.5 z-20 grid h-11 w-11 place-items-center rounded-full border border-[#8b5cf6]/55 bg-[#1b0a33] text-white hover:bg-[#2a1150]">
          <X className="h-5 w-5" strokeWidth={2.6} />
        </button>

        <div className="px-5 pb-6 pt-[52px] text-center">
          {/* o selo contornado */}
          <div className="mx-auto w-fit p-[1.5px]" style={{ clipPath: SELO, background: 'linear-gradient(90deg, #a855f7, #7c3aed)' }}>
            <div className="px-7 py-1.5 text-[13px] font-bold tracking-[0.14em] text-white/90" style={{ clipPath: SELO, background: '#1b0633' }}>ROLETA DO NEX</div>
          </div>
          <h2 className="mt-4 whitespace-nowrap text-[clamp(22px,7.5vw,33px)] font-black leading-[1.1] text-white">{aberta ? 'Você ganhou!' : 'Seu prêmio chegou!'}</h2>
          <div className="mt-3.5 flex items-center justify-center gap-2.5 text-left">
            {/spotify/i.test(nome) && <IconeSpotify />}
            <div className={cn(!/spotify/i.test(nome) && 'text-center')}>
              <p className="text-[21px] font-extrabold leading-tight text-white">{marca}</p>
              {linha && <p className="text-[16px] leading-tight text-[#d6cce8]">{linha}</p>}
            </div>
          </div>

          {/* o palco das artes: as três imagens têm o mesmo quadro (610x580), então empilham sem ajuste */}
          <div className="-mx-5 mt-1">
          <div className="relative mx-auto transition-[width] duration-300" style={{ aspectRatio: '610 / 580', width: verCodigo ? '70%' : '100%', ...(verCodigo && LATERAIS_SOMEM) }}>
            <AnimatePresence initial={false}>
              {!aberta && (
                <motion.div key="fechada" className="absolute inset-0" style={{ transformOrigin: '50% 82%' }}
                  animate={fase === 'abrindo' && !parado ? { scaleY: [1, 0.93, 1.05, 1], scaleX: [1, 1.04, 0.97, 1] } : parado ? {} : { scale: [1, 1.012, 1] }}
                  transition={fase === 'abrindo' ? { duration: IMPULSO_MS / 1000, ease: 'easeOut' } : { duration: 3.2, repeat: Infinity, ease: 'easeInOut' }}
                  exit={{ opacity: 0, transition: { duration: 0.18 } }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${ARTE}/caixa-fechada.webp`} alt="Caixa de presente fechada" draggable={false} className="h-full w-full" />
                </motion.div>
              )}
            </AnimatePresence>

            {aberta && (
              <motion.div className="absolute inset-0" style={{ transformOrigin: '50% 96%' }}
                initial={festa ? { opacity: 0, scaleY: 0.8 } : false} animate={{ opacity: 1, scaleY: 1 }}
                transition={{ duration: 0.42, ease: [0.2, 0.9, 0.3, 1.15], opacity: { duration: 0.16 } }}>
                {/* a caixa aberta, com a tampa levantada e inclinada para trás */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${ARTE}/caixa-aberta.webp`} alt="" draggable={false} className="absolute inset-0 h-full w-full" />

                {/* o cartão do prêmio: sai de dentro da caixa, desacelera e fica flutuando acima da abertura */}
                <div className="absolute left-[51.3%] top-[39.2%] w-[60%] -translate-x-1/2 -translate-y-1/2 -rotate-6">
                  <motion.div
                    initial={festa ? { y: '92%', scale: 0.72, rotate: 5, opacity: 0 } : false}
                    animate={{ y: 0, scale: 1, rotate: 0, opacity: 1 }}
                    transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1], opacity: { duration: 0.2 } }}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <motion.img src={gift.arte} alt={nome} draggable={false} className="w-full rounded-[10px]"
                      style={{ filter: 'drop-shadow(0 16px 22px rgba(0,0,0,0.55)) drop-shadow(0 0 18px rgba(168,85,247,0.45))' }}
                      animate={parado ? {} : { y: [0, -6, 0] }} transition={{ duration: 3.4, repeat: Infinity, ease: 'easeInOut', delay: 0.8 }} />
                  </motion.div>
                </div>

                {/* a frente da caixa por cima, para o cartão subir por trás dela */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`${ARTE}/caixa-frente.webp`} alt="" draggable={false} className="pointer-events-none absolute inset-0 h-full w-full" />

                {festa && (
                  <>
                    {/* o clarão violeta sai da boca da caixa e fica dentro do palco, sem cobrir o texto */}
                    <motion.div aria-hidden className="pointer-events-none absolute left-1/2 top-[66%] h-[74%] w-[74%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                      style={{ background: 'radial-gradient(circle, rgba(255,255,255,0.95) 0%, rgba(196,140,255,0.85) 26%, rgba(139,92,246,0.4) 52%, transparent 72%)' }}
                      initial={{ opacity: 1, scale: 0.35 }} animate={{ opacity: 0, scale: 1.25 }} transition={{ duration: 0.65, ease: 'easeOut' }} />
                    <div aria-hidden className="pointer-events-none absolute left-1/2 top-[64%]">
                      {particulas.map((p, i) => (
                        <motion.span key={i} className="absolute rounded-full" style={{ width: p.traco ? p.t * 0.5 : p.t, height: p.traco ? p.t * 2 : p.t, background: p.cor, boxShadow: `0 0 8px ${p.cor}` }}
                          initial={{ x: 0, y: 0, opacity: 0, scale: 0.4 }}
                          animate={{ x: `${p.dx}vmin`, y: `${p.dy}vmin`, opacity: [0, 1, 0], scale: [0.4, 1, 0.6], rotate: p.dx * 3 }}
                          transition={{ duration: 1.1, delay: p.d, ease: 'easeOut' }} />
                      ))}
                    </div>
                  </>
                )}
              </motion.div>
            )}
          </div>
          </div>

          {/* o rodapé: um botão por estado; "Ver meu prêmio" mostra o código */}
          <div className="mx-auto mt-1 w-[88%]">
            {!aberta ? (
              <button onClick={() => buscar(true)} disabled={fase !== 'fechada'} aria-busy={fase === 'abrindo'} className={BOTAO} style={BOTAO_COR}>
                Abrir a caixa
              </button>
            ) : !verCodigo ? (
              <button onClick={() => setVerCodigo(true)} disabled={!codigo} className={cn(BOTAO, !codigo && 'opacity-70')} style={BOTAO_COR}>
                Ver meu prêmio
              </button>
            ) : (
              <motion.div className="rounded-[18px] border border-[#8b5cf6]/45 bg-[#1b0a33] p-3.5"
                initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.25 }}>
                <p className="text-[12px] font-black tracking-[0.22em] text-[#c4a8ff]">SEU CÓDIGO</p>
                <p className="mt-1 select-all break-all font-mono text-[clamp(15px,4.9vw,20px)] font-bold leading-tight text-white">{codigo}</p>
                <button onClick={copiar} className={cn(BOTAO, 'mt-3 inline-flex min-h-[48px] items-center justify-center gap-2 text-[17px]')} style={BOTAO_COR}>
                  {copiado ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />} {copiado ? 'Copiado' : 'Copiar código'}
                </button>
                <p className="mt-2 text-[12px] text-[#b9aed0]">Guarde este código. Para ver de novo, abra a Roleta do Nex.</p>
              </motion.div>
            )}
            {erro && <p role="alert" className="mt-2 text-sm font-bold text-[#ff8a8a]">{erro}</p>}
          </div>
        </div>
      </motion.div>
      </div>
    </motion.div>
  );
}
