import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { SosSource, SosTriggerMode } from '../../../generated/prisma/client';

export class CreateSosDto {
  @ApiProperty({ format: 'uuid', description: 'Client-generated UUID v4 for strict idempotency' })
  @IsUUID('4')
  clientAlertUuid!: string;

  @ApiProperty({ enum: SosTriggerMode, default: SosTriggerMode.HOLD_BUTTON })
  @IsEnum(SosTriggerMode)
  triggerMode!: SosTriggerMode;

  @ApiProperty({ enum: SosSource, default: SosSource.WEB })
  @IsEnum(SosSource)
  source!: SosSource;

  @ApiPropertyOptional({
    default: false,
    description: 'If true, saves alert in ARMED grace state without dispatching yet',
  })
  @IsOptional()
  @IsBoolean()
  armOnly?: boolean;

  @ApiPropertyOptional({ type: [String], description: 'Optional subset of trustedContact IDs' })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @IsUUID('4', { each: true })
  recipientIds?: string[];

  @ApiPropertyOptional({ minimum: -90, maximum: 90 })
  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  latitude?: number;

  @ApiPropertyOptional({ minimum: -180, maximum: 180 })
  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  longitude?: number;

  @ApiPropertyOptional({ minimum: 0, maximum: 50000 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(50000)
  accuracyMeters?: number;

  @ApiPropertyOptional({ maxLength: 300 })
  @IsOptional()
  @IsString()
  @MaxLength(300)
  note?: string;
}

export class CancelSosDto {
  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

export class ListSosQueryDto {
  @ApiPropertyOptional({ default: 1, minimum: 1 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @ApiPropertyOptional({ default: 20, minimum: 1, maximum: 50 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number = 20;
}

export class SandboxSosDlrDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID('4')
  recipientId!: string;

  @ApiProperty({ enum: ['DELIVERED', 'FAILED'] })
  @IsIn(['DELIVERED', 'FAILED'])
  outcome!: 'DELIVERED' | 'FAILED';

  @ApiPropertyOptional({ maxLength: 80 })
  @IsOptional()
  @IsString()
  @MaxLength(80)
  failureCode?: string;

  @ApiPropertyOptional({ maxLength: 200 })
  @IsOptional()
  @IsString()
  @MaxLength(200)
  failureReason?: string;
}
