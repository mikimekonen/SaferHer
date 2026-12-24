import { Controller, Get, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { SupportCategory } from '../../generated/prisma/client';
import { DirectoryService } from './directory.service';
export class DirectoryQuery {
  @IsOptional() @IsEnum(SupportCategory) category?: SupportCategory;
  @IsOptional() @IsString() @MaxLength(100) city?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(50) limit?: number;
}
@ApiTags('Support directory')
@Controller('support-directory')
export class DirectoryController {
  constructor(private readonly directory: DirectoryService) {}
  @Get() list(@Query() query: DirectoryQuery) { return this.directory.list(query); }
}
