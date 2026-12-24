import { Module } from '@nestjs/common';
import { AdminAuthService, AdminGuard } from './admin-auth';
import { AdminController } from './admin.controller';
import { AdminService } from './admin.service';
@Module({ controllers: [AdminController], providers: [AdminAuthService, AdminGuard, AdminService] })
export class AdminModule {}
