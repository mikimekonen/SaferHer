import { Injectable } from '@nestjs/common';
import { ActorType, Prisma } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { anonymizeIpPrefix, redactSensitiveObject } from '../crypto/redaction';

export interface RecordAuditParams {
  actorType: ActorType;
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  metadata?: Record<string, unknown>;
  rawIp?: string | null;
  requestId?: string | null;
}

@Injectable()
export class AuditLogService {
  constructor(private readonly prisma: PrismaService) {}

  async record(params: RecordAuditParams): Promise<void> {
    const redactedMetadata = params.metadata
      ? (redactSensitiveObject(params.metadata) as Prisma.InputJsonValue)
      : undefined;

    await this.prisma.auditLog.create({
      data: {
        actorType: params.actorType,
        actorId: params.actorId ?? null,
        action: params.action,
        targetType: params.targetType,
        targetId: params.targetId ?? null,
        metadataRedacted: redactedMetadata,
        ipPrefix: anonymizeIpPrefix(params.rawIp),
        requestId: params.requestId ?? null,
      },
    });
  }
}
