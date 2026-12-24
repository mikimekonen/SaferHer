import { createHmac } from 'crypto';
import { PhoneOtpService, DevelopmentPhoneOtpDelivery } from '../../src/modules/auth/phone-otp.service';
import { AuthTokenPurpose } from '../../src/generated/prisma/client';

describe('Phone OTP', () => {
  const phone = '+251911223344';
  function setup() {
    const tx = { authToken: { updateMany: jest.fn().mockResolvedValue({ count: 1 }), create: jest.fn().mockResolvedValue({}) },
      user: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const prisma = { $transaction: jest.fn((fn) => fn(tx)), user: { findUnique: jest.fn().mockResolvedValue({
      id: 'user', deletedAt: null, accountStatus: 'PENDING_VERIFICATION', isPhoneVerified: false,
    }) } };
    const encryption = { computeBlindIndex: (s: string) => createHmac('sha256', 'test-key').update(s).digest('hex') };
    const limiter = { assertWithinQuota: jest.fn(), assertNotLocked: jest.fn(), recordFailure: jest.fn(), clearIdentifierFailures: jest.fn() };
    const delivery = { assertAvailable: jest.fn(), send: jest.fn(async (_phone: string, code: string) => ({ developmentCode: code })) };
    const service = new PhoneOtpService(prisma as never, encryption as never, limiter as never, delivery as never, {} as never);
    return { service, tx, prisma, encryption, limiter, delivery };
  }
  it('stores a scoped hash with a short expiry and sends only through the provider', async () => {
    const { service, tx, encryption, delivery } = setup();
    const result = await service.issue('user', phone);
    expect(result.developmentCode).toMatch(/^\d{8}$/);
    const data = tx.authToken.create.mock.calls[0][0].data;
    expect(data.purpose).toBe(AuthTokenPurpose.PHONE_VERIFICATION);
    expect(data.tokenHash).toBe(encryption.computeBlindIndex('phone-verification:user:' + encryption.computeBlindIndex(phone) + ':' + result.developmentCode));
    expect(data.tokenHash).not.toContain(result.developmentCode);
    expect(delivery.send).toHaveBeenCalledWith(phone, result.developmentCode);
  });
  it('activates only after an atomic token claim', async () => {
    const { service, tx } = setup();
    await expect(service.verify(phone, '12345678')).resolves.toEqual({ verified: true });
    expect(tx.authToken.updateMany).toHaveBeenCalled();
    expect(tx.user.updateMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ isPhoneVerified: false }),
      data: { isPhoneVerified: true, accountStatus: 'ACTIVE' },
    }));
  });
  it('rejects an expired or already consumed code', async () => {
    const { service, tx, limiter } = setup();
    tx.authToken.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.verify(phone, '12345678')).rejects.toThrow();
    expect(tx.user.updateMany).not.toHaveBeenCalled();
    expect(limiter.recordFailure).toHaveBeenCalled();
  });
  it('disables development delivery in production', () => {
    const config = { get: (k: string) => k === 'NODE_ENV' ? 'production' : 'sandbox' };
    expect(() => new DevelopmentPhoneOtpDelivery(config as never).assertAvailable()).toThrow();
  });
});
