import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Headers,
  Module,
  NotFoundException,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthService } from '../auth/auth.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { TicketsModule } from '../tickets/tickets.module';
import { TicketsService } from '../tickets/tickets.service';

const WidgetSessionSchema = z.object({
  widgetKey: z.string().min(4),
  customerEmail: z.string().email(),
  customerName: z.string().min(1).max(120),
});

const WidgetTicketSchema = z.object({
  subject: z.string().min(3).max(255),
  description: z.string().min(3).max(5000),
});

const WidgetMessageSchema = z.object({
  body: z.string().min(1).max(5000),
});

const CsatSchema = z.object({
  score: z.number().int().min(1).max(5),
  comment: z.string().max(1000).optional(),
});

@Controller()
export class PortalController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly authService: AuthService,
    private readonly ticketsService: TicketsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  private requireWidgetClaims(tokenHeader?: string) {
    if (!tokenHeader) throw new UnauthorizedException('Missing X-Widget-Session header');
    return this.authService.verifyWidgetSession(tokenHeader);
  }

  @Post('widget/session')
  async initWidgetSession(
    @Body(new ZodValidationPipe(WidgetSessionSchema)) body: z.infer<typeof WidgetSessionSchema>,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { widgetKey: body.widgetKey },
    });
    if (!org) throw new NotFoundException('Invalid widgetKey');

    const customer = await this.prisma.customer.upsert({
      where: {
        organizationId_email: {
          organizationId: org.id,
          email: body.customerEmail.toLowerCase(),
        },
      },
      update: { name: body.customerName },
      create: {
        organizationId: org.id,
        email: body.customerEmail.toLowerCase(),
        name: body.customerName,
      },
    });

    const widgetSessionToken = this.authService.signWidgetSession({
      customerId: customer.id,
      organizationId: org.id,
      email: customer.email,
    });

    return {
      widgetSessionToken,
      customer: { id: customer.id, name: customer.name, email: customer.email },
      organization: { name: org.name, slug: org.slug },
    };
  }

  @Post('widget/tickets')
  async createWidgetTicket(
    @Headers('x-widget-session') sessionHeader: string | undefined,
    @Body(new ZodValidationPipe(WidgetTicketSchema)) body: z.infer<typeof WidgetTicketSchema>,
  ) {
    const claims = this.requireWidgetClaims(sessionHeader);
    const customer = await this.prisma.customer.findUnique({ where: { id: claims.customerId } });
    if (!customer) throw new NotFoundException('Customer not found');

    return this.ticketsService.createTicket(claims.organizationId, {
      subject: body.subject,
      description: body.description,
      channel: 'WIDGET',
      customerEmail: customer.email,
      customerName: customer.name,
      customerCompany: customer.company || undefined,
      customerTier: customer.tier,
    });
  }

  @Get('widget/tickets/:id')
  async getWidgetTicket(
    @Headers('x-widget-session') sessionHeader: string | undefined,
    @Param('id') id: string,
  ) {
    const claims = this.requireWidgetClaims(sessionHeader);
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        id,
        organizationId: claims.organizationId,
        customerId: claims.customerId,
      },
      include: {
        messages: {
          where: { isInternalNote: false },
          orderBy: { createdAt: 'asc' },
        },
      },
    });
    if (!ticket) throw new NotFoundException('Widget ticket not found');
    return ticket;
  }

  @Post('widget/tickets/:id/messages')
  async sendWidgetMessage(
    @Headers('x-widget-session') sessionHeader: string | undefined,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(WidgetMessageSchema)) body: z.infer<typeof WidgetMessageSchema>,
  ) {
    const claims = this.requireWidgetClaims(sessionHeader);
    const ticket = await this.prisma.ticket.findFirst({
      where: {
        id,
        organizationId: claims.organizationId,
        customerId: claims.customerId,
      },
    });
    if (!ticket) throw new NotFoundException('Widget ticket not found');

    const msg = await this.prisma.ticketMessage.create({
      data: {
        ticketId: ticket.id,
        senderType: 'CUSTOMER',
        senderCustomerId: claims.customerId,
        body: body.body,
        isInternalNote: false,
      },
      include: { senderCustomer: { select: { id: true, name: true, email: true } } },
    });

    this.realtime.emitNewMessage(claims.organizationId, ticket.id, msg as any, false);
    return msg;
  }

  @Post('widget/tickets/:id/escalate')
  async escalateFromWidget(
    @Headers('x-widget-session') sessionHeader: string | undefined,
    @Param('id') id: string,
  ) {
    const claims = this.requireWidgetClaims(sessionHeader);
    const ticket = await this.prisma.ticket.findFirst({
      where: { id, organizationId: claims.organizationId, customerId: claims.customerId },
    });
    if (!ticket) throw new NotFoundException('Widget ticket not found');

    return this.prisma.ticket.update({
      where: { id: ticket.id },
      data: {
        status: 'ESCALATED',
        requiresHumanApproval: true,
        escalationReason: 'Customer clicked Talk to Human Specialist in live widget',
      },
    });
  }

  @Get('portal/:orgSlug/kb')
  async listPublicKb(@Param('orgSlug') orgSlug: string, @Query('q') q?: string) {
    const org = await this.prisma.organization.findUnique({ where: { slug: orgSlug } });
    if (!org) throw new NotFoundException('Portal workspace not found');

    const [categories, articles] = await Promise.all([
      this.prisma.kbCategory.findMany({
        where: { organizationId: org.id },
        orderBy: { sortOrder: 'asc' },
      }),
      this.prisma.kbArticle.findMany({
        where: { organizationId: org.id, status: 'PUBLISHED' },
        include: { category: true },
        orderBy: { helpfulCount: 'desc' },
      }),
    ]);

    const filtered = q?.trim()
      ? articles.filter((a) =>
          `${a.title} ${a.summary} ${a.contentMarkdown}`
            .toLowerCase()
            .includes(q.trim().toLowerCase()),
        )
      : articles;

    return {
      organization: { name: org.name, slug: org.slug, widgetKey: org.widgetKey },
      categories,
      articles: filtered,
    };
  }

  @Post('portal/:orgSlug/kb/:articleId/helpful')
  async markArticleHelpful(@Param('orgSlug') orgSlug: string, @Param('articleId') articleId: string) {
    const org = await this.prisma.organization.findUnique({ where: { slug: orgSlug } });
    if (!org) throw new NotFoundException('Portal not found');
    const updated = await this.prisma.kbArticle.update({
      where: { id: articleId, organizationId: org.id },
      data: { helpfulCount: { increment: 1 } },
    });
    return { id: updated.id, helpfulCount: updated.helpfulCount };
  }

  @Post('portal/:orgSlug/tickets')
  async submitPortalTicket(
    @Param('orgSlug') orgSlug: string,
    @Body()
    body: {
      subject: string;
      description: string;
      customerEmail: string;
      customerName: string;
    },
  ) {
    const org = await this.prisma.organization.findUnique({ where: { slug: orgSlug } });
    if (!org) throw new NotFoundException('Portal workspace not found');
    return this.ticketsService.createTicket(org.id, {
      subject: body.subject,
      description: body.description,
      channel: 'PORTAL',
      customerEmail: body.customerEmail,
      customerName: body.customerName,
    });
  }

  @Post('webhooks/email/inbound')
  async inboundEmailWebhook(
    @Body()
    body: {
      to: string;
      fromEmail: string;
      fromName?: string;
      subject: string;
      text: string;
    },
  ) {
    const org = await this.prisma.organization.findFirst({
      where: { supportEmail: body.to.toLowerCase() },
    });
    if (!org) throw new NotFoundException('Unknown support alias');
    return this.ticketsService.createTicket(org.id, {
      subject: body.subject,
      description: body.text,
      channel: 'EMAIL',
      customerEmail: body.fromEmail,
      customerName: body.fromName || body.fromEmail.split('@')[0],
    });
  }

  @Post('csat/:token')
  async submitCsat(
    @Param('token') token: string,
    @Body(new ZodValidationPipe(CsatSchema)) body: z.infer<typeof CsatSchema>,
  ) {
    const [ticketId, sig] = token.split('.');
    const secret = process.env.JWT_SECRET || 'resolveflow-dev-access-secret-32chars-min';
    const expected = crypto.createHmac('sha256', secret).update(ticketId || '').digest('hex').slice(0, 24);
    if (!ticketId || !sig || sig !== expected) {
      throw new BadRequestException('Invalid CSAT token');
    }

    const ticket = await this.prisma.ticket.findUnique({ where: { id: ticketId } });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    return this.prisma.csatRating.upsert({
      where: { ticketId: ticket.id },
      update: { score: body.score, comment: body.comment || null },
      create: {
        organizationId: ticket.organizationId,
        ticketId: ticket.id,
        customerId: ticket.customerId,
        agentId: ticket.assigneeId,
        score: body.score,
        comment: body.comment || null,
        tokenHash,
      },
    });
  }
}

@Module({
  imports: [TicketsModule],
  controllers: [PortalController],
})
export class PortalModule {}
