import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

// "Baixar meus dados" (LGPD, art. 18, II): uma cópia de tudo o que o Nexus guarda da pessoa,
// num JSON. Fica de fora só o que é segredo (senha embaralhada, segredo do 2FA, tokens).
// shortcut: tudo numa resposta só; se alguém tiver centenas de milhares de mensagens, trocar por arquivo gerado aos poucos.
@Injectable()
export class DataExportService {
  constructor(private prisma: PrismaService) {}

  async exportar(userId: string) {
    const p = this.prisma;
    const user = await p.user.findUnique({
      where: { id: userId },
      select: {
        id: true, email: true, username: true, isVerified: true, plano: true, planoAte: true,
        codigoIndicacao: true, diasGanhos: true, twoFactorEnabled: true, desktopVersion: true,
        desktopSeenAt: true, termosVersao: true, termosAceitosEm: true, createdAt: true, profile: true,
      },
    });
    if (!user) throw new NotFoundException('Conta não encontrada');
    const quem = { select: { username: true } };
    const [servidores, mensagens, mensagensDiretas, amizades, bloqueios, carteira, nex, prisma, itens, conquistas, pagamentos, depoimento, sessoes, sugestoes, premiosRoleta] =
      await Promise.all([
        p.serverMember.findMany({ where: { userId }, select: { role: true, nickname: true, joinedAt: true, server: { select: { id: true, name: true } } } }),
        p.message.findMany({ where: { authorId: userId, deleted: false }, orderBy: { createdAt: 'asc' }, select: { id: true, channelId: true, content: true, createdAt: true, editedAt: true } }),
        p.directMessage.findMany({
          where: { OR: [{ senderId: userId }, { receiverId: userId }], deleted: false }, orderBy: { createdAt: 'asc' },
          select: { id: true, content: true, createdAt: true, sender: quem, receiver: quem },
        }),
        p.friendship.findMany({ where: { OR: [{ requesterId: userId }, { addresseeId: userId }] }, select: { status: true, createdAt: true, requester: quem, addressee: quem } }),
        p.block.findMany({ where: { blockerId: userId }, select: { createdAt: true, blocked: quem } }),
        p.carteira.findUnique({ where: { userId }, select: { saldo: true, totalGanho: true, prismas: true, presencaMelhor: true, unidosVitorias: true, parimparVitorias: true } }),
        p.nexMovimento.findMany({ where: { userId }, orderBy: { criadoEm: 'asc' }, select: { valor: true, motivo: true, criadoEm: true } }),
        p.prismaMovimento.findMany({ where: { userId }, orderBy: { criadoEm: 'asc' }, select: { valor: true, motivo: true, criadoEm: true } }),
        p.itemPosse.findMany({ where: { userId }, select: { itemId: true, origem: true, expiraEm: true, criadoEm: true } }),
        p.conquista.findMany({ where: { userId }, select: { chave: true, desbloqueadaEm: true } }),
        p.pedidoPix.findMany({ where: { userId }, orderBy: { criadoEm: 'asc' }, select: { txid: true, tipo: true, item: true, valorCentavos: true, status: true, criadoEm: true, pagoEm: true } }),
        p.depoimento.findUnique({ where: { userId }, select: { texto: true, nota: true, aprovado: true, criadoEm: true } }),
        p.session.findMany({ where: { userId }, select: { userAgent: true, createdAt: true, expiresAt: true } }),
        p.sugestao.findMany({ where: { userId }, orderBy: { criadoEm: 'asc' }, select: { tipo: true, titulo: true, texto: true, status: true, resposta: true, criadoEm: true } }),
        p.premioRoleta.findMany({ where: { ganhadorId: userId }, select: { nome: true, ganhoEm: true, entregueEm: true } }),
      ]);
    return {
      geradoEm: new Date().toISOString(),
      aviso: 'Cópia dos seus dados no Nexus (LGPD). Senha, segredo da verificação em duas etapas e tokens de acesso não são incluídos por segurança.',
      conta: user, servidores, mensagens, mensagensDiretas, amizades, bloqueios,
      economia: { carteira, extratoNex: nex, extratoPrisma: prisma, itens, conquistas, premiosRoleta },
      pagamentos, depoimento, ideiasEBugs: sugestoes, aparelhosConectados: sessoes,
    };
  }
}
