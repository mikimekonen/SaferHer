import { JourneysService } from '../../src/modules/journeys/journeys.service';
describe('JourneysService', () => {
  it('rejects contacts outside the user account or without consent', async () => {
    const prisma = { trustedContact: { findMany: jest.fn().mockResolvedValue([]) }, journey: { create: jest.fn() } };
    const service = new JourneysService(prisma as never, {} as never);
    await expect(service.create('owner', { title: 'Trip', destination: 'Destination',
      expectedArrivalAt: new Date(Date.now() + 3600000).toISOString(), checkinIntervalMinutes: 15,
      contactIds: ['other'], notifyOnMissed: true })).rejects.toThrow();
    expect(prisma.trustedContact.findMany).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ userId: 'owner', optedOut: false, canReceiveJourney: true, verificationStatus: 'VERIFIED' }),
    }));
    expect(prisma.journey.create).not.toHaveBeenCalled();
  });
  it('scopes check-ins to the owner', async () => {
    const prisma = { journey: { findFirst: jest.fn().mockResolvedValue(null) } };
    await expect(new JourneysService(prisma as never, {} as never).checkin('owner', 'id')).rejects.toThrow();
    expect(prisma.journey.findFirst).toHaveBeenCalledWith({ where: { id: 'id', userId: 'owner' } });
  });
});
