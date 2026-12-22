'use client';

// Painel do dono → Prêmios: quem ganhou prêmio real na roleta e o envio da caixa com o código.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Gift, Loader2, Send } from 'lucide-react';
import api from '@/lib/api';
import { cn, formatRelativeDate } from '@/lib/utils';

type Item = {
  id: string; nome: string; ganhoEm: string; entregueEm: string | null; abertoEm: string | null; codigo: string | null;
  ganhador: { username: string; profile: { displayName: string | null } | null } | null;
};

export function PainelPremios() {
  const qc = useQueryClient();
  const [codigos, setCodigos] = useState<Record<string, string>>({});
  const [erro, setErro] = useState('');
  const { data, isLoading } = useQuery<Item[]>({
    queryKey: ['admin', 'premios'],
    queryFn: () => api.get('/nex/premios').then(r => r.data),
  });
  const enviar = useMutation({
    mutationFn: ({ id, codigo }: { id: string; codigo: string }) => api.post(`/nex/premios/${id}/entregar`, { codigo }),
    onSuccess: (_r, v) => { setErro(''); setCodigos(c => ({ ...c, [v.id]: '' })); qc.invalidateQueries({ queryKey: ['admin', 'premios'] }); },
    onError: (e: any) => setErro(e?.response?.data?.message || 'Não deu para enviar agora. Tente de novo.'),
  });

  if (isLoading) return <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-muted" /></div>;
  const pendentes = data?.filter(p => !p.entregueEm).length ?? 0;

  return (
    <div className="space-y-4 max-w-3xl">
      <div>
        <h2 className="text-white font-semibold">Prêmios da roleta</h2>
        <p className="text-muted text-sm">
          Digite o código do prêmio e envie a caixa. A pessoa recebe um aviso, abre a caixa no Nexus e vê o código.
          {pendentes > 0 && <b className="text-white"> {pendentes} esperando você.</b>}
        </p>
      </div>
      {erro && <p role="alert" className="text-sm text-danger">{erro}</p>}
      {!data?.length && <p className="text-muted text-sm">Ninguém ganhou um prêmio real ainda. Quando sair, aparece aqui.</p>}
      {data?.map(p => {
        const nome = p.ganhador?.profile?.displayName || p.ganhador?.username || 'conta apagada';
        const valor = codigos[p.id] ?? '';
        return (
          <div key={p.id} className={cn('rounded-xl border p-4', p.entregueEm ? 'border-success/30 bg-success/5' : 'border-warning/40 bg-warning/5')}>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <Gift className="w-4 h-4 text-[#ffb36b]" />
              <b className="text-white">{p.nome}</b>
              <span className="text-muted">{nome}{p.ganhador && ` (@${p.ganhador.username})`} · ganhou {formatRelativeDate(p.ganhoEm)}</span>
            </div>
            <p className="mt-1 text-sm text-[#e3dbeb]">
              {!p.entregueEm ? 'Esperando você enviar o código.'
                : p.abertoEm ? `Caixa aberta ${formatRelativeDate(p.abertoEm)}. Código enviado: ${p.codigo}`
                : `Caixa enviada ${formatRelativeDate(p.entregueEm)}, ainda não aberta. Código enviado: ${p.codigo}`}
            </p>
            <form className="mt-3 flex flex-wrap gap-2" onSubmit={e => { e.preventDefault(); if (valor.trim()) enviar.mutate({ id: p.id, codigo: valor.trim() }); }}>
              <label className="sr-only" htmlFor={`codigo-${p.id}`}>Código do prêmio</label>
              <input id={`codigo-${p.id}`} value={valor} onChange={e => setCodigos(c => ({ ...c, [p.id]: e.target.value }))}
                maxLength={120} autoComplete="off" placeholder={p.entregueEm ? 'Novo código, se precisar corrigir' : 'Código do prêmio'}
                className="min-w-[220px] flex-1 rounded-md border border-border bg-background px-3 py-2 text-sm text-white placeholder:text-muted" />
              <button type="submit" disabled={enviar.isPending || valor.trim().length < 3}
                className="inline-flex items-center gap-1.5 rounded-md bg-accent px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
                <Send className="w-4 h-4" /> {p.entregueEm ? 'Enviar de novo' : 'Enviar caixa'}
              </button>
            </form>
          </div>
        );
      })}
    </div>
  );
}
