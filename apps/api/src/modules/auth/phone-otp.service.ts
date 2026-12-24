import { randomInt } from 'crypto';
import { BadRequestException, Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { normalizeEthiopianPhone } from '@safeher/shared';
import { AppEnv } from '../../common/config/env.schema';
import { PasswordService } from '../../common/auth/password.service';
import { AuthRateLimitService } from '../../common/auth/auth-rate-limit.service';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { AccountStatus, AuthTokenPurpose } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

export abstract class PhoneOtpDelivery {
  abstract assertAvailable(): void;
  abstract send(phone: string, code: string): Promise<{ developmentCode?: string }>;
}

@Injectable()
export class DevelopmentPhoneOtpDelivery extends PhoneOtpDelivery {
  constructor(private readonly config: ConfigService<AppEnv, true>) { super(); }
  assertAvailable() {
    if (this.config.get('NODE_ENV', { infer: true }) === 'production' ||
      this.config.get('NOTIFICATION_MODE', { infer: true }) !== 'sandbox') {
      throw new ServiceUnavailableException('SMS unavailable.');
    }
  }
  async send(_phone: string, code: string) {
    this.assertAvailable();
    return { developmentCode: code };
  }
}

@Injectable()
export class PhoneOtpService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly limiter: AuthRateLimitService,
    private readonly delivery: PhoneOtpDelivery,
    private readonly passwords: PasswordService,
  ) {}
  assertAvailable() { this.delivery.assertAvailable(); }

  async issue(userId: string, phone: string, purpose: AuthTokenPurpose = AuthTokenPurpose.PHONE_VERIFICATION) {
    this.assertAvailable();
    await this.limiter.assertWithinQuota('phone:otp:send:' + purpose + ':' + userId, 1, 60);
    const code = String(randomInt(10000000, 100000000));
    const tokenHash = this.encryption.computeBlindIndex((purpose === AuthTokenPurpose.PHONE_VERIFICATION ? 'phone-verification:' : 'phone-password-reset:') + userId + ':' + this.encryption.computeBlindIndex(phone) + ':' + code);
    await this.prisma.$transaction(async (tx) => {
      await tx.authToken.updateMany({
        where: { userId, purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      });
      await tx.authToken.create({ data: {
        userId, purpose, tokenHash,
        expiresAt: new Date(Date.now() + 5 * 60 * 1000),
      } });
    });
    return this.delivery.send(phone, code);
  }

  async verify(rawPhone: string, code: string) {
    this.assertAvailable();
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) throw new BadRequestException('Invalid phone or code.');
    const index = this.encryption.computeBlindIndex(phone);
    const limitKey = 'phone:otp:verify:' + index;
    await this.limiter.assertNotLocked(limitKey, null);
    const user = await this.prisma.user.findUnique({ where: { phoneBlindIndex: index } });
    if (!user || user.deletedAt || (user.accountStatus !== AccountStatus.PENDING_VERIFICATION && user.accountStatus !== AccountStatus.ACTIVE) || user.isPhoneVerified) {
      await this.limiter.recordFailure(limitKey, null);
      throw new BadRequestException('Invalid phone or code.');
    }
    const tokenHash = this.encryption.computeBlindIndex('phone-verification:' + user.id + ':' + index + ':' + code);
    const now = new Date();
    const ok = await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({
        where: { userId: user.id, purpose: AuthTokenPurpose.PHONE_VERIFICATION,
          tokenHash, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (claimed.count !== 1) return false;
      const activated = await tx.user.updateMany({
        where: { id: user.id, phoneBlindIndex: index, deletedAt: null, isPhoneVerified: false, accountStatus: { in: [AccountStatus.PENDING_VERIFICATION, AccountStatus.ACTIVE] } },
        data: { isPhoneVerified: true, accountStatus: AccountStatus.ACTIVE },
      });
      return activated.count === 1;
    });
    if (!ok) {
      await this.limiter.recordFailure(limitKey, null);
      throw new BadRequestException('Invalid phone or code.');
    }
    await this.limiter.clearIdentifierFailures(limitKey);
    return { verified: true as const };
  }

  async requestReset(rawPhone: string) {
    this.assertAvailable();
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) throw new BadRequestException('Invalid phone.');
    const index = this.encryption.computeBlindIndex(phone);
    await this.limiter.assertWithinQuota('phone:reset:request:' + index, 1, 60);
    const user = await this.prisma.user.findUnique({ where: { phoneBlindIndex: index } });
    if (!user || user.deletedAt || !user.isPhoneVerified || user.accountStatus !== AccountStatus.ACTIVE) return {};
    return this.issue(user.id, phone, AuthTokenPurpose.PASSWORD_RESET);
  }

  async resetPassword(rawPhone: string, code: string, password: string) {
    this.assertAvailable();
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) throw new BadRequestException('Invalid phone or code.');
    const index = this.encryption.computeBlindIndex(phone);
    const limitKey = 'phone:reset:verify:' + index;
    await this.limiter.assertNotLocked(limitKey, null);
    const user = await this.prisma.user.findUnique({ where: { phoneBlindIndex: index } });
    const tokenHash = user ? this.encryption.computeBlindIndex('phone-password-reset:' + user.id + ':' + index + ':' + code) : '';
    const token = user && user.isPhoneVerified && user.accountStatus === AccountStatus.ACTIVE && !user.deletedAt
      ? await this.prisma.authToken.findFirst({ where: { userId: user.id, tokenHash, purpose: AuthTokenPurpose.PASSWORD_RESET, consumedAt: null, expiresAt: { gt: new Date() } } }) : null;
    if (!user || !token) {
      await this.limiter.recordFailure(limitKey, null);
      throw new BadRequestException('Invalid phone or code.');
    }
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.authToken.updateMany({ where: { id: token.id, consumedAt: null, expiresAt: { gt: new Date() } }, data: { consumedAt: new Date() } });
      if (claimed.count !== 1) throw new BadRequestException('Invalid phone or code.');
      const updated = await tx.user.updateMany({ where: { id: user.id, phoneBlindIndex: index, isPhoneVerified: true, accountStatus: AccountStatus.ACTIVE, deletedAt: null }, data: { passwordHash } });
      if (updated.count !== 1) throw new BadRequestException('Account unavailable.');
      await tx.userSession.updateMany({ where: { userId: user.id, isRevoked: false }, data: { isRevoked: true, revokedAt: new Date() } });
    });
    await this.limiter.clearIdentifierFailures(limitKey);
    return { reset: true as const };
  }

  async resend(rawPhone: string) {
    this.assertAvailable();
    const phone = normalizeEthiopianPhone(rawPhone);
    if (!phone) throw new BadRequestException('Invalid phone.');
    const index = this.encryption.computeBlindIndex(phone);
    const user = await this.prisma.user.findUnique({ where: { phoneBlindIndex: index } });
    if (!user || user.deletedAt || user.isPhoneVerified || (user.accountStatus !== AccountStatus.PENDING_VERIFICATION && user.accountStatus !== AccountStatus.ACTIVE)) return {};
    return this.issue(user.id, phone);
  }
}
