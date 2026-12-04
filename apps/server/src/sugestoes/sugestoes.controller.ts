import { Body, Controller, Get, Param, Post, Put, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { SugestoesService } from './sugestoes.service';

@Controller('sugestoes')
@UseGuards(JwtAuthGuard)
export class SugestoesController {
  constructor(private sugestoes: SugestoesService) {}

  @Get('minhas')
  minhas(@CurrentUser('id') userId: string) {
    return this.sugestoes.minhas(userId);
  }

  @Post()
  @Throttle({ default: { ttl: 60000, limit: 5 } })
  enviar(@CurrentUser('id') userId: string, @Body() body: { tipo?: string; titulo?: string; texto?: string }) {
    return this.sugestoes.enviar(userId, body);
  }

  // Caixa da equipe (dono e Staff)
  @Get('equipe')
  caixa(@CurrentUser('id') userId: string, @Query('status') status?: string, @Query('tipo') tipo?: string) {
    return this.sugestoes.caixa(userId, { status, tipo });
  }

  @Put('equipe/:id')
  @Throttle({ default: { ttl: 60000, limit: 60 } })
  responder(@CurrentUser('id') userId: string, @Param('id') id: string, @Body() body: { status?: string; resposta?: string }) {
    return this.sugestoes.responder(userId, id, body);
  }
}
