// Regras da caixa de ideias e bugs (sem banco: dá para testar sozinhas)
export const TIPOS = ['ideia', 'bug'] as const;
export type TipoSugestao = (typeof TIPOS)[number];
export const STATUS = ['nova', 'analise', 'aceita', 'lancada', 'recusada'] as const;
export type StatusSugestao = (typeof STATUS)[number];

// Nex por ideia lançada / bug confirmado (uma vez só por envio)
export const RECOMPENSA_NEX: Record<TipoSugestao, number> = { ideia: 1000, bug: 300 };
// Anti-spam: quantas a pessoa pode mandar por dia e quantas podem esperar resposta ao mesmo tempo
export const POR_DIA = 5;
export const ABERTAS_MAX = 10;

/** Ideia ganha quando é lançada; bug ganha quando a staff confirma (ou já marca corrigido). */
export function rendeRecompensa(tipo: TipoSugestao, status: StatusSugestao): boolean {
  return tipo === 'ideia' ? status === 'lancada' : status === 'aceita' || status === 'lancada';
}

/** Limpa e valida o que a pessoa escreveu; devolve o erro em texto ou os valores prontos. */
export function validarEnvio(dto: { tipo?: unknown; titulo?: unknown; texto?: unknown }):
  { erro: string } | { tipo: TipoSugestao; titulo: string; texto: string } {
  if (!TIPOS.includes(dto?.tipo as TipoSugestao)) return { erro: 'Escolha ideia ou bug' };
  const titulo = typeof dto.titulo === 'string' ? dto.titulo.replace(/\s+/g, ' ').trim() : '';
  // Texto mantém as quebras de linha (passo a passo do bug), sem linhas em branco em excesso
  const texto = typeof dto.texto === 'string' ? dto.texto.replace(/\r/g, '').replace(/\n{3,}/g, '\n\n').trim() : '';
  if (titulo.length < 5 || titulo.length > 80) return { erro: 'O título precisa ter de 5 a 80 caracteres' };
  if (texto.length < 10 || texto.length > 2000) return { erro: 'Explique em 10 a 2000 caracteres' };
  return { tipo: dto.tipo as TipoSugestao, titulo, texto };
}
