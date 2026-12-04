import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { NexusGateway } from '../gateway/nexus.gateway';
import { ABERTAS_MAX, POR_DIA, RECOMPENSA_NEX, STATUS, StatusSugestao, TIPOS, TipoSugestao, rendeRecompensa, validarEnvio } from './sugestoes.regras';

const CAMPOS = { id: true, tipo: true, titulo: true, texto: true, status: true, resposta: true, recompensadaEm: true, criadoEm: true, atualizadoEm: true } as const;

@Injectable()
export class SugestoesService {
  constructor(private prisma: PrismaService, private gateway: NexusGateway) {}

  private async exigirEquipe(userId: string) {
    const u = await this.prisma.user.findUnique({ where: { id: userId }, select: { isAdmin: true, isStaff: true } });
    if (!u?.isAdmin && !u?.isStaff) throw new ForbiddenException('Só a equipe do Nexus');
  }

  /** O que a própria pessoa mandou, mais novas primeiro. */
  minhas(userId: string) {
    return this.prisma.sugestao.findMany({ where: { userId }, orderBy: { criadoEm: 'desc' }, take: 100, select: CAMPOS });
  }

  async enviar(userId: string, dto: { tipo?: unknown; titulo?: unknown; texto?: unknown }) {
    const v = validarEnvio(dto);
    if ('erro' in v) throw new BadRequestException(v.erro);
    const [hoje, abertas] = await Promise.all([
      this.prisma.sugestao.count({ where: { userId, criadoEm: { gte: new Date(Date.now() - 86_400_000) } } }),
      this.prisma.sugestao.count({ where: { userId, status: { in: ['nova', 'analise'] } } }),
    ]);
    if (hoje >= POR_DIA) throw new BadRequestException(`Você já mandou ${POR_DIA} hoje. Volte amanhã!`);
    if (abertas >= ABERTAS_MAX) throw new BadRequestException('Você tem muitas esperando resposta. Aguarde a equipe olhar.');
    return this.prisma.sugestao.create({ data: { userId, ...v }, select: CAMPOS });
  }

  // ── Caixa da equipe (dono e Staff) ──
  async caixa(equipeId: string, filtro: { status?: string; tipo?: string }) {
    await this.exigirEquipe(equipeId);
    const status = STATUS.includes(filtro.status as StatusSugestao) ? filtro.status : undefined;
    const tipo = TIPOS.includes(filtro.tipo as TipoSugestao) ? filtro.tipo : undefined;
    const [lista, contagem] = await Promise.all([
      this.prisma.sugestao.findMany({
        where: { ...(status ? { status } : {}), ...(tipo ? { tipo } : {}) },
        orderBy: { criadoEm: status ? 'desc' : 'asc' },
        take: 200,
        select: { ...CAMPOS, user: { select: { id: true, username: true, profile: { select: { displayName: true, avatarUrl: true } } } } },
      }),
      this.prisma.sugestao.groupBy({ by: ['status'], _count: { _all: true } }),
    ]);
    return {
      lista: lista.map(({ user, ...s }) => ({
        ...s,
        autor: { id: user.id, username: user.username, nome: user.profile?.displayName || user.username, avatarUrl: user.profile?.avatarUrl || null },
      })),
      contagem: Object.fromEntries(contagem.map(c => [c.status, c._count._all])),
    };
  }

  async responder(equipeId: string, id: string, dto: { status?: unknown; resposta?: unknown }) {
    await this.exigirEquipe(equipeId);
    if (!STATUS.includes(dto?.status as StatusSugestao)) throw new BadRequestException('Situação inválida');
    const status = dto.status as StatusSugestao;
    const resposta = typeof dto.resposta === 'string' ? dto.resposta.trim().slice(0, 500) || null : null;
    const s = await this.prisma.sugestao.findUnique({ where: { id }, select: { id: true, userId: true, tipo: true, titulo: true } });
    if (!s) throw new NotFoundException('Não encontrada');
    const tipo = s.tipo as TipoSugestao;
    const nex = RECOMPENSA_NEX[tipo];

    const ganhou = await this.prisma.$transaction(async (tx) => {
      await tx.sugestao.update({ where: { id }, data: { status, resposta } });
      if (!rendeRecompensa(tipo, status)) return false;
      // Só a primeira vez paga (recompensadaEm vazio), mesmo se a equipe trocar a situação depois
      const marcou = await tx.sugestao.updateMany({ where: { id, recompensadaEm: null }, data: { recompensadaEm: new Date() } });
      if (marcou.count !== 1) return false;
      await tx.carteira.upsert({ where: { userId: s.userId }, create: { userId: s.userId }, update: {} });
      await tx.carteira.update({ where: { userId: s.userId }, data: { saldo: { increment: nex }, totalGanho: { increment: nex } } });
      await tx.nexMovimento.create({ data: { userId: s.userId, valor: nex, motivo: (tipo === 'ideia' ? 'Ideia lançada' : 'Bug confirmado') } });
      await tx.auditLog.create({ data: { actorId: equipeId, action: 'SUGESTAO_RECOMPENSA', targetType: 'USER', targetId: s.userId, meta: { sugestao: id, nex } } });
      return true;
    });

    // Avisa a pessoa na hora (toast no app); o emblema aparece quando as conquistas recarregam
    this.gateway.emitToUser(s.userId, 'sugestao:atualizada', { id, tipo, titulo: s.titulo, status, nex: ganhou ? nex : 0 });
    return { id, status, resposta, recompensada: ganhou };
  }
}
