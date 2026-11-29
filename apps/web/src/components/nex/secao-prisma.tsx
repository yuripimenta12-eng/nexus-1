'use client';

// Seção Prisma da loja: pacotes (pagos por Pix) e caixas exclusivas sem sorteio.
// Preço, saldo e entrega são do servidor (/loja e /loja/prisma/*).
import { useState } from 'react';
import { Loader2, Check } from 'lucide-react';
import api from '@/lib/api';
import { toast } from '@/components/ui/toaster';
import { RARIDADE, type Raridade, type TipoItem } from '@/lib/itens';
import { MoedaPrisma } from '@/components/nex/moeda-prisma';
import { formatarNex } from '@/components/nex/moeda-nex';
import { PagarPix, usePixDisponivel, type PedidoNovo } from '@/components/pagamento/pagar-pix';
import { BotaoMoeda } from '@/components/pagamento/botao-moeda';

export interface PacotePrisma { id: string; prismas: number; bonus: number; reais: string }
export interface CaixaPrisma { id: string; nome: string; preco: number; precoPraVoce: number; temTudo: boolean; cor: string; desc: string; itens: string[] }
type Info = { nome: string; tipo: TipoItem; raridade: Raridade; possui: boolean };

// Arte de cada caixa (public/itens/caixas-prisma/<id>.webp, fundo transparente)
const ARTE_CAIXA = new Set(['cx-realeza', 'cx-dragao']);
const TIPO: Partial<Record<TipoItem, string>> = { moldura: 'Moldura', icone: 'Ícone', efeito: 'Efeito', placa: 'Placa', som: 'Som', identidade: 'Placa de identificação' };
const botaoAzul = {
  background: 'linear-gradient(180deg,#5cc8ff 0%,#2a8cff 55%,#1c56e0 100%)',
  border: '1px solid rgba(190,235,255,0.6)',
  boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.45), 0 3px 0 #10307e, 0 8px 16px rgba(42,140,255,0.3)',
};

