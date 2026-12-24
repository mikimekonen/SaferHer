import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AlertRecipientStatus as SharedAlertRecipientStatus,
  ContactVerificationStatus as SharedContactVerificationStatus,
  ERROR_CODES,
  NotificationChannel as SharedNotificationChannel,
  normalizeEmail,
  normalizeEthiopianPhone,
  TrustedContactDto,
  TrustedContactsListDto,
} from '@safeher/shared';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { AuthRateLimitService } from '../../common/auth/auth-rate-limit.service';
import { AppEnv } from '../../common/config/env.schema';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { MailService } from '../../common/mail/mail.service';
import {
  ActorType,
  AlertRecipient,
  ContactVerificationStatus,
  Locale,
  NotificationChannel,
  TrustedContact,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreateContactDto,
  SandboxSimulateContactDto,
  UpdateContactDto,
  VerifyContactPublicDto,
} from './dto/contacts.dto';

type ContactWithLatestRecipient = TrustedContact & {
  alertRecipients?: AlertRecipient[];
};

const CONTACT_VERIFICATION_TTL_MS = 72 * 60 * 60 * 1000;
const CHALLENGE_WINDOW_SECONDS = 24 * 60 * 60;
const MAX_CHALLENGES_PER_TARGET_PER_DAY = 3;

