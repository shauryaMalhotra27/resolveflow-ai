import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import bcrypt from 'bcryptjs';
import crypto from 'node:crypto';
import { PrismaService } from '../../core/prisma/prisma.service';
import type { AuthUser, WidgetSessionClaims } from './auth.types';

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
  ) {}

  private accessSecret() {
    return process.env.JWT_SECRET || 'resolveflow-dev-access-secret-32chars-min';
  }

  private refreshSecret() {
    return process.env.JWT_REFRESH_SECRET || 'resolveflow-dev-refresh-secret-32chars-min';
  }

  private async issueTokens(user: {
    id: string;
    organizationId: string;
    email: string;
    fullName: string;
    role: 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'END_USER';
  }) {
    const payload: AuthUser = {
      sub: user.id,
      organizationId: user.organizationId,
      email: user.email,
      role: user.role,
    };
    const accessToken = this.jwt.sign(payload, {
      secret: this.accessSecret(),
      expiresIn: '1h',
    });

    const refreshRaw = `${crypto.randomUUID()}.${crypto.randomBytes(24).toString('hex')}`;
    const refreshJwt = this.jwt.sign(
      { sub: user.id, jti: refreshRaw },
      { secret: this.refreshSecret(), expiresIn: '7d' },
    );

    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: hashToken(refreshJwt),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });

    return {
      accessToken,
      refreshToken: refreshJwt,
      user: {
        id: user.id,
        organizationId: user.organizationId,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
      },
    };
  }

  async register(input: {
    organizationName: string;
    fullName: string;
    email: string;
    password: string;
  }) {
    const normalizedEmail = input.email.toLowerCase();
    const slugBase = input.organizationName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const slug = `${slugBase || 'org'}-${crypto.randomBytes(2).toString('hex')}`;

    const existingUser = await this.prisma.user.findFirst({ where: { email: normalizedEmail } });
    if (existingUser) {
      throw new ConflictException('Email is already registered');
    }

    const passwordHash = await bcrypt.hash(input.password, 10);
    const result = await this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: {
          name: input.organizationName,
          slug,
          widgetKey: `wk_live_${crypto.randomBytes(6).toString('hex')}`,
          supportEmail: `support@${slug}.resolveflow.local`,
          allowedOrigins: ['http://localhost:3003'],
        },
      });

      await tx.slaPolicy.createMany({
        data: [
          { organizationId: org.id, name: 'Urgent SLA', priority: 'URGENT', firstResponseMinutes: 15, resolutionMinutes: 120, isDefault: true },
          { organizationId: org.id, name: 'High SLA', priority: 'HIGH', firstResponseMinutes: 60, resolutionMinutes: 480 },
          { organizationId: org.id, name: 'Medium SLA', priority: 'MEDIUM', firstResponseMinutes: 240, resolutionMinutes: 1440 },
          { organizationId: org.id, name: 'Low SLA', priority: 'LOW', firstResponseMinutes: 480, resolutionMinutes: 2880 },
        ],
      });

      const user = await tx.user.create({
        data: {
          organizationId: org.id,
          email: normalizedEmail,
          passwordHash,
          fullName: input.fullName,
          role: 'ADMIN',
          isOnline: true,
        },
      });

      return user;
    });

    return this.issueTokens(result);
  }

  async login(email: string, password: string) {
    const user = await this.prisma.user.findFirst({
      where: { email: email.toLowerCase() },
    });
    if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
      throw new UnauthorizedException('Invalid email or password');
    }
    return this.issueTokens(user);
  }

  async refresh(refreshToken: string) {
    try {
      this.jwt.verify(refreshToken, { secret: this.refreshSecret() });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    const record = await this.prisma.refreshToken.findUnique({
      where: { tokenHash: hashToken(refreshToken) },
      include: { user: true },
    });
    if (!record) {
      throw new UnauthorizedException('Refresh session not found');
    }
    if (record.revokedAt) {
      await this.prisma.refreshToken.updateMany({
        where: { userId: record.userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new UnauthorizedException('Refresh token replay detected; active sessions revoked');
    }
    if (record.expiresAt <= new Date()) {
      throw new UnauthorizedException('Refresh token expired');
    }

    await this.prisma.refreshToken.update({
      where: { id: record.id },
      data: { revokedAt: new Date() },
    });

    return this.issueTokens(record.user);
  }

  async logout(refreshToken: string) {
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash: hashToken(refreshToken), revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { status: 'logged_out' };
  }

  async getMe(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { organization: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      isOnline: user.isOnline,
      maxConcurrentTickets: user.maxConcurrentTickets,
      organization: {
        id: user.organization.id,
        name: user.organization.name,
        slug: user.organization.slug,
        widgetKey: user.organization.widgetKey,
        supportEmail: user.organization.supportEmail,
        aiAutoTriageEnabled: user.organization.aiAutoTriageEnabled,
        aiConfidenceThreshold: user.organization.aiConfidenceThreshold,
      },
    };
  }

  signWidgetSession(claims: Omit<WidgetSessionClaims, 'type'>): string {
    return this.jwt.sign(
      { ...claims, type: 'widget' },
      { secret: this.accessSecret(), expiresIn: '24h' },
    );
  }

  verifyWidgetSession(token: string): WidgetSessionClaims {
    try {
      const payload = this.jwt.verify<WidgetSessionClaims>(token, {
        secret: this.accessSecret(),
      });
      if (payload.type !== 'widget') throw new Error('Wrong token type');
      return payload;
    } catch {
      throw new UnauthorizedException('Invalid widget session token');
    }
  }
}
