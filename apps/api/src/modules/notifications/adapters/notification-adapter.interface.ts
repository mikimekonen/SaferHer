import { Locale, NotificationChannel } from '../../../generated/prisma/client';

export interface DispatchExternalPayload {
  recipientName: string;
  destination: string;
  locale: Locale;
  subject: string;
  messageText: string;
  messageHtml?: string;
  neutralPreviewOnly: boolean;
  category: 'SOS' | 'JOURNEY';
  alertId?: string;
  recipientId?: string;
}

export interface AdapterDispatchResult {
  providerName: string;
  providerMessageId: string | null;
  status: 'SUBMITTED' | 'PROVIDER_ACCEPTED' | 'DELIVERED' | 'FAILED';
  retryable: boolean;
  failureCode?: string;
  failureReason?: string;
  providerAckAt?: Date;
}

export interface NotificationChannelAdapter {
  readonly channel: NotificationChannel;
  readonly providerName: string;
  dispatch(payload: DispatchExternalPayload): Promise<AdapterDispatchResult>;
}
