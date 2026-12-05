import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { PrismaService } from '../../core/prisma/prisma.service';
import { AuthGuard, RolesGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { AuthUser, Roles } from './auth.types';

const RegisterSchema = z.object({
  organizationName: z.string().min(2).max(120),
  fullName: z.string().min(2).max(120),
  email: z.string().email(),
  password: z.string().min(8).max(128),
});

const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6).max(128),
});

const RefreshSchema = z.object({
  refreshToken: z.string().min(10),
});

const UpdateOrgSchema = z.object({
  aiAutoTriageEnabled: z.boolean().optional(),
  aiConfidenceThreshold: z.number().min(0.4).max(0.98).optional(),
  allowedOrigins: z.array(z.string()).optional(),
});

const CreateTeamMemberSchema = z.object({
  email: z.string().email(),
  fullName: z.string().min(2).max(120),
  password: z.string().min(8).max(128),
  role: z.enum(['ADMIN', 'SUPERVISOR', 'AGENT']).default('AGENT'),
  maxConcurrentTickets: z.number().int().min(1).max(100).default(15),
});

@Controller()
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('auth/register')
  register(@Body(new ZodValidationPipe(RegisterSchema)) body: z.infer<typeof RegisterSchema>) {
    return this.authService.register(body);
  }

  @Post('auth/login')
  login(@Body(new ZodValidationPipe(LoginSchema)) body: z.infer<typeof LoginSchema>) {
    return this.authService.login(body.email, body.password);
  }

  @Post('auth/refresh')
  refresh(@Body(new ZodValidationPipe(RefreshSchema)) body: z.infer<typeof RefreshSchema>) {
    return this.authService.refresh(body.refreshToken);
  }

  @Post('auth/logout')
  logout(@Body(new ZodValidationPipe(RefreshSchema)) body: z.infer<typeof RefreshSchema>) {
    return this.authService.logout(body.refreshToken);
  }

  @UseGuards(AuthGuard)
  @Get('auth/me')
  me(@Req() req: { user: AuthUser }) {
    return this.authService.getMe(req.user.sub);
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR')
  @Get('organization')
  async getOrganization(@Req() req: { user: AuthUser }) {
    return this.prisma.organization.findUnique({ where: { id: req.user.organizationId } });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('organization')
  async updateOrganization(
    @Req() req: { user: AuthUser },
    @Body(new ZodValidationPipe(UpdateOrgSchema)) body: z.infer<typeof UpdateOrgSchema>,
  ) {
    return this.prisma.organization.update({
      where: { id: req.user.organizationId },
      data: body,
    });
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN', 'SUPERVISOR', 'AGENT')
  @Get('team')
  async listTeam(@Req() req: { user: AuthUser }) {
    const users = await this.prisma.user.findMany({
      where: { organizationId: req.user.organizationId },
      include: {
        _count: {
          select: {
            assignedTickets: {
              where: { status: { notIn: ['RESOLVED', 'CLOSED'] } },
            },
          },
        },
      },
      orderBy: { createdAt: 'asc' },
    });
    return users.map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      isOnline: u.isOnline,
      maxConcurrentTickets: u.maxConcurrentTickets,
      activeTicketCount: u._count.assignedTickets,
    }));
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Post('team')
  async createTeamMember(
    @Req() req: { user: AuthUser },
    @Body(new ZodValidationPipe(CreateTeamMemberSchema))
    body: z.infer<typeof CreateTeamMemberSchema>,
  ) {
    const passwordHash = await bcrypt.hash(body.password, 10);
    const created = await this.prisma.user.create({
      data: {
        organizationId: req.user.organizationId,
        email: body.email.toLowerCase(),
        fullName: body.fullName,
        passwordHash,
        role: body.role,
        maxConcurrentTickets: body.maxConcurrentTickets,
      },
    });
    return {
      id: created.id,
      email: created.email,
      fullName: created.fullName,
      role: created.role,
      isOnline: created.isOnline,
      maxConcurrentTickets: created.maxConcurrentTickets,
    };
  }

  @UseGuards(AuthGuard, RolesGuard)
  @Roles('ADMIN')
  @Patch('team/:userId')
  async updateTeamMember(
    @Req() req: { user: AuthUser },
    @Param('userId') userId: string,
    @Body() body: { role?: 'ADMIN' | 'SUPERVISOR' | 'AGENT'; maxConcurrentTickets?: number },
  ) {
    return this.prisma.user.update({
      where: { id: userId, organizationId: req.user.organizationId },
      data: {
        ...(body.role ? { role: body.role } : {}),
        ...(body.maxConcurrentTickets !== undefined
          ? { maxConcurrentTickets: body.maxConcurrentTickets }
          : {}),
      },
      select: {
        id: true,
        email: true,
        fullName: true,
        role: true,
        isOnline: true,
        maxConcurrentTickets: true,
      },
    });
  }
}
