import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ActorType, AdminStatus, Prisma, VerificationStatus } from '../../generated/prisma/client';
import { PasswordService } from '../../common/auth/password.service';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAdminDto, CreateRoleDto, OrganizationDto, UpdateOrganizationDto } from './admin.dto';

@Injectable()
export class AdminService {
  constructor(private readonly prisma: PrismaService, private readonly passwords: PasswordService) {}
  private async audit(tx: Prisma.TransactionClient, actorId: string, action: string, targetType: string, targetId: string) {
    await tx.auditLog.create({ data: { actorType: ActorType.ADMIN, actorId, action, targetType, targetId } });
  }
  listOrganizations() {
    return this.prisma.supportOrganization.findMany({ where: { isDemoEntry: false }, orderBy: { updatedAt: 'desc' }, take: 200 });
  }
  async createOrganization(actor: string, dto: OrganizationDto) {
    return this.prisma.$transaction(async (tx) => {
      const org = await tx.supportOrganization.create({ data: { ...dto, verificationStatus: VerificationStatus.UNVERIFIED, isDemoEntry: false } });
      await this.audit(tx, actor, 'DIRECTORY_CREATED', 'SUPPORT_ORGANIZATION', org.id);
      return org;
    });
  }
  async updateOrganization(actor: string, id: string, dto: UpdateOrganizationDto) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.supportOrganization.findFirst({ where: { id, isDemoEntry: false } });
      if (!existing) throw new NotFoundException();
      const org = await tx.supportOrganization.update({ where: { id }, data: {
        ...dto, verificationStatus: VerificationStatus.PENDING_REVIEW, lastVerifiedAt: null,
      } });
      await this.audit(tx, actor, 'DIRECTORY_UPDATED', 'SUPPORT_ORGANIZATION', id);
      return org;
    });
  }
  async verifyOrganization(actor: string, id: string, notes: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.supportOrganization.findFirst({ where: { id, isDemoEntry: false } });
      if (!existing) throw new NotFoundException();
      const org = await tx.supportOrganization.update({ where: { id }, data: {
        verificationStatus: VerificationStatus.VERIFIED, lastVerifiedAt: new Date(), isActive: true,
      } });
      await tx.organizationVerification.create({ data: { organizationId: id, administratorId: actor,
        previousStatus: existing.verificationStatus, newStatus: VerificationStatus.VERIFIED, verificationNotes: notes } });
      await this.audit(tx, actor, 'DIRECTORY_VERIFIED', 'SUPPORT_ORGANIZATION', id);
      return org;
    });
  }
  async suspendOrganization(actor: string, id: string, notes: string) {
    return this.prisma.$transaction(async (tx) => {
      const existing = await tx.supportOrganization.findFirst({ where: { id, isDemoEntry: false } });
      if (!existing) throw new NotFoundException();
      const org = await tx.supportOrganization.update({ where: { id }, data: { isActive: false, verificationStatus: VerificationStatus.SUSPENDED } });
      await tx.organizationVerification.create({ data: { organizationId: id, administratorId: actor,
        previousStatus: existing.verificationStatus, newStatus: VerificationStatus.SUSPENDED, verificationNotes: notes } });
      await this.audit(tx, actor, 'DIRECTORY_SUSPENDED', 'SUPPORT_ORGANIZATION', id);
      return org;
    });
  }
  async rolesForActor(codes: string[], permissions: string[]) {
    const roles = await this.prisma.role.findMany({ where: { code: { in: codes } }, include: { permissions: { include: { permission: true } } } });
    if (roles.length !== codes.length) throw new BadRequestException('Unknown role.');
    if (roles.some((r) => r.permissions.some((p) => !permissions.includes(p.permission.code)))) throw new ForbiddenException();
    return roles;
  }
  listAdmins() { return this.prisma.administrator.findMany({ select: { id: true, email: true, fullName: true, status: true, roles: { include: { role: true } } } }); }
  listRoles() { return this.prisma.role.findMany({ include: { permissions: { include: { permission: true } } } }); }
  async createAdmin(actor: string, permissions: string[], dto: CreateAdminDto) {
    const roles = await this.rolesForActor(dto.roleCodes, permissions);
    const passwordHash = await this.passwords.hash(dto.password);
    return this.prisma.$transaction(async (tx) => {
      const admin = await tx.administrator.create({ data: { email: dto.email.trim().toLowerCase(), fullName: dto.fullName.trim(),
        passwordHash, roles: { create: roles.map((r) => ({ roleId: r.id })) } }, select: { id: true, email: true, fullName: true, status: true } });
      await this.audit(tx, actor, 'ADMIN_CREATED', 'ADMINISTRATOR', admin.id);
      return admin;
    });
  }
  async setRoles(actor: string, id: string, permissions: string[], codes: string[]) {
    if (actor === id) throw new ForbiddenException('Use another administrator to change your roles.');
    const roles = await this.rolesForActor(codes, permissions);
    return this.prisma.$transaction(async (tx) => {
      const admin = await tx.administrator.findUnique({ where: { id }, include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      } });
      if (admin && admin.roles.some((r) => r.role.permissions.some((p) => !permissions.includes(p.permission.code)))) throw new ForbiddenException();
      if (!admin) throw new NotFoundException();
      await tx.administratorRole.deleteMany({ where: { administratorId: id } });
      await tx.administratorRole.createMany({ data: roles.map((r) => ({ administratorId: id, roleId: r.id })) });
      await this.audit(tx, actor, 'ADMIN_ROLES_UPDATED', 'ADMINISTRATOR', id);
      return { ok: true };
    });
  }
  async setAdminStatus(actor: string, id: string, permissions: string[], active: boolean) {
    if (actor === id) throw new ForbiddenException('You cannot change your own status.');
    return this.prisma.$transaction(async (tx) => {
      const admin = await tx.administrator.findUnique({ where: { id }, include: {
        roles: { include: { role: { include: { permissions: { include: { permission: true } } } } } },
      } });
      if (!admin) throw new NotFoundException();
      if (admin.roles.some((r) => r.role.permissions.some((p) => !permissions.includes(p.permission.code)))) throw new ForbiddenException();
      await tx.administrator.update({ where: { id }, data: { status: active ? AdminStatus.ACTIVE : AdminStatus.SUSPENDED } });
      await this.audit(tx, actor, active ? 'ADMIN_REACTIVATED' : 'ADMIN_SUSPENDED', 'ADMINISTRATOR', id);
      return { ok: true };
    });
  }
  async createRole(actor: string, permissions: string[], dto: CreateRoleDto) {
    if (dto.permissionCodes.some((p) => !permissions.includes(p))) throw new ForbiddenException();
    const records = await this.prisma.permission.findMany({ where: { code: { in: dto.permissionCodes } } });
    if (records.length !== dto.permissionCodes.length) throw new BadRequestException('Unknown permission.');
    return this.prisma.$transaction(async (tx) => {
      const role = await tx.role.create({ data: { code: dto.code, description: dto.description,
        permissions: { create: records.map((p) => ({ permissionId: p.id })) } } });
      await this.audit(tx, actor, 'ROLE_CREATED', 'ROLE', role.id);
      return role;
    });
  }
  auditLogs() { return this.prisma.auditLog.findMany({ where: { actorType: ActorType.ADMIN }, orderBy: { createdAt: 'desc' }, take: 200 }); }
}
