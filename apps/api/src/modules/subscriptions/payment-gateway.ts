import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { PaymentProvider } from '../../generated/prisma/client';
export abstract class PaymentGateway {
  abstract readonly provider: PaymentProvider;
  abstract assertAvailable(): void;
  abstract start(input: { idempotencyKey: string; amountEtb: number; currency: 'ETB' }): Promise<{ reference: string; checkoutUrl: string }>;
  abstract verify(reference: string): Promise<{ reference: string; amountEtb: number; currency: string; succeeded: boolean }>;
}
@Injectable()
export class UnconfiguredPaymentGateway extends PaymentGateway {
  readonly provider = PaymentProvider.SANDBOX;
  assertAvailable(): never { throw new ServiceUnavailableException('Payment provider is not configured.'); }
  async start(): Promise<never> { return this.assertAvailable(); }
  async verify(): Promise<never> { return this.assertAvailable(); }
}
