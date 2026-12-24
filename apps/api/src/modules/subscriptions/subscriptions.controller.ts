import { Body, Controller, Get, Param, ParseUUIDPipe, Post, UseGuards } from '@nestjs/common';
import { IsString, IsUUID, MaxLength } from 'class-validator';
import { CurrentUser, AuthenticatedPrincipal } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import { SubscriptionsService } from './subscriptions.service';
class CheckoutDto {
  @IsString() @MaxLength(50) planCode!: string;
  @IsUUID('4') requestId!: string;
}
@Controller('subscriptions')
export class SubscriptionsController {
  constructor(private readonly service: SubscriptionsService) {}
  @Get('plans') plans() { return this.service.plans(); }
  @Get('me') @UseGuards(UserAuthGuard) history(@CurrentUser() user: AuthenticatedPrincipal) { return this.service.history(user.userId); }
  @Post('checkout') @UseGuards(UserAuthGuard) checkout(@CurrentUser() user: AuthenticatedPrincipal, @Body() dto: CheckoutDto) {
    return this.service.checkout(user.userId, dto.planCode, dto.requestId);
  }
  @Post(':id/verify') @UseGuards(UserAuthGuard) verify(@CurrentUser() user: AuthenticatedPrincipal, @Param('id', ParseUUIDPipe) id: string) {
    return this.service.verify(user.userId, id);
  }
}
