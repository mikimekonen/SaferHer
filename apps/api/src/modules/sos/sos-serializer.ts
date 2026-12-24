import {
  AlertRecipientStatus as SharedAlertRecipientStatus,
  DeliveryAttemptStatus as SharedDeliveryAttemptStatus,
  NotificationChannel as SharedNotificationChannel,
  SosAlertDetailDto,
  SosAlertStatus as SharedSosAlertStatus,
  SosAlertSummaryDto,
  SosSource as SharedSosSource,
  SosTriggerMode as SharedSosTriggerMode,
} from '@safeher/shared';
import { EncryptionService } from '../../common/crypto/encryption.service';
import {
  AlertDeliveryAttempt,
  AlertRecipient,
  SosAlert,
  SosStateEvent,
} from '../../generated/prisma/client';

export type SosAlertFullRecord = SosAlert & {
  recipients: Array<
    AlertRecipient & {
      deliveryAttempts: AlertDeliveryAttempt[];
    }
  >;
  stateEvents: SosStateEvent[];
};

export function serializeSosSummary(
  row: SosAlert & { _count?: { recipients: number }; recipients?: AlertRecipient[] },
): SosAlertSummaryDto {
  const recipientCount = row._count?.recipients ?? row.recipients?.length ?? 0;
  return {
    id: row.id,
    clientAlertUuid: row.clientAlertUuid,
    journeyId: row.journeyId,
    source: row.source as unknown as SharedSosSource,
    currentStatus: row.currentStatus as unknown as SharedSosAlertStatus,
    triggerMode: row.triggerMode as unknown as SharedSosTriggerMode,
    locationAttached: Boolean(row.locationEncrypted),
    accuracyMeters: row.accuracyMeters,
    triggeredAt: row.triggeredAt.toISOString(),
    cancelledAt: row.cancelledAt ? row.cancelledAt.toISOString() : null,
    resolvedAt: row.resolvedAt ? row.resolvedAt.toISOString() : null,
    recipientCount,
  };
}

export function serializeSosDetail(
  row: SosAlertFullRecord,
  encryption: EncryptionService,
): SosAlertDetailDto {
  let location: { latitude: number; longitude: number } | null = null;
  if (row.locationEncrypted) {
    const raw = encryption.decrypt(row.locationEncrypted);
    const parsed = JSON.parse(raw) as { latitude?: number; longitude?: number };
    if (typeof parsed.latitude === 'number' && typeof parsed.longitude === 'number') {
      location = { latitude: parsed.latitude, longitude: parsed.longitude };
    }
  }

  return {
    ...serializeSosSummary(row),
    location,
    note: row.userNoteEncrypted ? encryption.decrypt(row.userNoteEncrypted) : null,
    recipients: row.recipients.map((rec) => ({
      id: rec.id,
      trustedContactId: rec.trustedContactId,
      recipientLabelSnapshot: rec.recipientLabelSnapshot,
      channel: rec.channel as unknown as SharedNotificationChannel,
      deliveryStatus: rec.deliveryStatus as unknown as SharedAlertRecipientStatus,
      attemptCount: rec.attemptCount,
      lastAttemptAt: rec.lastAttemptAt ? rec.lastAttemptAt.toISOString() : null,
      deliveredAt: rec.deliveredAt ? rec.deliveredAt.toISOString() : null,
      deliveryAttempts: rec.deliveryAttempts.map((att) => ({
        id: att.id,
        attemptNumber: att.attemptNumber,
        providerName: att.providerName,
        providerMessageId: att.providerMessageId,
        status: att.status as unknown as SharedDeliveryAttemptStatus,
        failureCode: att.failureCode,
        failureReason: att.failureReason,
        attemptedAt: att.attemptedAt.toISOString(),
        providerAckAt: att.providerAckAt ? att.providerAckAt.toISOString() : null,
      })),
    })),
    stateEvents: row.stateEvents.map((ev) => ({
      id: ev.id,
      fromStatus: ev.fromStatus ? (ev.fromStatus as unknown as SharedSosAlertStatus) : null,
      toStatus: ev.toStatus as unknown as SharedSosAlertStatus,
      reason: ev.reason,
      metadata: (ev.metadata as Record<string, unknown> | null) ?? null,
      createdAt: ev.createdAt.toISOString(),
    })),
  };
}

export const SOS_DETAIL_INCLUDE = {
  recipients: {
    orderBy: { createdAt: 'asc' as const },
    include: {
      deliveryAttempts: {
        orderBy: { attemptNumber: 'asc' as const },
      },
    },
  },
  stateEvents: {
    orderBy: { createdAt: 'asc' as const },
  },
} as const;
