import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request, Response } from 'express';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import {
  CancelSosDto,
  CreateSosDto,
  ListSosQueryDto,
  SandboxSosDlrDto,
} from './dto/sos.dto';
import { SosService } from './sos.service';

@ApiTags('SOS Alerts')
@ApiBearerAuth()
@UseGuards(UserAuthGuard)
@Controller('sos')
export class SosController {
  constructor(private readonly sosService: SosService) {}

  @Post()
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create or idempotently replay an SOS alert (supports offline UUID sync)' })
  async create(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateSosDto,
    @Headers('idempotency-key') idempotencyKey: string | undefined,
    @Req() req: Request & { requestId?: string },
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.sosService.createOrReplay(
      principal.userId,
      dto,
      idempotencyKey,
      { rawIp: req.ip, requestId: req.requestId },
    );
    res.status(result.isReplay ? HttpStatus.OK : HttpStatus.CREATED);
    return result.alert;
  }

  @Get()
  @ApiOperation({ summary: 'List paginated SOS alert history for the authenticated user' })
  async list(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Query() query: ListSosQueryDto,
  ) {
    return this.sosService.listAlerts(principal.userId, query);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get full SOS state timeline, recipient statuses, and delivery attempts' })
  async getDetail(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.sosService.getAlertDetail(principal.userId, id);
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm an ARMED alert immediately to begin background dispatch' })
  async confirm(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.sosService.confirmArmed(principal.userId, id, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel an armed/queued alert or issue false-alarm safe notice' })
  async cancel(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: CancelSosDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.sosService.cancelAlert(principal.userId, id, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Post(':id/resolve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark a settled or failed SOS alert incident as resolved' })
  async resolve(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.sosService.resolveAlert(principal.userId, id, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Post(':id/sandbox-dlr')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sandbox-only helper simulating carrier delivery receipt (DLR) events' })
  async sandboxDlr(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SandboxSosDlrDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.sosService.sandboxApplyDlr(principal.userId, id, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }
}
