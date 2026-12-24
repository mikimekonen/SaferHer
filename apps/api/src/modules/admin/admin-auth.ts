import { CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata, UnauthorizedException, UseGuards, applyDecorators } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import { sign, verify } from 'jsonwebtoken';
import { AppEnv } from '../../common/config/env.schema';
import { AuthRateLimitService } from '../../common/auth/auth-rate-limit.service';
import { PasswordService } from '../../common/auth/password.service';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { ActorType, AdminStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { AuditLogService } from '../../common/audit/audit-log.service';

export type AdminRequest = Request & { admin?: { id: string; permissions: string[] } };
const PERMISSION = 'admin-permission';
export const AdminAccess = (permission: string) => applyDecorators(SetMetadata(PERMISSION, permission), UseGuards(AdminGuard));

@Injectable()
export class AdminAuthService {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<AppEnv, true>,
    private readonly passwords: PasswordService, private readonly encryption: EncryptionService,
    private readonly limiter: AuthRateLimitService, private readonly audit: AuditLogService) {}
  async login(email: string, password: string, ip?: string) {
    const index = this.encryption.computeBlindIndex(email.trim().toLowerCase());
    await this.limiter.assertNotLocked('admin:' + index, ip ?? null);
    const admin = await this.prisma.administrator.findUnique({ where: { email: email.trim().toLowerCase() } });
    const valid = await this.passwords.verifyOrDummy(admin?.passwordHash, password);
    if (!admin || !valid || admin.status !== AdminStatus.ACTIVE || admin.mfaEnabled) {
      await this.limiter.recordFailure('admin:' + index, ip ?? null);
      throw new UnauthorizedException('Invalid administrator credentials or unsupported authentication method.');
    }
    await this.limiter.clearIdentifierFailures('admin:' + index);
    await this.prisma.administrator.update({ where: { id: admin.id }, data: { lastLoginAt: new Date() } });
    await this.audit.record({ actorType: ActorType.ADMIN, actorId: admin.id, action: 'ADMIN_LOGIN', targetType: 'ADMINISTRATOR', targetId: admin.id, rawIp: ip });
    const token = sign({ kind: 'admin' }, this.config.get('ADMIN_JWT_ACCESS_SECRET', { infer: true }), {
      subject: admin.id, issuer: 'safeher', audience: 'safeher-admin', expiresIn: '15m', algorithm: 'HS256',
    });
    return { token, expiresInSeconds: 900 };
  }
}

@Injectable()
export class AdminGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService, private readonly config: ConfigService<AppEnv, true>, private readonly reflector: Reflector) {}
  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest<AdminRequest>();
    const bearer = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
    if (!bearer) throw new UnauthorizedException();
    let subject: string;
    try {
      const payload = verify(bearer, this.config.get('ADMIN_JWT_ACCESS_SECRET', { infer: true }), {
        issuer: 'safeher', audience: 'safeher-admin', algorithms: ['HS256'],
      });
      if (typeof payload === 'string' || payload.kind !== 'admin' || !payload.sub) throw new Error();
      subject = payload.sub;
    } catch { throw new UnauthorizedException(); }
    const admin = await this.prisma.administrator.findUnique({ where: { id: subject }, include: {
      roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
    } });
    if (!admin || admin.status !== AdminStatus.ACTIVE || admin.mfaEnabled) throw new UnauthorizedException();
    const permissions = [...new Set(admin.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.code)))];
    const required = this.reflector.get<string>(PERMISSION, ctx.getHandler());
    if (!required || !permissions.includes(required)) throw new ForbiddenException();
    req.admin = { id: admin.id, permissions };
    return true;
  }
}
