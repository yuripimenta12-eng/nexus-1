'use client';

// Planos do Nexus (para você e para servidores) e o painel de afiliado.
// Pagamento por Pix (Efí) quando o servidor tem o Pix ligado; senão, o dono libera no painel.
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Copy, Gift, Heart, Rocket, Sparkles } from 'lucide-react';
import api from '@/lib/api';
import { cn } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import { useAuthStore } from '@/stores/auth.store';
import { NOME_PLANO, type Plano } from '@/lib/planos';
import { DepoimentoForm } from '@/components/depoimento-form';
import { CartaoPlano, PARA_VOCE, type Cartao } from '@/components/cartao-plano';
import { PagarPix, usePixDisponivel, reais, type PedidoNovo } from '@/components/pagamento/pagar-pix';
import { BotaoMoeda } from '@/components/pagamento/botao-moeda';

const PARA_SERVIDORES: Cartao[] = [
  {
    id: 'turbo-1', nome: 'Turbo 1', descricao: 'A cara do seu servidor',
    Icone: Rocket, cores: { base: '#141428', blobA: '#7a2cff', blobB: '#21d4fd', icone: '#b98cff' }, fundo: '/itens/temas/t-arcade.webp',
    preco: 'Em breve', precoNota: 'Qualquer membro pode turbinar',
    beneficios: [
      { texto: 'Emojis próprios do servidor', emBreve: true },
      { texto: 'Banner do servidor', emBreve: true },
      { texto: 'Mais lugares nas salas de voz', emBreve: true },
    ],
  },
  {
    id: 'turbo-2', nome: 'Turbo 2', descricao: 'Live melhor para todo mundo do servidor',
    Icone: Rocket, cores: { base: '#1d1028', blobA: '#ff4f79', blobB: '#7a2cff', icone: '#ff8aa8' }, fundo: '/itens/temas/t-sakura.webp',
    preco: 'Em breve', precoNota: 'Tudo do Turbo 1', destaque: 'O mais pedido',
    beneficios: [
      { texto: 'Live em 720p 30fps para todos do servidor', emBreve: true },
      { texto: 'Convite personalizado (nexuslink.art/seuservidor)', emBreve: true },
    ],
  },
  {
    id: 'turbo-3', nome: 'Turbo 3', descricao: 'Para comunidades grandes',
    Icone: Rocket, cores: { base: '#0c1a1a', blobA: '#3dffb0', blobB: '#7a2cff', icone: '#7dffcf' }, fundo: '/itens/temas/t-aurora.webp',
    preco: 'Em breve', precoNota: 'Tudo do Turbo 2',
    beneficios: [
      { texto: 'Mais salas', emBreve: true },
      { texto: 'Ícone nos cargos', emBreve: true },
      { texto: 'Áudio da call em qualidade mais alta', emBreve: true },
    ],
  },
];

type Meu = {
  plano: Plano; planoAte: string | null; codigo: string | null;
  indicados: number; convertidos: number; diasGanhos: number; diasPorIndicacao: number;
};


