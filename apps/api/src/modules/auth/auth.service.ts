import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, randomUUID } from 'crypto';
import {
  AuthenticatedUserDto,
  ClientPlatform as SharedClientPlatform,
  ERROR_CODES,
  normalizeEmail,
  normalizeEthiopianPhone,
  SubscriptionPlanCode,
} from '@safeher/shared';
import { AuthRateLimitService } from '../../common/auth/auth-rate-limit.service';
import { PasswordService } from '../../common/auth/password.service';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_TOKEN_TTL_DAYS,
  TokenService,
} from '../../common/auth/token.service';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { AppEnv } from '../../common/config/env.schema';
import { EncryptionService } from '../../common/crypto/encryption.service';
import { anonymizeIpPrefix } from '../../common/crypto/redaction';
import { MailService } from '../../common/mail/mail.service';
import {
  AccountStatus,
  ActorType,
  AuthTokenPurpose,
  ClientPlatform,
  ConsentType,
  Locale,
  NotificationCategory,
} from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { serializeAuthenticatedUser, USER_DETAILS_INCLUDE } from '../users/user-serializer';
import {
  ForgotPasswordDto,
  LoginDto,
  ResetPasswordDto,
  ResendVerificationDto,
  VerifyEmailDto,
} from './dto/auth-actions.dto';
import { RegisterDto } from './dto/register.dto';
import { PhoneOtpService } from './phone-otp.service';

export interface AuthSessionTokens {
  user: AuthenticatedUserDto;
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}

