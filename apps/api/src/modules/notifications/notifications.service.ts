import { Injectable, NotFoundException } from '@nestjs/common';
import {
  ERROR_CODES,
  NotificationCategory as SharedNotificationCategory,
  NotificationChannel as SharedNotificationChannel,
  NotificationDto,
  NotificationPreferenceDto,
  PaginationMeta,
} from '@safeher/shared';
import {
  Notification,
  NotificationCategory,
  NotificationChannel,
  NotificationStatus,
  Prisma,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  AdapterDispatchResult,
  DispatchExternalPayload,
  NotificationChannelAdapter,
} from './adapters/notification-adapter.interface';
import { SandboxEmailNotificationAdapter } from './adapters/sandbox-email.adapter';
import { SandboxSmsNotificationAdapter } from './adapters/sandbox-sms.adapter';
import {
  ListNotificationsQueryDto,
  UpdateNotificationPreferenceDto,
} from './dto/notifications.dto';

@Injectable()
export class NotificationsService {
  private readonly adapters: Map<NotificationChannel, NotificationChannelAdapter>;

  constructor(
    private readonly prisma: PrismaService,
    emailAdapter: SandboxEmailNotificationAdapter,
    smsAdapter: SandboxSmsNotificationAdapter,
  ) {
    this.adapters = new Map<NotificationChannel, NotificationChannelAdapter>([
      [NotificationChannel.EMAIL, emailAdapter],
      [NotificationChannel.SMS, smsAdapter],
    ]);
  }

  async listNotifications(
    userId: string,
    query: ListNotificationsQueryDto,
  ): Promise<{ items: NotificationDto[]; meta: PaginationMeta }> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.NotificationWhereInput = {
      userId,
      ...(query.category ? { category: query.category } : {}),
      ...(query.unreadOnly ? { readAt: null } : {}),
    };

    const [total, rows] = await Promise.all([
      this.prisma.notification.count({ where }),
      this.prisma.notification.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    return {
      items: rows.map((row) => this.serializeNotification(row)),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.max(1, Math.ceil(total / limit)),
      },
    };
  }

  async markRead(userId: string, notificationId: string): Promise<NotificationDto> {
    const existing = await this.prisma.notification.findFirst({
      where: { id: notificationId, userId },
    });
    if (!existing) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Notification not found.',
      });
    }

    const updated = existing.readAt
      ? existing
      : await this.prisma.notification.update({
          where: { id: notificationId },
          data: {
            readAt: new Date(),
            status: NotificationStatus.READ,
          },
        });

    return this.serializeNotification(updated);
  }

  async markAllRead(userId: string): Promise<{ updatedCount: number }> {
    const res = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: {
        readAt: new Date(),
        status: NotificationStatus.READ,
      },
    });
    return { updatedCount: res.count };
  }

  async getPreferences(userId: string): Promise<NotificationPreferenceDto[]> {
    const existing = await this.prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: { category: 'asc' },
    });

    if (existing.length < Object.values(NotificationCategory).length) {
      const existingCats = new Set(existing.map((e) => e.category));
      const missing = Object.values(NotificationCategory).filter((c) => !existingCats.has(c));
      if (missing.length > 0) {
        await this.prisma.notificationPreference.createMany({
          data: missing.map((category) => ({
            userId,
            category,
            inAppEnabled: true,
            emailEnabled: true,
            smsEnabled: true,
            pushEnabled: false,
            neutralPreviewOnly: true,
          })),
          skipDuplicates: true,
        });
      }
    }

    const rows = await this.prisma.notificationPreference.findMany({
      where: { userId },
      orderBy: { category: 'asc' },
    });

    return rows.map((row) => ({
      category: row.category as unknown as SharedNotificationCategory,
      inAppEnabled: row.inAppEnabled,
      emailEnabled: row.emailEnabled,
      smsEnabled: row.smsEnabled,
      pushEnabled: row.pushEnabled,
      neutralPreviewOnly: row.neutralPreviewOnly,
    }));
  }

  async updatePreference(
    userId: string,
    dto: UpdateNotificationPreferenceDto,
  ): Promise<NotificationPreferenceDto> {
    const updated = await this.prisma.notificationPreference.upsert({
      where: {
        userId_category: {
          userId,
          category: dto.category,
        },
      },
      update: {
        ...(dto.inAppEnabled !== undefined ? { inAppEnabled: dto.inAppEnabled } : {}),
        ...(dto.emailEnabled !== undefined ? { emailEnabled: dto.emailEnabled } : {}),
        ...(dto.smsEnabled !== undefined ? { smsEnabled: dto.smsEnabled } : {}),
        ...(dto.pushEnabled !== undefined ? { pushEnabled: dto.pushEnabled } : {}),
        ...(dto.neutralPreviewOnly !== undefined
          ? { neutralPreviewOnly: dto.neutralPreviewOnly }
          : {}),
      },
      create: {
        userId,
        category: dto.category,
        inAppEnabled: dto.inAppEnabled ?? true,
        emailEnabled: dto.emailEnabled ?? true,
        smsEnabled: dto.smsEnabled ?? true,
        pushEnabled: dto.pushEnabled ?? false,
        neutralPreviewOnly: dto.neutralPreviewOnly ?? true,
      },
    });

    return {
      category: updated.category as unknown as SharedNotificationCategory,
      inAppEnabled: updated.inAppEnabled,
      emailEnabled: updated.emailEnabled,
      smsEnabled: updated.smsEnabled,
      pushEnabled: updated.pushEnabled,
      neutralPreviewOnly: updated.neutralPreviewOnly,
    };
  }

  async createInAppNotification(params: {
    userId: string;
    category: NotificationCategory;
    titleKey: string;
    bodyKey: string;
    templateParams?: Record<string, unknown>;
  }): Promise<void> {
    const pref = await this.prisma.notificationPreference.findUnique({
      where: {
        userId_category: { userId: params.userId, category: params.category },
      },
    });

    if (pref && !pref.inAppEnabled) {
      return;
    }

    await this.prisma.notification.create({
      data: {
        userId: params.userId,
        category: params.category,
        channel: NotificationChannel.IN_APP,
        status: NotificationStatus.DELIVERED,
        titleKey: params.titleKey,
        bodyKey: params.bodyKey,
        templateParams: params.templateParams
          ? (params.templateParams as Prisma.InputJsonValue)
          : undefined,
        providerName: 'in-app',
      },
    });
  }

  async dispatchExternalChannel(
    channel: NotificationChannel,
    payload: DispatchExternalPayload,
  ): Promise<AdapterDispatchResult> {
    const adapter = this.adapters.get(channel);
    if (!adapter) {
      return {
        providerName: 'unsupported-channel',
        providerMessageId: null,
        status: 'FAILED',
        retryable: false,
        failureCode: 'CHANNEL_NOT_SUPPORTED',
        failureReason: `Notification channel ${channel} is not yet configured.`,
      };
    }

    return adapter.dispatch(payload);
  }

  private serializeNotification(row: Notification): NotificationDto {
    return {
      id: row.id,
      category: row.category as unknown as SharedNotificationCategory,
      channel: row.channel as unknown as SharedNotificationChannel,
      status: row.status,
      titleKey: row.titleKey,
      bodyKey: row.bodyKey,
      templateParams: (row.templateParams as Record<string, unknown> | null) ?? null,
      providerName: row.providerName,
      failureReason: row.failureReason,
      readAt: row.readAt ? row.readAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
    };
  }
}
