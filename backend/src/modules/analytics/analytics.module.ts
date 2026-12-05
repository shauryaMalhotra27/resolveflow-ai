import { Controller, Get, Module, Req, UseGuards } from '@nestjs/common';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthUser, Roles } from '../auth/auth.types';

@Controller()
export class AnalyticsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('health')
  async health() {
    await this.prisma.$queryRaw`SELECT 1`;
    return {
      status: 'ok',
      service: 'ResolveFlow AI API',
      dbEngine: (process.env.DATABASE_URL || '').startsWith('postgresql') ? 'postgresql' : 'pglite',
      aiMode: process.env.GEMINI_API_KEY ? 'live-gemini' : 'sandbox-triage',
      realtime: 'socket.io',
    };
  }

  @UseGuards(AuthGuard)
  @Get('analytics/overview')
  async overview(@Req() req: { user: AuthUser }) {
    const orgId = req.user.organizationId;
    const [tickets, csat, aiLogs] = await Promise.all([
      this.prisma.ticket.findMany({ where: { organizationId: orgId } }),
      this.prisma.csatRating.findMany({ where: { organizationId: orgId } }),
      this.prisma.aiInteractionLog.findMany({ where: { organizationId: orgId } }),
    ]);

    const totalTickets = tickets.length;
    const breachedFrt = tickets.filter((t) => t.slaFirstResponseBreached).length;
    const frtSlaCompliance =
      totalTickets > 0
        ? Math.round(((totalTickets - breachedFrt) / totalTickets) * 1000) / 10
        : 100;

    const avgCsat =
      csat.length > 0
        ? Math.round((csat.reduce((s, r) => s + r.score, 0) / csat.length) * 100) / 100
        : 4.8;

    const byCategory: Record<string, number> = {};
    const byStatus: Record<string, number> = {};
    for (const t of tickets) {
      byCategory[t.category] = (byCategory[t.category] || 0) + 1;
      byStatus[t.status] = (byStatus[t.status] || 0) + 1;
    }

    const totalAiCostUsd = Number(
      aiLogs.reduce((s, l) => s + l.estimatedCostUsd, 0).toFixed(4),
    );
    const totalTokens = aiLogs.reduce((s, l) => s + l.inputTokens + l.outputTokens, 0);

    return {
      totalTickets,
      escalatedTickets: tickets.filter((t) => t.status === 'ESCALATED').length,
      frtSlaCompliancePct: frtSlaCompliance,
      avgCsat,
      csatResponses: csat.length,
      aiRuns: aiLogs.length,
      totalAiTokens: totalTokens,
      totalAiCostUsd,
      byCategory: Object.entries(byCategory).map(([name, count]) => ({ name, count })),
      byStatus: Object.entries(byStatus).map(([name, count]) => ({ name, count })),
    };
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Get('analytics/ai-logs')
  aiLogs(@Req() req: { user: AuthUser }) {
    return this.prisma.aiInteractionLog.findMany({
      where: { organizationId: req.user.organizationId },
      include: { ticket: { select: { ticketNumber: true, subject: true } } },
      orderBy: { createdAt: 'desc' },
      take: 40,
    });
  }
}

@Module({
  controllers: [AnalyticsController],
})
export class AnalyticsModule {}
