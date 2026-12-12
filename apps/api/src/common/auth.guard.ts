import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  SetMetadata,
  UnauthorizedException,
  createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import jwt from 'jsonwebtoken';
import { PlatformRole } from '@cmp/types';
import { loadConfig } from '../config/env';

export interface AuthUserPayload {
  sub: string;
  email: string;
  roles: PlatformRole[];
  mfaVerified?: boolean;
  sessionId?: string;
}

export const ROLES_KEY = 'cmp_roles';
export const REQUIRE_MFA_KEY = 'cmp_require_mfa';

export const Roles = (...roles: PlatformRole[]) => SetMetadata(ROLES_KEY, roles);
export const RequireMfa = () => SetMetadata(REQUIRE_MFA_KEY, true);

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthUserPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user;
  },
);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  private readonly cfg = loadConfig();

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest();
    const authHeader: string | undefined = req.headers?.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      throw new UnauthorizedException({
        code: 'AUTH_REQUIRED',
        message: 'Missing or malformed Bearer token.',
      });
    }

    const token = authHeader.slice(7).trim();
    try {
      const payload = jwt.verify(token, this.cfg.jwtAccessSecret) as AuthUserPayload;
      req.user = payload;
    } catch {
      throw new UnauthorizedException({
        code: 'INVALID_TOKEN',
        message: 'Access token is invalid or expired.',
      });
    }

    const requiredRoles = this.reflector.getAllAndOverride<PlatformRole[]>(ROLES_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requiredRoles && requiredRoles.length > 0) {
      const userRoles = req.user.roles || [];
      const hasRole =
        userRoles.includes(PlatformRole.SUPER_ADMIN) ||
        requiredRoles.some((r) => userRoles.includes(r));
      if (!hasRole) {
        throw new ForbiddenException({
          code: 'INSUFFICIENT_PERMISSIONS',
          message: `Requires one of roles: ${requiredRoles.join(', ')}`,
        });
      }
    }

    const requireMfa = this.reflector.getAllAndOverride<boolean>(REQUIRE_MFA_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (requireMfa && !req.user.mfaVerified && this.cfg.nodeEnv === 'production') {
      throw new ForbiddenException({
        code: 'MFA_REQUIRED',
        message: 'Multi-factor authentication is required for this administrative operation.',
      });
    }

    return true;
  }
}
