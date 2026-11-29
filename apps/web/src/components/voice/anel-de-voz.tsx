'use client';

// Brilho atrás da foto que cresce e diminui no ritmo da voz (nível de áudio do LiveKit).
// Mexe direto no estilo do elemento a cada quadro: não re-renderiza o React.
import { useEffect, useRef } from 'react';
import type { Participant } from 'livekit-client';

export function AnelDeVoz({ participant, ativo }: { participant: Participant; ativo: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (!ativo || document.documentElement.classList.contains('nx-leve')) {
      el.style.opacity = '0';
      el.style.transform = 'scale(1)';
      return;
    }
    let raf = 0, suave = 0;
    const passo = () => {
      // audioLevel vai de 0 a 1; a voz normal fica entre 0,05 e 0,4, por isso a raiz para realçar
      const alvo = Math.min(1, Math.sqrt(participant.audioLevel || 0) * 1.4);
      suave += (alvo - suave) * 0.25;
      el.style.opacity = String(0.35 + suave * 0.65);
      el.style.transform = `scale(${1 + suave * 0.28})`;
      raf = requestAnimationFrame(passo);
    };
    raf = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(raf);
  }, [participant, ativo]);

  return (
    <span
      ref={ref}
      aria-hidden
      className="pointer-events-none absolute -inset-3 rounded-full blur-md transition-opacity duration-300"
      style={{ opacity: 0, background: 'conic-gradient(from 0deg, #ff6a00, #ff4458, #7a2cff, #c86bff, #ff6a00)' }}
    />
  );
}
