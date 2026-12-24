import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import {
  SOS_DISPATCH_JOB,
  SOS_DISPATCH_QUEUE,
  SosDispatcherService,
} from '../modules/sos/sos-dispatcher.service';

export interface SosDispatchJobPayload {
  alertId: string;
}

@Processor(SOS_DISPATCH_QUEUE)
export class SosDispatchProcessor extends WorkerHost {
  private readonly logger = new Logger(SosDispatchProcessor.name);

  constructor(private readonly sosDispatcher: SosDispatcherService) {
    super();
  }

  async process(job: Job<SosDispatchJobPayload, unknown, string>): Promise<unknown> {
    if (job.name !== SOS_DISPATCH_JOB) {
      return { ignored: true };
    }

    const maxAttempts = job.opts.attempts ?? 1;
    const isFinalAttempt = job.attemptsMade + 1 >= maxAttempts;
    this.logger.log(
      `Processing SOS dispatch jobId=${job.id} alertId=${job.data.alertId} attempt=${job.attemptsMade + 1}/${maxAttempts}`,
    );

    return this.sosDispatcher.processAlertDispatch(job.data.alertId, { isFinalAttempt });
  }
}
