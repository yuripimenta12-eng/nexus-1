'use client';

// "Ideias e bugs": a pessoa manda uma ideia ou reporta um bug (só ela e a equipe veem).
// Ideia lançada ou bug confirmado: ganha Nex e sobe no emblema (servidor: src/sugestoes).
// Dono e Staff veem também a aba "Caixa da equipe" para responder.
import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bug, Inbox, Lightbulb, Loader2, MessageSquarePlus, Send } from 'lucide-react';
import api from '@/lib/api';
import { cn, formatRelativeDate } from '@/lib/utils';
import { toast } from '@/components/ui/toaster';
import { useAuthStore } from '@/stores/auth.store';
import { MobileMenuButton } from '@/components/layout/mobile-menu-button';

type Tipo = 'ideia' | 'bug';
type Status = 'nova' | 'analise' | 'aceita' | 'lancada' | 'recusada';
interface Sugestao {
  id: string; tipo: Tipo; titulo: string; texto: string; status: Status;
  resposta: string | null; recompensadaEm: string | null; criadoEm: string; atualizadoEm: string;
}
interface NaCaixa extends Sugestao { autor: { id: string; username: string; nome: string; avatarUrl: string | null } }

const STATUS: Status[] = ['nova', 'analise', 'aceita', 'lancada', 'recusada'];
// Mesmo nome para a equipe e para quem mandou; o bug tem palavras próprias
const NOME: Record<Tipo, Record<Status, string>> = {
  ideia: { nova: 'Recebida', analise: 'Em análise', aceita: 'Vamos fazer', lancada: 'Lançada 🎉', recusada: 'Não vai entrar' },
  bug: { nova: 'Recebido', analise: 'Investigando', aceita: 'Confirmado 🎉', lancada: 'Corrigido', recusada: 'Não reproduzimos' },
};
const COR: Record<Status, string> = {
  nova: 'bg-white/10 text-[#d1c6da]',
  analise: 'bg-[#7fd4ff]/15 text-[#7fd4ff]',
  aceita: 'bg-[#b366ff]/20 text-[#d4a8ff]',
  lancada: 'bg-[#3ddc84]/15 text-[#3ddc84]',
  recusada: 'bg-[#ff5c7a]/15 text-[#ff8da2]',
};
const NEX: Record<Tipo, number> = { ideia: 1000, bug: 300 };
const erroDe = (e: any) => e?.response?.data?.message || 'Não deu certo agora. Tente de novo.';

function Selo({ tipo, status }: { tipo: Tipo; status: Status }) {
  return <span className={cn('rounded-full px-2.5 py-1 text-[10px] font-black uppercase tracking-wider', COR[status])}>{NOME[tipo][status]}</span>;
}

