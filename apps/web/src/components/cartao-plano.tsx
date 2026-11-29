'use client';

// Cartões dos planos (Grátis, Nexus+, Pro): usados na página de planos do app e na página inicial.
import Link from 'next/link';
import { Check, Crown, Gem, Users } from 'lucide-react';
import { motion } from 'framer-motion';
import { cn } from '@/lib/utils';
import { BENEFICIOS, PRECO_PLANO, rotuloLivePlano, type Plano } from '@/lib/planos';

type Beneficio = { texto: string; emBreve?: boolean };
// Arte 3D dos planos (public/itens/planos/icone-<id>.webp e titulo-<id>.webp)
const ARTE_PLANO = new Set(['gratis', 'mais', 'pro']);

export type Cartao = {
  id: string;
  nome: string;
  descricao: string;
  Icone: typeof Gem;
  cores: { base: string; blobA: string; blobB: string; icone: string };
  fundo?: string; // arte desfocada atrás do cartão
  preco: string;
  precoNota: string;
  destaque?: string;
  plano?: Plano; // cartões de plano pessoal
  beneficios: Beneficio[];
};

// shortcut: preços fixos em lib/planos; quando entrar o pagamento, passam a vir da API
export const PARA_VOCE: Cartao[] = [
  {
    id: 'gratis', plano: 'gratis', nome: 'Grátis', descricao: 'Tudo o que você precisa para falar com a galera',
    Icone: Users, cores: { base: '#16121d', blobA: '#5b4a73', blobB: '#2c2438', icone: '#c9bedb' }, fundo: '/itens/temas/t-neblina.webp',
    preco: 'R$ 0', precoNota: 'Sem cartão, sem Pix',
    beneficios: [
      { texto: 'Calls de voz e vídeo, chat e servidores' },
      { texto: `Live de tela em ${rotuloLivePlano('gratis')} (você escolhe)` },
      { texto: 'DJ na call, placar e conquistas' },
      { texto: 'Perfil gamer: jogos, conexões e "procurando duo"' },
      { texto: `Arquivos de até ${BENEFICIOS.gratis.arquivoMB} MB` },
    ],
  },
  {
    id: 'mais', plano: 'mais', nome: 'Nexus+', descricao: 'Mais qualidade na live e um perfil que aparece',
    Icone: Gem, cores: { base: '#0f1a2a', blobA: '#21d4fd', blobB: '#7a2cff', icone: '#3ee0ff' }, fundo: '/itens/temas/t-mar.webp',
    preco: PRECO_PLANO.mais.mes, precoNota: `por mês · ou ${PRECO_PLANO.mais.ano} por ano`,
    beneficios: [
      { texto: 'Tudo do Grátis' },
      { texto: `Live de tela em ${rotuloLivePlano('mais')} (você escolhe)` },
      { texto: 'Foto e capa animadas (GIF)' },
      { texto: 'Cor ou degradê no nome, em todo lugar' },
      { texto: 'Moldura exclusiva Nexus+' },
      { texto: `Arquivos de até ${BENEFICIOS.mais.arquivoMB} MB` },
      { texto: '+25% de Nex na presença e nas missões' },
      { texto: 'Emblema Nexus+ no perfil e na lista de membros' },
    ],
  },
  {
    id: 'pro', plano: 'pro', nome: 'Nexus Pro', descricao: 'O máximo de qualidade para quem transmite',
    Icone: Crown, cores: { base: '#24150a', blobA: '#ff6a00', blobB: '#ff4f79', icone: '#ffc23d' }, fundo: '/itens/temas/t-84.webp',
    preco: PRECO_PLANO.pro.mes, precoNota: `por mês · ou ${PRECO_PLANO.pro.ano} por ano`, destaque: 'Melhor para streamers',
    beneficios: [
      { texto: 'Tudo do Nexus+' },
      { texto: `Live de tela em ${rotuloLivePlano('pro')} (você escolhe)` },
      { texto: 'Molduras animadas exclusivas do Pro (e a Realeza na loja)' },
      { texto: `Arquivos de até ${BENEFICIOS.pro.arquivoMB} MB` },
      { texto: `Fila do DJ maior: até ${BENEFICIOS.pro.filaDj} músicas suas` },
      { texto: '+50% de Nex na presença e nas missões, e 2 giros na roleta' },
      { texto: 'Emblema Nexus Pro no perfil e na lista de membros' },
    ],
  },
];