@Injectable()
export class ContactsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly mailService: MailService,
    private readonly rateLimiter: AuthRateLimitService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async listContacts(userId: string): Promise<TrustedContactsListDto> {
    const [maxContacts, rows] = await Promise.all([
      this.getMaxTrustedContacts(userId),
      this.prisma.trustedContact.findMany({
        where: { userId },
        orderBy: [{ priorityOrder: 'asc' }, { createdAt: 'asc' }],
        include: {
          alertRecipients: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      }),
    ]);

    return {
      contacts: rows.map((row) => this.serializeContact(row)),
      maxContacts,
      currentCount: rows.length,
    };
  }

  async getContact(userId: string, contactId: string): Promise<TrustedContactDto> {
    const row = await this.prisma.trustedContact.findFirst({
      where: { id: contactId, userId },
      include: {
        alertRecipients: {
          orderBy: { createdAt: 'desc' },
          take: 1,
        },
      },
    });

    if (!row) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Trusted contact not found.',
      });
    }

    return this.serializeContact(row);
  }

  async createContact(
    userId: string,
    dto: CreateContactDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<TrustedContactDto> {
    const [maxContacts, currentCount, ownerUser] = await Promise.all([
      this.getMaxTrustedContacts(userId),
      this.prisma.trustedContact.count({ where: { userId } }),
      this.prisma.user.findUniqueOrThrow({
        where: { id: userId },
        select: {
          emailBlindIndex: true,
          phoneBlindIndex: true,
          preferredLocale: true,
        },
      }),
    ]);

    if (currentCount >= maxContacts) {
      throw new ForbiddenException({
        code: ERROR_CODES.CONTACT_LIMIT_REACHED,
        message: `You have reached your plan limit of ${maxContacts} trusted contacts.`,
      });
    }

    const { phoneCanonical, phoneBlindIndex, emailCanonical, emailBlindIndex } =
      this.normalizeAndValidateEndpoints(dto.phone, dto.email, dto.preferredChannel);

    if (
      (emailBlindIndex && ownerUser.emailBlindIndex === emailBlindIndex) ||
      (phoneBlindIndex && ownerUser.phoneBlindIndex === phoneBlindIndex)
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.SELF_CONTACT_NOT_ALLOWED,
        message: 'You cannot add your own email or phone number as a trusted contact.',
      });
    }

    await this.assertNoUserDuplicate(userId, phoneBlindIndex, emailBlindIndex);

    const targetBlindIndex =
      dto.preferredChannel === NotificationChannel.EMAIL ? emailBlindIndex! : phoneBlindIndex!;

    await this.rateLimiter.assertWithinQuota(
      `contact:verify-target:${targetBlindIndex}`,
      MAX_CHALLENGES_PER_TARGET_PER_DAY,
      CHALLENGE_WINDOW_SECONDS,
      'Too many verification requests sent to this destination today.',
    );

    const keyVersion = this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true });
    const rawToken = this.encryption.generateOpaqueToken(48);
    const tokenHash = this.encryption.hashToken(rawToken);

    const created = await this.prisma.$transaction(async (tx) => {
      const contact = await tx.trustedContact.create({
        data: {
          userId,
          nameEncrypted: this.encryption.encrypt(dto.name.trim()),
          relationship: dto.relationship.trim(),
          phoneEncrypted: phoneCanonical ? this.encryption.encrypt(phoneCanonical) : null,
          phoneBlindIndex,
          emailEncrypted: emailCanonical ? this.encryption.encrypt(emailCanonical) : null,
          emailBlindIndex,
          preferredChannel: dto.preferredChannel,
          verificationStatus: ContactVerificationStatus.PENDING_VERIFICATION,
          canReceiveSos: dto.canReceiveSos ?? true,
          canReceiveJourney: dto.canReceiveJourney ?? true,
          optedOut: false,
          priorityOrder: dto.priorityOrder ?? currentCount + 1,
          keyVersion,
        },
      });

      await tx.contactVerification.create({
        data: {
          contactId: contact.id,
          channel: dto.preferredChannel,
          tokenHash,
          status: ContactVerificationStatus.PENDING_VERIFICATION,
          expiresAt: new Date(Date.now() + CONTACT_VERIFICATION_TTL_MS),
        },
      });

      return contact;
    });

    await this.dispatchChallenge({
      channel: dto.preferredChannel,
      email: emailCanonical,
      phone: phoneCanonical,
      token: rawToken,
      locale: ownerUser.preferredLocale,
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'TRUSTED_CONTACT_CREATED',
      targetType: 'TRUSTED_CONTACT',
      targetId: created.id,
      metadata: { channel: dto.preferredChannel },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return this.serializeContact(created);
  }

  async updateContact(
    userId: string,
    contactId: string,
    dto: UpdateContactDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<TrustedContactDto> {
    const existing = await this.prisma.trustedContact.findFirst({
      where: { id: contactId, userId },
    });

    if (!existing) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Trusted contact not found.',
      });
    }

    const ownerUser = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { emailBlindIndex: true, phoneBlindIndex: true },
    });

    const currentPhone = existing.phoneEncrypted
      ? this.encryption.decrypt(existing.phoneEncrypted)
      : null;
    const currentEmail = existing.emailEncrypted
      ? this.encryption.decrypt(existing.emailEncrypted)
      : null;

    const nextPhoneInput = dto.phone === undefined ? currentPhone : dto.phone;
    const nextEmailInput = dto.email === undefined ? currentEmail : dto.email;
    const nextChannel = dto.preferredChannel ?? existing.preferredChannel;

    const { phoneCanonical, phoneBlindIndex, emailCanonical, emailBlindIndex } =
      this.normalizeAndValidateEndpoints(nextPhoneInput, nextEmailInput, nextChannel);

    if (
      (emailBlindIndex && ownerUser.emailBlindIndex === emailBlindIndex) ||
      (phoneBlindIndex && ownerUser.phoneBlindIndex === phoneBlindIndex)
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.SELF_CONTACT_NOT_ALLOWED,
        message: 'You cannot set your own email or phone number as a trusted contact.',
      });
    }

    await this.assertNoUserDuplicate(userId, phoneBlindIndex, emailBlindIndex, contactId);

    const endpointChanged =
      phoneBlindIndex !== existing.phoneBlindIndex || emailBlindIndex !== existing.emailBlindIndex;

    if (existing.optedOut && !endpointChanged) {
      if (dto.canReceiveSos === true || dto.canReceiveJourney === true) {
        throw new ForbiddenException({
          code: ERROR_CODES.CONTACT_OPTED_OUT,
          message: 'This contact opted out and cannot be re-enabled unless contact details change.',
        });
      }
    }

    const shouldResetVerification =
      endpointChanged ||
      (nextChannel !== existing.preferredChannel &&
        existing.verificationStatus === ContactVerificationStatus.VERIFIED);

    const keyVersion = this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true });

    const updated = await this.prisma.$transaction(async (tx) => {
      if (shouldResetVerification) {
        await tx.contactVerification.updateMany({
          where: {
            contactId,
            status: ContactVerificationStatus.PENDING_VERIFICATION,
          },
          data: { status: ContactVerificationStatus.EXPIRED },
        });
      }

      return tx.trustedContact.update({
        where: { id: contactId },
        data: {
          ...(dto.name !== undefined ? { nameEncrypted: this.encryption.encrypt(dto.name.trim()) } : {}),
          ...(dto.relationship !== undefined ? { relationship: dto.relationship.trim() } : {}),
          ...(dto.phone !== undefined
            ? {
                phoneEncrypted: phoneCanonical ? this.encryption.encrypt(phoneCanonical) : null,
                phoneBlindIndex,
              }
            : {}),
          ...(dto.email !== undefined
            ? {
                emailEncrypted: emailCanonical ? this.encryption.encrypt(emailCanonical) : null,
                emailBlindIndex,
              }
            : {}),
          preferredChannel: nextChannel,
          ...(shouldResetVerification
            ? {
                verificationStatus: ContactVerificationStatus.PENDING_VERIFICATION,
                optedOut: false,
              }
            : {}),
          ...(dto.canReceiveSos !== undefined ? { canReceiveSos: dto.canReceiveSos } : {}),
          ...(dto.canReceiveJourney !== undefined
            ? { canReceiveJourney: dto.canReceiveJourney }
            : {}),
          ...(dto.priorityOrder !== undefined ? { priorityOrder: dto.priorityOrder } : {}),
          keyVersion,
        },
        include: {
          alertRecipients: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'TRUSTED_CONTACT_UPDATED',
      targetType: 'TRUSTED_CONTACT',
      targetId: contactId,
      metadata: { endpointChanged, verificationReset: shouldResetVerification },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return this.serializeContact(updated);
  }

  async deleteContact(
    userId: string,
    contactId: string,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ deleted: true }> {
    const existing = await this.prisma.trustedContact.findFirst({
      where: { id: contactId, userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Trusted contact not found.',
      });
    }

    await this.prisma.trustedContact.delete({ where: { id: contactId } });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'TRUSTED_CONTACT_REMOVED',
      targetType: 'TRUSTED_CONTACT',
      targetId: contactId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return { deleted: true };
  }

  async sendVerification(
    userId: string,
    contactId: string,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ sent: true; channel: NotificationChannel }> {
    const contact = await this.prisma.trustedContact.findFirst({
      where: { id: contactId, userId },
      include: {
        user: { select: { preferredLocale: true } },
      },
    });

    if (!contact) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Trusted contact not found.',
      });
    }

    if (contact.optedOut || contact.verificationStatus === ContactVerificationStatus.OPTED_OUT) {
      throw new ForbiddenException({
        code: ERROR_CODES.CONTACT_OPTED_OUT,
        message: 'This contact opted out of receiving invitations or alerts.',
      });
    }

    const targetBlindIndex =
      contact.preferredChannel === NotificationChannel.EMAIL
        ? contact.emailBlindIndex
        : contact.phoneBlindIndex;

    if (!targetBlindIndex) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Missing destination address for the selected contact channel.',
      });
    }

    await this.rateLimiter.assertWithinQuota(
      `contact:verify-target:${targetBlindIndex}`,
      MAX_CHALLENGES_PER_TARGET_PER_DAY,
      CHALLENGE_WINDOW_SECONDS,
      'Too many verification requests sent to this destination today.',
    );

    const rawToken = this.encryption.generateOpaqueToken(48);
    const tokenHash = this.encryption.hashToken(rawToken);

    await this.prisma.$transaction(async (tx) => {
      await tx.contactVerification.updateMany({
        where: {
          contactId: contact.id,
          status: ContactVerificationStatus.PENDING_VERIFICATION,
        },
        data: { status: ContactVerificationStatus.EXPIRED },
      });

      await tx.contactVerification.create({
        data: {
          contactId: contact.id,
          channel: contact.preferredChannel,
          tokenHash,
          status: ContactVerificationStatus.PENDING_VERIFICATION,
          expiresAt: new Date(Date.now() + CONTACT_VERIFICATION_TTL_MS),
        },
      });
    });

    const email = contact.emailEncrypted ? this.encryption.decrypt(contact.emailEncrypted) : null;
    const phone = contact.phoneEncrypted ? this.encryption.decrypt(contact.phoneEncrypted) : null;

    await this.dispatchChallenge({
      channel: contact.preferredChannel,
      email,
      phone,
      token: rawToken,
      locale: contact.user.preferredLocale,
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'TRUSTED_CONTACT_VERIFICATION_SENT',
      targetType: 'TRUSTED_CONTACT',
      targetId: contact.id,
      metadata: { channel: contact.preferredChannel },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return { sent: true, channel: contact.preferredChannel };
  }

  async verifyContactPublic(
    dto: VerifyContactPublicDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ status: ContactVerificationStatus }> {
    const tokenHash = this.encryption.hashToken(dto.token);
    const challenge = await this.prisma.contactVerification.findUnique({
      where: { tokenHash },
      include: { contact: true },
    });

    if (
      !challenge ||
      challenge.status !== ContactVerificationStatus.PENDING_VERIFICATION ||
      challenge.expiresAt <= new Date()
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
        message: 'Contact invitation link is invalid or has expired.',
      });
    }

    const nextStatus =
      dto.decision === 'ACCEPT'
        ? ContactVerificationStatus.VERIFIED
        : ContactVerificationStatus.OPTED_OUT;

    await this.prisma.$transaction(async (tx) => {
      await tx.contactVerification.update({
        where: { id: challenge.id },
        data: {
          status: nextStatus,
          verifiedAt: dto.decision === 'ACCEPT' ? new Date() : null,
        },
      });

      await tx.trustedContact.update({
        where: { id: challenge.contactId },
        data:
          dto.decision === 'ACCEPT'
            ? {
                verificationStatus: ContactVerificationStatus.VERIFIED,
                optedOut: false,
              }
            : {
                verificationStatus: ContactVerificationStatus.OPTED_OUT,
                optedOut: true,
                canReceiveSos: false,
                canReceiveJourney: false,
              },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.SYSTEM,
      action:
        dto.decision === 'ACCEPT'
          ? 'TRUSTED_CONTACT_ACCEPTED'
          : 'TRUSTED_CONTACT_OPTED_OUT',
      targetType: 'TRUSTED_CONTACT',
      targetId: challenge.contactId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return { status: nextStatus };
  }

  /**
   * Non-production sandbox helper allowing QA/demos to test SMS contact consent states
   * without an active Ethiopian telecom SMS contract. Blocked in production or live mode.
   */
  async sandboxSimulateConsent(
    userId: string,
    contactId: string,
    dto: SandboxSimulateContactDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<TrustedContactDto> {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    const notifMode = this.configService.get('NOTIFICATION_MODE', { infer: true });

    if (nodeEnv === 'production' || notifMode !== 'sandbox') {
      throw new ForbiddenException({
        code: ERROR_CODES.FORBIDDEN,
        message: 'Sandbox consent simulation is disabled in this environment.',
      });
    }

    const contact = await this.prisma.trustedContact.findFirst({
      where: { id: contactId, userId },
    });

    if (!contact) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'Trusted contact not found.',
      });
    }

    const nextStatus =
      dto.decision === 'ACCEPT'
        ? ContactVerificationStatus.VERIFIED
        : ContactVerificationStatus.OPTED_OUT;

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.contactVerification.updateMany({
        where: {
          contactId,
          status: ContactVerificationStatus.PENDING_VERIFICATION,
        },
        data: {
          status: nextStatus,
          verifiedAt: dto.decision === 'ACCEPT' ? new Date() : null,
        },
      });

      return tx.trustedContact.update({
        where: { id: contactId },
        data:
          dto.decision === 'ACCEPT'
            ? { verificationStatus: ContactVerificationStatus.VERIFIED, optedOut: false }
            : {
                verificationStatus: ContactVerificationStatus.OPTED_OUT,
                optedOut: true,
                canReceiveSos: false,
                canReceiveJourney: false,
              },
        include: {
          alertRecipients: {
            orderBy: { createdAt: 'desc' },
            take: 1,
          },
        },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'TRUSTED_CONTACT_SANDBOX_SIMULATED',
      targetType: 'TRUSTED_CONTACT',
      targetId: contactId,
      metadata: { decision: dto.decision },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return this.serializeContact(updated);
  }

  private normalizeAndValidateEndpoints(
    rawPhone: string | null | undefined,
    rawEmail: string | null | undefined,
    channel: NotificationChannel,
  ) {
    let phoneCanonical: string | null = null;
    let phoneBlindIndex: string | null = null;
    if (rawPhone && rawPhone.trim().length > 0) {
      phoneCanonical = normalizeEthiopianPhone(rawPhone);
      if (!phoneCanonical) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Phone number must be a valid Ethiopian mobile number (+2519... or +2517...).',
        });
      }
      phoneBlindIndex = this.encryption.computeBlindIndex(phoneCanonical);
    }

    let emailCanonical: string | null = null;
    let emailBlindIndex: string | null = null;
    if (rawEmail && rawEmail.trim().length > 0) {
      emailCanonical = normalizeEmail(rawEmail);
      emailBlindIndex = this.encryption.computeBlindIndex(emailCanonical);
    }

    if (!phoneCanonical && !emailCanonical) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Provide at least an Ethiopian mobile phone number or an email address.',
      });
    }

    if (channel === NotificationChannel.SMS && !phoneCanonical) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'SMS preferred channel requires a valid Ethiopian phone number.',
      });
    }

    if (channel === NotificationChannel.EMAIL && !emailCanonical) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Email preferred channel requires a valid email address.',
      });
    }

    return { phoneCanonical, phoneBlindIndex, emailCanonical, emailBlindIndex };
  }

  private async assertNoUserDuplicate(
    userId: string,
    phoneBlindIndex: string | null,
    emailBlindIndex: string | null,
    excludeContactId?: string,
  ): Promise<void> {
    if (phoneBlindIndex) {
      const dupPhone = await this.prisma.trustedContact.findFirst({
        where: {
          userId,
          phoneBlindIndex,
          ...(excludeContactId ? { id: { not: excludeContactId } } : {}),
        },
        select: { id: true },
      });
      if (dupPhone) {
        throw new ConflictException({
          code: ERROR_CODES.DUPLICATE_TRUSTED_CONTACT,
          message: 'A trusted contact with this phone number already exists.',
        });
      }
    }

    if (emailBlindIndex) {
      const dupEmail = await this.prisma.trustedContact.findFirst({
        where: {
          userId,
          emailBlindIndex,
          ...(excludeContactId ? { id: { not: excludeContactId } } : {}),
        },
        select: { id: true },
      });
      if (dupEmail) {
        throw new ConflictException({
          code: ERROR_CODES.DUPLICATE_TRUSTED_CONTACT,
          message: 'A trusted contact with this email address already exists.',
        });
      }
    }
  }

  private async getMaxTrustedContacts(userId: string): Promise<number> {
    const activeSub = await this.prisma.subscription.findFirst({
      where: { userId, status: 'ACTIVE' },
      orderBy: { createdAt: 'desc' },
      include: { plan: true },
    });

    const limits = activeSub?.plan?.featureLimits as { maxTrustedContacts?: unknown } | undefined;
    const rawLimit = limits?.maxTrustedContacts;
    return typeof rawLimit === 'number' && rawLimit > 0 ? rawLimit : 5;
  }

  private async dispatchChallenge(params: {
    channel: NotificationChannel;
    email: string | null;
    phone: string | null;
    token: string;
    locale: Locale;
  }): Promise<void> {
    if (params.channel === NotificationChannel.EMAIL && params.email) {
      await this.mailService.sendTrustedContactInviteEmail({
        to: params.email,
        token: params.token,
        locale: params.locale,
      });
      return;
    }

    if (params.channel === NotificationChannel.SMS && params.phone) {
      this.mailService.recordSandboxSmsChallenge({
        toPhone: params.phone,
        token: params.token,
        locale: params.locale,
      });
    }
  }

  private serializeContact(row: ContactWithLatestRecipient): TrustedContactDto {
    const latestDelivery = row.alertRecipients?.[0];
    return {
      id: row.id,
      name: this.encryption.decrypt(row.nameEncrypted),
      relationship: row.relationship,
      phone: row.phoneEncrypted ? this.encryption.decrypt(row.phoneEncrypted) : null,
      email: row.emailEncrypted ? this.encryption.decrypt(row.emailEncrypted) : null,
      preferredChannel: row.preferredChannel as unknown as SharedNotificationChannel,
      verificationStatus:
        row.verificationStatus as unknown as SharedContactVerificationStatus,
      canReceiveSos: row.canReceiveSos,
      canReceiveJourney: row.canReceiveJourney,
      optedOut: row.optedOut,
      priorityOrder: row.priorityOrder,
      lastDeliveryStatus: latestDelivery
        ? (latestDelivery.deliveryStatus as unknown as SharedAlertRecipientStatus)
        : null,
      lastDeliveryAt: latestDelivery?.deliveredAt
        ? latestDelivery.deliveredAt.toISOString()
        : latestDelivery?.lastAttemptAt
          ? latestDelivery.lastAttemptAt.toISOString()
          : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}