function Formulario() {
  const qc = useQueryClient();
  const [tipo, setTipo] = useState<Tipo>('ideia');
  const [titulo, setTitulo] = useState('');
  const [texto, setTexto] = useState('');
  const enviar = useMutation({
    mutationFn: () => api.post('/sugestoes', { tipo, titulo, texto }),
    onSuccess: () => {
      setTitulo(''); setTexto('');
      qc.invalidateQueries({ queryKey: ['sugestoes', 'minhas'] });
      toast(tipo === 'ideia' ? 'Ideia enviada! A equipe vai olhar.' : 'Bug reportado! Obrigado por avisar.', 'success');
    },
    onError: (e) => toast(erroDe(e), 'error'),
  });
  const pronto = titulo.trim().length >= 5 && texto.trim().length >= 10;

  return (
    <form onSubmit={e => { e.preventDefault(); if (pronto) enviar.mutate(); }}
      className="rounded-[22px] border border-[var(--th-line-2)] bg-[var(--th-panel)] p-4 sm:p-5 space-y-3">
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="O que você quer mandar">
        {([['ideia', Lightbulb, 'Tenho uma ideia', 'text-[#ffb070]'], ['bug', Bug, 'Achei um bug', 'text-[#ff8da2]']] as const).map(([t, Icone, rotulo, cor]) => (
          <button key={t} type="button" role="radio" aria-checked={tipo === t} onClick={() => setTipo(t)}
            className={cn('h-12 rounded-[14px] border text-sm font-extrabold flex items-center justify-center gap-2 transition-all',
              tipo === t ? 'border-[#8b48ff] bg-gradient-to-br from-[#26143c] to-[#160e22] text-white' : 'border-[var(--th-line-2)] bg-[var(--th-panel-2)] text-[#a99cb8] hover:border-[#5c4573]')}>
            <Icone className={cn('w-4 h-4', cor)} /> {rotulo}
          </button>
        ))}
      </div>
      <label className="block">
        <span className="text-xs font-bold text-[#a99cb8]">{tipo === 'ideia' ? 'Sua ideia em poucas palavras' : 'O que deu errado'}</span>
        <input value={titulo} onChange={e => setTitulo(e.target.value)} maxLength={80}
          placeholder={tipo === 'ideia' ? 'Ex.: Uma sala só para assistir filme' : 'Ex.: O som da call corta quando abro a loja'}
          className="mt-1 w-full h-11 rounded-xl border border-[var(--th-line-2)] bg-[var(--th-panel-2)] px-3 text-sm text-white placeholder:text-[#6f6580] outline-none focus:border-[#8b48ff]" />
      </label>
      <label className="block">
        <span className="text-xs font-bold text-[#a99cb8]">{tipo === 'ideia' ? 'Explique como funcionaria' : 'Como acontece (passo a passo, aparelho, app ou site)'}</span>
        <textarea value={texto} onChange={e => setTexto(e.target.value)} maxLength={2000} rows={5}
          placeholder={tipo === 'ideia'
            ? 'Conte o que ela faz, quem usaria e por que seria legal.'
            : '1. Entrei na call\n2. Abri a loja\n3. O som cortou\nUso o app de PC no Windows.'}
          className="mt-1 w-full rounded-xl border border-[var(--th-line-2)] bg-[var(--th-panel-2)] px-3 py-2.5 text-sm text-white placeholder:text-[#6f6580] outline-none focus:border-[#8b48ff] resize-y" />
        <span className="block text-right text-[10px] text-[#6f6580] tabular-nums">{texto.length}/2000</span>
      </label>
      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-3">
        <p className="text-[11px] text-[#92879f] flex-1">
          Só você e a equipe veem. {tipo === 'ideia'
            ? <>Se a ideia for lançada, você ganha <b className="text-[#ffd08a]">{NEX.ideia} Nex</b> e o emblema 💡.</>
            : <>Se o bug for confirmado, você ganha <b className="text-[#ffd08a]">{NEX.bug} Nex</b> e o emblema 🐞.</>}
        </p>
        <button type="submit" disabled={!pronto || enviar.isPending}
          className="nx-btn h-11 px-5 rounded-xl bg-gradient-to-r from-[#ff6a00] to-[#7a2cff] text-sm font-black text-white flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed">
          {enviar.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />} Enviar
        </button>
      </div>
    </form>
  );
}

