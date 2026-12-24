import { ConfigService } from '@nestjs/config';
import { randomBytes } from 'crypto';
import { AppEnv } from '../../src/common/config/env.schema';
import { EncryptionService } from '../../src/common/crypto/encryption.service';
import { MailService } from '../../src/common/mail/mail.service';
import {
  AlertRecipientStatus,
  ContactVerificationStatus,
  NotificationChannel,
  SosAlertStatus,
} from '../../src/generated/prisma/client';
import { SandboxEmailNotificationAdapter } from '../../src/modules/notifications/adapters/sandbox-email.adapter';
import { SandboxSmsNotificationAdapter } from '../../src/modules/notifications/adapters/sandbox-sms.adapter';
import { NotificationsService } from '../../src/modules/notifications/notifications.service';
import {
  RetryableSosDispatchError,
  SosDispatcherService,
} from '../../src/modules/sos/sos-dispatcher.service';
import { PrismaService } from '../../src/prisma/prisma.service';

describe('SosDispatcherService & Notification Adapters (Unit)', () => {
  const encryption = new EncryptionService({
    activeVersion: 1,
    encryptionKeys: { 1: randomBytes(32) },
    blindIndexHmacKey: randomBytes(32),
  });

  const configMap: Record<string, unknown> = {
    NODE_ENV: 'test',
    APP_BASE_URL: 'http://localhost:3000',
    NOTIFICATION_MODE: 'sandbox',
    SMTP_HOST: 'localhost',
    SMTP_PORT: 1025,
    SMTP_FROM: 'no-reply@safeher.local',
  };
  const mockConfig = {
    get: (key: string) => configMap[key],
  } as unknown as ConfigService<AppEnv, true>;

  it('never marks Sandbox SMS as DELIVERED — keeps status at PROVIDER_ACCEPTED', async () => {
    const smsAdapter = new SandboxSmsNotificationAdapter(mockConfig);
    const result = await smsAdapter.dispatch({
      recipientName: 'Selam',
      destination: '+251911223344',
      locale: 'en',
      subject: 'SOS',
      messageText: 'Help needed',
      neutralPreviewOnly: true,
      category: 'SOS',
      alertId: 'alert-1',
    });

    expect(result.status).toBe('PROVIDER_ACCEPTED');
    expect(result.providerMessageId).toMatch(/^sms_sbx_/);
  });

  it('returns deterministic failure codes for sandbox timeout and carrier rejection', async () => {
    const smsAdapter = new SandboxSmsNotificationAdapter(mockConfig);

    const timeoutRes = await smsAdapter.dispatch({
      recipientName: 'Test Timeout',
      destination: '+251900000001',
      locale: 'en',
      subject: 'SOS',
      messageText: 'Help',
      neutralPreviewOnly: true,
      category: 'SOS',
    });
    expect(timeoutRes.status).toBe('FAILED');
    expect(timeoutRes.retryable).toBe(true);
    expect(timeoutRes.failureCode).toBe('PROVIDER_TIMEOUT');

    const rejectedRes = await smsAdapter.dispatch({
      recipientName: 'Test Rejected',
      destination: '+251900000002',
      locale: 'en',
      subject: 'SOS',
      messageText: 'Help',
      neutralPreviewOnly: true,
      category: 'SOS',
    });
    expect(rejectedRes.status).toBe('FAILED');
    expect(rejectedRes.retryable).toBe(false);
    expect(rejectedRes.failureCode).toBe('RECIPIENT_REJECTED');
  });

  it('records CONTACT_NOT_VERIFIED failure and triggers retryable error on transient timeout', async () => {
    const attemptCreates: Array<Record<string, unknown>> = [];
    const recipientUpdates: Array<Record<string, unknown>> = [];
    const alertUpdates: Array<Record<string, unknown>> = [];

    const prisma = {
      sosAlert: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'alert-1',
          currentStatus: SosAlertStatus.QUEUED,
          locationEncrypted: null,
          user: {
            id: 'user-1',
            preferredLocale: 'en',
            profile: { displayNameEncrypted: encryption.encrypt('Hanna') },
            privacySettings: { discreetModeEnabled: true },
            notificationPreferences: [],
          },
          recipients: [
            {
              id: 'rec-unverified',
              channel: NotificationChannel.EMAIL,
              deliveryStatus: AlertRecipientStatus.QUEUED,
              attemptCount: 0,
              trustedContact: {
                id: 'tc-1',
                nameEncrypted: encryption.encrypt('Unverified Contact'),
                emailEncrypted: encryption.encrypt('pending@example.com'),
                phoneEncrypted: null,
                verificationStatus: ContactVerificationStatus.PENDING_VERIFICATION,
                canReceiveSos: true,
                optedOut: false,
              },
            },
            {
              id: 'rec-timeout',
              channel: NotificationChannel.SMS,
              deliveryStatus: AlertRecipientStatus.QUEUED,
              attemptCount: 0,
              trustedContact: {
                id: 'tc-2',
                nameEncrypted: encryption.encrypt('Timeout SMS'),
                emailEncrypted: null,
                phoneEncrypted: encryption.encrypt('+251900000001'),
                verificationStatus: ContactVerificationStatus.VERIFIED,
                canReceiveSos: true,
                optedOut: false,
              },
            },
          ],
        }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({ currentStatus: SosAlertStatus.DISPATCHING }),
        update: jest.fn().mockImplementation((args) => {
          alertUpdates.push(args.data);
          return Promise.resolve({});
        }),
      },
      sosStateEvent: { create: jest.fn().mockResolvedValue({}) },
      alertDeliveryAttempt: {
        create: jest.fn().mockImplementation((args) => {
          attemptCreates.push(args.data);
          return Promise.resolve({});
        }),
      },
      alertRecipient: {
        update: jest.fn().mockImplementation((args) => {
          recipientUpdates.push(args.data);
          return Promise.resolve({});
        }),
      },
      notificationPreference: { findUnique: jest.fn().mockResolvedValue(null) },
      notification: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn().mockImplementation((fn: (tx: unknown) => Promise<unknown>) => fn(prisma)),
    } as unknown as PrismaService;

    const mailService = new MailService(mockConfig);
    const emailAdapter = new SandboxEmailNotificationAdapter(mailService, mockConfig);
    const smsAdapter = new SandboxSmsNotificationAdapter(mockConfig);
    const notifications = new NotificationsService(prisma, emailAdapter, smsAdapter);
    const dispatcher = new SosDispatcherService(prisma, encryption, notifications);

    await expect(
      dispatcher.processAlertDispatch('alert-1', { isFinalAttempt: false }),
    ).rejects.toThrow(RetryableSosDispatchError);

    expect(attemptCreates.some((a) => a.failureCode === 'CONTACT_NOT_VERIFIED')).toBe(true);
    expect(attemptCreates.some((a) => a.failureCode === 'PROVIDER_TIMEOUT')).toBe(true);
    expect(alertUpdates.some((u) => u.currentStatus === SosAlertStatus.SUBMITTED)).toBe(true);
  });
});
