import { Module } from '@nestjs/common';
import { PaymentGateway, UnconfiguredPaymentGateway } from './payment-gateway';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';
@Module({ controllers: [SubscriptionsController], providers: [SubscriptionsService, { provide: PaymentGateway, useClass: UnconfiguredPaymentGateway }] })
export class SubscriptionsModule {}
