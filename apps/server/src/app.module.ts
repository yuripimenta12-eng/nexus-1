import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule, ThrottlerGuard } from '@nestjs/throttler';
import { APP_GUARD } from '@nestjs/core';
import { PrismaModule } from './prisma/prisma.module';
import { RedisModule } from './redis/redis.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { ServersModule } from './servers/servers.module';
import { ChannelsModule } from './channels/channels.module';
import { MessagesModule } from './messages/messages.module';
import { VoiceModule } from './voice/voice.module';
import { InvitesModule } from './invites/invites.module';
import { ModerationModule } from './moderation/moderation.module';
import { AdminModule } from './admin/admin.module';
import { UploadModule } from './upload/upload.module';
import { PresenceModule } from './presence/presence.module';
import { GatewayModule } from './gateway/gateway.module';
import { RolesModule } from './roles/roles.module';
import { MailModule } from './mail/mail.module';
import { DmsModule } from './dms/dms.module';
import { FriendsModule } from './friends/friends.module';
import { PushModule } from './push/push.module';
import { MutesModule } from './mutes/mutes.module';
import { GifsModule } from './gifs/gifs.module';
import { UnidosModule } from './games/unidos/unidos.module';
import { EscolhasModule } from './games/escolhas/escolhas.module';
import { AnnouncementsModule } from './announcements/announcements.module';
import { PlacarModule } from './placar/placar.module';
import { PlanosModule } from './planos/planos.module';
import { DepoimentosModule } from './depoimentos/depoimentos.module';
import { IdeiasModule } from './ideias/ideias.module';
import { SugestoesModule } from './sugestoes/sugestoes.module';
import { NexModule } from './nex/nex.module';
import { LojaModule } from './loja/loja.module';
import { ZoeirasModule } from './zoeiras/zoeiras.module';
import { PagamentosModule } from './pagamentos/pagamentos.module';
import { HealthController } from './health.controller';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, envFilePath: '.env' }),
    ThrottlerModule.forRoot([
      { name: 'default', ttl: 60000, limit: 100 },
      { name: 'hourly', ttl: 3600000, limit: 2000 },
    ]),
    PrismaModule,
    RedisModule,
    AuthModule,
    UsersModule,
    ServersModule,
    ChannelsModule,
    MessagesModule,
    VoiceModule,
    InvitesModule,
    ModerationModule,
    AdminModule,
    UploadModule,
    PresenceModule,
    GatewayModule,
    MutesModule,
    GifsModule,
    UnidosModule,
    EscolhasModule,
    AnnouncementsModule,
    PlacarModule,
    PlanosModule,
    DepoimentosModule,
    IdeiasModule,
    SugestoesModule,
    NexModule,
    LojaModule,
    ZoeirasModule,
    PagamentosModule,
    DmsModule,
    FriendsModule,
    RolesModule,
    MailModule,
    PushModule,
  ],
  controllers: [HealthController],
  providers: [
    // Aplica rate limiting a TODAS as rotas HTTP (100 req/min por IP).
    // Sem este APP_GUARD, o ThrottlerModule fica registrado mas inerte.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
  ],
})
export class AppModule {}
