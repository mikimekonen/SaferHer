import { Module } from '@nestjs/common';
import { SandboxEmailNotificationAdapter } from './adapters/sandbox-email.adapter';
import { SandboxSmsNotificationAdapter } from './adapters/sandbox-sms.adapter';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Module({
  controllers: [NotificationsController],
  providers: [
    SandboxEmailNotificationAdapter,
    SandboxSmsNotificationAdapter,
    NotificationsService,
  ],
  exports: [
    NotificationsService,
    SandboxEmailNotificationAdapter,
    SandboxSmsNotificationAdapter,
  ],
})
export class NotificationsModule {}
