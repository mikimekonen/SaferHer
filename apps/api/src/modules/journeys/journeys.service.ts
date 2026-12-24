import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { ContactVerificationStatus, JourneyStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateJourneyDto } from './journeys.dto';

@Injectable()
export class JourneysService {
  constructor(private readonly prisma: PrismaService, private readonly encryption: EncryptionService) {}

  async create(userId: string, dto: CreateJourneyDto) {
    const now = new Date();
    const arrival = new Date(dto.expectedArrivalAt);
    if (!Number.isFinite(arrival.getTime()) || arrival <= now || !dto.title.trim() || !dto.destination.trim())
      throw new BadRequestException('Provide a title, destination and future arrival time.');
    if (dto.notifyOnMissed && !dto.contactIds.length)
      throw new BadRequestException('Choose verified contacts for missed check-ins.');
    const contacts = await this.prisma.trustedContact.findMany({ where: {
      userId, id: { in: dto.contactIds }, optedOut: false, canReceiveJourney: true,
      verificationStatus: ContactVerificationStatus.VERIFIED,
    }, select: { id: true } });
    if (contacts.length !== dto.contactIds.length) throw new BadRequestException('A selected contact is unavailable.');
    const due = new Date(Math.min(now.getTime() + dto.checkinIntervalMinutes * 60000, arrival.getTime()));
    const row = await this.prisma.journey.create({ data: {
      userId, title: dto.title.trim(), startLabelEncrypted: dto.start?.trim() ? this.encryption.encrypt(dto.start.trim()) : null,
      destinationLabelEncrypted: this.encryption.encrypt(dto.destination.trim()),
      expectedArrivalAt: arrival, startedAt: now, nextCheckinDueAt: due,
      checkinIntervalMinutes: dto.checkinIntervalMinutes, notifyOnMissed: dto.notifyOnMissed,
      status: JourneyStatus.ACTIVE,
      contacts: { create: contacts.map((c) => ({ contactId: c.id })) },
      checkins: { create: { scheduledAt: due } },
    }, include: { contacts: true, checkins: true } });
    return this.serialize(row);
  }

  async list(userId: string) {
    const rows = await this.prisma.journey.findMany({ where: { userId }, orderBy: { createdAt: 'desc' },
      take: 50, include: { contacts: true, checkins: { orderBy: { scheduledAt: 'desc' }, take: 10 } } });
    return rows.map((row) => this.serialize(row));
  }

  async checkin(userId: string, id: string) {
    const row = await this.prisma.journey.findFirst({ where: { id, userId } });
    if (!row) throw new NotFoundException('Journey not found.');
    if (row.status !== JourneyStatus.ACTIVE && row.status !== JourneyStatus.CHECKIN_OVERDUE)
      throw new BadRequestException('Journey is not active.');
    const now = new Date();
    const due = new Date(now.getTime() + row.checkinIntervalMinutes * 60000);
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.journey.updateMany({ where: { id, userId, status: { in: [JourneyStatus.ACTIVE, JourneyStatus.CHECKIN_OVERDUE] }, nextCheckinDueAt: row.nextCheckinDueAt },
        data: { status: JourneyStatus.ACTIVE, nextCheckinDueAt: due } });
      if (updated.count !== 1) throw new BadRequestException('Journey changed. Refresh and try again.');
      await tx.journeyCheckin.updateMany({ where: { journeyId: id, status: 'SCHEDULED' }, data: { status: 'CONFIRMED', respondedAt: now } });
      await tx.journeyCheckin.create({ data: { journeyId: id, scheduledAt: due } });
    });
    return { ok: true };
  }

  async finish(userId: string, id: string, cancel: boolean) {
    const result = await this.prisma.journey.updateMany({ where: { id, userId, status: { in: [JourneyStatus.ACTIVE, JourneyStatus.CHECKIN_OVERDUE] } },
      data: { status: cancel ? JourneyStatus.CANCELLED : JourneyStatus.COMPLETED, endedAt: new Date(), nextCheckinDueAt: null } });
    if (result.count !== 1) throw new NotFoundException('Active journey not found.');
    return { ok: true };
  }

  private serialize(row: {
    id: string; title: string; startLabelEncrypted: string | null; destinationLabelEncrypted: string;
    status: string; expectedArrivalAt: Date; nextCheckinDueAt: Date | null; checkinIntervalMinutes: number;
    notifyOnMissed: boolean; contacts: Array<{ contactId: string }>;
    checkins: Array<{ scheduledAt: Date; status: string; respondedAt: Date | null }>;
  }) {
    return { id: row.id, title: row.title, start: row.startLabelEncrypted ? this.encryption.decrypt(row.startLabelEncrypted) : null,
      destination: this.encryption.decrypt(row.destinationLabelEncrypted), status: row.status,
      expectedArrivalAt: row.expectedArrivalAt, nextCheckinDueAt: row.nextCheckinDueAt,
      checkinIntervalMinutes: row.checkinIntervalMinutes, notifyOnMissed: row.notifyOnMissed,
      contactIds: row.contacts.map((c) => c.contactId), checkins: row.checkins.map((c) => ({ scheduledAt: c.scheduledAt, status: c.status, respondedAt: c.respondedAt })) };
  }
}
