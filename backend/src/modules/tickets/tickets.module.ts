import {
  Body,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { AuthGuard, RolesGuard } from '../auth/auth.guard';
import { AuthUser, Roles } from '../auth/auth.types';
import { SlaModule } from '../sla/sla.module';
import { TicketsService } from './tickets.service';

const CreateTicketSchema = z.object({
  subject: z.string().min(3).max(255),
  description: z.string().min(5).max(10_000),
  channel: z.enum(['WIDGET', 'EMAIL', 'PORTAL', 'API']).optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  customerEmail: z.string().email(),
  customerName: z.string().min(1).max(120),
  customerCompany: z.string().max(120).optional(),
  customerTier: z.enum(['FREE', 'PRO', 'ENTERPRISE']).optional(),
});

const UpdateTicketSchema = z.object({
  status: z
    .enum(['OPEN', 'AI_TRIAGED', 'IN_PROGRESS', 'WAITING_CUSTOMER', 'ESCALATED', 'RESOLVED', 'CLOSED'])
    .optional(),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'URGENT']).optional(),
  category: z
    .enum(['BILLING', 'TECHNICAL', 'ACCOUNT', 'BUG_REPORT', 'FEATURE_REQUEST', 'SECURITY', 'GENERAL'])
    .optional(),
  assigneeId: z.string().nullable().optional(),
  tags: z.array(z.string()).optional(),
});

const MessageSchema = z.object({
  body: z.string().min(1).max(10_000),
  isInternalNote: z.boolean().optional(),
  citedArticleIds: z.array(z.string()).optional(),
});

const ApproveDraftSchema = z.object({
  editedBody: z.string().min(1).max(10_000).optional(),
  markStatus: z.enum(['WAITING_CUSTOMER', 'IN_PROGRESS', 'RESOLVED']).optional(),
});

@Controller()
export class TicketsController {
  constructor(private readonly ticketsService: TicketsService) {}

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Get('tickets')
  list(
    @Req() req: { user: AuthUser },
    @Query('status') status?: string,
    @Query('priority') priority?: string,
    @Query('category') category?: string,
    @Query('assigneeId') assigneeId?: string,
    @Query('slaBreached') slaBreached?: string,
    @Query('q') q?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.ticketsService.listTickets(req.user.organizationId, {
      status,
      priority,
      category,
      assigneeId,
      slaBreached,
      q,
      page: page ? Number(page) : 1,
      limit: limit ? Number(limit) : 25,
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets')
  create(
    @Req() req: { user: AuthUser },
    @Body(new ZodValidationPipe(CreateTicketSchema)) body: z.infer<typeof CreateTicketSchema>,
  ) {
    return this.ticketsService.createTicket(req.user.organizationId, body);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Get('tickets/:id')
  detail(@Req() req: { user: AuthUser }, @Param('id') id: string) {
    return this.ticketsService.getTicketDetail(req.user.organizationId, id);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Patch('tickets/:id')
  update(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateTicketSchema)) body: z.infer<typeof UpdateTicketSchema>,
  ) {
    return this.ticketsService.updateTicket(req.user.organizationId, id, req.user.sub, body);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets/:id/escalate')
  escalate(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    return this.ticketsService.escalateTicket(
      req.user.organizationId,
      id,
      req.user.sub,
      body.reason || 'Escalated manually by support agent',
    );
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets/:id/messages')
  postMessage(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Body(new ZodValidationPipe(MessageSchema)) body: z.infer<typeof MessageSchema>,
  ) {
    return this.ticketsService.postAgentMessage(req.user.organizationId, id, req.user.sub, body);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets/:id/ai-triage')
  retriage(@Param('id') id: string) {
    return this.ticketsService.runTriageAndNotify(id);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets/:id/drafts/:messageId/approve')
  approveDraft(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Param('messageId') messageId: string,
    @Body(new ZodValidationPipe(ApproveDraftSchema)) body: z.infer<typeof ApproveDraftSchema>,
  ) {
    return this.ticketsService.approveDraft(
      req.user.organizationId,
      id,
      messageId,
      req.user.sub,
      body,
    );
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Post('tickets/:id/drafts/:messageId/reject')
  rejectDraft(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Param('messageId') messageId: string,
  ) {
    return this.ticketsService.rejectDraft(req.user.organizationId, id, messageId);
  }

  @UseGuards(AuthGuard)
  @Post('tickets/:id/attachments')
  @UseInterceptors(FileInterceptor('file'))
  upload(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @UploadedFile() file: Express.Multer.File,
    @Body('messageId') messageId?: string,
  ) {
    return this.ticketsService.uploadAttachment(
      req.user.organizationId,
      id,
      file,
      messageId,
    );
  }

  @UseGuards(AuthGuard)
  @Get('attachments/:id/download')
  async download(
    @Req() req: { user: AuthUser },
    @Param('id') id: string,
    @Res() res: Response,
  ) {
    const { attachment, filePath } = await this.ticketsService.getAttachmentFile(
      req.user.organizationId,
      id,
    );
    res.download(filePath, attachment.fileName);
  }
}

@Module({
  imports: [SlaModule],
  controllers: [TicketsController],
  providers: [TicketsService],
  exports: [TicketsService],
})
export class TicketsModule {}