function Minhas() {
  const { data, isLoading } = useQuery<Sugestao[]>({ queryKey: ['sugestoes', 'minhas'], queryFn: () => api.get('/sugestoes/minhas').then(r => r.data) });
  if (isLoading) return <div className="grid gap-2.5">{[0, 1].map(i => <div key={i} className="h-[76px] rounded-2xl nx-skeleton" />)}</div>;
  if (!data?.length) return <p className="text-sm text-[#a99cb8]">Você ainda não mandou nada. A primeira ideia pode ser a sua!</p>;
  return (
    <div className="grid gap-2.5">
      {data.map(s => (
        <div key={s.id} className={cn('rounded-2xl border p-3.5 sm:p-4', s.recompensadaEm ? 'border-[#3ddc84]/40 bg-[#3ddc84]/5' : 'border-[var(--th-line-2)] bg-[var(--th-panel)]')}>
          <div className="flex items-start gap-3">
            <span className="w-10 h-10 rounded-[12px] grid place-items-center text-lg shrink-0 bg-[var(--th-panel-2)]" aria-hidden>{s.tipo === 'ideia' ? '💡' : '🐞'}</span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-sm text-white break-words">{s.titulo}</b>
                <Selo tipo={s.tipo} status={s.status} />
              </div>
              <small className="block text-xs text-[#92879f]">{formatRelativeDate(s.criadoEm)}</small>
              {s.resposta && (
                <p className="mt-2 rounded-xl bg-[var(--th-panel-2)] px-3 py-2 text-xs text-[#e3dbeb] whitespace-pre-line break-words">
                  <b className="text-[#7fd4ff]">Equipe Nexus:</b> {s.resposta}
                </p>
              )}
              {s.recompensadaEm && <p className="mt-2 text-xs font-bold text-[#3ddc84]">Você ganhou {NEX[s.tipo]} Nex e o emblema {s.tipo === 'ideia' ? '💡' : '🐞'}. Obrigado!</p>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

function CartaoEquipe({ s }: { s: NaCaixa }) {
  const qc = useQueryClient();
  const [status, setStatus] = useState<Status>(s.status);
  const [resposta, setResposta] = useState(s.resposta || '');
  const salvar = useMutation({
    mutationFn: () => api.put(`/sugestoes/equipe/${s.id}`, { status, resposta }).then(r => r.data),
    onSuccess: (r: { recompensada: boolean }) => {
      qc.invalidateQueries({ queryKey: ['sugestoes', 'equipe'] });
      toast(r.recompensada ? `Salvo! @${s.autor.username} ganhou ${NEX[s.tipo]} Nex e o emblema.` : 'Salvo. A pessoa foi avisada.', 'success');
    },
    onError: (e) => toast(erroDe(e), 'error'),
  });
  const mudou = status !== s.status || resposta.trim() !== (s.resposta || '');
  const vaiPagar = !s.recompensadaEm && (s.tipo === 'ideia' ? status === 'lancada' : status === 'aceita' || status === 'lancada');

  return (
    <div className="rounded-2xl border border-[var(--th-line-2)] bg-[var(--th-panel)] p-3.5 sm:p-4 space-y-3">
      <div className="flex items-start gap-3">
        {s.autor.avatarUrl
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={s.autor.avatarUrl} alt="" className="w-9 h-9 rounded-full object-cover shrink-0" />
          : <span className="w-9 h-9 rounded-full grid place-items-center bg-[var(--th-panel-2)] text-sm font-black text-white shrink-0">{s.autor.nome.slice(0, 1).toUpperCase()}</span>}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <b className="text-white">{s.autor.nome}</b>
            <span className="text-[#92879f]">@{s.autor.username} · {formatRelativeDate(s.criadoEm)}</span>
            <span className="ml-auto">{s.tipo === 'ideia' ? '💡 Ideia' : '🐞 Bug'}</span>
          </div>
          <b className="block mt-1 text-sm text-white break-words">{s.titulo}</b>
          <p className="mt-1 text-sm text-[#e3dbeb] whitespace-pre-line break-words">{s.texto}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Situação">
        {STATUS.map(st => (
          <button key={st} type="button" role="radio" aria-checked={status === st} onClick={() => setStatus(st)}
            className={cn('h-8 px-3 rounded-[10px] text-[11px] font-black border transition-all',
              status === st ? 'border-[#8b48ff] bg-[#8b48ff]/20 text-white' : 'border-[var(--th-line-2)] bg-[var(--th-panel-2)] text-[#a99cb8] hover:border-[#5c4573]')}>
            {NOME[s.tipo][st]}
          </button>
        ))}
      </div>
      <textarea value={resposta} onChange={e => setResposta(e.target.value)} maxLength={500} rows={2}
        placeholder="Resposta para a pessoa (opcional). Ex.: Adoramos! Vai sair na próxima atualização."
        className="w-full rounded-xl border border-[var(--th-line-2)] bg-[var(--th-panel-2)] px-3 py-2 text-sm text-white placeholder:text-[#6f6580] outline-none focus:border-[#8b48ff] resize-y" />
      <div className="flex flex-col-reverse sm:flex-row sm:items-center gap-2">
        <p className="text-[11px] flex-1">
          {s.recompensadaEm
            ? <span className="text-[#3ddc84] font-bold">Já recompensada.</span>
            : vaiPagar
              ? <span className="text-[#ffd08a] font-bold">Ao salvar, @{s.autor.username} ganha {NEX[s.tipo]} Nex e o emblema.</span>
              : <span className="text-[#92879f]">{s.tipo === 'ideia' ? 'Paga quando marcar "Lançada".' : 'Paga quando marcar "Confirmado".'}</span>}
        </p>
        <button type="button" disabled={!mudou || salvar.isPending} onClick={() => salvar.mutate()}
          className="nx-btn h-9 px-4 rounded-xl bg-gradient-to-r from-[#ff6a00] to-[#7a2cff] text-xs font-black text-white flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed">
          {salvar.isPending && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Salvar e avisar
        </button>
      </div>
    </div>
  );
}

function CaixaEquipe() {
  const [filtro, setFiltro] = useState<Status | 'todas'>('nova');
  const [tipo, setTipo] = useState<Tipo | 'todos'>('todos');
  const { data, isLoading } = useQuery<{ lista: NaCaixa[]; contagem: Partial<Record<Status, number>> }>({
    queryKey: ['sugestoes', 'equipe', filtro, tipo],
    queryFn: () => api.get('/sugestoes/equipe', { params: { ...(filtro !== 'todas' ? { status: filtro } : {}), ...(tipo !== 'todos' ? { tipo } : {}) } }).then(r => r.data),
  });
  const abas: [Status | 'todas', string][] = [['nova', 'Novas'], ['analise', 'Em análise'], ['aceita', 'Aceitas'], ['lancada', 'Lançadas'], ['recusada', 'Recusadas'], ['todas', 'Todas']];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {abas.map(([v, rotulo]) => {
          const n = v === 'todas' ? undefined : data?.contagem?.[v];
          return (
            <button key={v} onClick={() => setFiltro(v)}
              className={cn('h-8 px-3 rounded-full text-xs font-bold border transition-all',
                filtro === v ? 'border-transparent bg-white text-[#14101c]' : 'border-[var(--th-line-2)] text-[#a99cb8] hover:text-white')}>
              {rotulo}{n ? ` · ${n}` : ''}
            </button>
          );
        })}
        <select value={tipo} onChange={e => setTipo(e.target.value as Tipo | 'todos')} aria-label="Tipo"
          className="ml-auto h-8 rounded-full border border-[var(--th-line-2)] bg-[var(--th-panel-2)] px-3 text-xs font-bold text-white">
          <option value="todos">Ideias e bugs</option>
          <option value="ideia">Só ideias</option>
          <option value="bug">Só bugs</option>
        </select>
      </div>
      {isLoading ? <div className="flex justify-center py-10"><Loader2 className="w-5 h-5 animate-spin text-[#a99cb8]" /></div>
        : !data?.lista.length ? <p className="text-sm text-[#a99cb8]">Nada aqui. 🎉</p>
          : <div className="grid gap-2.5">{data.lista.map(s => <CartaoEquipe key={`${s.id}-${s.atualizadoEm}`} s={s} />)}</div>}
    </div>
  );
}

export default function SugestoesPage() {
  const user = useAuthStore(s => s.user);
  const equipe = !!(user?.isAdmin || user?.isStaff);
  const [aba, setAba] = useState<'mandar' | 'equipe'>('mandar');

  return (
    <div className="h-full overflow-y-auto nx-page-bg">
      <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 sm:px-8">
        <div className="flex items-start gap-3">
          <MobileMenuButton />
          <div className="space-y-1">
            <h1 className="flex items-center gap-2 text-3xl font-extrabold tracking-tight text-white">
              <MessageSquarePlus className="size-7 text-[#7fd4ff]" /> Ideias e bugs
            </h1>
            <p className="text-sm text-[#a99cb8]">
              O Nexus é feito com a comunidade. Mande o que você quer ver aqui ou avise onde algo deu errado:
              se a sua ideia entrar ou o bug for confirmado, você ganha Nex e um emblema no perfil.
            </p>
          </div>
        </div>

        {equipe && (
          <div className="inline-flex rounded-full border border-[var(--th-line-2)] p-1 bg-[var(--th-panel)]">
            {([['mandar', 'Mandar e acompanhar', MessageSquarePlus], ['equipe', 'Caixa da equipe', Inbox]] as const).map(([v, rotulo, Icone]) => (
              <button key={v} onClick={() => setAba(v)}
                className={cn('h-9 px-4 rounded-full text-xs font-black flex items-center gap-1.5 transition-all',
                  aba === v ? 'bg-white text-[#14101c]' : 'text-[#a99cb8] hover:text-white')}>
                <Icone className="w-3.5 h-3.5" /> {rotulo}
              </button>
            ))}
          </div>
        )}

        {aba === 'equipe' && equipe ? <CaixaEquipe /> : (
          <>
            <Formulario />
            <section>
              <p className="text-orange text-[11px] font-extrabold uppercase tracking-[1.5px] mb-3">O que você mandou</p>
              <Minhas />
            </section>
          </>
        )}
      </div>
    </div>
  );
}
