import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import { CreateJourneyDto } from './journeys.dto';
import { JourneysService } from './journeys.service';
@ApiTags('Journeys') @ApiBearerAuth() @UseGuards(UserAuthGuard) @Controller('journeys')
export class JourneysController {
  constructor(private readonly journeys: JourneysService) {}
  @Get() list(@CurrentUser() user: AuthenticatedPrincipal) { return this.journeys.list(user.userId); }
  @Post() create(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: CreateJourneyDto) { return this.journeys.create(user.userId, dto); }
  @Post(':id/checkin') checkin(@CurrentUser() user: AuthenticatedPrincipal, @Param('id', ParseUUIDPipe) id: string) { return this.journeys.checkin(user.userId, id); }
  @Post(':id/complete') complete(@CurrentUser() user: AuthenticatedPrincipal, @Param('id', ParseUUIDPipe) id: string) { return this.journeys.finish(user.userId, id, false); }
  @Post(':id/cancel') cancel(@CurrentUser() user: AuthenticatedPrincipal, @Param('id', ParseUUIDPipe) id: string) { return this.journeys.finish(user.userId, id, true); }
}
