'use client';

// Placa de identificação: faixa com arte atrás da linha inteira (foto + nome), como na lista de membros.
// O pai precisa de "relative isolate" (a placa fica em -z-10, atrás do conteúdo da linha).
// Anima só com o mouse em cima do pai; "animada" deixa sempre animando (prévia da loja).
import { useEffect, useRef, useState } from 'react';
import { IDENTIDADES } from '@/lib/itens';
import { cn } from '@/lib/utils';
import { CenaShader } from './aura-shader';

export function PlacaIdentidade({ id, animada, className }: { id?: string | null; animada?: boolean; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [mouse, setMouse] = useState(false);
  const p = id ? IDENTIDADES[id] : undefined;
  useEffect(() => {
    const pai = ref.current?.parentElement;
    if (!pai || animada) return;
    const on = () => setMouse(true), off = () => setMouse(false);
    pai.addEventListener('mouseenter', on);
    pai.addEventListener('mouseleave', off);
    return () => { pai.removeEventListener('mouseenter', on); pai.removeEventListener('mouseleave', off); };
  }, [animada, !!p]);
  if (!p) return null;
  const vivo = animada || mouse;
  return (
    <div ref={ref} aria-hidden className={cn('pointer-events-none absolute inset-0 -z-10 overflow-hidden rounded-[inherit]', className)} style={{ background: p.fundo }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {p.arte && <img src={`/itens/identidade/${id}.webp`} alt="" draggable={false} className="absolute inset-0 h-full w-full object-cover object-right" />}
      {/* com arte, o brilho só entra no mouse; sem arte, a cena é a placa (parada até o mouse) */}
      {(!p.arte || vivo) && <CenaShader tipo={p.cena} cores={p.cores} parado={!vivo} className={p.arte ? 'mix-blend-screen' : undefined} />}
      {/* escurece a esquerda, onde ficam a foto e o nome */}
      <div className="absolute inset-0" style={{ background: 'linear-gradient(90deg, rgba(8,5,14,0.62) 0%, rgba(8,5,14,0.3) 45%, transparent 78%)' }} />
    </div>
  );
}
