import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { NotificationsModule } from '../notifications/notifications.module';
import { JourneysController } from './journeys.controller';
import { JourneysService } from './journeys.service';
import { JourneyWorker, JourneyScheduler, JOURNEY_QUEUE } from './journeys.worker';
@Module({
  imports: [BullModule.registerQueue({ name: JOURNEY_QUEUE }), NotificationsModule],
  controllers: [JourneysController],
  providers: [JourneysService, JourneyWorker, JourneyScheduler],
})
export class JourneysModule {}