// visitante: quem vê na página inicial sem estar logado (o Grátis vira "Criar conta grátis")
// onAssinar: abre o pagamento por Pix (item: 'mais-mes', 'pro-ano'...). Sem ele, o botão fica "em breve".
export function CartaoPlano({ c, atual, visitante, onAssinar }: { c: Cartao; atual?: Plano; visitante?: boolean; onAssinar?: (item: string) => void }) {
  const ehAtual = !!c.plano && c.plano === atual;
  const viva = !!c.destaque || ehAtual; // borda girando: o destaque e o plano da pessoa
  return (
    <motion.div
      initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }}
      className="group relative flex rounded-[26px] p-[1.5px] transition-transform duration-300 hover:-translate-y-1"
      style={{
        background: viva ? undefined : `linear-gradient(160deg, ${c.cores.blobA}66, rgba(255,255,255,0.06) 40%, ${c.cores.blobB}55)`,
        boxShadow: `0 24px 60px -24px ${c.cores.blobA}66`,
      }}
    >
      {/* Borda viva: um brilho girando em volta do cartão */}
      {viva && (
        <span aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden rounded-[26px]">
          <span className="nx-borda-gira absolute left-1/2 top-1/2 aspect-square w-[160%] -translate-x-1/2 -translate-y-1/2"
            style={{ background: `conic-gradient(from 0deg, transparent 0 55%, ${c.cores.blobA} 70%, ${c.cores.icone} 78%, ${c.cores.blobB} 86%, transparent 100%)` }} />
        </span>
      )}

      <div className="relative flex w-full flex-col overflow-hidden rounded-[25px]" style={{ background: c.cores.base }}>
        {/* Arte do fundo, desfocada, e a cor do plano por cima */}
        {c.fundo && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={c.fundo} alt="" aria-hidden draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-70 blur-[3px] saturate-[1.25] transition-transform duration-700 group-hover:scale-[1.16]" />
        )}
        <div aria-hidden className="pointer-events-none absolute inset-0"
          style={{ background: `linear-gradient(180deg, ${c.cores.base}55 0%, ${c.cores.base}cc 38%, ${c.cores.base} 62%)` }} />
        <div aria-hidden className="pointer-events-none absolute -top-16 -right-16 size-56 rounded-full opacity-50 blur-3xl" style={{ background: c.cores.blobA }} />
        <div aria-hidden className="pointer-events-none absolute top-1/4 -left-12 size-56 rounded-full opacity-25 blur-3xl" style={{ background: c.cores.blobB }} />

        {/* Cabine: vidro com o preço e o botão */}
        <div className="relative z-10 m-2 overflow-hidden rounded-[20px] border border-white/15 bg-white/[0.05] p-5 shadow-[inset_0_1px_0_rgba(255,255,255,0.15)] backdrop-blur-md">
          <span aria-hidden className="nx-cabine-brilho pointer-events-none absolute inset-y-0 -left-1/2 w-1/2" />
          <div className="relative flex flex-col gap-4">
            <div className="flex items-center gap-2">
              {ARTE_PLANO.has(c.id) ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={`/itens/planos/icone-${c.id}.webp`} alt="" aria-hidden draggable={false}
                  className="nx-bau-arte size-14 object-contain select-none" style={{ filter: `drop-shadow(0 6px 14px ${c.cores.blobA}88)` }} />
              ) : (
                <span className="grid size-11 place-items-center rounded-2xl border border-white/15 shadow-lg"
                  style={{ background: `linear-gradient(145deg, ${c.cores.blobA}55, ${c.cores.blobB}33)` }}>
                  <c.Icone className="size-5 drop-shadow" style={{ color: c.cores.icone }} />
                </span>
              )}
              {c.destaque && (
                <span className="rounded-full border border-white/20 bg-black/30 px-2.5 py-0.5 text-[11px] font-bold text-white/85 backdrop-blur-sm">{c.destaque}</span>
              )}
              {ehAtual && (
                <span className="ml-auto rounded-full bg-[#c8f53b] px-2.5 py-0.5 text-xs font-extrabold text-[#18131f] shadow-[0_0_16px_rgba(200,245,59,0.5)]">Seu plano</span>
              )}
            </div>
            <div className="space-y-1">
              {ARTE_PLANO.has(c.id) ? (
                <h3>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`/itens/planos/titulo-${c.id}.webp`} alt={c.nome} draggable={false}
                    className="h-12 w-auto max-w-full object-contain object-left select-none drop-shadow-[0_6px_14px_rgba(0,0,0,0.45)]" />
                </h3>
              ) : (
                <h3 className="text-2xl font-black tracking-tight text-white">{c.nome}</h3>
              )}
              <p className="text-sm text-white/70">{c.descricao}</p>
            </div>
            <div>
              <span className="bg-clip-text text-4xl font-black tracking-tight text-transparent"
                style={{ backgroundImage: `linear-gradient(100deg, #ffffff 30%, ${c.cores.icone})` }}>{c.preco}</span>
              <p className="mt-0.5 text-xs text-white/60">{c.precoNota}</p>
            </div>
            {visitante && c.plano === 'gratis' ? (
              <Link href="/auth/register" className="nx-btn w-full rounded-full bg-[#c8f53b] py-3 text-center text-sm font-extrabold text-[#18131f] hover:brightness-110">
                Criar conta grátis
              </Link>
            ) : onAssinar && (c.plano === 'mais' || c.plano === 'pro') ? (
              <div className="space-y-1.5">
                <button type="button" onClick={() => onAssinar(`${c.plano}-mes`)}
                  className="nx-btn w-full rounded-full py-3 text-sm font-extrabold text-white hover:brightness-110"
                  style={{ background: `linear-gradient(100deg, ${c.cores.blobA}, ${c.cores.blobB})` }}>
                  {ehAtual ? 'Renovar por 1 mês' : 'Assinar com Pix'}
                </button>
                <button type="button" onClick={() => onAssinar(`${c.plano}-ano`)}
                  className="w-full rounded-full py-1 text-xs font-bold text-white/75 hover:text-white">
                  ou 1 ano por {PRECO_PLANO[c.plano].ano} <span className="text-[#c8f53b]">(2 meses grátis)</span>
                </button>
              </div>
            ) : (
              <button
                type="button" disabled
                className={cn(
                  'w-full rounded-full py-3 text-sm font-bold transition-colors',
                  ehAtual ? 'bg-white/10 text-white/70' : 'bg-white/10 text-white/70 backdrop-blur-sm',
                )}
              >
                {ehAtual ? 'Plano atual' : c.plano === 'gratis' ? 'Incluído' : 'Pagamento em breve'}
              </button>
            )}
          </div>
        </div>

        <ul className="relative z-10 space-y-2.5 px-5 pt-3 pb-6">
          {c.beneficios.map((b) => (
            <li key={b.texto} className="flex items-start gap-2.5 text-sm text-[#e4dcec]">
              <span className="mt-[1px] grid size-[18px] shrink-0 place-items-center rounded-full"
                style={{ background: `${c.cores.icone}22`, boxShadow: `inset 0 0 0 1px ${c.cores.icone}55` }}>
                <Check className="size-3" strokeWidth={3.2} style={{ color: c.cores.icone }} />
              </span>
              <span className={cn(b.emBreve && 'text-[#a99cb8]')}>
                {b.texto}
                {b.emBreve && (
                  <span className="ml-1.5 rounded-full border border-white/15 px-1.5 py-px text-[10px] font-bold uppercase tracking-wider text-[#a99cb8]">em breve</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </motion.div>
  );
}
