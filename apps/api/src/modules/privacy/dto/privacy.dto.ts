import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsEnum, IsInt, IsOptional, Max, Min } from 'class-validator';
import { ConsentType } from '../../../generated/prisma/client';

export class UpdatePrivacySettingsDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowLocationInSos?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  allowLocationInJourney?: boolean;

  @ApiPropertyOptional()
  @IsOptional()
  @IsBoolean()
  discreetModeEnabled?: boolean;

  @ApiPropertyOptional({ minimum: 1, maximum: 72 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(72)
  locationRetentionHours?: number;
}

export class RecordConsentDto {
  @ApiProperty({ enum: ConsentType })
  @IsEnum(ConsentType)
  consentType!: ConsentType;

  @ApiProperty()
  @IsBoolean()
  granted!: boolean;
}
