import { InjectQueue } from '@nestjs/bullmq';
import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Queue } from 'bullmq';
import {
  canTransitionSosStatus,
  computeAggregateAlertStatus,
  ERROR_CODES,
  isValidCoordinates,
  PaginationMeta,
  SosAlertDetailDto,
  SosAlertStatus as SharedSosAlertStatus,
  SosAlertSummaryDto,
  AlertRecipientStatus as SharedAlertRecipientStatus,
} from '@safeher/shared';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { AppEnv } from '../../common/config/env.schema';
import { EncryptionService } from '../../common/crypto/encryption.service';
import {
  ActorType,
  AlertRecipientStatus,
  DeliveryAttemptStatus,
  NotificationCategory,
  SosAlertStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';
import {
  CancelSosDto,
  CreateSosDto,
  ListSosQueryDto,
  SandboxSosDlrDto,
} from './dto/sos.dto';
import {
  SOS_DISPATCH_JOB,
  SOS_DISPATCH_QUEUE,
  SOS_MAX_DISPATCH_ATTEMPTS,
} from './sos-dispatcher.service';
import {
  serializeSosDetail,
  serializeSosSummary,
  SOS_DETAIL_INCLUDE,
} from './sos-serializer';

@Injectable()
export class SosService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly auditLog: AuditLogService,
    private readonly notifications: NotificationsService,
    private readonly configService: ConfigService<AppEnv, true>,
    @InjectQueue(SOS_DISPATCH_QUEUE) private readonly sosQueue: Queue,
  ) {}

  async createOrReplay(
    userId: string,
    dto: CreateSosDto,
    idempotencyKeyHeader: string | undefined,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ alert: SosAlertDetailDto; isReplay: boolean }> {
    if (idempotencyKeyHeader && idempotencyKeyHeader !== dto.clientAlertUuid) {
      throw new BadRequestException({
        code: ERROR_CODES.SOS_IDEMPOTENCY_CONFLICT,
        message: 'Idempotency-Key header does not match clientAlertUuid.',
      });
    }

    const existing = await this.prisma.sosAlert.findUnique({
      where: {
        userId_clientAlertUuid: {
          userId,
          clientAlertUuid: dto.clientAlertUuid,
        },
      },
      include: SOS_DETAIL_INCLUDE,
    });

    if (existing) {
      return {
        alert: serializeSosDetail(existing, this.encryption),
        isReplay: true,
      };
    }

    const [privacySettings, contacts] = await Promise.all([
      this.prisma.privacySettings.findUnique({ where: { userId } }),
      dto.recipientIds && dto.recipientIds.length > 0
        ? this.prisma.trustedContact.findMany({
            where: {
              userId,
              id: { in: dto.recipientIds },
              canReceiveSos: true,
              optedOut: false,
              verificationStatus: 'VERIFIED',
            },
            orderBy: [{ priorityOrder: 'asc' }, { createdAt: 'asc' }],
          })
        : this.prisma.trustedContact.findMany({
            where: {
              userId,
              canReceiveSos: true,
              optedOut: false,
              verificationStatus: 'VERIFIED',
            },
            orderBy: [{ priorityOrder: 'asc' }, { createdAt: 'asc' }],
          }),
    ]);

    if (dto.recipientIds && dto.recipientIds.length > 0) {
      const ownedSet = new Set(contacts.map((c) => c.id));
      const allRequestedBelongAndEligible = dto.recipientIds.every((id) => ownedSet.has(id));
      if (!allRequestedBelongAndEligible) {
        throw new NotFoundException({
          code: ERROR_CODES.NOT_FOUND,
          message: 'One or more selected trusted contacts are unavailable or ineligible.',
        });
      }
    }

    if (contacts.length === 0) {
      throw new BadRequestException({
        code: ERROR_CODES.NO_ELIGIBLE_SOS_RECIPIENTS,
        message: 'Add at least one SOS-enabled trusted contact before triggering an alert.',
      });
    }

    const canAttachLocation = Boolean(privacySettings?.allowLocationInSos);
    let locationEncrypted: string | null = null;
    let accuracyMeters: number | null = null;

    if (
      canAttachLocation &&
      dto.latitude !== undefined &&
      dto.longitude !== undefined &&
      isValidCoordinates(dto.latitude, dto.longitude)
    ) {
      locationEncrypted = this.encryption.encrypt(
        JSON.stringify({ latitude: dto.latitude, longitude: dto.longitude }),
      );
      accuracyMeters = dto.accuracyMeters ?? null;
    }

    const keyVersion = this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true });
    const initialStatus = dto.armOnly ? SosAlertStatus.ARMED : SosAlertStatus.QUEUED;
    const initialRecipientStatus = dto.armOnly
      ? AlertRecipientStatus.PENDING
      : AlertRecipientStatus.QUEUED;

    const created = await this.prisma.$transaction(async (tx) => {
      const alert = await tx.sosAlert.create({
        data: {
          userId,
          clientAlertUuid: dto.clientAlertUuid,
          source: dto.source,
          currentStatus: initialStatus,
          triggerMode: dto.triggerMode,
          locationEncrypted,
          accuracyMeters,
          userNoteEncrypted: dto.note?.trim()
            ? this.encryption.encrypt(dto.note.trim())
            : null,
          keyVersion,
        },
      });

      if (dto.armOnly) {
        await tx.sosStateEvent.create({
          data: {
            alertId: alert.id,
            fromStatus: null,
            toStatus: SosAlertStatus.ARMED,
            reason: 'Alert armed in accidental-tap grace window',
          },
        });
      } else {
        await tx.sosStateEvent.createMany({
          data: [
            {
              alertId: alert.id,
              fromStatus: null,
              toStatus: SosAlertStatus.CREATED,
              reason: 'SOS alert accepted by API server',
            },
            {
              alertId: alert.id,
              fromStatus: SosAlertStatus.CREATED,
              toStatus: SosAlertStatus.QUEUED,
              reason: 'Recipient snapshot created and queued for background dispatch',
            },
          ],
        });
      }

      await tx.alertRecipient.createMany({
        data: contacts.map((contact) => {
          const name = this.encryption.decrypt(contact.nameEncrypted);
          return {
            alertId: alert.id,
            trustedContactId: contact.id,
            recipientLabelSnapshot: `${name} (${contact.relationship})`,
            channel: contact.preferredChannel,
            deliveryStatus: initialRecipientStatus,
          };
        }),
      });

      return tx.sosAlert.findUniqueOrThrow({
        where: { id: alert.id },
        include: SOS_DETAIL_INCLUDE,
      });
    });

    if (!dto.armOnly) {
      await this.enqueueDispatchJob(created.id);
      await this.notifications.createInAppNotification({
        userId,
        category: NotificationCategory.SOS,
        titleKey: 'sos.queued.title',
        bodyKey: 'sos.queued.body',
        templateParams: { alertId: created.id },
      });
    }

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: dto.armOnly ? 'SOS_ALERT_ARMED' : 'SOS_ALERT_QUEUED',
      targetType: 'SOS_ALERT',
      targetId: created.id,
      metadata: {
        source: dto.source,
        recipientCount: contacts.length,
        locationAttached: Boolean(locationEncrypted),
      },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return {
      alert: serializeSosDetail(created, this.encryption),
      isReplay: false,
    };
  }

  async confirmArmed(
    userId: string,
    alertId: string,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<SosAlertDetailDto> {
    const existing = await this.prisma.sosAlert.findFirst({
      where: { id: alertId, userId },
    });
    if (!existing) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'SOS alert not found.' });
    }

    if (existing.currentStatus !== SosAlertStatus.ARMED) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Only ARMED alerts can be confirmed (current status: ${existing.currentStatus}).`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.sosAlert.update({
        where: { id: alertId },
        data: { currentStatus: SosAlertStatus.QUEUED },
      });
      await tx.alertRecipient.updateMany({
        where: { alertId, deliveryStatus: AlertRecipientStatus.PENDING },
        data: { deliveryStatus: AlertRecipientStatus.QUEUED },
      });
      await tx.sosStateEvent.createMany({
        data: [
          {
            alertId,
            fromStatus: SosAlertStatus.ARMED,
            toStatus: SosAlertStatus.CREATED,
            reason: 'User confirmed armed alert',
          },
          {
            alertId,
            fromStatus: SosAlertStatus.CREATED,
            toStatus: SosAlertStatus.QUEUED,
            reason: 'Alert queued for recipient dispatch',
          },
        ],
      });

      return tx.sosAlert.findUniqueOrThrow({
        where: { id: alertId },
        include: SOS_DETAIL_INCLUDE,
      });
    });

    await this.enqueueDispatchJob(alertId);

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'SOS_ALERT_CONFIRMED',
      targetType: 'SOS_ALERT',
      targetId: alertId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return serializeSosDetail(updated, this.encryption);
  }

  async cancelAlert(
    userId: string,
    alertId: string,
    dto: CancelSosDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<SosAlertDetailDto> {
    const existing = await this.prisma.sosAlert.findFirst({
      where: { id: alertId, userId },
      include: {
        user: {
          select: {
            preferredLocale: true,
            profile: { select: { displayNameEncrypted: true } },
          },
        },
        recipients: { include: { trustedContact: true } },
      },
    });

    if (!existing) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'SOS alert not found.' });
    }

    if (
      !canTransitionSosStatus(
        existing.currentStatus as unknown as SharedSosAlertStatus,
        SharedSosAlertStatus.CANCELLED,
      )
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Cannot cancel alert from status ${existing.currentStatus}.`,
      });
    }

    const job = await this.sosQueue.getJob(`alert_${alertId}`);
    if (job) {
      try {
        await job.remove();
      } catch {
        // Job may already be active; worker also checks CANCELLED state
      }
    }

    const wasAlreadySubmitted =
      existing.currentStatus === SosAlertStatus.SUBMITTED ||
      existing.currentStatus === SosAlertStatus.PROVIDER_ACCEPTED;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.sosAlert.update({
        where: { id: alertId },
        data: {
          currentStatus: SosAlertStatus.CANCELLED,
          cancelledAt: new Date(),
        },
      });
      await tx.sosStateEvent.create({
        data: {
          alertId,
          fromStatus: existing.currentStatus,
          toStatus: SosAlertStatus.CANCELLED,
          reason: dto.reason?.trim() || 'Cancelled by user (accidental activation / marked safe)',
        },
      });
      return tx.sosAlert.findUniqueOrThrow({
        where: { id: alertId },
        include: SOS_DETAIL_INCLUDE,
      });
    });

    // If external messages were already sent/accepted, send an honest false-alarm/safe follow-up notice
    if (wasAlreadySubmitted) {
      const senderName = existing.user.profile?.displayNameEncrypted
        ? this.encryption.decrypt(existing.user.profile.displayNameEncrypted)
        : 'A SafeHer user';

      for (const rec of existing.recipients) {
        if (
          (rec.deliveryStatus === AlertRecipientStatus.SUBMITTED ||
            rec.deliveryStatus === AlertRecipientStatus.PROVIDER_ACCEPTED ||
            rec.deliveryStatus === AlertRecipientStatus.DELIVERED) &&
          rec.trustedContact &&
          !rec.trustedContact.optedOut
        ) {
          const dest =
            rec.channel === 'EMAIL'
              ? rec.trustedContact.emailEncrypted
                ? this.encryption.decrypt(rec.trustedContact.emailEncrypted)
                : null
              : rec.trustedContact.phoneEncrypted
                ? this.encryption.decrypt(rec.trustedContact.phoneEncrypted)
                : null;
          if (!dest) continue;

          const contactName = this.encryption.decrypt(rec.trustedContact.nameEncrypted);
          await this.notifications.dispatchExternalChannel(rec.channel, {
            recipientName: contactName,
            destination: dest,
            locale: existing.user.preferredLocale,
            subject: `SafeHer Update: ${senderName} marked safe`,
            messageText: `Hello ${contactName}, ${senderName} cancelled the earlier SafeHer alert and marked themselves safe.`,
            neutralPreviewOnly: true,
            category: 'SOS',
            alertId,
            recipientId: rec.id,
          });
        }
      }
    }

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'SOS_ALERT_CANCELLED',
      targetType: 'SOS_ALERT',
      targetId: alertId,
      metadata: { fromStatus: existing.currentStatus, falseAlarmNoticeSent: wasAlreadySubmitted },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return serializeSosDetail(updated, this.encryption);
  }

  async resolveAlert(
    userId: string,
    alertId: string,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<SosAlertDetailDto> {
    const existing = await this.prisma.sosAlert.findFirst({
      where: { id: alertId, userId },
    });
    if (!existing) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'SOS alert not found.' });
    }

    if (
      !canTransitionSosStatus(
        existing.currentStatus as unknown as SharedSosAlertStatus,
        SharedSosAlertStatus.RESOLVED,
      )
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Cannot resolve alert from status ${existing.currentStatus}.`,
      });
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.sosAlert.update({
        where: { id: alertId },
        data: {
          currentStatus: SosAlertStatus.RESOLVED,
          resolvedAt: new Date(),
        },
      });
      await tx.sosStateEvent.create({
        data: {
          alertId,
          fromStatus: existing.currentStatus,
          toStatus: SosAlertStatus.RESOLVED,
          reason: 'User marked incident resolved',
        },
      });
      return tx.sosAlert.findUniqueOrThrow({
        where: { id: alertId },
        include: SOS_DETAIL_INCLUDE,
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'SOS_ALERT_RESOLVED',
      targetType: 'SOS_ALERT',
      targetId: alertId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return serializeSosDetail(updated, this.encryption);
  }

  async listAlerts(
    userId: string,
    query: ListSosQueryDto,
  ): Promise<{ items: SosAlertSummaryDto[]; meta: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const [total, rows] = await Promise.all([
      this.prisma.sosAlert.count({ where: { userId } }),
      this.prisma.sosAlert.findMany({
        where: { userId },
        orderBy: { triggeredAt: 'desc' },
        skip,
        take: limit,
        include: {
          _count: { select: { recipients: true } },
        },
      }),
    ]);

    return {
      items: rows.map((row) => serializeSosSummary(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async getAlertDetail(userId: string, alertId: string): Promise<SosAlertDetailDto> {
    const row = await this.prisma.sosAlert.findFirst({
      where: { id: alertId, userId },
      include: SOS_DETAIL_INCLUDE,
    });

    if (!row) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'SOS alert not found.' });
    }

    return serializeSosDetail(row, this.encryption);
  }

  /**
   * Non-production sandbox helper to simulate carrier Delivery Receipt (DLR) webhooks
   * transitioning a PROVIDER_ACCEPTED recipient to DELIVERED or FAILED.
   */
  async sandboxApplyDlr(
    userId: string,
    alertId: string,
    dto: SandboxSosDlrDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<SosAlertDetailDto> {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    const mode = this.configService.get('NOTIFICATION_MODE', { infer: true });
    if (nodeEnv === 'production' || mode !== 'sandbox') {
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Sandbox DLR simulation is disabled in this environment.',
      });
    }

    const alert = await this.prisma.sosAlert.findFirst({
      where: { id: alertId, userId },
      include: { recipients: true },
    });
    if (!alert) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'SOS alert not found.' });
    }

    const recipient = alert.recipients.find((r) => r.id === dto.recipientId);
    if (!recipient) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Alert recipient not found.',
      });
    }

    if (recipient.deliveryStatus !== AlertRecipientStatus.PROVIDER_ACCEPTED) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_STATE_TRANSITION,
        message: `Recipient must be in PROVIDER_ACCEPTED state to apply DLR (current: ${recipient.deliveryStatus}).`,
      });
    }

    const now = new Date();
    const nextRecStatus =
      dto.outcome === 'DELIVERED'
        ? AlertRecipientStatus.DELIVERED
        : AlertRecipientStatus.FAILED;

    const updatedRecipientStatuses = alert.recipients.map((r) =>
      r.id === recipient.id
        ? (nextRecStatus as unknown as SharedAlertRecipientStatus)
        : (r.deliveryStatus as unknown as SharedAlertRecipientStatus),
    );
    const nextAlertStatus = computeAggregateAlertStatus(
      updatedRecipientStatuses,
    ) as unknown as SosAlertStatus;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.alertDeliveryAttempt.create({
        data: {
          alertRecipientId: recipient.id,
          attemptNumber: recipient.attemptCount + 1,
          providerName: 'sandbox-dlr-webhook',
          status:
            dto.outcome === 'DELIVERED'
              ? DeliveryAttemptStatus.DELIVERED
              : DeliveryAttemptStatus.FAILED,
          failureCode: dto.outcome === 'FAILED' ? dto.failureCode ?? 'DLR_FAILED' : null,
          failureReason:
            dto.outcome === 'FAILED'
              ? dto.failureReason ?? 'Sandbox carrier DLR reported delivery failure.'
              : null,
          attemptedAt: now,
          providerAckAt: now,
        },
      });

      await tx.alertRecipient.update({
        where: { id: recipient.id },
        data: {
          deliveryStatus: nextRecStatus,
          ...(dto.outcome === 'DELIVERED' ? { deliveredAt: now } : {}),
        },
      });

      if (nextAlertStatus !== alert.currentStatus) {
        await tx.sosAlert.update({
          where: { id: alert.id },
          data: { currentStatus: nextAlertStatus },
        });
        await tx.sosStateEvent.create({
          data: {
            alertId: alert.id,
            fromStatus: alert.currentStatus,
            toStatus: nextAlertStatus,
            reason: `Sandbox DLR callback updated recipient to ${nextRecStatus}`,
          },
        });
      }

      return tx.sosAlert.findUniqueOrThrow({
        where: { id: alert.id },
        include: SOS_DETAIL_INCLUDE,
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'SOS_SANDBOX_DLR_APPLIED',
      targetType: 'SOS_ALERT',
      targetId: alertId,
      metadata: { outcome: dto.outcome, nextAlertStatus },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return serializeSosDetail(updated, this.encryption);
  }

  private async enqueueDispatchJob(alertId: string): Promise<void> {
    const isTest = this.configService.get('NODE_ENV', { infer: true }) === 'test';
    await this.sosQueue.add(
      SOS_DISPATCH_JOB,
      { alertId },
      {
        jobId: `alert_${alertId}`,
        attempts: SOS_MAX_DISPATCH_ATTEMPTS,
        backoff: {
          type: 'exponential',
          delay: isTest ? 50 : 3000,
        },
        removeOnComplete: 500,
        removeOnFail: 500,
      },
    );
  }
}
