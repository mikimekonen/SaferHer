import { Injectable, Logger } from '@nestjs/common';
import {
  AlertRecipientStatus as SharedAlertRecipientStatus,
  canTransitionSosStatus,
  computeAggregateAlertStatus,
  SosAlertStatus as SharedSosAlertStatus,
} from '@safeher/shared';
import { EncryptionService } from '../../common/crypto/encryption.service';
import {
  AlertRecipientStatus,
  DeliveryAttemptStatus,
  Locale,
  NotificationCategory,
  NotificationChannel,
  SosAlertStatus,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

export const SOS_DISPATCH_QUEUE = 'sos-dispatch';
export const SOS_DISPATCH_JOB = 'dispatch-alert';
export const SOS_MAX_DISPATCH_ATTEMPTS = 3;

export class RetryableSosDispatchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RetryableSosDispatchError';
  }
}

@Injectable()
export class SosDispatcherService {
  private readonly logger = new Logger(SosDispatcherService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly notifications: NotificationsService,
  ) {}

  async processAlertDispatch(
    alertId: string,
    opts: { isFinalAttempt: boolean },
  ): Promise<{ finalStatus: SosAlertStatus }> {
    const alert = await this.prisma.sosAlert.findUnique({
      where: { id: alertId },
      include: {
        user: {
          select: {
            id: true,
            preferredLocale: true,
            profile: { select: { displayNameEncrypted: true } },
            privacySettings: { select: { discreetModeEnabled: true } },
            notificationPreferences: {
              where: { category: NotificationCategory.SOS },
              take: 1,
            },
          },
        },
        recipients: {
          orderBy: { createdAt: 'asc' },
          include: { trustedContact: true },
        },
      },
    });

    if (!alert) {
      this.logger.warn(`Skipping dispatch for missing SOS alertId=${alertId}`);
      return { finalStatus: SosAlertStatus.FAILED };
    }

    if (
      alert.currentStatus === SosAlertStatus.CANCELLED ||
      alert.currentStatus === SosAlertStatus.RESOLVED
    ) {
      return { finalStatus: alert.currentStatus };
    }

    // Move QUEUED -> DISPATCHING on first worker pickup
    if (alert.currentStatus === SosAlertStatus.QUEUED) {
      await this.prisma.$transaction(async (tx) => {
        await tx.sosAlert.update({
          where: { id: alert.id },
          data: { currentStatus: SosAlertStatus.DISPATCHING },
        });
        await tx.sosStateEvent.create({
          data: {
            alertId: alert.id,
            fromStatus: SosAlertStatus.QUEUED,
            toStatus: SosAlertStatus.DISPATCHING,
            reason: 'Worker picked up SOS alert for recipient delivery',
          },
        });
      });
    }

    const senderName = alert.user.profile?.displayNameEncrypted
      ? this.encryption.decrypt(alert.user.profile.displayNameEncrypted)
      : 'A SafeHer user';
    const neutralPreviewOnly =
      alert.user.notificationPreferences[0]?.neutralPreviewOnly ??
      alert.user.privacySettings?.discreetModeEnabled ??
      true;

    let locationLine = 'Location was not attached.';
    if (alert.locationEncrypted && !neutralPreviewOnly) {
      const coords = JSON.parse(this.encryption.decrypt(alert.locationEncrypted)) as {
        latitude: number;
        longitude: number;
      };
      locationLine = `Shared coordinates: ${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
    } else if (alert.locationEncrypted && neutralPreviewOnly) {
      locationLine = 'Location attached securely inside SafeHer.';
    }

    const updatedStatuses: SharedAlertRecipientStatus[] = [];
    let shouldRetry = false;

    for (const recipient of alert.recipients) {
      if (
        recipient.deliveryStatus === AlertRecipientStatus.DELIVERED ||
        recipient.deliveryStatus === AlertRecipientStatus.PROVIDER_ACCEPTED ||
        recipient.deliveryStatus === AlertRecipientStatus.FAILED ||
        recipient.deliveryStatus === AlertRecipientStatus.OPTED_OUT
      ) {
        updatedStatuses.push(recipient.deliveryStatus as unknown as SharedAlertRecipientStatus);
        continue;
      }

      const contact = recipient.trustedContact;
      const attemptNumber = recipient.attemptCount + 1;
      const now = new Date();

      if (!contact) {
        await this.recordPermanentRecipientFailure(
          recipient.id,
          attemptNumber,
          AlertRecipientStatus.FAILED,
          'CONTACT_DELETED',
          'Trusted contact was removed before dispatch.',
        );
        updatedStatuses.push(SharedAlertRecipientStatus.FAILED);
        continue;
      }

      if (contact.optedOut || !contact.canReceiveSos) {
        const nextRecStatus = contact.optedOut
          ? AlertRecipientStatus.OPTED_OUT
          : AlertRecipientStatus.FAILED;
        await this.recordPermanentRecipientFailure(
          recipient.id,
          attemptNumber,
          nextRecStatus,
          contact.optedOut ? 'CONTACT_OPTED_OUT' : 'SOS_PERMISSION_DISABLED',
          contact.optedOut
            ? 'Trusted contact opted out of receiving alerts.'
            : 'SOS permission was disabled for this contact.',
        );
        updatedStatuses.push(nextRecStatus as unknown as SharedAlertRecipientStatus);
        continue;
      }

      if (contact.verificationStatus !== 'VERIFIED') {
        await this.recordPermanentRecipientFailure(
          recipient.id,
          attemptNumber,
          AlertRecipientStatus.FAILED,
          'CONTACT_NOT_VERIFIED',
          'Trusted contact has not confirmed opt-in consent yet.',
        );
        updatedStatuses.push(SharedAlertRecipientStatus.FAILED);
        continue;
      }

      const destination =
        recipient.channel === NotificationChannel.EMAIL
          ? contact.emailEncrypted
            ? this.encryption.decrypt(contact.emailEncrypted)
            : null
          : contact.phoneEncrypted
            ? this.encryption.decrypt(contact.phoneEncrypted)
            : null;

      if (!destination) {
        await this.recordPermanentRecipientFailure(
          recipient.id,
          attemptNumber,
          AlertRecipientStatus.FAILED,
          'MISSING_DESTINATION',
          `No ${recipient.channel} destination stored for contact.`,
        );
        updatedStatuses.push(SharedAlertRecipientStatus.FAILED);
        continue;
      }

      const contactName = this.encryption.decrypt(contact.nameEncrypted);
      const messageText = this.buildSosMessageText({
        locale: alert.user.preferredLocale,
        contactName,
        senderName,
        locationLine,
        neutralPreviewOnly,
      });

      const result = await this.notifications.dispatchExternalChannel(recipient.channel, {
        recipientName: contactName,
        destination,
        locale: alert.user.preferredLocale,
        subject: `SafeHer SOS Coordination Notice from ${senderName}`,
        messageText,
        neutralPreviewOnly,
        category: 'SOS',
        alertId: alert.id,
        recipientId: recipient.id,
      });

      if (result.status === 'DELIVERED') {
        await this.prisma.$transaction(async (tx) => {
          await tx.alertDeliveryAttempt.create({
            data: {
              alertRecipientId: recipient.id,
              attemptNumber,
              providerName: result.providerName,
              providerMessageId: result.providerMessageId,
              status: DeliveryAttemptStatus.DELIVERED,
              attemptedAt: now,
              providerAckAt: result.providerAckAt ?? now,
            },
          });
          await tx.alertRecipient.update({
            where: { id: recipient.id },
            data: {
              deliveryStatus: AlertRecipientStatus.DELIVERED,
              attemptCount: attemptNumber,
              lastAttemptAt: now,
              deliveredAt: now,
            },
          });
        });
        updatedStatuses.push(SharedAlertRecipientStatus.DELIVERED);
      } else if (result.status === 'PROVIDER_ACCEPTED') {
        await this.prisma.$transaction(async (tx) => {
          await tx.alertDeliveryAttempt.create({
            data: {
              alertRecipientId: recipient.id,
              attemptNumber,
              providerName: result.providerName,
              providerMessageId: result.providerMessageId,
              status: DeliveryAttemptStatus.PROVIDER_ACCEPTED,
              attemptedAt: now,
              providerAckAt: result.providerAckAt ?? now,
            },
          });
          await tx.alertRecipient.update({
            where: { id: recipient.id },
            data: {
              deliveryStatus: AlertRecipientStatus.PROVIDER_ACCEPTED,
              attemptCount: attemptNumber,
              lastAttemptAt: now,
            },
          });
        });
        updatedStatuses.push(SharedAlertRecipientStatus.PROVIDER_ACCEPTED);
      } else {
        const willRetry = result.retryable && !opts.isFinalAttempt;
        const recipientStatus = willRetry
          ? AlertRecipientStatus.SUBMITTED
          : AlertRecipientStatus.FAILED;

        if (willRetry) {
          shouldRetry = true;
        }

        await this.prisma.$transaction(async (tx) => {
          await tx.alertDeliveryAttempt.create({
            data: {
              alertRecipientId: recipient.id,
              attemptNumber,
              providerName: result.providerName,
              providerMessageId: result.providerMessageId,
              status: DeliveryAttemptStatus.FAILED,
              failureCode: result.failureCode ?? 'DISPATCH_FAILED',
              failureReason: result.failureReason ?? 'Provider delivery attempt failed.',
              attemptedAt: now,
            },
          });
          await tx.alertRecipient.update({
            where: { id: recipient.id },
            data: {
              deliveryStatus: recipientStatus,
              attemptCount: attemptNumber,
              lastAttemptAt: now,
            },
          });
        });
        updatedStatuses.push(recipientStatus as unknown as SharedAlertRecipientStatus);
      }
    }

    const refreshed = await this.prisma.sosAlert.findUniqueOrThrow({
      where: { id: alert.id },
      select: { currentStatus: true },
    });

    const computedNext = computeAggregateAlertStatus(updatedStatuses) as unknown as SosAlertStatus;
    const fromStatus = refreshed.currentStatus;

    if (
      fromStatus !== computedNext &&
      canTransitionSosStatus(
        fromStatus as unknown as SharedSosAlertStatus,
        computedNext as unknown as SharedSosAlertStatus,
      )
    ) {
      await this.prisma.$transaction(async (tx) => {
        await tx.sosAlert.update({
          where: { id: alert.id },
          data: { currentStatus: computedNext },
        });
        await tx.sosStateEvent.create({
          data: {
            alertId: alert.id,
            fromStatus,
            toStatus: computedNext,
            reason: shouldRetry
              ? 'One or more recipients failed transiently and are scheduled for retry'
              : `Recipient delivery settled with aggregate status ${computedNext}`,
          },
        });
      });
    }

    if (shouldRetry) {
      throw new RetryableSosDispatchError(
        `Transient SOS dispatch failure for alert ${alert.id}; scheduling BullMQ retry.`,
      );
    }

    await this.notifications.createInAppNotification({
      userId: alert.user.id,
      category: NotificationCategory.SOS,
      titleKey: `sos.outcome.${computedNext}.title`,
      bodyKey: `sos.outcome.${computedNext}.body`,
      templateParams: { alertId: alert.id, status: computedNext },
    });

    return { finalStatus: computedNext };
  }

  private async recordPermanentRecipientFailure(
    recipientId: string,
    attemptNumber: number,
    nextStatus: AlertRecipientStatus,
    failureCode: string,
    failureReason: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      await tx.alertDeliveryAttempt.create({
        data: {
          alertRecipientId: recipientId,
          attemptNumber,
          providerName: 'safeher-policy-gate',
          status: DeliveryAttemptStatus.FAILED,
          failureCode,
          failureReason,
          attemptedAt: now,
        },
      });
      await tx.alertRecipient.update({
        where: { id: recipientId },
        data: {
          deliveryStatus: nextStatus,
          attemptCount: attemptNumber,
          lastAttemptAt: now,
        },
      });
    });
  }

  private buildSosMessageText(params: {
    locale: Locale;
    contactName: string;
    senderName: string;
    locationLine: string;
    neutralPreviewOnly: boolean;
  }): string {
    if (params.neutralPreviewOnly) {
      return `Hello ${params.contactName}, ${params.senderName} requested a safety check-in via SafeHer Ethiopia. Open your SafeHer contact notice to review details.`;
    }
    if (params.locale === 'am') {
      return `ሰላም ${params.contactName}፣ ${params.senderName} በSafeHer ኢትዮጵያ የአስቸኳይ SOS ማንቂያ ልከዋል። እባክዎ ደህንነታቸውን ያረጋግጡ። ${params.locationLine}`;
    }
    if (params.locale === 'om') {
      return `Akkam ${params.contactName}, ${params.senderName} SafeHer Itoophiyaa irraa akeekkachiisa SOS ergeera. Maaloo nageenya isaanii mirkaneeffadhaa. ${params.locationLine}`;
    }
    return `Hello ${params.contactName}, ${params.senderName} triggered a SafeHer Ethiopia SOS alert and needs immediate check-in support. ${params.locationLine}`;
  }
}
