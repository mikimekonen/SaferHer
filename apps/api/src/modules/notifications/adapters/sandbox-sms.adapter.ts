import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppEnv } from '../../../common/config/env.schema';
import { NotificationChannel } from '../../../generated/prisma/client';
import {
  AdapterDispatchResult,
  DispatchExternalPayload,
  NotificationChannelAdapter,
} from './notification-adapter.interface';

export interface SandboxSmsOutboxRecord {
  providerMessageId: string;
  to: string;
  category: 'SOS' | 'JOURNEY';
  alertId?: string;
  createdAt: string;
}

@Injectable()
export class SandboxSmsNotificationAdapter implements NotificationChannelAdapter {
  readonly channel = NotificationChannel.SMS;
  readonly providerName = 'sandbox-sms';
  private readonly logger = new Logger(SandboxSmsNotificationAdapter.name);
  private readonly sandboxSmsOutbox: SandboxSmsOutboxRecord[] = [];

  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  async dispatch(payload: DispatchExternalPayload): Promise<AdapterDispatchResult> {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    const mode = this.configService.get('NOTIFICATION_MODE', { infer: true });

    if (mode !== 'sandbox') {
      // Never claim live Ethiopian telecom SMS delivery without an authorized provider integration.
      return {
        providerName: 'unconfigured-sms-gateway',
        providerMessageId: null,
        status: 'FAILED',
        retryable: false,
        failureCode: 'SMS_PROVIDER_NOT_CONFIGURED',
        failureReason: 'Live telecom SMS provider integration is not configured yet.',
      };
    }

    if (nodeEnv !== 'production') {
      if (payload.destination.endsWith('0001')) {
        return {
          providerName: this.providerName,
          providerMessageId: null,
          status: 'FAILED',
          retryable: true,
          failureCode: 'PROVIDER_TIMEOUT',
          failureReason: 'Sandbox simulation: upstream SMS gateway timed out.',
        };
      }

      if (payload.destination.endsWith('0002')) {
        return {
          providerName: this.providerName,
          providerMessageId: null,
          status: 'FAILED',
          retryable: false,
          failureCode: 'RECIPIENT_REJECTED',
          failureReason: 'Sandbox simulation: carrier rejected unreachable destination number.',
        };
      }
    }

    const providerMessageId = `sms_sbx_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    this.sandboxSmsOutbox.push({
      providerMessageId,
      to: payload.destination,
      category: payload.category,
      alertId: payload.alertId,
      createdAt: new Date().toISOString(),
    });
    if (this.sandboxSmsOutbox.length > 100) {
      this.sandboxSmsOutbox.shift();
    }

    // Never log destination phone number or message body.
    this.logger.log(
      `Sandbox SMS accepted providerMessageId=${providerMessageId} alertId=${payload.alertId ?? 'n/a'}`,
    );

    // Strictly return PROVIDER_ACCEPTED (not DELIVERED) so the system never confuses provider handoff with handset delivery.
    return {
      providerName: this.providerName,
      providerMessageId,
      status: 'PROVIDER_ACCEPTED',
      retryable: false,
      providerAckAt: new Date(),
    };
  }

  getSandboxSmsOutbox(): readonly SandboxSmsOutboxRecord[] {
    return this.sandboxSmsOutbox;
  }

  clearSandboxSmsOutbox(): void {
    this.sandboxSmsOutbox.length = 0;
  }
}