function PainelAfiliado({ meu }: { meu: Meu | null }) {
  const link = meu?.codigo && typeof window !== 'undefined' ? `${window.location.origin}/r/${meu.codigo}` : null;
  const copiar = async () => {
    if (!link) return;
    try { await navigator.clipboard.writeText(link); toast('Link copiado!', 'success'); }
    catch { toast('Não deu para copiar. Selecione o link e copie.', 'error'); }
  };
  const dias = meu?.diasPorIndicacao ?? 30;
  const numeros = [
    { rotulo: 'Entraram pelo seu link', valor: meu?.indicados ?? 0, cor: '#7dd8ff' },
    { rotulo: 'Ganharam um plano', valor: meu?.convertidos ?? 0, cor: '#c9a6ff' },
    { rotulo: 'Dias que você ganhou', valor: meu?.diasGanhos ?? 0, cor: '#c8f53b' },
  ];
  const passos = [
    { n: 1, titulo: 'Mande seu link', texto: 'Para os amigos, no grupo, no perfil.' },
    { n: 2, titulo: 'Eles entram no Nexus', texto: 'Criam a conta pelo seu link.' },
    { n: 3, titulo: `Você ganha ${dias} dias`, texto: 'Quando alguém ganhar o primeiro plano pago, vem Nexus+ para você.' },
  ];
  return (
    <section className="relative overflow-hidden rounded-[26px] border border-white/10 bg-[#0c0f12]">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/itens/temas/t-aurora.webp" alt="" aria-hidden draggable={false}
        className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-45 blur-[3px]" />
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0b0912] via-[#0b0912]/85 to-[#0b0912]/40" />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/mascote-notif.webp" alt="" aria-hidden draggable={false}
        className="nx-flutuar pointer-events-none absolute -bottom-4 right-2 hidden w-44 drop-shadow-[0_16px_30px_rgba(61,255,176,0.25)] lg:block" />

      <div className="relative p-5 sm:p-7 lg:pr-52">
        <div className="flex items-center gap-2">
          <span className="grid size-10 place-items-center rounded-2xl bg-[#c8f53b]/15 ring-1 ring-[#c8f53b]/40"><Gift className="size-5 text-[#c8f53b]" /></span>
          <div>
            <h2 className="text-xl font-black text-white">Indique e ganhe</h2>
            <p className="text-xs text-[#a99cb8]">Cada amigo que virar assinante vale {dias} dias de Nexus+ para você. Se já tiver plano, os dias somam.</p>
          </div>
        </div>

        <ol className="mt-5 grid gap-2 sm:grid-cols-3">
          {passos.map(p => (
            <li key={p.n} className="rounded-2xl border border-white/10 bg-white/[0.04] p-3 backdrop-blur-sm">
              <span className="grid size-6 place-items-center rounded-full bg-[#c8f53b] text-xs font-black text-[#18131f]">{p.n}</span>
              <p className="mt-2 text-sm font-bold text-white">{p.titulo}</p>
              <p className="text-xs text-[#a99cb8]">{p.texto}</p>
            </li>
          ))}
        </ol>

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          <input
            readOnly value={link ?? 'Carregando…'} aria-label="Seu link de indicação"
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-2.5 font-mono text-sm text-white backdrop-blur-sm"
          />
          <button
            type="button" onClick={copiar} disabled={!link}
            className="nx-btn inline-flex items-center justify-center gap-2 rounded-xl bg-[#c8f53b] px-5 py-2.5 text-sm font-extrabold text-[#18131f] hover:brightness-110 disabled:opacity-40"
          >
            <Copy className="size-4" /> Copiar link
          </button>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {numeros.map((n) => (
            <div key={n.rotulo} className="rounded-2xl border border-white/10 bg-black/35 px-3 py-3 backdrop-blur-sm">
              <p className="text-3xl font-black tabular-nums" style={{ color: n.cor, textShadow: `0 0 18px ${n.cor}55` }}>{n.valor}</p>
              <p className="text-[11px] leading-tight text-[#a99cb8]">{n.rotulo}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const VALORES_DOACAO = [500, 1000, 2000, 5000];

// Doação: a pessoa escolhe o valor (R$ 1 a R$ 500) e não ganha nada em troca
function CartaoDoacao({ onDoar }: { onDoar: (centavos: number) => void }) {
  const [valor, setValor] = useState('10');
  const centavos = Math.round(Number(valor.replace(',', '.')) * 100);
  const valido = Number.isFinite(centavos) && centavos >= 100 && centavos <= 50000;
  return (
    <section className="rounded-2xl border border-[var(--th-line-2)] bg-[var(--th-panel)] p-5">
      <div className="flex items-start gap-3">
        <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-[#ff4f79]/15"><Heart className="size-5 text-[#ff4f79]" /></span>
        <div>
          <h2 className="text-lg font-extrabold text-white">Apoie o Nexus</h2>
          <p className="text-sm text-[#a99cb8]">Gostou do Nexus? Doe qualquer valor por Pix para ajudar a manter os servidores no ar. A doação não dá nada em troca: é só apoio.</p>
        </div>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-2">
        {VALORES_DOACAO.map(v => (
          <button key={v} type="button" onClick={() => setValor(String(v / 100))}
            className={cn('rounded-full border px-3.5 py-1.5 text-sm font-bold', centavos === v ? 'border-[#ff4f79] bg-[#ff4f79]/15 text-white' : 'border-[var(--th-line-2)] text-[#d6cde3] hover:text-white')}>
            {reais(v)}
          </button>
        ))}
        <label className="flex items-center gap-1.5 rounded-full border border-[var(--th-line-2)] bg-black/30 px-3 py-1.5 text-sm text-[#a99cb8]">
          R$
          <input aria-label="Valor da doação em reais" inputMode="decimal" value={valor} onChange={e => setValor(e.target.value.replace(/[^\d,.]/g, '').slice(0, 7))}
            className="w-16 bg-transparent font-bold text-white outline-none" />
        </label>
        <BotaoMoeda disabled={!valido} onClick={() => onDoar(centavos)}
          className="ml-auto rounded-full bg-[#ff4f79] py-1.5 pl-5 pr-1.5 text-sm font-extrabold text-white hover:brightness-110 disabled:opacity-40">
          Doar com Pix
        </BotaoMoeda>
      </div>
      {!valido && <p className="mt-2 text-xs text-[#ff8fa8]">Escolha um valor entre R$ 1 e R$ 500.</p>}
    </section>
  );
}

export default function PaginaPlanos() {
  const [aba, setAba] = useState<'voce' | 'servidores'>('voce');
  const [meu, setMeu] = useState<Meu | null>(null);
  const [pedido, setPedido] = useState<PedidoNovo | null>(null);
  const [versao, setVersao] = useState(0);
  const pix = usePixDisponivel();

  useEffect(() => {
    api.get('/planos/meu').then(({ data }) => {
      setMeu(data);
      // Mantém o plano do navegador em dia (é ele que decide a qualidade da live)
      const { user, setUser } = useAuthStore.getState();
      if (user) setUser({ ...user, plano: data.plano, planoAte: data.planoAte });
    }).catch(() => {});
  }, [versao]);

  const cartoes = aba === 'voce' ? PARA_VOCE : PARA_SERVIDORES;
  const validade = meu?.planoAte ? new Date(meu.planoAte).toLocaleDateString('pt-BR') : null;

  return (
    <div className="h-full overflow-y-auto nx-page-bg">
      <div className="mx-auto w-full max-w-6xl space-y-8 px-4 py-8 sm:px-8">
        <div className="relative overflow-hidden rounded-[28px] border border-white/10 bg-[#120a1c] px-6 py-7 sm:px-8">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/itens/temas/t-84.webp" alt="" aria-hidden draggable={false}
            className="pointer-events-none absolute inset-0 h-full w-full scale-110 object-cover opacity-80 blur-[1px]" />
          <div aria-hidden className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0d0716] via-[#0d0716]/60 to-transparent" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/mascote.webp" alt="" aria-hidden draggable={false}
            className="nx-flutuar pointer-events-none absolute -bottom-6 right-4 hidden w-40 drop-shadow-[0_18px_30px_rgba(255,106,0,0.35)] md:block" />
          <div className="relative flex flex-col gap-5 md:pr-44">
          <div className="space-y-2">
            <h1 className="flex items-center gap-2 text-3xl font-black tracking-tight text-white sm:text-4xl">
              <Sparkles className="size-7 text-[#c8f53b]" /> Planos do Nexus
            </h1>
            <p className="text-sm text-white/75">
              {meu && meu.plano !== 'gratis'
                ? <>Você está no <b className="text-[#c8f53b]">{NOME_PLANO[meu.plano]}</b>{validade ? ` até ${validade}` : ''}. Obrigado por apoiar o Nexus!</>
                : 'Sem taxas escondidas e sem renovação automática: você paga só quando quiser.'}
            </p>
          </div>
          <div className="flex items-center gap-0.5 self-start rounded-full border border-[var(--th-line-2)] bg-black/30 p-1" role="tablist">
            {([['voce', 'Para você'], ['servidores', 'Para servidores']] as const).map(([k, rotulo]) => (
              <button
                key={k} type="button" role="tab" aria-selected={aba === k} onClick={() => setAba(k)}
                className={cn(
                  'rounded-full px-4 py-1.5 text-sm font-bold transition-colors',
                  aba === k ? 'bg-white text-[#18131f]' : 'text-[#a99cb8] hover:text-white',
                )}
              >
                {rotulo}
              </button>
            ))}
          </div>
          </div>
        </div>

        <div className="grid items-stretch gap-6 md:grid-cols-3">
          {cartoes.map((c) => (
            <CartaoPlano key={c.id} c={c} atual={meu?.plano}
              onAssinar={pix?.ligado && aba === 'voce' ? (item) => setPedido({ tipo: 'plano', item }) : undefined} />
          ))}
        </div>
        <Link href="/app/em-breve" className="inline-flex items-center gap-1.5 text-sm font-bold text-[#ffb070] hover:text-white">
          O que está "em breve" chega na ordem dos votos: vote no que você quer primeiro →
        </Link>

        {pix?.ligado ? (
          <CartaoDoacao onDoar={(c) => setPedido({ tipo: 'doacao', valorCentavos: c })} />
        ) : (
          <p className="text-center text-xs text-[#8a8095]">
            O pagamento pelo site chega em breve. Por enquanto, quem libera os planos é o dono do Nexus.
          </p>
        )}
        {pedido && <PagarPix pedido={pedido} onClose={() => setPedido(null)} onPago={() => setVersao(v => v + 1)} />}

        <PainelAfiliado meu={meu} />
        <DepoimentoForm />
      </div>
    </div>
  );
}
