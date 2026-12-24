import { Body, Controller, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AdminPermission } from '@safeher/shared';
import { Request } from 'express';
import { AdminAccess, AdminAuthService, AdminRequest } from './admin-auth';
import { AdminService } from './admin.service';
import { AdminStatusDto, AdminLoginDto, CreateAdminDto, CreateRoleDto, OrganizationDto, RolesDto, UpdateOrganizationDto, VerificationDto } from './admin.dto';
@ApiTags('Administration') @Controller('admin')
export class AdminController {
  constructor(private readonly auth: AdminAuthService, private readonly service: AdminService) {}
  @Post('login') @HttpCode(200) @Throttle({ default: { limit: 10, ttl: 60000 } })
  login(@Body() dto: AdminLoginDto, @Req() req: Request) { return this.auth.login(dto.email, dto.password, req.ip); }
  @Get('organizations') @AdminAccess(AdminPermission.DIRECTORY_READ)
  organizations() { return this.service.listOrganizations(); }
  @Post('organizations') @AdminAccess(AdminPermission.DIRECTORY_WRITE)
  create(@Req() req: AdminRequest, @Body() dto: OrganizationDto) { return this.service.createOrganization(req.admin!.id, dto); }
  @Patch('organizations/:id') @AdminAccess(AdminPermission.DIRECTORY_WRITE)
  update(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: UpdateOrganizationDto) { return this.service.updateOrganization(req.admin!.id, id, dto); }
  @Post('organizations/:id/verify') @AdminAccess(AdminPermission.DIRECTORY_VERIFY)
  verify(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerificationDto) { return this.service.verifyOrganization(req.admin!.id, id, dto.notes); }
  @Post('organizations/:id/suspend') @AdminAccess(AdminPermission.DIRECTORY_SUSPEND)
  suspend(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: VerificationDto) { return this.service.suspendOrganization(req.admin!.id, id, dto.notes); }
  @Get('staff') @AdminAccess(AdminPermission.ADMIN_MANAGE_STAFF)
  staff() { return this.service.listAdmins(); }
  @Post('staff') @AdminAccess(AdminPermission.ADMIN_MANAGE_STAFF)
  createStaff(@Req() req: AdminRequest, @Body() dto: CreateAdminDto) { return this.service.createAdmin(req.admin!.id, req.admin!.permissions, dto); }
  @Patch('staff/:id/roles') @AdminAccess(AdminPermission.ADMIN_MANAGE_STAFF)
  setRoles(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: RolesDto) { return this.service.setRoles(req.admin!.id, id, req.admin!.permissions, dto.roleCodes); }
  @Post('staff/:id/status') @AdminAccess(AdminPermission.ADMIN_MANAGE_STAFF)
  status(@Req() req: AdminRequest, @Param('id', ParseUUIDPipe) id: string, @Body() dto: AdminStatusDto) {
    return this.service.setAdminStatus(req.admin!.id, id, req.admin!.permissions, dto.active);
  }
  @Get('roles') @AdminAccess(AdminPermission.ADMIN_MANAGE_ROLES)
  roles() { return this.service.listRoles(); }
  @Post('roles') @AdminAccess(AdminPermission.ADMIN_MANAGE_ROLES)
  createRole(@Req() req: AdminRequest, @Body() dto: CreateRoleDto) { return this.service.createRole(req.admin!.id, req.admin!.permissions, dto); }
  @Get('audit') @AdminAccess(AdminPermission.AUDIT_READ)
  audit() { return this.service.auditLogs(); }
}
