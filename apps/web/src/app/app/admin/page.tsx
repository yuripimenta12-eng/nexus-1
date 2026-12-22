'use client';

import { MoedaPrisma } from '@/components/nex/moeda-prisma';
import { MoedaNex } from '@/components/nex/moeda-nex';
import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Users, Server, Flag, Activity, Shield, Search, CheckCircle, Loader2, ShieldCheck, MailCheck, Megaphone, MessageSquareHeart, Gift } from 'lucide-react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import api from '@/lib/api';
import { useAuthStore } from '@/stores/auth.store';
import { MobileMenuButton } from '@/components/layout/mobile-menu-button';
import { cn, formatRelativeDate } from '@/lib/utils';
import { PainelComunicados } from '@/components/admin/painel-comunicados';
import { PainelBeta } from '@/components/admin/painel-beta';
import { PainelDepoimentos } from '@/components/admin/painel-depoimentos';
import { PainelPremios } from '@/components/admin/painel-premios';
import { EmblemaBeta } from '@/components/ui/emblema-beta';
import { EmblemaPlano } from '@/components/ui/selo-plano';
import { NOME_PLANO, planoAtivo, type Plano } from '@/lib/planos';

// Textos em português para status e motivos que vêm do servidor em inglês
const REPORT_STATUS: Record<string, { label: string; cls: string }> = {
  PENDING: { label: 'Pendente', cls: 'bg-warning/10 text-warning' },
  RESOLVED: { label: 'Resolvida', cls: 'bg-success/10 text-success' },
  DISMISSED: { label: 'Dispensada', cls: 'bg-white/5 text-muted' },
  REVIEWING: { label: 'Em análise', cls: 'bg-accent/10 text-accent' },
};
const REPORT_REASON: Record<string, string> = {
  SPAM: 'Spam', HARASSMENT: 'Assédio', HATE: 'Discurso de ódio', HATE_SPEECH: 'Discurso de ódio',
  EXPLICIT_CONTENT: 'Conteúdo adulto', VIOLENCE: 'Violência', SCAM: 'Golpe', IMPERSONATION: 'Se passando por outra pessoa',
  OTHER: 'Outro',
};
// "1.10.0" > "1.9.2": compara número por número
function compareVersions(a: string, b: string) {
  const pa = a.split(/[.-]/).map(n => parseInt(n, 10) || 0), pb = b.split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) - (pb[i] || 0);
  return 0;
}

const isRemoved = (u: any) => typeof u?.email === 'string' && u.email.endsWith('@removido.nexus.invalid');

function Loading() {
  return <div className="flex justify-center py-16"><Loader2 className="w-6 h-6 animate-spin text-muted" /></div>;
}

