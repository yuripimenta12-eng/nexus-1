'use client';

// Interruptor de vidro (liga/desliga) no estilo do Nexus: trilho com degradê laranja → roxo e bolinha 3D com mola
// (estica quando aperta, como no iPhone). Com onChange vira um botão role="switch"; sem onChange é só o desenho,
// para linhas inteiras que já são o botão (a linha cuida do clique e do aria-checked).
import { useState } from 'react';
import { motion, useReducedMotion } from 'framer-motion';
import { cn } from '@/lib/utils';

const TAM = { sm: { w: 42, h: 24 }, md: { w: 50, h: 28 } };
const MARGEM = 3;

export function Interruptor({ ligado, onChange, tamanho = 'md', rotulo, desativado, className }: {
  ligado: boolean; onChange?: (v: boolean) => void; tamanho?: keyof typeof TAM; rotulo?: string; desativado?: boolean; className?: string;
}) {
  const reduzir = useReducedMotion();
  const [apertado, setApertado] = useState(false);
  const { w, h } = TAM[tamanho];
  const bola = h - MARGEM * 2;
  const largura = apertado && !desativado ? bola * 1.3 : bola;
  const x = ligado ? w - MARGEM - largura : MARGEM;
  const mola = reduzir ? { duration: 0 } : { type: 'spring' as const, stiffness: 750, damping: 38, mass: 0.6 };
  const soltar = () => setApertado(false);

  const desenho = (
    <span aria-hidden className={cn('relative block shrink-0 rounded-full', !onChange && className)} style={{ width: w, height: h }}
      onPointerDown={() => setApertado(true)} onPointerUp={soltar} onPointerLeave={soltar} onPointerCancel={soltar}>
      {/* trilho desligado: vidro escuro afundado */}
      <span className="absolute inset-0 rounded-full" style={{ background: '#241b31', boxShadow: 'inset 0 1px 3px rgba(0,0,0,0.6), inset 0 0 0 1px rgba(255,255,255,0.07)' }} />
      {/* trilho ligado: degradê do Nexus com brilho em volta */}
      <motion.span className="absolute inset-0 rounded-full" initial={false} animate={{ opacity: ligado ? 1 : 0 }} transition={{ duration: reduzir ? 0 : 0.2 }}
        style={{ background: 'linear-gradient(90deg, #ff6a00 0%, #c04aff 62%, #7a2cff 100%)', boxShadow: '0 0 14px rgba(160,70,255,0.45), inset 0 1px 2px rgba(255,255,255,0.35), inset 0 -2px 4px rgba(0,0,0,0.25)' }} />
      <span className="absolute inset-x-1 top-[2px] h-[40%] rounded-full" style={{ background: 'linear-gradient(180deg, rgba(255,255,255,0.22), transparent)' }} />
      {/* marcas: | quando ligado, ○ quando desligado */}
      <motion.span className="absolute top-1/2 -translate-y-1/2 w-[2px] rounded-full bg-white" style={{ left: h * 0.42, height: h * 0.36 }}
        initial={false} animate={{ opacity: ligado ? 0.9 : 0 }} transition={{ duration: 0.15 }} />
      <motion.span className="absolute top-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-white/60" style={{ right: h * 0.34, width: h * 0.3, height: h * 0.3 }}
        initial={false} animate={{ opacity: ligado ? 0 : 0.55 }} transition={{ duration: 0.15 }} />
      {/* bolinha 3D */}
      <motion.span className="absolute left-0 rounded-full overflow-hidden"
        style={{ top: MARGEM, height: bola, background: 'linear-gradient(180deg, #ffffff, #ebe5f5)', boxShadow: '0 3px 8px rgba(0,0,0,0.35), 0 1px 2px rgba(0,0,0,0.25), inset 0 -3px 6px rgba(0,0,0,0.08)' }}
        initial={false} animate={{ x, width: largura }} transition={mola}>
        <span className="absolute left-[12%] top-[6%] w-[76%] h-[42%] rounded-full" style={{ background: 'linear-gradient(180deg, #ffffff, rgba(255,255,255,0))' }} />
      </motion.span>
    </span>
  );

  if (!onChange) return desenho;
  return (
    <button type="button" role="switch" aria-checked={ligado} aria-label={rotulo} disabled={desativado} onClick={() => onChange(!ligado)}
      className={cn('shrink-0 rounded-full disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white', className)}>
      {desenho}
    </button>
  );
}