export function SecaoPrisma({ prismas, pacotes, caixas, info, onMudou }: {
  prismas: number; pacotes: PacotePrisma[]; caixas: CaixaPrisma[]; info: Record<string, Info>; onMudou: () => void;
}) {
  const [ocupado, setOcupado] = useState<string | null>(null);
  const [pedido, setPedido] = useState<PedidoNovo | null>(null);
  const pix = usePixDisponivel();

  const abrir = async (c: CaixaPrisma) => {
    if (!window.confirm(`Abrir a ${c.nome} por ${formatarNex(c.precoPraVoce)} Prisma?`)) return;
    setOcupado(c.id);
    try {
      const { data } = await api.post(`/loja/prisma/caixa/${c.id}`);
      toast(`${c.nome} aberta! Agora é seu: ${(data.itens as string[]).map(id => info[id]?.nome ?? id).join(', ')}.`, 'success');
      onMudou();
    } catch (e: any) { toast(e?.response?.data?.message || 'Não deu para abrir agora', 'error'); }
    setOcupado(null);
  };

  return (
    <div className="mb-6 space-y-6">
      {/* Capa da loja Prisma: baú de cristal à direita, texto à esquerda, pacotes em vidro por cima */}
      <div className="relative isolate overflow-hidden rounded-[22px] border border-[#2a5a94] shadow-[0_20px_50px_rgba(10,40,110,0.35)]" style={{ background: '#050a1e' }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/itens/prisma/capa.webp" alt="" aria-hidden draggable={false}
          className="absolute inset-x-0 top-0 -z-10 h-[260px] sm:h-[300px] w-full object-cover object-[72%_center] sm:object-right select-none" />
        <div aria-hidden className="absolute inset-0 -z-10" style={{ background: 'linear-gradient(90deg, #050a1e 0%, rgba(5,10,30,0.9) 32%, rgba(5,10,30,0.35) 62%, rgba(5,10,30,0.05) 85%)' }} />
        <div aria-hidden className="absolute inset-x-0 top-[150px] sm:top-[170px] bottom-0 -z-10" style={{ background: 'linear-gradient(180deg, transparent, #050a1e 130px)' }} />

        <div className="p-5 sm:p-7">
          <div className="flex items-start gap-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/itens/prisma/moeda.webp" alt="" aria-hidden draggable={false}
              className="nx-bau-arte w-16 h-16 sm:w-20 sm:h-20 shrink-0 object-contain drop-shadow-[0_8px_22px_rgba(63,182,255,0.55)]" />
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-[#5cc8ff]">Coleção exclusiva</p>
              <h2 className="text-3xl sm:text-4xl font-black leading-none bg-gradient-to-r from-white via-[#bfe9ff] to-[#5cc8ff] bg-clip-text text-transparent">Prisma</h2>
              <p className="mt-2 max-w-md text-sm text-[#a9cdef]">A moeda azul, comprada com dinheiro, para molduras, ícones, efeitos, placas e caixas exclusivas. Não vira Nex e não passa para outra pessoa.</p>
            </div>
          </div>
          <div className="mt-4 inline-flex items-center gap-2 rounded-full border border-[#5cc8ff]/30 bg-[#0b1a38]/70 px-3.5 py-1.5 backdrop-blur-md">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#7fa6c9]">Seu saldo</span>
            <b className="flex items-center gap-1 text-lg font-black text-white tabular-nums"><MoedaPrisma className="w-5 h-5" />{formatarNex(prismas)}</b>
          </div>

          <div className="mt-6 sm:mt-24 grid gap-3 grid-cols-2 lg:grid-cols-4">
            {pacotes.map((p, n) => (
              <div key={p.id} className="relative rounded-2xl border border-[#3b6fb0]/50 bg-[#0a1630]/65 p-3 text-center backdrop-blur-md shadow-[inset_0_1px_0_rgba(255,255,255,0.08)]">
                {p.bonus > 0 && <span className="absolute -top-2 right-2 rounded-full bg-[#5cffb0] px-2 py-0.5 text-[10px] font-black text-[#062014]">+{p.bonus}</span>}
                {/* pilha de moedas cresce com o pacote */}
                <div className="relative mx-auto h-12" style={{ width: 40 + n * 14 }}>
                  {Array.from({ length: n + 1 }, (_, k) => (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img key={k} src="/itens/prisma/moeda.webp" alt="" aria-hidden draggable={false}
                      className="absolute top-0 w-11 h-11 object-contain drop-shadow-[0_4px_8px_rgba(0,0,0,0.5)]" style={{ left: k * 14, top: k % 2 ? 4 : 0, zIndex: n + 1 - k }} />
                  ))}
                </div>
                <b className="block mt-1 text-lg font-black text-white tabular-nums">{formatarNex(p.prismas)} Prisma</b>
                <span className={p.bonus ? 'text-[11px] font-bold text-[#5cffb0]' : 'text-[11px] text-[#7fa6c9]'}>{p.bonus ? `+${p.bonus} de bônus` : 'Pacote inicial'}</span>
                <BotaoMoeda style={botaoAzul} moeda={<MoedaPrisma className="w-5 h-5" />}
                  onClick={() => pix?.ligado
                    ? setPedido({ tipo: 'prisma', item: p.id })
                    : toast('O pagamento por Pix está sendo ligado e chega logo. Enquanto isso, a equipe do Nexus pode colocar Prisma na sua conta.', 'info')}
                  className="mt-2 w-full h-9 rounded-[10px] text-sm font-black text-white hover:brightness-110 active:translate-y-[2px]">
                  R$ {p.reais.replace('.', ',')}
                </BotaoMoeda>
              </div>
            ))}
          </div>
          <p className="mt-3 text-[11px] text-[#7fa6c9]">{pix?.ligado ? 'Pague com Pix e a Prisma cai na hora.' : 'Pagamento por Pix em breve.'} Comprou, a Prisma é sua; os itens comprados com ela ficam na sua conta.</p>
        </div>
        {pedido && <PagarPix pedido={pedido} onClose={() => setPedido(null)} onPago={onMudou} />}
      </div>

      {caixas.length > 0 && (
        <div>
          <h3 className="text-lg font-black text-white">Caixas exclusivas</h3>
          <p className="text-sm text-[#a99fc0]">Você vê tudo o que vem dentro: sem sorteio. Se já tem parte, paga só o que falta.</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {caixas.map(c => {
              const falta = prismas < c.precoPraVoce;
              return (
                <div key={c.id} className="nx-bau-card relative overflow-hidden rounded-2xl border p-4 bg-[#120d1c]"
                  style={{ borderColor: `${c.cor}55`, boxShadow: `inset 0 0 40px ${c.cor}14`, background: `radial-gradient(circle at 50% 22%, ${c.cor}2e, transparent 58%), #120d1c` }}>
                  {ARTE_CAIXA.has(c.id) && (
                    <div className="relative h-40 -mx-1 mb-2">
                      <span aria-hidden className="nx-bau-chao absolute left-1/2 bottom-1 w-2/3 h-7 -translate-x-1/2 rounded-full blur-xl" style={{ background: c.cor, opacity: 0.45 }} />
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={`/itens/caixas-prisma/${c.id}.webp`} alt="" aria-hidden draggable={false}
                        className="nx-bau-arte relative h-full w-full object-contain select-none drop-shadow-[0_14px_24px_rgba(0,0,0,0.55)]" />
                    </div>
                  )}
                  <b className="text-white font-black text-base" style={{ textShadow: `0 0 12px ${c.cor}66` }}>{c.nome}</b>
                  <p className="text-xs text-[#a99fc0] mt-0.5">{c.desc}</p>
                  <ul className="mt-3 space-y-1.5">
                    {c.itens.map(id => {
                      const i = info[id];
                      return (
                        <li key={id} className="flex items-center gap-2 text-sm">
                          <span className="w-1.5 h-1.5 rounded-full" style={{ background: i ? RARIDADE[i.raridade].cor : '#888' }} />
                          <span className="text-[#e6dff0] font-bold">{i?.nome ?? id}</span>
                          <span className="text-[11px] text-[#8d82a0]">{i ? TIPO[i.tipo] : ''}</span>
                          {i?.possui && <span className="ml-auto flex items-center gap-1 text-[11px] font-bold text-[#5cffb0]"><Check className="w-3 h-3" /> Já tem</span>}
                        </li>
                      );
                    })}
                  </ul>
                  <button disabled={c.temTudo || falta || !!ocupado} onClick={() => abrir(c)} style={c.temTudo || falta ? undefined : botaoAzul}
                    className="mt-4 w-full h-10 rounded-[11px] text-[13px] font-black text-white flex items-center justify-center gap-1.5 disabled:bg-[#1d1529] disabled:text-[#8d82a0] hover:brightness-110">
                    {ocupado === c.id ? <Loader2 className="w-4 h-4 animate-spin" />
                      : c.temTudo ? 'Você já tem tudo'
                      : <><MoedaPrisma className="w-[18px] h-[18px]" /> {falta ? `Faltam ${formatarNex(c.precoPraVoce - prismas)}` : `Abrir por ${formatarNex(c.precoPraVoce)}`}
                        {c.precoPraVoce < c.preco && !falta && <s className="ml-1 text-white/60 font-bold">{formatarNex(c.preco)}</s>}</>}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
