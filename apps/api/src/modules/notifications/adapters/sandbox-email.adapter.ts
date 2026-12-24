import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AppEnv } from '../../../common/config/env.schema';
import { MailService } from '../../../common/mail/mail.service';
import { NotificationChannel } from '../../../generated/prisma/client';
import {
  AdapterDispatchResult,
  DispatchExternalPayload,
  NotificationChannelAdapter,
} from './notification-adapter.interface';

@Injectable()
export class SandboxEmailNotificationAdapter implements NotificationChannelAdapter {
  readonly channel = NotificationChannel.EMAIL;
  readonly providerName = 'sandbox-email';

  constructor(
    private readonly mailService: MailService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  async dispatch(payload: DispatchExternalPayload): Promise<AdapterDispatchResult> {
    const nodeEnv = this.configService.get('NODE_ENV', { infer: true });
    const mode = this.configService.get('NOTIFICATION_MODE', { infer: true });
    const lowerDest = payload.destination.toLowerCase();

    // Deterministic test failure triggers in non-production sandbox testing
    if (nodeEnv !== 'production' && mode === 'sandbox') {
      if (lowerDest.includes('fail-timeout@')) {
        return {
          providerName: this.providerName,
          providerMessageId: null,
          status: 'FAILED',
          retryable: true,
          failureCode: 'PROVIDER_TIMEOUT',
          failureReason: 'Sandbox simulation: SMTP relay timed out before acceptance.',
        };
      }
      if (lowerDest.includes('fail-delivery@')) {
        return {
          providerName: this.providerName,
          providerMessageId: null,
          status: 'FAILED',
          retryable: false,
          failureCode: 'MAILBOX_UNAVAILABLE',
          failureReason: 'Sandbox simulation: recipient mailbox rejected message.',
        };
      }
    }

    const safeSubject = payload.neutralPreviewOnly
      ? 'SafeHer Notification: Action Needed'
      : payload.subject;

    const sent = await this.mailService.sendOperationalEmail({
      to: payload.destination,
      subject: safeSubject,
      text: payload.messageText,
      html: payload.messageHtml ?? `<p>${escapeHtml(payload.messageText)}</p>`,
      template: payload.category === 'SOS' ? 'SOS_ALERT' : 'JOURNEY_ALERT',
      locale: payload.locale,
    });

    const now = new Date();
    if (nodeEnv !== 'production' && mode === 'sandbox' && lowerDest.includes('accepted-only@')) {
      return {
        providerName: this.providerName,
        providerMessageId: sent.messageId,
        status: 'PROVIDER_ACCEPTED',
        retryable: false,
        providerAckAt: now,
      };
    }

    return {
      providerName: mode === 'smtp' ? 'smtp-relay' : this.providerName,
      providerMessageId: sent.messageId,
      status: mode === 'sandbox' ? 'DELIVERED' : 'PROVIDER_ACCEPTED',
      retryable: false,
      providerAckAt: now,
    };
  }
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
