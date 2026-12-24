import { DirectoryService } from '../../src/modules/directory/directory.service';
import { PrismaService } from '../../src/prisma/prisma.service';
describe('DirectoryService', () => {
  it('only returns active verified non-demo records with a verification date', async () => {
    const count = jest.fn().mockResolvedValue(1);
    const findMany = jest.fn().mockResolvedValue([{ id: 'org' }]);
    const prisma = { supportOrganization: { count, findMany } } as unknown as PrismaService;
    const result = await new DirectoryService(prisma).list({ city: ' Addis Ababa ', page: 2, limit: 5 });
    expect(count).toHaveBeenCalledWith({ where: {
      isActive: true, isDemoEntry: false, verificationStatus: 'VERIFIED',
      lastVerifiedAt: { not: null }, city: 'Addis Ababa',
    } });
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ skip: 5, take: 5 }));
    expect(result.totalPages).toBe(1);
  });
});
