import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { SosDispatchProcessor } from '../../workers/sos-dispatch.processor';
import { NotificationsModule } from '../notifications/notifications.module';
import { SOS_DISPATCH_QUEUE, SosDispatcherService } from './sos-dispatcher.service';
import { SosController } from './sos.controller';
import { SosService } from './sos.service';

@Module({
  imports: [
    NotificationsModule,
    BullModule.registerQueue({
      name: SOS_DISPATCH_QUEUE,
    }),
  ],
  controllers: [SosController],
  providers: [SosService, SosDispatcherService, SosDispatchProcessor],
  exports: [SosService, SosDispatcherService],
})
export class SosModule {}
