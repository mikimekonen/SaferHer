import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { ClientPlatform } from '@safeher/shared';
import { AuthRateLimitService } from '../../src/common/auth/auth-rate-limit.service';
import { PasswordService } from '../../src/common/auth/password.service';
import { TokenService } from '../../src/common/auth/token.service';
import { AuditLogService } from '../../src/common/audit/audit-log.service';
import { AppEnv } from '../../src/common/config/env.schema';
import { EncryptionService } from '../../src/common/crypto/encryption.service';
import { MailService } from '../../src/common/mail/mail.service';
import { AuthService } from '../../src/modules/auth/auth.service';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('AuthService Unit Rules', () => {
  const encryption = new EncryptionService({
    activeVersion: 1,
    encryptionKeys: { 1: randomBytes(32) },
    blindIndexHmacKey: randomBytes(32),
  });

  const configMap: Record<string, unknown> = {
    NODE_ENV: 'test',
    APP_BASE_URL: 'http://localhost:3000',
    POLICY_VERSION: '2026-12-v1',
    REDIS_URL: 'memory://test',
    JWT_ACCESS_SECRET: 'u'.repeat(64),
    ADMIN_JWT_ACCESS_SECRET: 'a'.repeat(64),
    CURRENT_ENCRYPTION_KEY_VERSION: 1,
    LOCATION_RETENTION_DEFAULT_HOURS: 24,
    NOTIFICATION_MODE: 'sandbox',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_FROM: 'no-reply@safeher.local',
  };

  const mockConfig = {
    get: (key: string) => configMap[key],
  } as unknown as ConfigService<AppEnv, true>;

  function buildAuthService(prismaOverrides: Record<string, unknown> = {}) {
    const prisma = {
      user: { findUnique: jest.fn(), findFirst: jest.fn(), update: jest.fn() },
      userSession: { findUnique: jest.fn(), updateMany: jest.fn(), update: jest.fn(), create: jest.fn() },
      authToken: { findUnique: jest.fn(), updateMany: jest.fn(), create: jest.fn(), update: jest.fn() },
      subscriptionPlan: { upsert: jest.fn() },
      $transaction: jest.fn(),
      ...prismaOverrides,
    } as unknown as PrismaService;

    const auditLog = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditLogService;
    const mailService = new MailService(mockConfig);
    const passwordService = new PasswordService();
    const tokenService = new TokenService(mockConfig);
    const rateLimiter = new AuthRateLimitService(mockConfig);

    const authService = new AuthService(
      prisma,
      encryption,
      passwordService,
      tokenService,
      rateLimiter,
      mailService,
      auditLog,
      mockConfig,
    );

    return { authService, prisma, auditLog, mailService };
  }

  it('rejects registration when age 18+ or privacy consent is false', async () => {
    const { authService } = buildAuthService();

    await expect(
      authService.register(
        {
          email: 'underage@example.com',
          password: 'StrongPassword1',
          isAdultConfirmed: false,
          acceptedTermsAndPrivacy: true,
        },
        { platform: ClientPlatform.WEB },
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      authService.register(
        {
          email: 'noconsent@example.com',
          password: 'StrongPassword1',
          isAdultConfirmed: true,
          acceptedTermsAndPrivacy: false,
        },
        { platform: ClientPlatform.WEB },
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('revokes entire token family when a revoked refresh token is replayed', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 2 });
    const { authService, auditLog } = buildAuthService({
      userSession: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'sess-old',
          userId: 'user-1',
          tokenFamilyId: 'family-abc',
          isRevoked: true,
          expiresAt: new Date(Date.now() + 60_000),
        }),
        updateMany,
      },
    });

    await expect(
      authService.refresh('replayed-raw-refresh-token-value-123456', {
        platform: ClientPlatform.WEB,
      }),
    ).rejects.toThrow(UnauthorizedException);

    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { tokenFamilyId: 'family-abc', isRevoked: false },
        data: expect.objectContaining({ isRevoked: true }),
      }),
    );
    expect(auditLog.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'REFRESH_TOKEN_REUSE_DETECTED' }),
    );
  });
});
