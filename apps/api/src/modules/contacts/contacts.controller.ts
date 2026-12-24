import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { Request } from 'express';
import { AuthenticatedPrincipal, CurrentUser } from '../../common/decorators/current-user.decorator';
import { UserAuthGuard } from '../../common/guards/user-auth.guard';
import { ContactsService } from './contacts.service';
import {
  CreateContactDto,
  SandboxSimulateContactDto,
  UpdateContactDto,
  VerifyContactPublicDto,
} from './dto/contacts.dto';

@ApiTags('Trusted Contacts')
@Controller('contacts')
export class ContactsController {
  constructor(private readonly contactsService: ContactsService) {}

  @Post('verify-public')
  @HttpCode(HttpStatus.OK)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  @ApiOperation({ summary: 'Public token endpoint for trusted contact opt-in or opt-out' })
  async verifyPublic(
    @Body() dto: VerifyContactPublicDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.verifyContactPublic(dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Get()
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List authenticated user trusted contacts and plan quota' })
  async list(@CurrentUser() principal: AuthenticatedPrincipal) {
    return this.contactsService.listContacts(principal.userId);
  }

  @Post()
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Add a trusted contact (encrypted PII + consent verification)' })
  async create(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Body() dto: CreateContactDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.createContact(principal.userId, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Get(':id')
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get a single trusted contact owned by the current user' })
  async getOne(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
  ) {
    return this.contactsService.getContact(principal.userId, id);
  }

  @Patch(':id')
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Edit trusted contact details or alert permissions' })
  async update(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: UpdateContactDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.updateContact(principal.userId, id, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Delete(':id')
  @UseGuards(UserAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Remove a trusted contact' })
  async remove(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.deleteContact(principal.userId, id, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Post(':id/send-verification')
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Send or re-send verification invitation to a trusted contact' })
  async sendVerification(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.sendVerification(principal.userId, id, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }

  @Post(':id/sandbox-simulate')
  @UseGuards(UserAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Sandbox-only helper to simulate contact opt-in/opt-out in non-prod testing' })
  async sandboxSimulate(
    @CurrentUser() principal: AuthenticatedPrincipal,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() dto: SandboxSimulateContactDto,
    @Req() req: Request & { requestId?: string },
  ) {
    return this.contactsService.sandboxSimulateConsent(principal.userId, id, dto, {
      rawIp: req.ip,
      requestId: req.requestId,
    });
  }
}
