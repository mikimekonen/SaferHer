import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AuthenticatedUserDto, ERROR_CODES, normalizeEthiopianPhone } from '@safeher/shared';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { PasswordService } from '../../common/auth/password.service';
import { AppEnv } from '../../common/config/env.schema';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { AccountStatus, ActorType, SubscriptionStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ChangePasswordDto, DeleteAccountDto, UpdateProfileDto } from './dto/users.dto';
import { serializeAuthenticatedUser, USER_DETAILS_INCLUDE } from './user-serializer';

@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly passwordService: PasswordService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async getMe(userId: string): Promise<AuthenticatedUserDto> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: USER_DETAILS_INCLUDE,
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException({
        code: ERROR_CODES.NOT_FOUND,
        message: 'User account not found',
      });
    }

    return serializeAuthenticatedUser(user, this.encryption);
  }

  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<AuthenticatedUserDto> {
    const keyVersion = this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true });

    let phoneEncrypted: string | null | undefined;
    let phoneBlindIndex: string | null | undefined;
    let resetPhoneVerification = false;

    if (dto.phone !== undefined) {
      if (dto.phone === null || dto.phone.trim() === '') {
        const account = await this.prisma.user.findUnique({
          where: { id: userId }, select: { isEmailVerified: true },
        });
        if (!account?.isEmailVerified) {
          throw new BadRequestException('Verify an email address before removing your phone number.');
        }
        phoneEncrypted = null;
        phoneBlindIndex = null;
        resetPhoneVerification = true;
      } else {
        const canonical = normalizeEthiopianPhone(dto.phone);
        if (!canonical) {
          throw new BadRequestException({
            code: ERROR_CODES.VALIDATION_ERROR,
            message: 'Phone number must be a valid Ethiopian mobile number (+2519... or +2517...).',
          });
        }
        const blindIndex = this.encryption.computeBlindIndex(canonical);
        const collision = await this.prisma.user.findFirst({
          where: { phoneBlindIndex: blindIndex, id: { not: userId } },
          select: { id: true },
        });
        if (collision) {
          throw new ConflictException({
            code: ERROR_CODES.PHONE_ALREADY_REGISTERED,
            message: 'This phone number is already associated with another account.',
          });
        }
        phoneEncrypted = this.encryption.encrypt(canonical);
        phoneBlindIndex = blindIndex;
        resetPhoneVerification = true;
      }
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          ...(dto.preferredLocale !== undefined ? { preferredLocale: dto.preferredLocale } : {}),
          ...(phoneEncrypted !== undefined ? { phoneEncrypted, phoneBlindIndex } : {}),
          ...(resetPhoneVerification ? { isPhoneVerified: false } : {}),
        },
      });

      const profileData: {
        userCategory?: string | null;
        categoryDetailsEncrypted?: string | null;
        displayNameEncrypted?: string | null;
        city?: string | null;
        subCity?: string | null;
        emergencyNoteEncrypted?: string | null;
        keyVersion: number;
      } = { keyVersion };

      if (dto.userCategory !== undefined) {
        profileData.userCategory = dto.userCategory;
        profileData.categoryDetailsEncrypted = null;
      }
      if (dto.categoryDetails !== undefined) {
        profileData.categoryDetailsEncrypted = dto.categoryDetails
          ? this.encryption.encrypt(JSON.stringify(dto.categoryDetails)) : null;
      }
      if (dto.displayName !== undefined) {
        profileData.displayNameEncrypted =
          dto.displayName && dto.displayName.trim().length > 0
            ? this.encryption.encrypt(dto.displayName.trim())
            : null;
      }
      if (dto.city !== undefined) {
        profileData.city = dto.city?.trim() || null;
      }
      if (dto.subCity !== undefined) {
        profileData.subCity = dto.subCity?.trim() || null;
      }
      if (dto.emergencyNote !== undefined) {
        profileData.emergencyNoteEncrypted =
          dto.emergencyNote && dto.emergencyNote.trim().length > 0
            ? this.encryption.encrypt(dto.emergencyNote.trim())
            : null;
      }

      await tx.userProfile.upsert({
        where: { userId },
        update: profileData,
        create: {
          userId,
          ...profileData,
        },
      });

      return tx.user.findUniqueOrThrow({
        where: { id: userId },
        include: USER_DETAILS_INCLUDE,
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'USER_PROFILE_UPDATED',
      targetType: 'USER_PROFILE',
      targetId: userId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return serializeAuthenticatedUser(updated, this.encryption);
  }

  async changePassword(
    userId: string,
    sessionId: string,
    dto: ChangePasswordDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ changed: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, deletedAt: true },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'User not found' });
    }

    const valid = await this.passwordService.verify(user.passwordHash, dto.currentPassword);
    if (!valid) {
      throw new UnauthorizedException({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Current password is incorrect.',
      });
    }

    const nextHash = await this.passwordService.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash: nextHash },
      });
      await tx.userSession.updateMany({
        where: { userId, id: { not: sessionId }, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'USER_PASSWORD_CHANGED',
      targetType: 'USER',
      targetId: userId,
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return { changed: true };
  }

  async deleteAccount(
    userId: string,
    dto: DeleteAccountDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<{ deleted: true }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, deletedAt: true },
    });

    if (!user || user.deletedAt !== null) {
      throw new NotFoundException({ code: ERROR_CODES.NOT_FOUND, message: 'User not found' });
    }

    const valid = await this.passwordService.verify(user.passwordHash, dto.password);
    if (!valid) {
      throw new UnauthorizedException({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Password confirmation is incorrect.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      // Anonymize financial transactions while removing user linkage
      await tx.paymentTransaction.updateMany({
        where: { userId },
        data: { userId: null, subscriptionId: null },
      });

      await tx.subscription.updateMany({
        where: { userId, status: SubscriptionStatus.ACTIVE },
        data: { status: SubscriptionStatus.CANCELLED },
      });

      // Explicitly erase user-owned safety & personal records
      await tx.trustedContact.deleteMany({ where: { userId } });
      await tx.sosAlert.deleteMany({ where: { userId } });
      await tx.journey.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.notificationPreference.deleteMany({ where: { userId } });
      await tx.userConsent.deleteMany({ where: { userId } });
      await tx.dataExportRequest.deleteMany({ where: { userId } });
      await tx.userSession.deleteMany({ where: { userId } });
      await tx.authToken.deleteMany({ where: { userId } });
      await tx.userProfile.deleteMany({ where: { userId } });
      await tx.privacySettings.deleteMany({ where: { userId } });

      // Crypto-shred root user row while retaining anonymized tombstoned UUID for FK/audit integrity
      await tx.user.update({
        where: { id: userId },
        data: {
          emailEncrypted: null,
          emailBlindIndex: null,
          phoneEncrypted: null,
          phoneBlindIndex: null,
          passwordHash: 'DELETED_ACCOUNT',
          isEmailVerified: false,
          isPhoneVerified: false,
          accountStatus: AccountStatus.DELETED,
          deletedAt: new Date(),
        },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: null,
      action: 'USER_ACCOUNT_DELETED',
      targetType: 'USER',
      targetId: userId,
      metadata: { reasonProvided: Boolean(dto.reason?.trim()) },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return { deleted: true };
  }
}