export interface RequestContextMeta {
  rawIp?: string | null;
  userAgent?: string | null;
  requestId?: string | null;
  platform: SharedClientPlatform;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly encryption: EncryptionService,
    private readonly passwordService: PasswordService,
    private readonly tokenService: TokenService,
    private readonly rateLimiter: AuthRateLimitService,
    private readonly mailService: MailService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService<AppEnv, true>,
    private readonly phoneOtp?: PhoneOtpService,
  ) {}

  async register(
    dto: RegisterDto,
    ctx: RequestContextMeta,
  ): Promise<{ requiresEmailVerification: boolean; verificationMethod?: 'phone'; developmentCode?: string; message: string }> {
    if (!dto.isAdultConfirmed) {
      throw new BadRequestException({
        code: ERROR_CODES.ADULT_AGE_REQUIRED,
        message: 'You must confirm you are aged 18 or above to register for SafeHer.',
      });
    }
    if (!dto.acceptedTermsAndPrivacy) {
      throw new BadRequestException({
        code: ERROR_CODES.CONSENT_REQUIRED,
        message: 'Explicit consent to the SafeHer Privacy Policy and Terms is required.',
      });
    }

    const canonicalEmail = dto.email ? normalizeEmail(dto.email) : null;
    const emailBlindIndex = canonicalEmail ? this.encryption.computeBlindIndex(canonicalEmail) : null;

    let canonicalPhone: string | null = null;
    let phoneBlindIndex: string | null = null;
    if (dto.phone && dto.phone.trim().length > 0) {
      canonicalPhone = normalizeEthiopianPhone(dto.phone);
      if (!canonicalPhone) {
        throw new BadRequestException({
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Phone number must be a valid Ethiopian mobile number (+2519... or +2517...).',
        });
      }
      phoneBlindIndex = this.encryption.computeBlindIndex(canonicalPhone);
    }

    if (!canonicalEmail && !canonicalPhone) throw new BadRequestException('Provide a valid phone or email.');
    if (canonicalPhone) {
      if (!this.phoneOtp) throw new BadRequestException('Phone verification unavailable.');
      this.phoneOtp.assertAvailable();
    }
    const existingByEmail = emailBlindIndex ? await this.prisma.user.findUnique({
      where: { emailBlindIndex }, select: { id: true },
    }) : null;
    if (existingByEmail) {
      throw new ConflictException({
        code: ERROR_CODES.EMAIL_ALREADY_REGISTERED,
        message: 'An account with this email is already registered.',
      });
    }

    if (phoneBlindIndex) {
      const existingByPhone = await this.prisma.user.findUnique({
        where: { phoneBlindIndex },
        select: { id: true },
      });
      if (existingByPhone) {
        throw new ConflictException({
          code: ERROR_CODES.PHONE_ALREADY_REGISTERED,
          message: 'An account with this phone number is already registered.',
        });
      }
    }

    const passwordHash = await this.passwordService.hash(dto.password);
    const rawVerifyToken = this.encryption.generateOpaqueToken(48);
    const verifyTokenHash = this.encryption.hashToken(rawVerifyToken);
    const policyVersion = this.configService.get('POLICY_VERSION', { infer: true });
    const locale = dto.preferredLocale ?? Locale.en;
    const ipPrefix = anonymizeIpPrefix(ctx.rawIp);

    const freePlan = await this.ensureFreePlanExists();

    const createdUser = await this.prisma.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          emailEncrypted: canonicalEmail ? this.encryption.encrypt(canonicalEmail) : null,
          emailBlindIndex,
          phoneEncrypted: canonicalPhone ? this.encryption.encrypt(canonicalPhone) : null,
          phoneBlindIndex,
          passwordHash,
          isEmailVerified: false,
          isPhoneVerified: false,
          isAdultConfirmed: true,
          accountStatus: AccountStatus.PENDING_VERIFICATION,
          preferredLocale: locale,
          keyVersion: this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true }),
          profile: {
            create: {
              displayNameEncrypted: dto.displayName?.trim()
                ? this.encryption.encrypt(dto.displayName.trim())
                : null,
              city: 'Addis Ababa',
              keyVersion: this.configService.get('CURRENT_ENCRYPTION_KEY_VERSION', { infer: true }),
            },
          },
          privacySettings: {
            create: {
              allowLocationInSos: Boolean(dto.allowLocationInSos),
              allowLocationInJourney: Boolean(dto.allowLocationInJourney),
              discreetModeEnabled: false,
              locationRetentionHours: this.configService.get('LOCATION_RETENTION_DEFAULT_HOURS', {
                infer: true,
              }),
            },
          },
        },
      });

      const consentRows = [
        {
          userId: user.id,
          consentType: ConsentType.TERMS_AND_PRIVACY as ConsentType,
          policyVersion,
          granted: true,
          ipPrefix,
        },
        {
          userId: user.id,
          consentType: ConsentType.AGE_18_PLUS_CONFIRMATION,
          policyVersion,
          granted: true,
          ipPrefix,
        },
      ];
      if (dto.allowLocationInSos) {
        consentRows.push({
          userId: user.id,
          consentType: ConsentType.LOCATION_SHARING_SOS,
          policyVersion,
          granted: true,
          ipPrefix,
        });
      }
      if (dto.allowLocationInJourney) {
        consentRows.push({
          userId: user.id,
          consentType: ConsentType.LOCATION_SHARING_JOURNEY,
          policyVersion,
          granted: true,
          ipPrefix,
        });
      }
      await tx.userConsent.createMany({ data: consentRows });

      await tx.notificationPreference.createMany({
        data: Object.values(NotificationCategory).map((category) => ({
          userId: user.id,
          category,
          inAppEnabled: true,
          emailEnabled: true,
          smsEnabled: true,
          pushEnabled: false,
          neutralPreviewOnly: true,
        })),
      });

      await tx.subscription.create({
        data: {
          userId: user.id,
          planId: freePlan.id,
          currentPeriodStart: new Date(),
        },
      });

      if (canonicalEmail) await tx.authToken.create({
        data: {
          userId: user.id,
          purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
          tokenHash: verifyTokenHash,
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });

      return user;
    });

    if (canonicalEmail) await this.mailService.sendVerificationEmail({
      to: canonicalEmail, token: rawVerifyToken, locale,
    });
    const phoneChallenge = canonicalPhone && this.phoneOtp
      ? await this.phoneOtp.issue(createdUser.id, canonicalPhone) : null;

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: createdUser.id,
      action: 'USER_REGISTERED',
      targetType: 'USER',
      targetId: createdUser.id,
      metadata: { locale },
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    if (phoneChallenge) return {
      requiresEmailVerification: false, verificationMethod: 'phone',
      ...phoneChallenge, message: 'Enter your phone verification code to continue.',
    };
    return {
      requiresEmailVerification: true,
      message: 'Account created. Please check your email to verify your address before signing in.',
    };
  }

  async login(dto: LoginDto, ctx: RequestContextMeta): Promise<AuthSessionTokens> {
    const rawIdentifier = dto.identifier.trim();
    const normalizedPhone = normalizeEthiopianPhone(rawIdentifier);
    const canonical = normalizedPhone ?? normalizeEmail(rawIdentifier);
    const blindIndex = this.encryption.computeBlindIndex(canonical);
    const ipPrefix = anonymizeIpPrefix(ctx.rawIp);

    await this.rateLimiter.assertNotLocked(blindIndex, ipPrefix);

    const user = await this.prisma.user.findFirst({
      where: normalizedPhone
        ? { phoneBlindIndex: blindIndex }
        : { emailBlindIndex: blindIndex },
      include: USER_DETAILS_INCLUDE,
    });

    const passwordMatches = await this.passwordService.verifyOrDummy(
      user?.passwordHash,
      dto.password,
    );

    if (!user || user.deletedAt !== null || !passwordMatches) {
      await this.rateLimiter.recordFailure(blindIndex, ipPrefix);
      await this.auditLog.record({
        actorType: ActorType.SYSTEM,
        action: 'USER_LOGIN_FAILED',
        targetType: 'USER',
        targetId: user?.id ?? null,
        metadata: { reason: 'INVALID_CREDENTIALS' },
        rawIp: ctx.rawIp,
        requestId: ctx.requestId,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.INVALID_CREDENTIALS,
        message: 'Invalid email/phone or password.',
      });
    }

    if (user.accountStatus === AccountStatus.SUSPENDED) {
      throw new ForbiddenException({
        code: ERROR_CODES.ACCOUNT_SUSPENDED,
        message: 'This account has been suspended.',
      });
    }

    if ((normalizedPhone ? !user.isPhoneVerified : !user.isEmailVerified) || user.accountStatus !== AccountStatus.ACTIVE) {

      throw new ForbiddenException({
        code: normalizedPhone ? ERROR_CODES.PHONE_NOT_VERIFIED : ERROR_CODES.EMAIL_NOT_VERIFIED,
        message: 'Please verify your sign-in contact before signing in.',
      });
    }

    await this.rateLimiter.clearIdentifierFailures(blindIndex);

    const rawRefreshToken = this.encryption.generateOpaqueToken(48);
    const refreshTokenHash = this.encryption.hashToken(rawRefreshToken);
    const tokenFamilyId = randomUUID();
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    const session = await this.prisma.userSession.create({
      data: {
        userId: user.id,
        refreshTokenHash,
        tokenFamilyId,
        clientPlatform:
          ctx.platform === SharedClientPlatform.MOBILE
            ? ClientPlatform.mobile
            : ClientPlatform.web,
        userAgentHash: ctx.userAgent ? hashUserAgent(ctx.userAgent) : null,
        ipPrefix,
        expiresAt,
      },
    });

    const accessToken = this.tokenService.signUserAccessToken({
      sub: user.id,
      sid: session.id,
      ver: 1,
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: user.id,
      action: 'USER_LOGIN_SUCCEEDED',
      targetType: 'USER_SESSION',
      targetId: session.id,
      metadata: { platform: ctx.platform },
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    return {
      user: serializeAuthenticatedUser(user, this.encryption),
      accessToken,
      refreshToken: rawRefreshToken,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  async refresh(
    rawRefreshToken: string,
    ctx: RequestContextMeta,
  ): Promise<AuthSessionTokens> {
    const tokenHash = this.encryption.hashToken(rawRefreshToken);
    const existingSession = await this.prisma.userSession.findUnique({
      where: { refreshTokenHash: tokenHash },
    });

    if (!existingSession) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Invalid refresh token',
      });
    }

    // Reuse detection: if an already-rotated/revoked token is replayed, revoke entire token family.
    if (existingSession.isRevoked) {
      await this.prisma.userSession.updateMany({
        where: { tokenFamilyId: existingSession.tokenFamilyId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      });
      await this.auditLog.record({
        actorType: ActorType.SYSTEM,
        actorId: existingSession.userId,
        action: 'REFRESH_TOKEN_REUSE_DETECTED',
        targetType: 'USER_SESSION',
        targetId: existingSession.id,
        metadata: { tokenFamilyId: existingSession.tokenFamilyId },
        rawIp: ctx.rawIp,
        requestId: ctx.requestId,
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.TOKEN_REUSE_DETECTED,
        message: 'Session security anomaly detected. Please sign in again.',
      });
    }

    if (existingSession.expiresAt <= new Date()) {
      await this.prisma.userSession.update({
        where: { id: existingSession.id },
        data: { isRevoked: true, revokedAt: new Date() },
      });
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Refresh token expired',
      });
    }

    const user = await this.prisma.user.findUnique({
      where: { id: existingSession.userId },
      include: USER_DETAILS_INCLUDE,
    });

    if (!user || user.deletedAt !== null || user.accountStatus !== AccountStatus.ACTIVE) {
      throw new UnauthorizedException({
        code: ERROR_CODES.UNAUTHORIZED,
        message: 'Account is not active',
      });
    }

    const nextRawRefreshToken = this.encryption.generateOpaqueToken(48);
    const nextRefreshTokenHash = this.encryption.hashToken(nextRawRefreshToken);
    const nextExpiresAt = new Date(Date.now() + REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);

    const newSession = await this.prisma.$transaction(async (tx) => {
      await tx.userSession.update({
        where: { id: existingSession.id },
        data: { isRevoked: true, revokedAt: new Date() },
      });

      return tx.userSession.create({
        data: {
          userId: user.id,
          refreshTokenHash: nextRefreshTokenHash,
          tokenFamilyId: existingSession.tokenFamilyId,
          clientPlatform:
            ctx.platform === SharedClientPlatform.MOBILE
              ? ClientPlatform.mobile
              : ClientPlatform.web,
          userAgentHash: ctx.userAgent ? hashUserAgent(ctx.userAgent) : null,
          ipPrefix: anonymizeIpPrefix(ctx.rawIp),
          expiresAt: nextExpiresAt,
        },
      });
    });

    const accessToken = this.tokenService.signUserAccessToken({
      sub: user.id,
      sid: newSession.id,
      ver: 1,
    });

    return {
      user: serializeAuthenticatedUser(user, this.encryption),
      accessToken,
      refreshToken: nextRawRefreshToken,
      expiresInSeconds: ACCESS_TOKEN_TTL_SECONDS,
    };
  }

  async logout(userId: string, sessionId: string, ctx: RequestContextMeta): Promise<{ ok: true }> {
    await this.prisma.userSession.updateMany({
      where: { id: sessionId, userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'USER_LOGOUT',
      targetType: 'USER_SESSION',
      targetId: sessionId,
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    return { ok: true };
  }

  async logoutAll(userId: string, ctx: RequestContextMeta): Promise<{ ok: true }> {
    await this.prisma.userSession.updateMany({
      where: { userId, isRevoked: false },
      data: { isRevoked: true, revokedAt: new Date() },
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'USER_LOGOUT_ALL',
      targetType: 'USER',
      targetId: userId,
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    return { ok: true };
  }

  async verifyEmail(dto: VerifyEmailDto, ctx: RequestContextMeta): Promise<{ verified: true }> {
    const tokenHash = this.encryption.hashToken(dto.token);
    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash },
    });

    if (
      !record ||
      record.purpose !== AuthTokenPurpose.EMAIL_VERIFICATION ||
      record.consumedAt !== null ||
      record.expiresAt <= new Date()
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
        message: 'Verification link is invalid or has expired.',
      });
    }

    await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      const consumed = await tx.authToken.updateMany({
        where: { id: record.id, consumedAt: null, expiresAt: { gt: now } },
        data: { consumedAt: now },
      });
      if (consumed.count !== 1) {
        throw new BadRequestException({
          code: ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
          message: 'Verification link is invalid or has expired.',
        });
      }
      const activated = await tx.user.updateMany({
        where: { id: record.userId, accountStatus: { in: [AccountStatus.PENDING_VERIFICATION, AccountStatus.ACTIVE] }, deletedAt: null },
        data: { isEmailVerified: true },
      });
      if (activated.count !== 1) {
        throw new BadRequestException({
          code: ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
          message: 'This account cannot be activated using this link.',
        });
      }
      await tx.user.updateMany({
        where: { id: record.userId, accountStatus: AccountStatus.PENDING_VERIFICATION, phoneBlindIndex: null },
        data: { accountStatus: AccountStatus.ACTIVE },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: record.userId,
      action: 'USER_EMAIL_VERIFIED',
      targetType: 'USER',
      targetId: record.userId,
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    return { verified: true };
  }

  async resendVerification(dto: ResendVerificationDto): Promise<{ message: string }> {
    const canonicalEmail = normalizeEmail(dto.email);
    const emailBlindIndex = this.encryption.computeBlindIndex(canonicalEmail);
    const user = await this.prisma.user.findUnique({
      where: { emailBlindIndex },
    });

    if (user && user.deletedAt === null && !user.isEmailVerified) {
      const rawToken = this.encryption.generateOpaqueToken(48);
      const tokenHash = this.encryption.hashToken(rawToken);

      await this.prisma.$transaction(async (tx) => {
        await tx.authToken.updateMany({
          where: {
            userId: user.id,
            purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
            consumedAt: null,
          },
          data: { consumedAt: new Date() },
        });
        await tx.authToken.create({
          data: {
            userId: user.id,
            purpose: AuthTokenPurpose.EMAIL_VERIFICATION,
            tokenHash,
            expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
          },
        });
      });

      await this.mailService.sendVerificationEmail({
        to: canonicalEmail,
        token: rawToken,
        locale: user.preferredLocale,
      });
    }

    return {
      message: 'If an unverified account exists for that email, a verification link has been sent.',
    };
  }

  async forgotPassword(dto: ForgotPasswordDto, ctx: RequestContextMeta): Promise<{ message: string }> {
    const canonicalEmail = normalizeEmail(dto.email);
    const emailBlindIndex = this.encryption.computeBlindIndex(canonicalEmail);
    const user = await this.prisma.user.findUnique({
      where: { emailBlindIndex },
    });

    if (user && user.deletedAt === null && user.isEmailVerified && user.accountStatus === AccountStatus.ACTIVE) {
      const rawToken = this.encryption.generateOpaqueToken(48);
      const tokenHash = this.encryption.hashToken(rawToken);

      await this.prisma.$transaction(async (tx) => {
        await tx.authToken.updateMany({
          where: {
            userId: user.id,
            purpose: AuthTokenPurpose.PASSWORD_RESET,
            consumedAt: null,
          },
          data: { consumedAt: new Date() },
        });
        await tx.authToken.create({
          data: {
            userId: user.id,
            purpose: AuthTokenPurpose.PASSWORD_RESET,
            tokenHash,
            expiresAt: new Date(Date.now() + 15 * 60 * 1000),
          },
        });
      });

      await this.mailService.sendPasswordResetEmail({
        to: canonicalEmail,
        token: rawToken,
        locale: user.preferredLocale,
      });

      await this.auditLog.record({
        actorType: ActorType.USER,
        actorId: user.id,
        action: 'PASSWORD_RESET_REQUESTED',
        targetType: 'USER',
        targetId: user.id,
        rawIp: ctx.rawIp,
        requestId: ctx.requestId,
      });
    }

    return {
      message: 'If an active account matches that email, a password reset link has been sent.',
    };
  }

  async resetPassword(dto: ResetPasswordDto, ctx: RequestContextMeta): Promise<{ reset: true }> {
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).{10,128}$/.test(dto.newPassword)) {
      throw new BadRequestException({
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'New password must be 10-128 characters and include uppercase, lowercase, and a number.',
      });
    }

    const tokenHash = this.encryption.hashToken(dto.token);
    const record = await this.prisma.authToken.findUnique({
      where: { tokenHash },
    });

    if (
      !record ||
      record.purpose !== AuthTokenPurpose.PASSWORD_RESET ||
      record.consumedAt !== null ||
      record.expiresAt <= new Date()
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.INVALID_OR_EXPIRED_TOKEN,
        message: 'Password reset link is invalid or has expired.',
      });
    }

    const newHash = await this.passwordService.hash(dto.newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.authToken.update({
        where: { id: record.id },
        data: { consumedAt: new Date() },
      });
      await tx.user.update({
        where: { id: record.userId },
        data: { passwordHash: newHash },
      });
      await tx.userSession.updateMany({
        where: { userId: record.userId, isRevoked: false },
        data: { isRevoked: true, revokedAt: new Date() },
      });
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: record.userId,
      action: 'PASSWORD_RESET_COMPLETED',
      targetType: 'USER',
      targetId: record.userId,
      rawIp: ctx.rawIp,
      requestId: ctx.requestId,
    });

    return { reset: true };
  }

  private async ensureFreePlanExists() {
    return this.prisma.subscriptionPlan.upsert({
      where: { code: SubscriptionPlanCode.FREE },
      update: {},
      create: {
        code: SubscriptionPlanCode.FREE,
        nameEn: 'Essential Safety (Free)',
        priceEtb: 0,
        durationDays: null,
        featureLimits: { maxTrustedContacts: 5, sosIncluded: true, journeysIncluded: true },
      },
    });
  }
}

function hashUserAgent(userAgent: string): string {
  return createHash('sha256').update(userAgent.slice(0, 256), 'utf8').digest('hex');
}
