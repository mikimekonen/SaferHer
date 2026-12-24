import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import {
  ListNotificationsQueryDto,
  UpdateNotificationPreferenceDto,
} from './dto/notifications.dto';
import { NotificationsService } from './notifications.service';

@ApiTags('Notifications')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get()
  @ApiOperation({ summary: 'List paginated in-app notifications for the current user' })
  async list(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListNotificationsQueryDto,
  ) {
    return this.notificationsService.listNotifications(principal.userId, query);
  }

  @Patch(':id/read')
  @ApiOperation({ summary: 'Mark a notification as read' })
  async markRead(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.notificationsService.markRead(principal.userId, id);
  }

  @Post('read-all')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark all unread notifications as read' })
  async markAllRead(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.notificationsService.markAllRead(principal.userId);
  }

  @Get('preferences')
  @ApiOperation({ summary: 'Get notification channel and discreet preview preferences' })
  async getPreferences(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.notificationsService.getPreferences(principal.userId);
  }

  @Patch('preferences')
  @ApiOperation({ summary: 'Update notification preferences for a specific category' })
  async updatePreference(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: UpdateNotificationPreferenceDto,
  ) {
    return this.notificationsService.updatePreference(principal.userId, dto);
  }
}
