import { InjectQueue, Processor, WorkerHost } from '@nestjs/bullmq';
import { Injectable, OnModuleInit } from '@nestjs/common';
import { Job, Queue } from 'bullmq';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { ContactVerificationStatus, JourneyStatus, NotificationCategory, NotificationChannel, NotificationStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from '../notifications/notifications.service';

export const JOURNEY_QUEUE = 'journey-checkins';
@Injectable()
export class JourneyScheduler implements OnModuleInit {
  constructor(@InjectQueue(JOURNEY_QUEUE) private readonly queue: Queue) {}
  async onModuleInit() {
    await this.queue.upsertJobScheduler('journey-scan', { every: 60000 }, {
      name: 'scan', data: {}, opts: { removeOnComplete: true },
    });
  }
}

@Processor(JOURNEY_QUEUE)
export class JourneyWorker extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly notifications: NotificationsService,
    @InjectQueue(JOURNEY_QUEUE) private readonly queue: Queue,
  ) { super(); }

  async process(job: Job<{ checkinId?: string; contactId?: string }>) {
    if (job.name === 'scan') return this.scan();
    if (job.name === 'deliver' && job.data.checkinId && job.data.contactId)
      return this.deliver(job.data.checkinId, job.data.contactId, job);
  }

  private async scan() {
    const now = new Date();
    const due = await this.prisma.journey.findMany({ where: {
      status: JourneyStatus.ACTIVE, nextCheckinDueAt: { lte: now },
    }, select: { id: true, userId: true, nextCheckinDueAt: true }, take: 200, orderBy: { nextCheckinDueAt: 'asc' } });
    for (const journey of due) {
      if (!journey.nextCheckinDueAt) continue;
      const scheduledAt = journey.nextCheckinDueAt;
      await this.prisma.$transaction(async (tx) => {
        const claimed = await tx.journey.updateMany({ where: { id: journey.id, status: JourneyStatus.ACTIVE, nextCheckinDueAt: scheduledAt },
          data: { status: JourneyStatus.CHECKIN_OVERDUE } });
        if (claimed.count !== 1) return;
        await tx.journeyCheckin.updateMany({ where: { journeyId: journey.id, scheduledAt, status: 'SCHEDULED' }, data: { status: 'MISSED' } });
        const pref = await tx.notificationPreference.findUnique({ where: { userId_category: { userId: journey.userId, category: NotificationCategory.JOURNEY } } });
        if (!pref || pref.inAppEnabled) await tx.notification.create({ data: {
          userId: journey.userId, category: NotificationCategory.JOURNEY, channel: NotificationChannel.IN_APP,
          status: NotificationStatus.DELIVERED, titleKey: 'journey.missed.title', bodyKey: 'journey.missed.body',
          templateParams: { journeyId: journey.id }, providerName: 'in-app',
        } });
      });
    }
    const missed = await this.prisma.journeyCheckin.findMany({ where: {
      status: 'MISSED', escalatedAt: null, journey: { status: JourneyStatus.CHECKIN_OVERDUE, notifyOnMissed: true },
    }, include: { journey: { include: { contacts: true } } }, take: 200 });
    for (const checkin of missed) {
      for (const selection of checkin.journey.contacts) {
        await this.queue.add('deliver', { checkinId: checkin.id, contactId: selection.contactId }, {
          jobId: 'journey-' + checkin.id + '-' + selection.contactId, attempts: 3,
          backoff: { type: 'exponential', delay: 5000 }, removeOnComplete: { age: 604800 }, removeOnFail: { age: 604800 },
        });
      }
      await this.prisma.journeyCheckin.updateMany({ where: { id: checkin.id, status: 'MISSED' },
        data: { status: 'ESCALATED', escalatedAt: now } });
    }
  }

  private async deliver(checkinId: string, contactId: string, job: Job) {
    const checkin = await this.prisma.journeyCheckin.findUnique({ where: { id: checkinId },
      include: { journey: { include: { contacts: true, user: { include: { profile: true } } } } } });
    if (!checkin || checkin.journey.status !== JourneyStatus.CHECKIN_OVERDUE ||
      !checkin.journey.notifyOnMissed || !checkin.journey.contacts.some((c) => c.contactId === contactId)) return;
    const contact = await this.prisma.trustedContact.findFirst({ where: {
      id: contactId, userId: checkin.journey.userId, optedOut: false, canReceiveJourney: true,
      verificationStatus: ContactVerificationStatus.VERIFIED,
    } });
    if (!contact) return;
    const destination = contact.preferredChannel === NotificationChannel.EMAIL
      ? contact.emailEncrypted : contact.phoneEncrypted;
    if (!destination) return;
    const sender = checkin.journey.user.profile?.displayNameEncrypted;
    const name = sender ? this.encryption.decrypt(sender) : 'A SafeHer user';
    const result = await this.notifications.dispatchExternalChannel(contact.preferredChannel, {
      recipientName: this.encryption.decrypt(contact.nameEncrypted), destination: this.encryption.decrypt(destination),
      locale: checkin.journey.user.preferredLocale, subject: 'SafeHer check-in update',
      messageText: name + ' missed a scheduled check-in. Please contact them if appropriate.',
      neutralPreviewOnly: true, category: 'JOURNEY',
    }).catch(() => ({ providerName: 'unavailable', providerMessageId: null, status: 'FAILED' as const, retryable: true }));
    if (result.status === 'FAILED' && result.retryable && job.attemptsMade + 1 < (job.opts.attempts ?? 1))
      throw new Error('Temporary journey notification failure');
    await this.prisma.notification.create({ data: {
      userId: checkin.journey.userId, category: NotificationCategory.JOURNEY, channel: contact.preferredChannel,
      status: result.status === 'DELIVERED' ? NotificationStatus.DELIVERED :
        result.status === 'FAILED' ? NotificationStatus.FAILED : NotificationStatus.SENT,
      titleKey: 'journey.delivery.title', bodyKey: 'journey.delivery.body',
      providerName: result.providerName, templateParams: { journeyId: checkin.journeyId },
    } });
  }
}
