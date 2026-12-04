import { Module } from '@nestjs/common';
import { GatewayModule } from '../gateway/gateway.module';
import { SugestoesController } from './sugestoes.controller';
import { SugestoesService } from './sugestoes.service';

@Module({
  imports: [GatewayModule],
  controllers: [SugestoesController],
  providers: [SugestoesService],
})
export class SugestoesModule {}
