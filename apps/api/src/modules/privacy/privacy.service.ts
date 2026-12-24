import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  ConsentType as SharedConsentType,
  ERROR_CODES,
  PrivacySettingsDto,
  UserConsentRecordDto,
} from '@safeher/shared';
import { AuditLogService } from '../../common/audit/audit-log.service';
import { AppEnv } from '../../common/config/env.schema';
import { anonymizeIpPrefix } from '../../common/crypto/redaction';
import { ActorType, ConsentType } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { RecordConsentDto, UpdatePrivacySettingsDto } from './dto/privacy.dto';

@Injectable()
export class PrivacyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLog: AuditLogService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async getSettings(userId: string): Promise<PrivacySettingsDto> {
    const defaultHours = this.configService.get('LOCATION_RETENTION_DEFAULT_HOURS', { infer: true });
    const settings = await this.prisma.privacySettings.upsert({
      where: { userId },
      update: {},
      create: {
        userId,
        allowLocationInSos: false,
        allowLocationInJourney: false,
        discreetModeEnabled: false,
        locationRetentionHours: defaultHours,
      },
    });

    return {
      allowLocationInSos: settings.allowLocationInSos,
      allowLocationInJourney: settings.allowLocationInJourney,
      discreetModeEnabled: settings.discreetModeEnabled,
      locationRetentionHours: settings.locationRetentionHours,
    };
  }

  async updateSettings(
    userId: string,
    dto: UpdatePrivacySettingsDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<PrivacySettingsDto> {
    const policyVersion = this.configService.get('POLICY_VERSION', { infer: true });
    const ipPrefix = anonymizeIpPrefix(meta.rawIp);

    const updated = await this.prisma.$transaction(async (tx) => {
      const current = await tx.privacySettings.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          allowLocationInSos: false,
          allowLocationInJourney: false,
          discreetModeEnabled: false,
          locationRetentionHours: this.configService.get('LOCATION_RETENTION_DEFAULT_HOURS', {
            infer: true,
          }),
        },
      });

      const next = await tx.privacySettings.update({
        where: { userId },
        data: {
          ...(dto.allowLocationInSos !== undefined
            ? { allowLocationInSos: dto.allowLocationInSos }
            : {}),
          ...(dto.allowLocationInJourney !== undefined
            ? { allowLocationInJourney: dto.allowLocationInJourney }
            : {}),
          ...(dto.discreetModeEnabled !== undefined
            ? { discreetModeEnabled: dto.discreetModeEnabled }
            : {}),
          ...(dto.locationRetentionHours !== undefined
            ? { locationRetentionHours: dto.locationRetentionHours }
            : {}),
        },
      });

      if (
        dto.allowLocationInSos !== undefined &&
        dto.allowLocationInSos !== current.allowLocationInSos
      ) {
        await tx.userConsent.create({
          data: {
            userId,
            consentType: ConsentType.LOCATION_SHARING_SOS,
            policyVersion,
            granted: dto.allowLocationInSos,
            ipPrefix,
            revokedAt: dto.allowLocationInSos ? null : new Date(),
          },
        });
      }

      if (
        dto.allowLocationInJourney !== undefined &&
        dto.allowLocationInJourney !== current.allowLocationInJourney
      ) {
        await tx.userConsent.create({
          data: {
            userId,
            consentType: ConsentType.LOCATION_SHARING_JOURNEY,
            policyVersion,
            granted: dto.allowLocationInJourney,
            ipPrefix,
            revokedAt: dto.allowLocationInJourney ? null : new Date(),
          },
        });
      }

      return next;
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: 'PRIVACY_SETTINGS_UPDATED',
      targetType: 'PRIVACY_SETTINGS',
      targetId: userId,
      metadata: {
        allowLocationInSos: updated.allowLocationInSos,
        allowLocationInJourney: updated.allowLocationInJourney,
        discreetModeEnabled: updated.discreetModeEnabled,
        locationRetentionHours: updated.locationRetentionHours,
      },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return {
      allowLocationInSos: updated.allowLocationInSos,
      allowLocationInJourney: updated.allowLocationInJourney,
      discreetModeEnabled: updated.discreetModeEnabled,
      locationRetentionHours: updated.locationRetentionHours,
    };
  }

  async listConsents(userId: string): Promise<UserConsentRecordDto[]> {
    const rows = await this.prisma.userConsent.findMany({
      where: { userId },
      orderBy: { grantedAt: 'desc' },
      take: 100,
    });

    return rows.map((row) => ({
      id: row.id,
      consentType: row.consentType as unknown as SharedConsentType,
      policyVersion: row.policyVersion,
      granted: row.granted,
      grantedAt: row.grantedAt.toISOString(),
      revokedAt: row.revokedAt ? row.revokedAt.toISOString() : null,
    }));
  }

  async recordConsent(
    userId: string,
    dto: RecordConsentDto,
    meta: { rawIp?: string | null; requestId?: string | null },
  ): Promise<UserConsentRecordDto> {
    if (
      !dto.granted &&
      (dto.consentType === ConsentType.TERMS_AND_PRIVACY ||
        dto.consentType === ConsentType.AGE_18_PLUS_CONFIRMATION)
    ) {
      throw new BadRequestException({
        code: ERROR_CODES.CONSENT_REQUIRED,
        message: 'To withdraw mandatory policy consent, please use account deletion.',
      });
    }

    const policyVersion = this.configService.get('POLICY_VERSION', { infer: true });
    const ipPrefix = anonymizeIpPrefix(meta.rawIp);

    const record = await this.prisma.$transaction(async (tx) => {
      const created = await tx.userConsent.create({
        data: {
          userId,
          consentType: dto.consentType,
          policyVersion,
          granted: dto.granted,
          ipPrefix,
          revokedAt: dto.granted ? null : new Date(),
        },
      });

      if (dto.consentType === ConsentType.LOCATION_SHARING_SOS) {
        await tx.privacySettings.updateMany({
          where: { userId },
          data: { allowLocationInSos: dto.granted },
        });
      } else if (dto.consentType === ConsentType.LOCATION_SHARING_JOURNEY) {
        await tx.privacySettings.updateMany({
          where: { userId },
          data: { allowLocationInJourney: dto.granted },
        });
      }

      return created;
    });

    await this.auditLog.record({
      actorType: ActorType.USER,
      actorId: userId,
      action: dto.granted ? 'USER_CONSENT_GRANTED' : 'USER_CONSENT_REVOKED',
      targetType: 'USER_CONSENT',
      targetId: record.id,
      metadata: { consentType: dto.consentType, policyVersion },
      rawIp: meta.rawIp,
      requestId: meta.requestId,
    });

    return {
      id: record.id,
      consentType: record.consentType as unknown as SharedConsentType,
      policyVersion: record.policyVersion,
      granted: record.granted,
      grantedAt: record.grantedAt.toISOString(),
      revokedAt: record.revokedAt ? record.revokedAt.toISOString() : null,
    };
  }
}
