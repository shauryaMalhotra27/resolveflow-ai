import { Body, Controller, Get, Module, Param, Put, Req, UseGuards } from '@nestjs/common';
import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthUser, Roles } from '../auth/auth.types';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class SlaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async computeDeadlines(organizationId: string, priority: string, fromDate = new Date()) {
    const policy = await this.prisma.slaPolicy.findFirst({
      where: { organizationId, priority: priority as any },
    });
    const frtMins = policy?.firstResponseMinutes ?? 240;
    const resMins = policy?.resolutionMinutes ?? 1440;
    return {
      slaPolicyId: policy?.id ?? null,
      firstResponseDueAt: new Date(fromDate.getTime() + frtMins * 60_000),
      resolutionDueAt: new Date(fromDate.getTime() + resMins * 60_000),
    };
  }

  async scanBreaches(organizationId: string) {
    const now = new Date();
    const candidates = await this.prisma.ticket.findMany({
      where: {
        organizationId,
        status: { notIn: ['RESOLVED', 'CLOSED'] },
        OR: [
          {
            slaFirstResponseBreached: false,
            firstRespondedAt: null,
            firstResponseDueAt: { lt: now },
          },
          {
            slaResolutionBreached: false,
            resolvedAt: null,
            resolutionDueAt: { lt: now },
          },
        ],
      },
    });

    for (const t of candidates) {
      const frtBreach = !t.slaFirstResponseBreached && !t.firstRespondedAt && t.firstResponseDueAt && t.firstResponseDueAt < now;
      const resBreach = !t.slaResolutionBreached && !t.resolvedAt && t.resolutionDueAt && t.resolutionDueAt < now;

      await this.prisma.ticket.update({
        where: { id: t.id },
        data: {
          slaFirstResponseBreached: t.slaFirstResponseBreached || Boolean(frtBreach),
          slaResolutionBreached: t.slaResolutionBreached || Boolean(resBreach),
        },
      });

      if (frtBreach && t.firstResponseDueAt) {
        await this.prisma.slaBreachEvent.create({
          data: {
            organizationId,
            ticketId: t.id,
            breachType: 'FIRST_RESPONSE',
            dueAt: t.firstResponseDueAt,
          },
        });
        this.realtime.emitSlaBreached(organizationId, {
          ticketId: t.id,
          ticketNumber: t.ticketNumber,
          breachType: 'FIRST_RESPONSE',
          breachedAt: now.toISOString(),
        });
      }
      if (resBreach && t.resolutionDueAt) {
        await this.prisma.slaBreachEvent.create({
          data: {
            organizationId,
            ticketId: t.id,
            breachType: 'RESOLUTION',
            dueAt: t.resolutionDueAt,
          },
        });
        this.realtime.emitSlaBreached(organizationId, {
          ticketId: t.id,
          ticketNumber: t.ticketNumber,
          breachType: 'RESOLUTION',
          breachedAt: now.toISOString(),
        });
      }
    }

    return { scanned: candidates.length };
  }
}

const UpdatePolicySchema = z.object({
  name: z.string().min(2).max(100).optional(),
  firstResponseMinutes: z.number().int().min(5).max(10080),
  resolutionMinutes: z.number().int().min(10).max(43200),
});

@Controller('sla')
export class SlaController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slaService: SlaService,
  ) {}

  @UseGuards(AuthGuard)
  @Get('policies')
  listPolicies(@Req() req: { user: AuthUser }) {
    return this.prisma.slaPolicy.findMany({
      where: { organizationId: req.user.organizationId },
      orderBy: { firstResponseMinutes: 'asc' },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Put('policies/:priority')
  async updatePolicy(
    @Req() req: { user: AuthUser },
    @Param('priority') priority: string,
    @Body(new ZodValidationPipe(UpdatePolicySchema)) body: z.infer<typeof UpdatePolicySchema>,
  ) {
    return this.prisma.slaPolicy.upsert({
      where: {
        organizationId_priority: {
          organizationId: req.user.organizationId,
          priority: priority as any,
        },
      },
      update: {
        ...(body.name ? { name: body.name } : {}),
        firstResponseMinutes: body.firstResponseMinutes,
        resolutionMinutes: body.resolutionMinutes,
      },
      create: {
        organizationId: req.user.organizationId,
        name: body.name || `${priority} SLA`,
        priority: priority as any,
        firstResponseMinutes: body.firstResponseMinutes,
        resolutionMinutes: body.resolutionMinutes,
      },
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Put('scan')
  scanBreaches(@Req() req: { user: AuthUser }) {
    return this.slaService.scanBreaches(req.user.organizationId);
  }
}

@Module({
  controllers: [SlaController],
  providers: [SlaService],
  exports: [SlaService],
})
export class SlaModule {}
