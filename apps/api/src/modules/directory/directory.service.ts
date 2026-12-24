import { Injectable } from '@nestjs/common';
import { SupportCategory, VerificationStatus } from '../../generated/prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
@Injectable()
export class DirectoryService {
  constructor(private readonly prisma: PrismaService) {}
  async list(query: { category?: SupportCategory; city?: string; page?: number; limit?: number }) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const where = {
      isActive: true, isDemoEntry: false, verificationStatus: VerificationStatus.VERIFIED,
      lastVerifiedAt: { not: null },
      ...(query.category ? { category: query.category } : {}),
      ...(query.city?.trim() ? { city: query.city.trim() } : {}),
    };
    const [total, items] = await Promise.all([
      this.prisma.supportOrganization.count({ where }),
      this.prisma.supportOrganization.findMany({
        where, orderBy: [{ nameEn: 'asc' }, { id: 'asc' }], skip: (page - 1) * limit, take: limit,
        select: {
          id: true, nameEn: true, nameAm: true, nameOm: true, category: true,
          descriptionEn: true, descriptionAm: true, descriptionOm: true,
          city: true, subCity: true, addressText: true, phoneNumbers: true,
          email: true, website: true, languagesSupported: true, operatingHours: true,
          lastVerifiedAt: true,
          services: { select: { id: true, titleEn: true, titleAm: true, titleOm: true, isFree: true, requiresAppointment: true } },
        },
      }),
    ]);
    return { items, page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) };
  }
}
