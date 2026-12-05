import { Module } from '@nestjs/common';
import { ThrottlerModule } from '@nestjs/throttler';
import { PrismaModule } from './core/prisma/prisma.module';
import { AiModule } from './modules/ai/ai.module';
import { AnalyticsModule } from './modules/analytics/analytics.module';
import { AuthModule } from './modules/auth/auth.module';
import { IntegrationsModule } from './modules/integrations/integrations.module';
import { KbModule } from './modules/kb/kb.module';
import { PortalModule } from './modules/portal/portal.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SlaModule } from './modules/sla/sla.module';
import { TicketsModule } from './modules/tickets/tickets.module';

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    PrismaModule,
    IntegrationsModule,
    RealtimeModule,
    AuthModule,
    AiModule,
    SlaModule,
    KbModule,
    TicketsModule,
    PortalModule,
    AnalyticsModule,
  ],
})
export class AppModule {}
