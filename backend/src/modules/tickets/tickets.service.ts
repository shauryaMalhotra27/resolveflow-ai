import {
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import crypto from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AiService } from '../ai/ai.service';
import { IntegrationsService } from '../integrations/integrations.module';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { SlaService } from '../sla/sla.module';

@Injectable()
export class TicketsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly slaService: SlaService,
    private readonly aiService: AiService,
    private readonly realtime: RealtimeGateway,
    private readonly integrations: IntegrationsService,
  ) {}

  async listTickets(
    organizationId: string,
    query: {
      status?: string;
      priority?: string;
      category?: string;
      assigneeId?: string;
      slaBreached?: string;
      q?: string;
      page?: number;
      limit?: number;
    },
  ) {
    const page = Math.max(1, query.page || 1);
    const limit = Math.min(100, Math.max(1, query.limit || 25));

    const where: any = { organizationId };
    if (query.status && query.status !== 'ALL') where.status = query.status;
    if (query.priority && query.priority !== 'ALL') where.priority = query.priority;
    if (query.category && query.category !== 'ALL') where.category = query.category;
    if (query.assigneeId) where.assigneeId = query.assigneeId;
    if (query.slaBreached === 'true') {
      where.OR = [{ slaFirstResponseBreached: true }, { slaResolutionBreached: true }];
    }
    if (query.q?.trim()) {
      const needle = query.q.trim();
      where.AND = [
        {
          OR: [
            { ticketNumber: { contains: needle, mode: 'insensitive' } },
            { subject: { contains: needle, mode: 'insensitive' } },
            { description: { contains: needle, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const [total, data] = await Promise.all([
      this.prisma.ticket.count({ where }),
      this.prisma.ticket.findMany({
        where,
        include: {
          customer: { select: { id: true, name: true, email: true, company: true, tier: true } },
          assignee: { select: { id: true, fullName: true, email: true, role: true } },
        },
        orderBy: [{ createdAt: 'desc' }],
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async createTicket(
    organizationId: string,
    input: {
      subject: string;
      description: string;
      channel?: 'WIDGET' | 'EMAIL' | 'PORTAL' | 'API';
      priority?: 'LOW' | 'MEDIUM' | 'HIGH' | 'URGENT';
      customerEmail: string;
      customerName: string;
      customerCompany?: string;
      customerTier?: 'FREE' | 'PRO' | 'ENTERPRISE';
      runAiTriage?: boolean;
    },
  ) {
    const email = input.customerEmail.toLowerCase();
    const priority = input.priority || 'MEDIUM';
    const sla = await this.slaService.computeDeadlines(organizationId, priority);

    const created = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.update({
        where: { id: organizationId },
        data: { ticketSeq: { increment: 1 } },
      });

      const customer = await tx.customer.upsert({
        where: { organizationId_email: { organizationId, email } },
        update: { name: input.customerName },
        create: {
          organizationId,
          email,
          name: input.customerName,
          company: input.customerCompany || null,
          tier: input.customerTier || 'FREE',
        },
      });

      const ticketNumber = `RF-${org.ticketSeq}`;

      const ticket = await tx.ticket.create({
        data: {
          organizationId,
          ticketNumber,
          subject: input.subject,
          description: input.description,
          channel: input.channel || 'PORTAL',
          status: 'OPEN',
          priority,
          customerId: customer.id,
          slaPolicyId: sla.slaPolicyId,
          firstResponseDueAt: sla.firstResponseDueAt,
          resolutionDueAt: sla.resolutionDueAt,
        },
        include: {
          customer: { select: { id: true, name: true, email: true, company: true, tier: true } },
          assignee: { select: { id: true, fullName: true, email: true, role: true } },
        },
      });

      await tx.ticketMessage.create({
        data: {
          ticketId: ticket.id,
          senderType: 'CUSTOMER',
          senderCustomerId: customer.id,
          body: input.description,
          isInternalNote: false,
        },
      });

      return { ticket, aiAutoTriageEnabled: org.aiAutoTriageEnabled };
    });

    this.realtime.emitTicketCreated(organizationId, created.ticket);

    if (input.runAiTriage !== false && created.aiAutoTriageEnabled) {
      await this.runTriageAndNotify(created.ticket.id);
    }

    return this.getTicketDetail(organizationId, created.ticket.id);
  }

  async runTriageAndNotify(ticketId: string) {
    const result = await this.aiService.triageAndDraft(ticketId);
    if (!result) return null;

    this.realtime.emitTriageCompleted(result.ticket.organizationId, ticketId, {
      category: result.ticket.category,
      priority: result.ticket.priority,
      sentiment: result.ticket.sentiment,
      aiConfidence: result.ticket.aiConfidence,
      status: result.ticket.status,
      requiresHumanApproval: result.ticket.requiresHumanApproval,
      escalationReason: result.ticket.escalationReason,
    });
    this.realtime.emitAiDraftReady(result.ticket.organizationId, ticketId, {
      messageId: result.draftMsg.id,
      body: result.draftMsg.body,
      citedArticleIds: result.draftMsg.citedArticleIds,
      requiresHumanApproval: result.ticket.requiresHumanApproval,
    });
    return result;
  }

  async getTicketDetail(organizationId: string, ticketId: string) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
      include: {
        customer: true,
        assignee: { select: { id: true, fullName: true, email: true, role: true } },
        slaPolicy: true,
        messages: {
          include: {
            senderUser: { select: { id: true, fullName: true, role: true } },
            senderCustomer: { select: { id: true, name: true, email: true } },
            attachments: true,
          },
          orderBy: { createdAt: 'asc' },
        },
        attachments: true,
        aiInteractionLogs: { orderBy: { createdAt: 'desc' }, take: 10 },
        csatRating: true,
      },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');
    return ticket;
  }

  async updateTicket(
    organizationId: string,
    ticketId: string,
    actorId: string,
    input: {
      status?: string;
      priority?: string;
      category?: string;
      assigneeId?: string | null;
      tags?: string[];
    },
  ) {
    const existing = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
    });
    if (!existing) throw new NotFoundException('Ticket not found');

    const now = new Date();
    const resolvedAt =
      input.status === 'RESOLVED' || input.status === 'CLOSED'
        ? existing.resolvedAt || now
        : existing.resolvedAt;

    const updated = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        ...(input.status ? { status: input.status as any } : {}),
        ...(input.priority ? { priority: input.priority as any } : {}),
        ...(input.category ? { category: input.category as any } : {}),
        ...(input.assigneeId !== undefined ? { assigneeId: input.assigneeId } : {}),
        ...(input.tags ? { tags: input.tags } : {}),
        resolvedAt,
      },
    });

    await this.prisma.auditLog.create({
      data: {
        organizationId,
        actorId,
        action: 'ticket.updated',
        resourceType: 'Ticket',
        resourceId: ticketId,
        metadata: input as any,
      },
    });

    return updated;
  }

  async escalateTicket(organizationId: string, ticketId: string, actorId: string, reason: string) {
    const existing = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
    });
    if (!existing) throw new NotFoundException('Ticket not found');

    const updated = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: 'ESCALATED',
        requiresHumanApproval: true,
        escalationReason: reason,
      },
    });

    const sysMsg = await this.prisma.ticketMessage.create({
      data: {
        ticketId,
        senderType: 'SYSTEM',
        senderUserId: actorId,
        body: `Escalated to human supervisor: ${reason}`,
        isInternalNote: true,
      },
    });

    this.realtime.emitNewMessage(organizationId, ticketId, sysMsg as any, true);
    return updated;
  }

  async postAgentMessage(
    organizationId: string,
    ticketId: string,
    userId: string,
    input: { body: string; isInternalNote?: boolean; citedArticleIds?: string[] },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
      include: { customer: true, organization: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const isInternal = Boolean(input.isInternalNote);
    const msg = await this.prisma.ticketMessage.create({
      data: {
        ticketId,
        senderType: 'AGENT',
        senderUserId: userId,
        body: input.body,
        isInternalNote: isInternal,
        citedArticleIds: input.citedArticleIds || [],
      },
      include: {
        senderUser: { select: { id: true, fullName: true, role: true } },
      },
    });

    if (!isInternal) {
      await this.prisma.ticket.update({
        where: { id: ticketId },
        data: {
          firstRespondedAt: ticket.firstRespondedAt || new Date(),
          status: ticket.status === 'OPEN' || ticket.status === 'AI_TRIAGED' ? 'IN_PROGRESS' : ticket.status,
        },
      });
      await this.integrations.sendCustomerEmail({
        to: ticket.customer.email,
        from: ticket.organization.supportEmail,
        subject: `Re: [${ticket.ticketNumber}] ${ticket.subject}`,
        text: input.body,
      });
    }

    this.realtime.emitNewMessage(organizationId, ticketId, msg as any, isInternal);
    return msg;
  }

  async approveDraft(
    organizationId: string,
    ticketId: string,
    messageId: string,
    userId: string,
    input: { editedBody?: string; markStatus?: string },
  ) {
    const ticket = await this.prisma.ticket.findFirst({
      where: { id: ticketId, organizationId },
      include: { customer: true, organization: true },
    });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const draft = await this.prisma.ticketMessage.findFirst({
      where: { id: messageId, ticketId, senderType: 'AI_DRAFT' },
    });
    if (!draft) throw new NotFoundException('AI Draft not found');

    const finalBody = (input.editedBody || draft.body).trim();
    const isEdited = Boolean(input.editedBody && input.editedBody.trim() !== draft.body.trim());
    const draftStatus = isEdited ? 'EDITED_AND_SENT' : 'APPROVED';

    await this.prisma.ticketMessage.update({
      where: { id: draft.id },
      data: { aiDraftStatus: draftStatus },
    });

    const sentMsg = await this.prisma.ticketMessage.create({
      data: {
        ticketId,
        senderType: 'AGENT',
        senderUserId: userId,
        body: finalBody,
        isInternalNote: false,
        aiDraftStatus: draftStatus,
        citedArticleIds: draft.citedArticleIds,
      },
      include: {
        senderUser: { select: { id: true, fullName: true, role: true } },
      },
    });

    const now = new Date();
    const targetStatus = (input.markStatus as any) || 'WAITING_CUSTOMER';
    const updatedTicket = await this.prisma.ticket.update({
      where: { id: ticketId },
      data: {
        status: targetStatus,
        requiresHumanApproval: false,
        firstRespondedAt: ticket.firstRespondedAt || now,
        resolvedAt: targetStatus === 'RESOLVED' ? now : ticket.resolvedAt,
      },
    });

    await this.integrations.sendCustomerEmail({
      to: ticket.customer.email,
      from: ticket.organization.supportEmail,
      subject: `Re: [${ticket.ticketNumber}] ${ticket.subject}`,
      text: finalBody,
    });

    this.realtime.emitNewMessage(organizationId, ticketId, sentMsg as any, false);
    return { message: sentMsg, ticket: updatedTicket };
  }

  async rejectDraft(organizationId: string, ticketId: string, messageId: string) {
    const ticket = await this.prisma.ticket.findFirst({ where: { id: ticketId, organizationId } });
    if (!ticket) throw new NotFoundException('Ticket not found');
    const draft = await this.prisma.ticketMessage.findFirst({
      where: { id: messageId, ticketId, senderType: 'AI_DRAFT' },
    });
    if (!draft) throw new NotFoundException('AI Draft not found');
    return this.prisma.ticketMessage.update({
      where: { id: draft.id },
      data: { aiDraftStatus: 'REJECTED' },
    });
  }

  async uploadAttachment(
    organizationId: string,
    ticketId: string,
    file: { originalname: string; mimetype: string; buffer: Buffer },
    messageId?: string,
  ) {
    const ticket = await this.prisma.ticket.findFirst({ where: { id: ticketId, organizationId } });
    if (!ticket) throw new NotFoundException('Ticket not found');

    const stored = this.integrations.saveLocalAttachment(file);
    return this.prisma.attachment.create({
      data: {
        organizationId,
        ticketId,
        messageId: messageId || null,
        ...stored,
      },
    });
  }

  async getAttachmentFile(organizationId: string, attachmentId: string) {
    const att = await this.prisma.attachment.findUnique({ where: { id: attachmentId } });
    if (!att) throw new NotFoundException('Attachment not found');
    if (att.organizationId !== organizationId) throw new ForbiddenException('Access denied');
    return {
      attachment: att,
      filePath: this.integrations.resolveLocalAttachment(att.storageKey),
    };
  }

  createCsatToken(ticketId: string): string {
    const secret = process.env.JWT_SECRET || 'resolveflow-dev-access-secret-32chars-min';
    const sig = crypto.createHmac('sha256', secret).update(ticketId).digest('hex').slice(0, 24);
    return `${ticketId}.${sig}`;
  }
}
