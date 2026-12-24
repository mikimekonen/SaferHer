import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Patch,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request, Response } from 'express';
import { AppEnv } from '../../common/config/env.schema';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import {
  ACCESS_COOKIE_NAME,
  REFRESH_COOKIE_NAME,
  UserAuthGuard,
} from '../../common/guards/user-auth.guard';
import { ChangePasswordDto, DeleteAccountDto, UpdateProfileDto } from './dto/users.dto';
import { UsersService } from './users.service';

@ApiTags('Users')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('users')
export class UsersController {
  constructor(
    private readonly usersService: UsersService,
    private readonly configService: ConfigService<AppEnv, true>,
  ) {}

  @Get('me')
  @ApiOperation({ summary: 'Get authenticated user profile, privacy settings, and active plan' })
  async getMe(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.usersService.getMe(principal.userId);
  }

  @Patch('me/profile')
  @ApiOperation({ summary: 'Update encrypted user profile, locale, or Ethiopian phone number' })
  async updateProfile(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: UpdateProfileDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.usersService.updateProfile(principal.userId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Patch('me/password')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Change password and revoke all other active sessions' })
  async changePassword(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.usersService.changePassword(principal.userId, principal.sessionId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Delete('me')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Permanently delete user account and erase PII/safety data' })
  async deleteAccount(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: DeleteAccountDto,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.usersService.deleteAccount(principal.userId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });

    const secure = this.configService.get('COOKIE_SECURE', { infer: true });
    const domain = this.configService.get('COOKIE_DOMAIN', { infer: true }) || undefined;
    res.clearCookie(ACCESS_COOKIE_NAME, { httpOnly: true, secure, sameSite: 'lax', path: '/api/v1', domain });
    res.clearCookie(REFRESH_COOKIE_NAME, { httpOnly: true, secure, sameSite: 'lax', path: '/api/v1/auth', domain });

    return result;
  }
}
