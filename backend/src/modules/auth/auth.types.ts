import { SetMetadata } from '@nestjs/common';

export interface AuthUser {
  sub: string;
  organizationId: string;
  email: string;
  role: 'ADMIN' | 'SUPERVISOR' | 'AGENT' | 'END_USER';
}

export interface WidgetSessionClaims {
  customerId: string;
  organizationId: string;
  email: string;
  type: 'widget';
}

export const ROLES_KEY = 'roles';
export const Roles = (...roles: Array<AuthUser['role']>) => SetMetadata(ROLES_KEY, roles);
