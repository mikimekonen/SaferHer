import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PaymentTransactionStatus, SubscriptionStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { PaymentGateway } from './payment-gateway';
@Injectable()
export class SubscriptionsService {
  constructor(private readonly prisma: PrismaService, private readonly gateway: PaymentGateway) {}
  plans() { return this.prisma.subscriptionPlan.findMany({ where: { isActive: true }, orderBy: { priceEtb: 'asc' } }); }
  async history(userId: string) {
    const [subscriptions, transactions] = await Promise.all([
      this.prisma.subscription.findMany({ where: { userId }, include: { plan: true }, orderBy: { createdAt: 'desc' } }),
      this.prisma.paymentTransaction.findMany({ where: { userId }, orderBy: { createdAt: 'desc' }, take: 100 }),
    ]);
    return { subscriptions, transactions };
  }
  async checkout(userId: string, planCode: string, requestId: string) {
    this.gateway.assertAvailable();
    const plan = await this.prisma.subscriptionPlan.findFirst({ where: { code: planCode, isActive: true, priceEtb: { gt: 0 } } });
    if (!plan || !plan.durationDays) throw new BadRequestException('Plan unavailable.');
    const key = userId + ':' + requestId;
    if (await this.prisma.paymentTransaction.findUnique({ where: { idempotencyKey: key } }))
      throw new ConflictException('Checkout already requested. Review payment history.');
    const transaction = await this.prisma.$transaction(async (tx) => {
      const sub = await tx.subscription.create({ data: { userId, planId: plan.id, status: SubscriptionStatus.PENDING,
        provider: this.gateway.provider, currentPeriodStart: new Date() } });
      return tx.paymentTransaction.create({ data: { userId, subscriptionId: sub.id, idempotencyKey: key,
        provider: this.gateway.provider, amountEtb: plan.priceEtb, currency: 'ETB', status: PaymentTransactionStatus.INITIATED } });
    });
    try {
      const checkout = await this.gateway.start({ idempotencyKey: key, amountEtb: plan.priceEtb, currency: 'ETB' });
      const url = new URL(checkout.checkoutUrl);
      if (url.protocol !== 'https:') throw new Error('Invalid checkout URL');
      await this.prisma.paymentTransaction.update({ where: { id: transaction.id }, data: { providerTxRef: checkout.reference, status: PaymentTransactionStatus.PENDING } });
      return { transactionId: transaction.id, checkoutUrl: url.toString() };
    } catch {
      // Keep the initiated record for reconciliation if the provider timed out after accepting it.
      throw new ConflictException('Checkout could not be confirmed. Contact support before retrying.');
    }
  }
  async verify(userId: string, id: string) {
    this.gateway.assertAvailable();
    const row = await this.prisma.paymentTransaction.findFirst({ where: { id, userId }, include: { subscription: { include: { plan: true } } } });
    if (!row || !row.subscription || !row.providerTxRef || row.provider !== this.gateway.provider) throw new NotFoundException();
    if (row.status === PaymentTransactionStatus.SUCCEEDED) return { status: row.status };
    const result = await this.gateway.verify(row.providerTxRef);
    if (result.reference !== row.providerTxRef || result.amountEtb !== row.amountEtb || result.currency !== row.currency)
      throw new BadRequestException('Payment verification mismatch.');
    if (!result.succeeded) return { status: 'PENDING' };
    const duration = row.subscription.plan.durationDays;
    if (!duration) throw new BadRequestException('Invalid plan duration.');
    const now = new Date();
    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.paymentTransaction.updateMany({ where: { id, userId, status: PaymentTransactionStatus.PENDING },
        data: { status: PaymentTransactionStatus.SUCCEEDED } });
      if (claimed.count !== 1) throw new ConflictException('Payment already processed.');
      await tx.subscription.update({ where: { id: row.subscription!.id }, data: {
        status: SubscriptionStatus.ACTIVE, currentPeriodStart: now, currentPeriodEnd: new Date(now.getTime() + duration * 86400000),
      } });
    });
    return { status: 'SUCCEEDED' };
  }
}