export default function AdminPage() {
  const router = useRouter();
  const { user } = useAuthStore();
  const [tab, setTab] = useState<'metrics' | 'users' | 'servers' | 'reports' | 'logs' | 'comunicados' | 'depoimentos' | 'premios'>('metrics');
  const [search, setSearch] = useState('');
  const qc = useQueryClient();

  useEffect(() => {
    if (!user?.isAdmin) router.push('/app');
  }, [user]);

  const { data: metrics } = useQuery({
    queryKey: ['admin', 'metrics'],
    queryFn: () => api.get('/admin/metrics').then(r => r.data),
    enabled: tab === 'metrics',
  });

  const { data: users } = useQuery({
    queryKey: ['admin', 'users', search],
    queryFn: () => api.get('/admin/users', { params: { search } }).then(r => r.data),
    enabled: tab === 'users',
  });

  // Versão mais nova do app de PC = último release publicado no GitHub (o mesmo
  // que o atualizador automático baixa). Sem resposta, usa a maior vista na lista.
  const { data: releaseTag } = useQuery({
    queryKey: ['admin', 'desktop-release'],
    queryFn: () => fetch('https://api.github.com/repos/yuripimenta12-eng/nexus-1/releases/latest')
      .then(r => (r.ok ? r.json() : null)).then(d => (typeof d?.tag_name === 'string' ? d.tag_name.replace(/^\D+/, '') : null)),
    enabled: tab === 'users',
    staleTime: 10 * 60_000,
    retry: false,
  });
  const latestDesktop: string = releaseTag || (users?.users || [])
    .map((u: any) => u.desktopVersion).filter(Boolean)
    .reduce((max: string, v: string) => (compareVersions(v, max) > 0 ? v : max), '0.0.0');

  const { data: reports } = useQuery({
    queryKey: ['admin', 'reports'],
    queryFn: () => api.get('/admin/reports').then(r => r.data),
    enabled: tab === 'reports',
  });

  const { data: serversData } = useQuery({
    queryKey: ['admin', 'servers'],
    queryFn: () => api.get('/admin/servers').then(r => r.data),
    enabled: tab === 'servers',
  });

  const { data: logsData } = useQuery({
    queryKey: ['admin', 'logs'],
    queryFn: () => api.get('/admin/audit-logs').then(r => r.data),
    enabled: tab === 'logs',
  });

  const suspendMutation = useMutation({
    mutationFn: ({ id, suspend }: { id: string; suspend: boolean; name?: string }) =>
      api.post(`/admin/users/${id}/${suspend ? 'suspend' : 'unsuspend'}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  const betaMutation = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => api.post(`/admin/users/${id}/beta`, { on }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'users'] });
      qc.invalidateQueries({ queryKey: ['admin', 'beta'] });
    },
  });

  const staffMutation = useMutation({
    mutationFn: ({ id, on }: { id: string; on: boolean }) => api.post(`/admin/users/${id}/staff`, { on }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
  });

  // Deslogar de todos os aparelhos (pede confirmação numa janelinha do site)
  const [pedidoDeslogar, setPedidoDeslogar] = useState<{ id: string; nome: string; resultado: string; erro: string } | null>(null);
  const deslogarMutation = useMutation({
    mutationFn: (id: string) => api.post(`/admin/users/${id}/deslogar`),
    onSuccess: ({ data }) => setPedidoDeslogar(p => p && { ...p, resultado: `Pronto! ${p.nome} saiu de ${data.sessoes} aparelho(s) e vai precisar entrar de novo.`, erro: '' }),
    onError: (e: any) => setPedidoDeslogar(p => p && { ...p, erro: e?.response?.data?.message || 'Não deu para deslogar.' }),
  });

  // Dar/tirar Prisma ou Nex na mão (suporte e correções)
  const prismaMutation = useMutation({
    mutationFn: ({ id, quantidade, nex }: { id: string; quantidade: number; nex: boolean }) => api.post(`/admin/users/${id}/${nex ? 'nex' : 'prismas'}`, { quantidade }),
    onSuccess: ({ data }) => setPedidoPrisma(p => p && { ...p, resultado: `Pronto! Agora ${p.nome} tem ${p.nex ? data.nex : data.prismas} ${p.nex ? 'Nex' : 'Prisma'}.`, erro: '' }),
    onError: (e: any) => setPedidoPrisma(p => p && { ...p, erro: e?.response?.data?.message || 'Não deu para mudar o saldo.' }),
  });
  // Janelinha de Prisma/Nex (window.prompt não existe no app de PC)
  const [pedidoPrisma, setPedidoPrisma] = useState<{ id: string; nome: string; qtd: string; tirar: boolean; nex: boolean; resultado: string; erro: string } | null>(null);
  const moeda = pedidoPrisma?.nex ? 'Nex' : 'Prisma';
  const qtdPrisma = Math.round(Number(pedidoPrisma?.qtd));
  const qtdPrismaOk = qtdPrisma >= 1 && qtdPrisma <= 100000;
  const confirmarPrisma = () => {
    if (!pedidoPrisma || !qtdPrismaOk || prismaMutation.isPending) return;
    setPedidoPrisma({ ...pedidoPrisma, resultado: '', erro: '' });
    prismaMutation.mutate({ id: pedidoPrisma.id, quantidade: pedidoPrisma.tirar ? -qtdPrisma : qtdPrisma, nex: pedidoPrisma.nex });
  };

  // Dar/tirar plano na mão (enquanto não há pagamento)
  const planoMutation = useMutation({
    mutationFn: ({ id, plano, dias }: { id: string; plano: Plano; dias?: number }) => api.post(`/admin/users/${id}/plano`, { plano, dias }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'users'] }),
    onError: (e: any) => window.alert(e?.response?.data?.message || 'Não deu para mudar o plano.'),
  });
  const mudarPlano = (u: any, plano: Plano) => {
    const nome = u.profile?.displayName || u.username;
    if (plano === 'gratis') {
      if (window.confirm(`Tirar o plano de ${nome}? Volta para o Grátis na hora.`)) planoMutation.mutate({ id: u.id, plano });
      return;
    }
    // window.prompt não existe no app de PC (Electron): pergunta os dias numa janelinha do site
    setPedidoPlano({ id: u.id, nome, plano, dias: '30' });
  };
  const [pedidoPlano, setPedidoPlano] = useState<{ id: string; nome: string; plano: Plano; dias: string } | null>(null);
  const diasPedido = Math.round(Number(pedidoPlano?.dias));
  const diasOk = diasPedido >= 1 && diasPedido <= 3660;
  const confirmarPlano = () => {
    if (!pedidoPlano || !diasOk) return;
    planoMutation.mutate({ id: pedidoPlano.id, plano: pedidoPlano.plano, dias: diasPedido });
    setPedidoPlano(null);
  };

  const resolveReport = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      api.patch(`/admin/reports/${id}`, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'reports'] }),
  });

  const TABS = [
    { id: 'metrics', label: 'Métricas', icon: <Activity className="w-4 h-4" /> },
    { id: 'comunicados', label: 'Comunicados', icon: <Megaphone className="w-4 h-4" /> },
    { id: 'depoimentos', label: 'Comentários', icon: <MessageSquareHeart className="w-4 h-4" /> },
    { id: 'premios', label: 'Prêmios', icon: <Gift className="w-4 h-4" /> },
    { id: 'users', label: 'Usuários', icon: <Users className="w-4 h-4" /> },
    { id: 'servers', label: 'Servidores', icon: <Server className="w-4 h-4" /> },
    { id: 'reports', label: 'Denúncias', icon: <Flag className="w-4 h-4" /> },
    { id: 'logs', label: 'Auditoria', icon: <Shield className="w-4 h-4" /> },
  ] as const;

  if (!user?.isAdmin) return null;

  return (
    <div className="flex-1 flex flex-col overflow-hidden bg-background">
      {pedidoDeslogar && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setPedidoDeslogar(null)}>
          <div role="dialog" aria-modal="true" aria-labelledby="deslogar-titulo" onClick={e => e.stopPropagation()}
            onKeyDown={e => { if (e.key === 'Escape') setPedidoDeslogar(null); }}
            className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#141019] p-5 shadow-2xl">
            <h2 id="deslogar-titulo" className="text-lg font-black text-white">Deslogar {pedidoDeslogar.nome}?</h2>
            {pedidoDeslogar.resultado ? (
              <p className="mt-3 rounded-lg bg-success/10 p-3 text-sm text-success">{pedidoDeslogar.resultado}</p>
            ) : (
              <p className="mt-2 text-sm text-[#b9b2c6]">
                <b className="text-white">Tem certeza?</b> A pessoa sai na hora de todos os aparelhos (site, celular e app de PC) e
                vai precisar entrar de novo com e-mail e senha. A conta, as mensagens e os itens não mudam.
              </p>
            )}
            {pedidoDeslogar.erro && <p className="mt-2 text-sm text-red-300">{pedidoDeslogar.erro}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" autoFocus onClick={() => setPedidoDeslogar(null)}
                className="h-9 rounded-lg px-4 text-sm font-bold text-[#c9c2d2] hover:bg-white/10">
                {pedidoDeslogar.resultado ? 'Fechar' : 'Cancelar'}
              </button>
              {!pedidoDeslogar.resultado && (
                <button type="button" disabled={deslogarMutation.isPending} onClick={() => deslogarMutation.mutate(pedidoDeslogar.id)}
                  className="h-9 rounded-lg bg-[#ff9f1a] px-4 text-sm font-black text-[#1a1206] hover:brightness-110 disabled:opacity-50">
                  {deslogarMutation.isPending ? 'Deslogando…' : 'Sim, deslogar'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
      {pedidoPrisma && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setPedidoPrisma(null)}>
          <form
            role="dialog" aria-modal="true" aria-labelledby="pedido-prisma-titulo"
            onClick={e => e.stopPropagation()}
            onSubmit={e => { e.preventDefault(); confirmarPrisma(); }}
            onKeyDown={e => { if (e.key === 'Escape') setPedidoPrisma(null); }}
            className="w-full max-w-sm rounded-2xl bg-surface border border-[#5cc8ff]/40 p-5 space-y-4"
          >
            <h2 id="pedido-prisma-titulo" className="flex items-center gap-2 text-white font-semibold">
              {pedidoPrisma.nex ? <MoedaNex className="w-6 h-6" /> : <MoedaPrisma className="w-6 h-6" />} {moeda} para {pedidoPrisma.nome}
            </h2>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-white/5" role="radiogroup" aria-label="Dar ou tirar">
              {([false, true] as const).map(tirar => (
                <button key={String(tirar)} type="button" role="radio" aria-checked={pedidoPrisma.tirar === tirar}
                  onClick={() => setPedidoPrisma({ ...pedidoPrisma, tirar, resultado: '', erro: '' })}
                  className={`py-1.5 rounded-md text-sm font-semibold transition-colors ${pedidoPrisma.tirar === tirar
                    ? (tirar ? 'bg-destructive text-white' : 'bg-[#1f8fd6] text-white') : 'text-muted hover:text-white'}`}>
                  {tirar ? 'Tirar' : 'Dar'}
                </button>
              ))}
            </div>
            <label className="block text-sm text-muted">
              Quanto {moeda}?
              <input
                type="number" min={1} max={100000} autoFocus
                value={pedidoPrisma.qtd}
                onChange={e => setPedidoPrisma({ ...pedidoPrisma, qtd: e.target.value, resultado: '', erro: '' })}
                className="mt-1.5 w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white"
              />
            </label>
            <div className="flex gap-1.5">
              {[100, 500, 1000, 5000].map(n => (
                <button key={n} type="button" onClick={() => setPedidoPrisma({ ...pedidoPrisma, qtd: String(n), resultado: '', erro: '' })}
                  className="flex-1 py-1 rounded-md text-xs font-semibold bg-white/5 text-[#5cc8ff] hover:bg-white/10">{n}</button>
              ))}
            </div>
            {!qtdPrismaOk && <p className="text-xs text-destructive">Use de 1 a 100.000.</p>}
            {pedidoPrisma.erro && <p role="alert" className="text-xs text-destructive">{pedidoPrisma.erro}</p>}
            {pedidoPrisma.resultado && <p role="status" className="text-sm text-[#8bdcb9] font-semibold">{pedidoPrisma.resultado}</p>}
            <p className="text-[11px] text-muted">Fica registrado na Auditoria e no extrato da pessoa.{pedidoPrisma.nex ? '' : ' A Prisma não vira Nex e não pode ser passada para outra pessoa.'}</p>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPedidoPrisma(null)} className="px-3 py-1.5 rounded-lg text-sm text-muted hover:text-white">
                {pedidoPrisma.resultado ? 'Fechar' : 'Cancelar'}
              </button>
              <button type="submit" disabled={!qtdPrismaOk || prismaMutation.isPending}
                className={`px-3 py-1.5 rounded-lg text-sm font-semibold text-white disabled:opacity-40 ${pedidoPrisma.tirar ? 'bg-destructive' : 'bg-[#1f8fd6]'}`}>
                {prismaMutation.isPending ? 'Enviando…' : pedidoPrisma.tirar ? `Tirar ${qtdPrismaOk ? qtdPrisma : ''} ${moeda}` : `Enviar ${qtdPrismaOk ? qtdPrisma : ''} ${moeda}`}
              </button>
            </div>
          </form>
        </div>
      )}
      {pedidoPlano && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setPedidoPlano(null)}>
          <form
            role="dialog" aria-modal="true" aria-labelledby="pedido-plano-titulo"
            onClick={e => e.stopPropagation()}
            onSubmit={e => { e.preventDefault(); confirmarPlano(); }}
            onKeyDown={e => { if (e.key === 'Escape') setPedidoPlano(null); }}
            className="w-full max-w-sm rounded-2xl bg-surface border border-border p-5 space-y-4"
          >
            <h2 id="pedido-plano-titulo" className="text-white font-semibold">
              {NOME_PLANO[pedidoPlano.plano]} para {pedidoPlano.nome}
            </h2>
            <label className="block text-sm text-muted">
              Quantos dias? (se já tiver esse plano, soma)
              <input
                type="number" min={1} max={3660} autoFocus
                value={pedidoPlano.dias}
                onChange={e => setPedidoPlano({ ...pedidoPlano, dias: e.target.value })}
                className="mt-1.5 w-full px-3 py-2 rounded-lg bg-white/5 border border-white/10 text-white"
              />
            </label>
            {!diasOk && <p className="text-xs text-destructive">Use de 1 a 3660 dias.</p>}
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setPedidoPlano(null)} className="px-3 py-1.5 rounded-lg text-sm text-muted hover:text-white">Cancelar</button>
              <button type="submit" disabled={!diasOk} className="px-3 py-1.5 rounded-lg text-sm font-semibold bg-accent text-white disabled:opacity-40">Dar plano</button>
            </div>
          </form>
        </div>
      )}
      {/* Header */}
      <div className="h-14 flex items-center gap-2 md:gap-3 px-3 md:px-6 border-b border-border bg-background-secondary shrink-0">
        <MobileMenuButton />
        <span className="w-8 h-8 rounded-lg grid place-items-center text-white"
          style={{ background: 'linear-gradient(135deg,#ff6a00,#7a2cff)' }}>
          <Shield className="w-4 h-4" />
        </span>
        <div className="min-w-0">
          <h1 className="text-white font-bold leading-tight">Painel do dono</h1>
          <p className="text-[11px] text-muted leading-tight">Visão geral e moderação do Nexus</p>
        </div>
      </div>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        {/* Nav lateral — no celular vira faixa de abas roláveis */}
        <div className="w-full md:w-48 border-b md:border-b-0 md:border-r border-border p-2 md:p-3 shrink-0
                        flex md:block gap-1 md:space-y-0.5 overflow-x-auto nx-no-scrollbar">
          {TABS.map(t => (
            <button
              key={t.id}
              onClick={(e) => { setTab(t.id as any); e.currentTarget.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' }); }}
              className={cn(
                'sidebar-item shrink-0 w-auto md:w-full whitespace-nowrap',
                tab === t.id && 'active',
              )}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>

        {/* Conteúdo */}
        <div className="flex-1 min-h-0 overflow-auto p-3 md:p-6">
          {/* Métricas */}
          {tab === 'metrics' && !metrics && <Loading />}
          {tab === 'metrics' && metrics && (
            <div>
              <h2 className="text-white font-semibold text-lg mb-4">Visão Geral</h2>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <MetricCard label="Usuários" value={metrics.users} icon={<Users className="w-5 h-5" />} color="text-accent" />
                <MetricCard label="Servidores" value={metrics.servers} icon={<Server className="w-5 h-5" />} color="text-accent-blue" />
                <MetricCard label="Mensagens" value={metrics.messages} icon={<Activity className="w-5 h-5" />} color="text-success" />
                <MetricCard label="Ativos hoje" value={metrics.activeToday} icon={<CheckCircle className="w-5 h-5" />} color="text-warning" />
              </div>

              {/* Cadastros por dia (14 dias) */}
              {metrics.signupsByDay && (
                <div className="mt-6 rounded-2xl border border-border bg-surface p-5">
                  <div className="flex items-center justify-between mb-4">
                    <h3 className="text-white font-semibold text-sm">Cadastros por dia</h3>
                    <span className="text-muted text-xs">
                      últimos 14 dias · {metrics.signupsByDay.reduce((a: number, d: any) => a + d.count, 0)} novos
                    </span>
                  </div>
                  {(() => {
                    const max = Math.max(1, ...metrics.signupsByDay.map((d: any) => d.count));
                    return (
                      <div className="flex items-end gap-1.5 h-28">
                        {metrics.signupsByDay.map((d: any) => (
                          <div key={d.date} className="flex-1 flex flex-col items-center gap-1 min-w-0 group">
                            <span className={cn('text-[10px] text-white font-bold transition-opacity tabular-nums sm:opacity-0 sm:group-hover:opacity-100', d.count === 0 && 'opacity-0')}>
                              {d.count}
                            </span>
                            <div
                              className="w-full rounded-t-md bg-gradient-to-t from-accent to-orange transition-all"
                              style={{ height: `${Math.max(3, (d.count / max) * 100)}%`, opacity: d.count === 0 ? 0.18 : 1 }}
                              title={`${d.date}: ${d.count} cadastro(s)`}
                            />
                            <span className="text-[9px] text-muted tabular-nums">{d.date.slice(8, 10)}<span className="hidden sm:inline">/{d.date.slice(5, 7)}</span></span>
                          </div>
                        ))}
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
          )}

          {/* Usuários */}
          {tab === 'users' && (
            <div>
              <div className="flex items-center gap-3 mb-4">
                <h2 className="text-white font-semibold text-lg">Usuários</h2>
                <div className="flex items-center gap-2 ml-auto bg-surface border border-border rounded-lg px-3 py-1.5">
                  <Search className="w-4 h-4 text-muted" />
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Buscar..."
                    className="bg-transparent text-white text-sm focus:outline-none w-40"
                  />
                </div>
              </div>
              <PainelBeta />
              <div className="rounded-xl border border-border overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-surface-raised">
                    <tr>
                      <th className="text-left text-muted px-4 py-3 font-medium">Usuário</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">E-mail</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Status</th>
                      <th className="text-left text-muted px-4 py-3 font-medium" title="Versão do app de PC da última vez que a pessoa entrou por ele">App de PC</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Servidores</th>
                      <th className="text-right text-muted px-4 py-3 font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {!users && (
                      <tr><td colSpan={6}><Loading /></td></tr>
                    )}
                    {users?.users?.map((u: any) => (
                      <tr key={u.id} className="hover:bg-surface/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {u.profile?.avatarUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={u.profile.avatarUrl} alt="" className="w-8 h-8 rounded-full object-cover shrink-0" />
                            ) : (
                              <span className="w-8 h-8 rounded-full grid place-items-center text-[11px] font-black text-white shrink-0"
                                style={{ background: 'linear-gradient(135deg,#7c5af0,#b142f5)' }}>
                                {(u.profile?.displayName || u.username || '?').slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <div className="min-w-0">
                              <p className="text-white font-medium flex items-center gap-1.5">
                                {u.profile?.displayName || u.username}
                                {u.isBetaTester && <EmblemaBeta size={15} />}
                                {u.isStaff && (
                                  // eslint-disable-next-line @next/next/no-img-element
                                  <img src="/itens/icones/i-staff.webp" alt="Staff" title="Staff do Nexus" className="w-4 h-4 object-contain" />
                                )}
                                <EmblemaPlano usuario={u} size={15} />
                                {u.twoFactorEnabled && <span title="Verificação em duas etapas ligada"><ShieldCheck className="w-3.5 h-3.5 text-success" /></span>}
                                {u.isVerified && !isRemoved(u) && <span title="E-mail confirmado"><MailCheck className="w-3.5 h-3.5 text-accent-blue" /></span>}
                              </p>
                              <p className="text-muted text-xs">@{u.username}</p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted">{isRemoved(u) ? '—' : u.email}</td>
                        <td className="px-4 py-3">
                          <span className={cn(
                            'text-xs px-2 py-0.5 rounded-full font-medium',
                            isRemoved(u)
                              ? 'bg-white/5 text-muted'
                              : u.isSuspended
                              ? 'bg-destructive/10 text-destructive'
                              : u.isAdmin
                                ? 'bg-accent/10 text-accent'
                                : 'bg-success/10 text-success',
                          )}>
                            {isRemoved(u) ? 'Conta excluída' : u.isSuspended ? 'Suspenso' : u.isAdmin ? 'Admin' : 'Ativo'}
                          </span>
                        </td>
                        <td className="px-4 py-3 whitespace-nowrap">
                          {u.desktopVersion ? (
                            <span title={`Entrou pelo app ${formatRelativeDate(u.desktopSeenAt)}`}
                              className={cn('text-xs px-2 py-0.5 rounded-full font-medium tabular-nums',
                                compareVersions(u.desktopVersion, latestDesktop) >= 0
                                  ? 'bg-success/10 text-success'
                                  : 'bg-amber-500/10 text-amber-400')}>
                              {u.desktopVersion}{compareVersions(u.desktopVersion, latestDesktop) < 0 && ' · desatualizado'}
                            </span>
                          ) : (
                            <span className="text-muted text-xs" title="Nunca entrou pelo app de PC (só navegador ou celular)">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted">{u._count?.memberships ?? 0}</td>
                        <td className="px-4 py-3 text-right whitespace-nowrap">
                          {!isRemoved(u) && (
                            <select
                              value={planoAtivo(u)}
                              onChange={(e) => mudarPlano(u, e.target.value as Plano)}
                              disabled={planoMutation.isPending}
                              aria-label={`Plano de ${u.profile?.displayName || u.username}`}
                              title={u.planoAte && planoAtivo(u) !== 'gratis' ? `Vale até ${new Date(u.planoAte).toLocaleDateString('pt-BR')}` : 'Plano'}
                              className="text-xs px-2 py-1 mr-2 rounded-md bg-white/5 text-[#c8f53b] border border-white/10 disabled:opacity-30"
                            >
                              {(['gratis', 'mais', 'pro'] as Plano[]).map(p => <option key={p} value={p} className="bg-[#16121d] text-white">{NOME_PLANO[p]}</option>)}
                            </select>
                          )}
                          {!isRemoved(u) && (
                            <button
                              onClick={() => {
                                const nome = u.profile?.displayName || u.username;
                                if (window.confirm(u.isBetaTester ? `Tirar o emblema BETA NEXT de ${nome}?` : `Dar o emblema BETA NEXT para ${nome}?`)) {
                                  betaMutation.mutate({ id: u.id, on: !u.isBetaTester });
                                }
                              }}
                              disabled={betaMutation.isPending}
                              className="text-xs px-3 py-1 mr-2 rounded-md transition-colors disabled:opacity-30 bg-white/5 text-[#ffb070] hover:bg-white/10"
                              title={u.isBetaTester ? 'Tirar o emblema BETA NEXT' : 'Dar o emblema BETA NEXT'}
                            >
                              {u.isBetaTester ? 'Tirar BETA' : 'Dar BETA'}
                            </button>
                          )}
                          {!isRemoved(u) && (
                            <button
                              onClick={() => {
                                const nome = u.profile?.displayName || u.username;
                                if (window.confirm(u.isStaff ? `Tirar o cargo Staff de ${nome}? Sai a moldura e o ícone da equipe do perfil.` : `Dar o cargo Staff para ${nome}? Ganha as molduras Staff e Martelo da Ordem e o ícone da equipe.`)) {
                                  staffMutation.mutate({ id: u.id, on: !u.isStaff });
                                }
                              }}
                              disabled={staffMutation.isPending}
                              className="text-xs px-3 py-1 mr-2 rounded-md transition-colors disabled:opacity-30 bg-white/5 text-[#c9a6ff] hover:bg-white/10"
                              title={u.isStaff ? 'Tirar o cargo Staff' : 'Dar o cargo Staff'}
                            >
                              {u.isStaff ? 'Tirar Staff' : 'Dar Staff'}
                            </button>
                          )}
                          {!isRemoved(u) && (
                            <button
                              onClick={() => setPedidoPrisma({ id: u.id, nome: u.profile?.displayName || u.username, qtd: '100', tirar: false, nex: false, resultado: '', erro: '' })}
                              disabled={prismaMutation.isPending}
                              className="text-xs px-3 py-1 mr-2 rounded-md transition-colors disabled:opacity-30 bg-white/5 text-[#5cc8ff] hover:bg-white/10"
                              title="Dar ou tirar Prisma (moeda azul)"
                            >
                              Prisma
                            </button>
                          )}
                          {!isRemoved(u) && (
                            <button
                              onClick={() => setPedidoPrisma({ id: u.id, nome: u.profile?.displayName || u.username, qtd: '500', tirar: false, nex: true, resultado: '', erro: '' })}
                              disabled={prismaMutation.isPending}
                              className="text-xs px-3 py-1 mr-2 rounded-md transition-colors disabled:opacity-30 bg-white/5 text-[#ffd34d] hover:bg-white/10"
                              title="Dar ou tirar Nex (suporte)"
                            >
                              Nex
                            </button>
                          )}
                          {!isRemoved(u) && (
                            <button
                              onClick={() => setPedidoDeslogar({ id: u.id, nome: u.profile?.displayName || u.username, resultado: '', erro: '' })}
                              disabled={u.id === user.id}
                              className="text-xs px-3 py-1 mr-2 rounded-md transition-colors disabled:opacity-30 bg-white/5 text-[#ffcf66] hover:bg-white/10"
                              title="Tira a pessoa de todos os aparelhos: ela precisa entrar de novo"
                            >
                              Deslogar
                            </button>
                          )}
                          {!isRemoved(u) && <button
                            onClick={() => {
                              const nome = u.profile?.displayName || u.username;
                              const ok = window.confirm(u.isSuspended
                                ? `Reativar a conta de ${nome}?`
                                : `Suspender ${nome}? A pessoa não consegue mais entrar até ser reativada.`);
                              if (ok) suspendMutation.mutate({ id: u.id, suspend: !u.isSuspended });
                            }}
                            disabled={u.id === user.id || suspendMutation.isPending}
                            className={cn(
                              'text-xs px-3 py-1 rounded-md transition-colors disabled:opacity-30',
                              u.isSuspended
                                ? 'bg-success/10 text-success hover:bg-success hover:text-white'
                                : 'bg-destructive/10 text-destructive hover:bg-destructive hover:text-white',
                            )}
                          >
                            {u.isSuspended ? 'Ativar' : 'Suspender'}
                          </button>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {users && !users.users?.length && (
                  <p className="text-muted text-sm text-center py-8">Ninguém encontrado</p>
                )}
              </div>
            </div>
          )}

          {/* Servidores */}
          {tab === 'servers' && (
            <div>
              <h2 className="text-white font-semibold text-lg mb-4">Servidores</h2>
              <div className="rounded-xl border border-border overflow-x-auto">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-surface-raised">
                    <tr>
                      <th className="text-left text-muted px-4 py-3 font-medium">Servidor</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Dono</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Membros</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Canais</th>
                      <th className="text-left text-muted px-4 py-3 font-medium">Criado</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {!serversData && (
                      <tr><td colSpan={5}><Loading /></td></tr>
                    )}
                    {serversData?.servers?.map((s: any) => (
                      <tr key={s.id} className="hover:bg-surface/50 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2.5">
                            {s.iconUrl ? (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img src={s.iconUrl} alt="" className="w-8 h-8 rounded-lg object-cover" />
                            ) : (
                              <span className="w-8 h-8 rounded-lg bg-accent/15 text-accent grid place-items-center text-xs font-black">
                                {s.name.slice(0, 2).toUpperCase()}
                              </span>
                            )}
                            <p className="text-white font-medium">{s.name}</p>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-muted">
                          {s.owner ? `${s.owner.profile?.displayName || s.owner.username} (@${s.owner.username})` : '—'}
                        </td>
                        <td className="px-4 py-3 text-muted">{s._count?.members ?? 0}</td>
                        <td className="px-4 py-3 text-muted">{s._count?.channels ?? 0}</td>
                        <td className="px-4 py-3 text-muted">{formatRelativeDate(s.createdAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {serversData && !serversData.servers?.length && (
                  <p className="text-muted text-sm text-center py-8">Nenhum servidor ainda</p>
                )}
              </div>
            </div>
          )}

          {tab === 'comunicados' && <PainelComunicados />}
          {tab === 'depoimentos' && <PainelDepoimentos />}
          {tab === 'premios' && <PainelPremios />}

          {/* Auditoria */}
          {tab === 'logs' && (
            <div>
              <h2 className="text-white font-semibold text-lg mb-4">Auditoria</h2>
              <div className="space-y-2">
                {!logsData && <Loading />}
                {logsData?.logs?.map((l: any) => (
                  <div key={l.id} className="flex items-center gap-3 p-3 rounded-xl bg-surface border border-border">
                    <Shield className="w-4 h-4 text-accent shrink-0" />
                    <div className="min-w-0 flex-1">
                      <p className="text-white text-sm font-medium">{l.action}</p>
                      <p className="text-muted text-xs">
                        Por {l.actor?.profile?.displayName || l.actor?.username || 'sistema'}
                        {l.targetType ? ` · alvo: ${l.targetType} ${l.targetId || ''}` : ''}
                      </p>
                    </div>
                    <span className="text-muted text-xs shrink-0">{formatRelativeDate(l.createdAt)}</span>
                  </div>
                ))}
                {logsData && !logsData.logs?.length && (
                  <p className="text-muted text-sm text-center py-8">
                    Nenhum registro ainda — ações de moderação (suspender, banir, kick) aparecem aqui.
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Denúncias */}
          {tab === 'reports' && (
            <div>
              <h2 className="text-white font-semibold text-lg mb-4">Denúncias</h2>
              <div className="space-y-3">
                {!reports && <Loading />}
                {reports?.reports?.map((r: any) => (
                  <div key={r.id} className="p-4 rounded-xl bg-surface border border-border">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2 mb-1">
                          <span className={cn(
                            'text-xs px-2 py-0.5 rounded-full font-medium',
                            (REPORT_STATUS[r.status] || REPORT_STATUS.DISMISSED).cls,
                          )}>
                            {REPORT_STATUS[r.status]?.label || r.status}
                          </span>
                          <span className="text-muted text-xs">{REPORT_REASON[r.reason] || r.reason}</span>
                          <span className="text-muted text-xs">· {formatRelativeDate(r.createdAt)}</span>
                        </div>
                        <p className="text-white text-sm">{r.description || 'Sem descrição'}</p>
                        <p className="text-muted text-xs mt-1">
                          Por <span className="text-muted-foreground">{r.reporter?.profile?.displayName || r.reporter?.username || 'alguém'}</span>
                          {' '}→ <span className="text-muted-foreground">{r.targetUser?.profile?.displayName || 'Alvo desconhecido'}</span>
                        </p>
                      </div>
                      {r.status === 'PENDING' && (
                        <div className="flex gap-2 shrink-0">
                          <button
                            onClick={() => resolveReport.mutate({ id: r.id, status: 'RESOLVED' })}
                            className="btn-ghost text-xs text-success"
                          >
                            Resolver
                          </button>
                          <button
                            onClick={() => resolveReport.mutate({ id: r.id, status: 'DISMISSED' })}
                            className="btn-ghost text-xs text-muted"
                          >
                            Dispensar
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                ))}
                {reports && !reports.reports?.length && (
                  <p className="text-muted text-sm text-center py-8">Nenhuma denúncia pendente</p>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({ label, value, icon, color }: any) {
  return (
    <div className="relative p-5 rounded-2xl bg-surface border border-border overflow-hidden group hover:border-[#4a3566] transition-colors">
      <div className="absolute -right-6 -top-6 w-24 h-24 rounded-full opacity-[0.07] group-hover:opacity-[0.12] transition-opacity"
        style={{ background: 'linear-gradient(135deg,#ff6a00,#7a2cff)' }} />
      <div className={cn('mb-3 w-9 h-9 rounded-xl grid place-items-center bg-white/5', color)}>{icon}</div>
      <p className="text-3xl font-extrabold text-white tabular-nums">{(value ?? 0).toLocaleString('pt-BR')}</p>
      <p className="text-muted text-sm mt-1">{label}</p>
    </div>
  );
}
