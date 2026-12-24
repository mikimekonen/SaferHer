import {
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { AuthRateLimitService } from '../../src/common/auth/auth-rate-limit.service';
import { AuditLogService } from '../../src/common/audit/audit-log.service';
import { AppEnv } from '../../src/common/config/env.schema';
import { EncryptionService } from '../../src/common/crypto/encryption.service';
import { MailService } from '../../src/common/mail/mail.service';
import { ContactVerificationStatus, NotificationChannel } from '../../src/generated/prisma/client';
import { ContactsService } from '../../src/modules/contacts/contacts.service';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('ContactsService Unit Security & Validation Rules', () => {
  const encryption = new EncryptionService({
    activeVersion: 1,
    encryptionKeys: { 1: randomBytes(32) },
    blindIndexHmacKey: randomBytes(32),
  });

  function createService(opts: {
    nodeEnv?: string;
    notificationMode?: string;
    prismaOverrides?: Record<string, unknown>;
  } = {}) {
    const configMap: Record<string, unknown> = {
      NODE_ENV: opts.nodeEnv ?? 'test',
      APP_BASE_URL: 'http://localhost:3000',
      REDIS_URL: 'memory://test',
      CURRENT_ENCRYPTION_KEY_VERSION: 1,
      NOTIFICATION_MODE: opts.notificationMode ?? 'sandbox',
      SMTP_HOST: 'localhost',
      SMTP_PORT: 1025,
      SMTP_FROM: 'no-reply@safeher.local',
    };

    const mockConfig = {
      get: (key: string) => configMap[key],
    } as unknown as ConfigService<AppEnv, true>;

    const prisma = {
      subscription: { findFirst: jest.fn().mockResolvedValue(null) },
      trustedContact: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        update: jest.fn(),
        delete: jest.fn(),
      },
      user: {
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          emailBlindIndex: encryption.computeBlindIndex('owner@example.com'),
          phoneBlindIndex: encryption.computeBlindIndex('+251911000001'),
          preferredLocale: 'en',
        }),
      },
      contactVerification: {
        updateMany: jest.fn(),
        create: jest.fn(),
        findUnique: jest.fn(),
      },
      $transaction: jest.fn(),
      ...opts.prismaOverrides,
    } as unknown as PrismaService;

    const mailService = new MailService(mockConfig);
    const rateLimiter = new AuthRateLimitService(mockConfig);
    const auditLog = { record: jest.fn().mockResolvedValue(undefined) } as unknown as AuditLogService;

    const service = new ContactsService(
      prisma,
      encryption,
      mailService,
      rateLimiter,
      auditLog,
      mockConfig,
    );

    return { service, prisma, auditLog };
  }

  it('enforces plan contact quota and blocks adding a 6th contact on Free plan', async () => {
    const { service } = createService({
      prismaOverrides: {
        trustedContact: { count: jest.fn().mockResolvedValue(5) },
      },
    });

    await expect(
      service.createContact(
        'user-1',
        {
          name: 'Selam',
          relationship: 'Sister',
          email: 'selam@example.com',
          preferredChannel: NotificationChannel.EMAIL,
        },
        {},
      ),
    ).rejects.toThrow(ForbiddenException);
  });

  it('rejects self-contact addition and mismatched channel/endpoint pairs', async () => {
    const { service } = createService();

    await expect(
      service.createContact(
        'user-1',
        {
          name: 'Self',
          relationship: 'Self',
          email: 'Owner@Example.com',
          preferredChannel: NotificationChannel.EMAIL,
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);

    await expect(
      service.createContact(
        'user-1',
        {
          name: 'No Phone',
          relationship: 'Friend',
          email: 'friend@example.com',
          preferredChannel: NotificationChannel.SMS,
        },
        {},
      ),
    ).rejects.toThrow(BadRequestException);
  });

  it('prevents re-enabling permissions on an opted-out contact without changing destination', async () => {
    const existing = {
      id: 'contact-1',
      userId: 'user-1',
      nameEncrypted: encryption.encrypt('Meron'),
      relationship: 'Friend',
      phoneEncrypted: encryption.encrypt('+251911223344'),
      phoneBlindIndex: encryption.computeBlindIndex('+251911223344'),
      emailEncrypted: null,
      emailBlindIndex: null,
      preferredChannel: NotificationChannel.SMS,
      verificationStatus: ContactVerificationStatus.OPTED_OUT,
      canReceiveSos: false,
      canReceiveJourney: false,
      optedOut: true,
      priorityOrder: 1,
      keyVersion: 1,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const { service } = createService({
      prismaOverrides: {
        trustedContact: {
          findFirst: jest.fn().mockResolvedValueOnce(existing).mockResolvedValue(null),
        },
      },
    });

    await expect(
      service.updateContact('user-1', 'contact-1', { canReceiveSos: true }, {}),
    ).rejects.toThrow(ForbiddenException);
  });

  it('blocks sandbox consent simulation in production or live mode', async () => {
    const { service } = createService({
      nodeEnv: 'production',
      notificationMode: 'sandbox',
    });

    await expect(
      service.sandboxSimulateConsent('user-1', 'contact-1', { decision: 'ACCEPT' }, {}),
    ).rejects.toThrow(ForbiddenException);
  });
});
