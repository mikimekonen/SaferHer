import { Body, Controller, Get, Patch, Post, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Request } from 'express';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import { RecordConsentDto, UpdatePrivacySettingsDto } from './dto/privacy.dto';
import { PrivacyService } from './privacy.service';

@ApiTags('Privacy')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('privacy')
export class PrivacyController {
  constructor(private readonly privacyService: PrivacyService) {}

  @Get('settings')
  @ApiOperation({ summary: 'Get user privacy preferences and location retention policy' })
  async getSettings(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.privacyService.getSettings(principal.userId);
  }

  @Patch('settings')
  @ApiOperation({ summary: 'Update privacy preferences and record location consent changes' })
  async updateSettings(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: UpdatePrivacySettingsDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.privacyService.updateSettings(principal.userId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Get('consents')
  @ApiOperation({ summary: 'Get historical user consent and revocation timeline' })
  async listConsents(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.privacyService.listConsents(principal.userId);
  }

  @Post('consents')
  @ApiOperation({ summary: 'Grant or revoke granular user consent' })
  async recordConsent(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: RecordConsentDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.privacyService.recordConsent(principal.userId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }
}
