'use client';

// Fundo vivo dos temas de servidor: a arte do tema bem suave + uma cena animada própria.
// Entra atrás do chat e da chamada (o pai precisa de "relative isolate").
import { useEffect, useState } from 'react';
import { TEMAS, arteDoTema } from '@/lib/itens';
import { CenaShader, type TipoCena } from './aura-shader';

// O tema do servidor aberto fica no <html data-tema> (app-sidebar.tsx)
function useTemaAtual() {
  const [tema, setTema] = useState<string | undefined>();
  useEffect(() => {
    const html = document.documentElement;
    const ler = () => setTema(html.dataset.tema);
    ler();
    const mo = new MutationObserver(ler);
    mo.observe(html, { attributes: true, attributeFilter: ['data-tema'] });
    return () => mo.disconnect();
  }, []);
  return tema;
}

export function FundoTema({ tema: fixo }: { tema?: string }) {
  const atual = useTemaAtual();
  const tema = fixo ?? atual;
  if (!tema || !TEMAS[tema]) return null;
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={arteDoTema(tema)} alt="" className="absolute inset-0 h-full w-full scale-105 object-cover opacity-30 blur-[2px]" />
      {/* o meio escurece para as mensagens continuarem fáceis de ler */}
      <div className="absolute inset-0" style={{ background: 'radial-gradient(ellipse at 50% 55%, var(--th-bg) 15%, transparent 80%)', opacity: 0.85 }} />
      <CenaShader tipo={tema as TipoCena} />
    </div>
  );
}
